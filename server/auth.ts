import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { query } from './db.ts';

export type RoleCode = 'admin' | 'petugas' | 'musyrif' | 'santri' | 'orang_tua';

export interface AuthUser {
  id: string;
  email: string;
  username: string | null;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  assignedDormitoryId: string | null;
  assignedDormitoryName: string | null;
  studentId: string | null;
  parentId: string | null;
  phoneNumber: string | null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

const TOKEN_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 jam

function base64UrlEncode(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

function base64UrlDecode(value: string): string {
  return Buffer.from(value, 'base64url').toString('utf8');
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) {
      resolve(false);
      return;
    }
    let expected: Buffer;
    try {
      expected = Buffer.from(keyHex, 'hex');
    } catch {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, expected.length, (err, derivedKey) => {
      if (err || derivedKey.length !== expected.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expected, derivedKey));
    });
  });
}

interface TokenPayload {
  sub: string;
  tv: number;
  exp: number;
}

export function signAuthToken(userId: string, tokenVersion: number): string {
  const payload: TokenPayload = {
    sub: userId,
    tv: tokenVersion,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) {
    return null;
  }
  const expectedSig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as TokenPayload;
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.tv !== 'number' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function loadAuthUserById(userId: string): Promise<(AuthUser & { tokenVersion: number; isActive: boolean }) | null> {
  const result = await query<{
    id: string;
    email: string;
    username: string | null;
    full_name: string;
    role_code: RoleCode;
    role_name: string;
    assigned_dormitory_id: string | null;
    assigned_dormitory_name: string | null;
    student_id: string | null;
    parent_id: string | null;
    phone_number: string | null;
    token_version: number;
    is_active: boolean;
  }>(
    `
    SELECT
      u.id,
      u.email,
      u.username,
      u.full_name,
      r.code AS role_code,
      r.name AS role_name,
      u.assigned_dormitory_id,
      d.name AS assigned_dormitory_name,
      s.id AS student_id,
      p.id AS parent_id,
      u.phone_number,
      u.token_version,
      u.is_active
    FROM simpak.users u
    JOIN simpak.roles r ON r.id = u.role_id
    LEFT JOIN simpak.dormitories d ON d.id = u.assigned_dormitory_id
    LEFT JOIN simpak.students s ON s.user_id = u.id
    LEFT JOIN simpak.parents p ON p.user_id = u.id
    WHERE u.id = $1
    LIMIT 1;
    `,
    [userId]
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    username: row.username,
    fullName: row.full_name,
    roleCode: row.role_code,
    roleName: row.role_name,
    assignedDormitoryId: row.assigned_dormitory_id,
    assignedDormitoryName: row.assigned_dormitory_name,
    studentId: row.student_id,
    parentId: row.parent_id,
    phoneNumber: row.phone_number,
    tokenVersion: row.token_version,
    isActive: row.is_active,
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
    return;
  }

  try {
    const user = await loadAuthUserById(payload.sub);
    if (!user || !user.isActive || user.tokenVersion !== payload.tv) {
      res.status(401).json({ error: 'Akun tidak aktif atau sesi telah diakhiri.' });
      return;
    }
    const { tokenVersion: _tv, isActive: _active, ...safeUser } = user;
    req.authUser = safeUser;
    next();
  } catch {
    res.status(503).json({ error: 'Gagal memverifikasi sesi ke database Neon PostgreSQL.' });
  }
}

export function requireRoles(...allowedRoles: RoleCode[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.roleCode)) {
      res.status(403).json({ error: 'Anda tidak memiliki kewenangan untuk mengakses fitur ini.' });
      return;
    }
    next();
  };
}
