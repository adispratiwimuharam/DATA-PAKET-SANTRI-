import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  checkNeonHealth,
  runSimpakMigration,
  query,
  sanitizeDbError,
  withTransaction,
  EXPECTED_TABLES,
  SIMPAK_SCHEMA,
} from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  signAuthToken,
  requireAuth,
  requireRoles,
  type AuthUser,
} from './server/auth.ts';
import { logActivity } from './server/activity.ts';
import {
  loginSchema,
  bootstrapAdminSchema,
  createUserSchema,
  updateUserSchema,
  createSchoolUnitSchema,
  createClassSchema,
  createDormitorySchema,
  createRoomSchema,
  createStudentSchema,
  createParentSchema,
  linkParentStudentSchema,
  createPackageSchema,
  updatePackageStatusSchema,
  addPackagePhotoSchema,
  createHandoverSchema,
  createWhatsappLogSchema,
  uuidParamSchema,
} from './server/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

function getClientIp(req: Request): string | null {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || null;
}

function generatePackageCode(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PKT-${y}${m}${d}-${rand}`;
}

function handleRouteError(res: Response, error: unknown): void {
  const { status, message } = sanitizeDbError(error);
  res.status(status).json({ error: message });
}

function buildPackageScopeClause(
  user: AuthUser,
  params: unknown[],
  alias = 'p'
): string | null {
  if (user.roleCode === 'admin' || user.roleCode === 'petugas') {
    return null;
  }
  if (user.roleCode === 'musyrif') {
    if (!user.assignedDormitoryId) {
      return '1 = 0';
    }
    params.push(user.assignedDormitoryId);
    return `${alias}.dormitory_id = $${params.length}`;
  }
  if (user.roleCode === 'santri') {
    if (!user.studentId) {
      return '1 = 0';
    }
    params.push(user.studentId);
    return `${alias}.student_id = $${params.length}`;
  }
  if (user.roleCode === 'orang_tua') {
    if (!user.parentId) {
      return '1 = 0';
    }
    params.push(user.parentId);
    return `EXISTS (
      SELECT 1 FROM simpak.parent_student_relationships psr
      WHERE psr.parent_id = $${params.length} AND psr.student_id = ${alias}.student_id
    )`;
  }
  return '1 = 0';
}

// =============================================================================
// KESEHATAN KONEKSI NEON, MIGRASI SCHEMA `simpak` & DOKUMENTASI SKEMA
// =============================================================================
app.get('/api/health/db', async (_req: Request, res: Response) => {
  const health = await checkNeonHealth();
  res.json(health);
});

app.post('/api/database/migrate', async (req: Request, res: Response) => {
  try {
    const currentHealth = await checkNeonHealth();
    if (!currentHealth.configured) {
      res.status(503).json({
        error: 'DATABASE_URL belum dikonfigurasi. Tambahkan melalui Secrets terlebih dahulu.',
      });
      return;
    }

    // Jika akun admin sudah ada, migrasi ulang hanya boleh dipicu oleh admin yang sedang masuk
    if (currentHealth.hasAdmin) {
      await new Promise<void>((resolve, reject) => {
        requireAuth(req, res, (err?: unknown) => {
          if (err) {
            reject(err);
            return;
          }
          if (req.authUser?.roleCode !== 'admin') {
            res.status(403).json({ error: 'Hanya Administrator yang dapat menjalankan migrasi ulang.' });
            reject(new Error('FORBIDDEN'));
            return;
          }
          resolve();
        });
      });
    }

    const updatedHealth = await runSimpakMigration();
    res.json(updatedHealth);
  } catch (err) {
    if (res.headersSent) return;
    handleRouteError(res, err);
  }
});

app.get('/api/database/schema-sql', (_req: Request, res: Response) => {
  const schemaPath = path.resolve(process.cwd(), 'db/schema.sql');
  if (!fs.existsSync(schemaPath)) {
    res.status(404).json({ error: 'File db/schema.sql tidak ditemukan.' });
    return;
  }
  const sql = fs.readFileSync(schemaPath, 'utf8');
  res.json({
    filename: 'db/schema.sql',
    schemaName: SIMPAK_SCHEMA,
    expectedTables: EXPECTED_TABLES,
    sql,
  });
});

// =============================================================================
// AUTENTIKASI BACKEND (NEON POSTGRESQL `simpak.users` + `simpak.roles`)
// =============================================================================
app.get('/api/auth/setup-status', async (_req: Request, res: Response) => {
  const health = await checkNeonHealth();
  res.json({
    configured: health.configured,
    connected: health.connected,
    schemaName: health.schemaName,
    schemaReady: health.schemaReady,
    hasAdmin: health.hasAdmin,
    storageConfigured: health.storageConfigured,
    message: health.message,
  });
});

app.post('/api/auth/bootstrap-admin', async (req: Request, res: Response) => {
  const parsed = bootstrapAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input tidak valid.' });
    return;
  }

  try {
    const passwordHash = await hashPassword(parsed.data.password);
    const created = await withTransaction(async (client) => {
      const lockRes = await client.query(`
        SELECT COUNT(*)::text AS count
        FROM simpak.users u
        JOIN simpak.roles r ON r.id = u.role_id
        WHERE r.code = 'admin' AND u.is_active = TRUE;
      `);
      if (Number(lockRes.rows[0]?.count || '0') > 0) {
        const err = new Error('ADMIN_EXISTS');
        (err as Error & { code?: string }).code = 'ADMIN_EXISTS';
        throw err;
      }

      const roleRes = await client.query<{ id: string }>(
        `SELECT id FROM simpak.roles WHERE code = 'admin' LIMIT 1;`
      );
      if (!roleRes.rows[0]) {
        const err = new Error('Peran admin belum tersedia. Pastikan migrasi schema simpak telah dijalankan.');
        (err as Error & { code?: string }).code = '42P01';
        throw err;
      }

      const insertRes = await client.query<{
        id: string;
        email: string;
        username: string | null;
        full_name: string;
        phone_number: string | null;
        token_version: number;
      }>(
        `
        INSERT INTO simpak.users (role_id, full_name, email, username, phone_number, password_hash)
        VALUES ($1, $2, LOWER($3), $4, $5, $6)
        RETURNING id, email, username, full_name, phone_number, token_version;
        `,
        [
          roleRes.rows[0].id,
          parsed.data.fullName,
          parsed.data.email,
          parsed.data.username || null,
          parsed.data.phoneNumber || null,
          passwordHash,
        ]
      );
      return insertRes.rows[0];
    });

    await logActivity({
      userId: created.id,
      action: 'admin_bootstrap',
      entityType: 'users',
      entityId: created.id,
      description: `Akun Administrator pertama dibuat (${created.email}).`,
      ipAddress: getClientIp(req),
    });

    const token = signAuthToken(created.id, created.token_version);
    res.status(201).json({
      token,
      user: {
        id: created.id,
        email: created.email,
        username: created.username,
        fullName: created.full_name,
        roleCode: 'admin',
        roleName: 'Administrator',
        assignedDormitoryId: null,
        assignedDormitoryName: null,
        studentId: null,
        parentId: null,
        phoneNumber: created.phone_number,
      },
    });
  } catch (err) {
    if ((err as { code?: string })?.code === 'ADMIN_EXISTS') {
      res.status(409).json({ error: 'Akun Administrator sudah ada. Silakan masuk melalui formulir login.' });
      return;
    }
    handleRouteError(res, err);
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input login tidak valid.' });
    return;
  }

  try {
    const result = await query<{
      id: string;
      email: string;
      username: string | null;
      full_name: string;
      password_hash: string;
      role_code: AuthUser['roleCode'];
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
        u.password_hash,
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
      WHERE LOWER(u.email) = LOWER($1) OR LOWER(u.username) = LOWER($1)
      LIMIT 1;
      `,
      [parsed.data.identifier]
    );

    const row = result.rows[0];
    if (!row || !row.is_active) {
      res.status(401).json({ error: 'Email/username atau kata sandi tidak sesuai.' });
      return;
    }

    const valid = await verifyPassword(parsed.data.password, row.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Email/username atau kata sandi tidak sesuai.' });
      return;
    }

    await query(`UPDATE simpak.users SET last_login_at = NOW() WHERE id = $1;`, [row.id]);
    await logActivity({
      userId: row.id,
      action: 'login',
      entityType: 'users',
      entityId: row.id,
      description: `${row.full_name} (${row.role_code}) masuk ke sistem.`,
      ipAddress: getClientIp(req),
    });

    const token = signAuthToken(row.id, row.token_version);
    res.json({
      token,
      user: {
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
      },
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/auth/logout', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.authUser!.id;
    await query(`UPDATE simpak.users SET token_version = token_version + 1 WHERE id = $1;`, [userId]);
    await logActivity({
      userId,
      action: 'logout',
      entityType: 'users',
      entityId: userId,
      description: `${req.authUser!.fullName} keluar dari sistem.`,
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
  res.json({ user: req.authUser });
});

// =============================================================================
// DASHBOARD (RINGKASAN REAL-TIME DARI NEON POSTGRESQL `simpak`)
// =============================================================================
app.get('/api/dashboard', requireAuth, async (req: Request, res: Response) => {
  const user = req.authUser!;
  try {
    const scopeParams: unknown[] = [];
    const scopeClause = buildPackageScopeClause(user, scopeParams, 'p');
    const whereClause = scopeClause ? `WHERE ${scopeClause}` : '';

    const countsRes = await query<{
      total: string;
      diterima_pos: string;
      disortir: string;
      tiba_asrama: string;
      menunggu_ambil: string;
      diserahkan: string;
      bermasalah: string;
      today_count: string;
    }>(
      `
      SELECT
        COUNT(*)::text AS total,
        COUNT(*) FILTER (WHERE p.current_status = 'diterima_pos')::text AS diterima_pos,
        COUNT(*) FILTER (WHERE p.current_status = 'disortir')::text AS disortir,
        COUNT(*) FILTER (WHERE p.current_status = 'tiba_asrama')::text AS tiba_asrama,
        COUNT(*) FILTER (WHERE p.current_status = 'menunggu_ambil')::text AS menunggu_ambil,
        COUNT(*) FILTER (WHERE p.current_status = 'diserahkan')::text AS diserahkan,
        COUNT(*) FILTER (WHERE p.current_status = 'bermasalah')::text AS bermasalah,
        COUNT(*) FILTER (WHERE p.received_at >= CURRENT_DATE)::text AS today_count
      FROM simpak.packages p
      ${whereClause};
      `,
      scopeParams
    );

    const recentParams: unknown[] = [];
    const recentScope = buildPackageScopeClause(user, recentParams, 'p');
    const recentWhere = recentScope ? `WHERE ${recentScope}` : '';
    const recentRes = await query(
      `
      SELECT
        p.id,
        p.package_code,
        p.tracking_number,
        p.courier_name,
        p.package_type,
        p.current_status,
        p.storage_location,
        p.received_at,
        s.full_name AS student_name,
        s.nis AS student_nis,
        d.name AS dormitory_name,
        r.room_number
      FROM simpak.packages p
      JOIN simpak.students s ON s.id = p.student_id
      LEFT JOIN simpak.dormitories d ON d.id = p.dormitory_id
      LEFT JOIN simpak.rooms r ON r.id = p.room_id
      ${recentWhere}
      ORDER BY p.received_at DESC
      LIMIT 8;
      `,
      recentParams
    );

    let studentCount: number | null = null;
    let dormitoryCount: number | null = null;
    let pendingWaCount: number | null = null;

    if (user.roleCode === 'admin' || user.roleCode === 'petugas') {
      const metaRes = await query<{ students: string; dorms: string; pending_wa: string }>(`
        SELECT
          (SELECT COUNT(*) FROM simpak.students WHERE status = 'aktif')::text AS students,
          (SELECT COUNT(*) FROM simpak.dormitories WHERE is_active = TRUE)::text AS dorms,
          (SELECT COUNT(*) FROM simpak.whatsapp_notification_logs WHERE delivery_status = 'antri')::text AS pending_wa;
      `);
      studentCount = Number(metaRes.rows[0]?.students || '0');
      dormitoryCount = Number(metaRes.rows[0]?.dorms || '0');
      pendingWaCount = Number(metaRes.rows[0]?.pending_wa || '0');
    }

    const row = countsRes.rows[0];
    res.json({
      stats: {
        total: Number(row?.total || '0'),
        today: Number(row?.today_count || '0'),
        diterimaPos: Number(row?.diterima_pos || '0'),
        disortir: Number(row?.disortir || '0'),
        tibaAsrama: Number(row?.tiba_asrama || '0'),
        menungguAmbil: Number(row?.menunggu_ambil || '0'),
        diserahkan: Number(row?.diserahkan || '0'),
        bermasalah: Number(row?.bermasalah || '0'),
        studentCount,
        dormitoryCount,
        pendingWaCount,
      },
      recentPackages: recentRes.rows,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =============================================================================
// PAKET (PENERIMAAN, DETAIL, FOTO, RIWAYAT STATUS, SERAH TERIMA)
// =============================================================================
app.get('/api/packages', requireAuth, async (req: Request, res: Response) => {
  const user = req.authUser!;
  try {
    const params: unknown[] = [];
    const conditions: string[] = [];

    const scopeClause = buildPackageScopeClause(user, params, 'p');
    if (scopeClause) {
      conditions.push(scopeClause);
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(
        `(p.package_code ILIKE $${idx} OR COALESCE(p.tracking_number, '') ILIKE $${idx} OR p.courier_name ILIKE $${idx} OR s.full_name ILIKE $${idx} OR s.nis ILIKE $${idx})`
      );
    }

    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    if (status && status !== 'all') {
      params.push(status);
      conditions.push(`p.current_status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `
      SELECT
        p.id,
        p.package_code,
        p.tracking_number,
        p.courier_name,
        p.sender_name,
        p.sender_phone,
        p.package_type,
        p.package_description,
        p.weight_kg,
        p.storage_location,
        p.current_status,
        p.requires_inspection,
        p.received_at,
        p.delivered_at,
        p.notes,
        s.id AS student_id,
        s.nis AS student_nis,
        s.full_name AS student_name,
        su.name AS school_unit_name,
        d.id AS dormitory_id,
        d.name AS dormitory_name,
        r.room_number,
        u.full_name AS received_by_name,
        (SELECT COUNT(*)::int FROM simpak.package_photos pp WHERE pp.package_id = p.id) AS photo_count
      FROM simpak.packages p
      JOIN simpak.students s ON s.id = p.student_id
      LEFT JOIN simpak.school_units su ON su.id = p.school_unit_id
      LEFT JOIN simpak.dormitories d ON d.id = p.dormitory_id
      LEFT JOIN simpak.rooms r ON r.id = p.room_id
      LEFT JOIN simpak.users u ON u.id = p.received_by_user_id
      ${whereClause}
      ORDER BY p.received_at DESC
      LIMIT 150;
      `,
      params
    );

    res.json({ packages: result.rows });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/packages/:id', requireAuth, async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'ID paket tidak valid.' });
    return;
  }

  const user = req.authUser!;
  try {
    const params: unknown[] = [idParsed.data];
    const scopeClause = buildPackageScopeClause(user, params, 'p');
    const whereClause = scopeClause ? `AND ${scopeClause}` : '';

    const pkgRes = await query(
      `
      SELECT
        p.*,
        s.nis AS student_nis,
        s.full_name AS student_name,
        s.phone_number AS student_phone,
        su.name AS school_unit_name,
        d.name AS dormitory_name,
        r.room_number,
        u.full_name AS received_by_name
      FROM simpak.packages p
      JOIN simpak.students s ON s.id = p.student_id
      LEFT JOIN simpak.school_units su ON su.id = p.school_unit_id
      LEFT JOIN simpak.dormitories d ON d.id = p.dormitory_id
      LEFT JOIN simpak.rooms r ON r.id = p.room_id
      LEFT JOIN simpak.users u ON u.id = p.received_by_user_id
      WHERE p.id = $1 ${whereClause}
      LIMIT 1;
      `,
      params
    );

    if (!pkgRes.rows[0]) {
      res.status(404).json({ error: 'Paket tidak ditemukan atau berada di luar kewenangan Anda.' });
      return;
    }

    const [photosRes, historyRes, handoverRes, waRes] = await Promise.all([
      query(
        `
        SELECT pp.*, u.full_name AS uploaded_by_name
        FROM simpak.package_photos pp
        LEFT JOIN simpak.users u ON u.id = pp.uploaded_by_user_id
        WHERE pp.package_id = $1
        ORDER BY pp.created_at DESC;
        `,
        [idParsed.data]
      ),
      query(
        `
        SELECT h.*, u.full_name AS changed_by_name
        FROM simpak.package_status_history h
        LEFT JOIN simpak.users u ON u.id = h.changed_by_user_id
        WHERE h.package_id = $1
        ORDER BY h.created_at DESC;
        `,
        [idParsed.data]
      ),
      query(
        `
        SELECT ph.*, u.full_name AS handed_over_by_name
        FROM simpak.package_handovers ph
        LEFT JOIN simpak.users u ON u.id = ph.handed_over_by_user_id
        WHERE ph.package_id = $1
        LIMIT 1;
        `,
        [idParsed.data]
      ),
      query(
        `
        SELECT id, recipient_phone, event_type, message_body, delivery_status, sent_at, created_at
        FROM simpak.whatsapp_notification_logs
        WHERE package_id = $1
        ORDER BY created_at DESC;
        `,
        [idParsed.data]
      ),
    ]);

    res.json({
      package: pkgRes.rows[0],
      photos: photosRes.rows,
      history: historyRes.rows,
      handover: handoverRes.rows[0] || null,
      notifications: waRes.rows,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/packages', requireAuth, requireRoles('admin', 'petugas'), async (req: Request, res: Response) => {
  const parsed = createPackageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data paket tidak valid.' });
    return;
  }

  const user = req.authUser!;
  try {
    const created = await withTransaction(async (client) => {
      const studentRes = await client.query<{
        id: string;
        full_name: string;
        school_unit_id: string | null;
        dormitory_id: string | null;
        room_id: string | null;
      }>(
        `SELECT id, full_name, school_unit_id, dormitory_id, room_id FROM simpak.students WHERE id = $1 LIMIT 1;`,
        [parsed.data.studentId]
      );
      const student = studentRes.rows[0];
      if (!student) {
        const err = new Error('STUDENT_NOT_FOUND');
        (err as Error & { code?: string }).code = 'STUDENT_NOT_FOUND';
        throw err;
      }

      const packageCode = generatePackageCode();
      const insertPkg = await client.query(
        `
        INSERT INTO simpak.packages (
          package_code, tracking_number, courier_name, sender_name, sender_phone,
          student_id, school_unit_id, dormitory_id, room_id,
          package_type, package_description, weight_kg, storage_location,
          current_status, requires_inspection, received_by_user_id, notes
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'diterima_pos',$14,$15,$16)
        RETURNING *;
        `,
        [
          packageCode,
          parsed.data.trackingNumber || null,
          parsed.data.courierName,
          parsed.data.senderName || null,
          parsed.data.senderPhone || null,
          student.id,
          student.school_unit_id,
          student.dormitory_id,
          student.room_id,
          parsed.data.packageType,
          parsed.data.packageDescription || null,
          parsed.data.weightKg ?? null,
          parsed.data.storageLocation || null,
          Boolean(parsed.data.requiresInspection),
          user.id,
          parsed.data.notes || null,
        ]
      );
      const pkg = insertPkg.rows[0];

      await client.query(
        `
        INSERT INTO simpak.package_status_history (package_id, previous_status, new_status, changed_by_user_id, note)
        VALUES ($1, NULL, 'diterima_pos', $2, $3);
        `,
        [pkg.id, user.id, 'Paket dicatat pertama kali di pos penerimaan.']
      );

      if (parsed.data.initialPhotoUrl) {
        await client.query(
          `
          INSERT INTO simpak.package_photos (package_id, photo_stage, file_url, uploaded_by_user_id, caption)
          VALUES ($1, 'penerimaan', $2, $3, 'Foto penerimaan awal');
          `,
          [pkg.id, parsed.data.initialPhotoUrl, user.id]
        );
      }

      const primaryParentRes = await client.query<{ id: string; phone_whatsapp: string }>(
        `
        SELECT pr.id, pr.phone_whatsapp
        FROM simpak.parent_student_relationships psr
        JOIN simpak.parents pr ON pr.id = psr.parent_id
        WHERE psr.student_id = $1
        ORDER BY psr.is_primary_contact DESC, psr.created_at ASC
        LIMIT 1;
        `,
        [student.id]
      );
      const primaryParent = primaryParentRes.rows[0];
      if (primaryParent) {
        const msg = `SIMPAK: Paket ${packageCode} dari ${parsed.data.courierName} untuk ananda ${student.full_name} telah diterima di pos paket.`;
        await client.query(
          `
          INSERT INTO simpak.whatsapp_notification_logs (
            package_id, parent_id, student_id, recipient_phone, event_type, message_body, delivery_status, created_by_user_id
          )
          VALUES ($1, $2, $3, $4, 'paket_diterima', $5, 'antri', $6);
          `,
          [pkg.id, primaryParent.id, student.id, primaryParent.phone_whatsapp, msg, user.id]
        );
      }

      return { pkg, studentName: student.full_name };
    });

    await logActivity({
      userId: user.id,
      action: 'package_created',
      entityType: 'packages',
      entityId: created.pkg.id,
      description: `Mencatat paket masuk ${created.pkg.package_code} untuk ${created.studentName}.`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ package: created.pkg });
  } catch (err) {
    if ((err as { code?: string })?.code === 'STUDENT_NOT_FOUND') {
      res.status(404).json({ error: 'Santri penerima tidak ditemukan.' });
      return;
    }
    handleRouteError(res, err);
  }
});

app.patch('/api/packages/:id/status', requireAuth, requireRoles('admin', 'petugas', 'musyrif'), async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  const bodyParsed = updatePackageStatusSchema.safeParse(req.body);
  if (!idParsed.success || !bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.success ? 'ID paket tidak valid.' : bodyParsed.error.issues[0]?.message || 'Input tidak valid.' });
    return;
  }

  const user = req.authUser!;
  try {
    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query<{
        id: string;
        package_code: string;
        current_status: string;
        dormitory_id: string | null;
      }>(`SELECT id, package_code, current_status, dormitory_id FROM simpak.packages WHERE id = $1 LIMIT 1;`, [idParsed.data]);
      const existing = existingRes.rows[0];
      if (!existing) {
        const err = new Error('NOT_FOUND');
        (err as Error & { code?: string }).code = 'NOT_FOUND';
        throw err;
      }
      if (user.roleCode === 'musyrif' && existing.dormitory_id !== user.assignedDormitoryId) {
        const err = new Error('FORBIDDEN');
        (err as Error & { code?: string }).code = 'FORBIDDEN';
        throw err;
      }

      const updRes = await client.query(
        `
        UPDATE simpak.packages
        SET
          current_status = $2,
          storage_location = COALESCE($3, storage_location),
          delivered_at = CASE WHEN $2 = 'diserahkan' THEN NOW() ELSE delivered_at END
        WHERE id = $1
        RETURNING *;
        `,
        [idParsed.data, bodyParsed.data.newStatus, bodyParsed.data.storageLocation ?? null]
      );

      await client.query(
        `
        INSERT INTO simpak.package_status_history (package_id, previous_status, new_status, changed_by_user_id, note)
        VALUES ($1, $2, $3, $4, $5);
        `,
        [
          idParsed.data,
          existing.current_status,
          bodyParsed.data.newStatus,
          user.id,
          bodyParsed.data.note || null,
        ]
      );

      return { pkg: updRes.rows[0], prev: existing.current_status };
    });

    await logActivity({
      userId: user.id,
      action: 'package_status_updated',
      entityType: 'packages',
      entityId: idParsed.data,
      description: `Status paket ${updated.pkg.package_code} diubah dari ${updated.prev} menjadi ${updated.pkg.current_status}.`,
      ipAddress: getClientIp(req),
    });

    res.json({ package: updated.pkg });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Paket tidak ditemukan.' });
      return;
    }
    if (code === 'FORBIDDEN') {
      res.status(403).json({ error: 'Musyrif hanya dapat memperbarui paket di asrama tugasnya.' });
      return;
    }
    handleRouteError(res, err);
  }
});

app.post('/api/packages/:id/photos', requireAuth, requireRoles('admin', 'petugas', 'musyrif'), async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  const bodyParsed = addPackagePhotoSchema.safeParse(req.body);
  if (!idParsed.success || !bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.success ? 'ID paket tidak valid.' : bodyParsed.error.issues[0]?.message || 'URL foto tidak valid.' });
    return;
  }

  const user = req.authUser!;
  try {
    if (user.roleCode === 'musyrif') {
      const checkRes = await query<{ dormitory_id: string | null }>(
        `SELECT dormitory_id FROM simpak.packages WHERE id = $1 LIMIT 1;`,
        [idParsed.data]
      );
      if (!checkRes.rows[0] || checkRes.rows[0].dormitory_id !== user.assignedDormitoryId) {
        res.status(403).json({ error: 'Anda tidak memiliki akses ke paket di luar asrama tugas Anda.' });
        return;
      }
    }

    const insertRes = await query(
      `
      INSERT INTO simpak.package_photos (package_id, photo_stage, file_url, storage_key, mime_type, file_size_bytes, uploaded_by_user_id, caption)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *;
      `,
      [
        idParsed.data,
        bodyParsed.data.photoStage,
        bodyParsed.data.fileUrl,
        bodyParsed.data.storageKey || null,
        bodyParsed.data.mimeType || null,
        bodyParsed.data.fileSizeBytes ?? null,
        user.id,
        bodyParsed.data.caption || null,
      ]
    );

    await logActivity({
      userId: user.id,
      action: 'package_photo_added',
      entityType: 'package_photos',
      entityId: insertRes.rows[0].id,
      description: `Menambahkan referensi URL foto (${bodyParsed.data.photoStage}) untuk paket.`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ photo: insertRes.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/packages/:id/handover', requireAuth, requireRoles('admin', 'petugas', 'musyrif'), async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  const bodyParsed = createHandoverSchema.safeParse(req.body);
  if (!idParsed.success || !bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.success ? 'ID paket tidak valid.' : bodyParsed.error.issues[0]?.message || 'Data serah terima tidak valid.' });
    return;
  }

  const user = req.authUser!;
  try {
    const result = await withTransaction(async (client) => {
      const pkgRes = await client.query<{
        id: string;
        package_code: string;
        student_id: string;
        dormitory_id: string | null;
        current_status: string;
      }>(`SELECT id, package_code, student_id, dormitory_id, current_status FROM simpak.packages WHERE id = $1 LIMIT 1;`, [idParsed.data]);
      const pkg = pkgRes.rows[0];
      if (!pkg) {
        const err = new Error('NOT_FOUND');
        (err as Error & { code?: string }).code = 'NOT_FOUND';
        throw err;
      }
      if (user.roleCode === 'musyrif' && pkg.dormitory_id !== user.assignedDormitoryId) {
        const err = new Error('FORBIDDEN');
        (err as Error & { code?: string }).code = 'FORBIDDEN';
        throw err;
      }

      const handoverRes = await client.query(
        `
        INSERT INTO simpak.package_handovers (
          package_id, handed_over_by_user_id, recipient_name, recipient_relationship,
          verification_method, proof_photo_url, notes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *;
        `,
        [
          pkg.id,
          user.id,
          bodyParsed.data.recipientName,
          bodyParsed.data.recipientRelationship,
          bodyParsed.data.verificationMethod,
          bodyParsed.data.proofPhotoUrl || null,
          bodyParsed.data.notes || null,
        ]
      );

      await client.query(
        `UPDATE simpak.packages SET current_status = 'diserahkan', delivered_at = NOW() WHERE id = $1;`,
        [pkg.id]
      );

      await client.query(
        `
        INSERT INTO simpak.package_status_history (package_id, previous_status, new_status, changed_by_user_id, note)
        VALUES ($1, $2, 'diserahkan', $3, $4);
        `,
        [
          pkg.id,
          pkg.current_status,
          user.id,
          `Diserahkan kepada ${bodyParsed.data.recipientName} (${bodyParsed.data.recipientRelationship}).`,
        ]
      );

      return { handover: handoverRes.rows[0], packageCode: pkg.package_code };
    });

    await logActivity({
      userId: user.id,
      action: 'package_handover_recorded',
      entityType: 'package_handovers',
      entityId: result.handover.id,
      description: `Serah terima paket ${result.packageCode} kepada ${bodyParsed.data.recipientName}.`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ handover: result.handover });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Paket tidak ditemukan.' });
      return;
    }
    if (code === 'FORBIDDEN') {
      res.status(403).json({ error: 'Musyrif hanya dapat menyerahkan paket di asrama tugasnya.' });
      return;
    }
    handleRouteError(res, err);
  }
});

// =============================================================================
// MASTER DATA: UNIT, KELAS, ASRAMA, KAMAR
// =============================================================================
app.get('/api/master/overview', requireAuth, requireRoles('admin', 'petugas', 'musyrif'), async (_req: Request, res: Response) => {
  try {
    const [unitsRes, classesRes, dormsRes, roomsRes] = await Promise.all([
      query(`SELECT * FROM simpak.school_units ORDER BY name ASC;`),
      query(`
        SELECT c.*, su.name AS school_unit_name
        FROM simpak.classes c
        JOIN simpak.school_units su ON su.id = c.school_unit_id
        ORDER BY su.name ASC, c.name ASC;
      `),
      query(`SELECT * FROM simpak.dormitories ORDER BY name ASC;`),
      query(`
        SELECT r.*, d.name AS dormitory_name
        FROM simpak.rooms r
        JOIN simpak.dormitories d ON d.id = r.dormitory_id
        ORDER BY d.name ASC, r.room_number ASC;
      `),
    ]);

    res.json({
      schoolUnits: unitsRes.rows,
      classes: classesRes.rows,
      dormitories: dormsRes.rows,
      rooms: roomsRes.rows,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/master/units', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
  const parsed = createSchoolUnitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data unit tidak valid.' });
    return;
  }
  try {
    const result = await query(
      `INSERT INTO simpak.school_units (code, name, description) VALUES ($1, $2, $3) RETURNING *;`,
      [parsed.data.code.toUpperCase(), parsed.data.name, parsed.data.description || null]
    );
    await logActivity({
      userId: req.authUser!.id,
      action: 'school_unit_created',
      entityType: 'school_units',
      entityId: result.rows[0].id,
      description: `Menambahkan unit pendidikan ${result.rows[0].name}.`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ schoolUnit: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/master/classes', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
  const parsed = createClassSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data kelas tidak valid.' });
    return;
  }
  try {
    const result = await query(
      `INSERT INTO simpak.classes (school_unit_id, name, grade_level, academic_year) VALUES ($1, $2, $3, $4) RETURNING *;`,
      [parsed.data.schoolUnitId, parsed.data.name, parsed.data.gradeLevel || null, parsed.data.academicYear || null]
    );
    res.status(201).json({ class: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/master/dormitories', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
  const parsed = createDormitorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data asrama tidak valid.' });
    return;
  }
  try {
    const result = await query(
      `INSERT INTO simpak.dormitories (code, name, gender_zone, capacity) VALUES ($1, $2, $3, $4) RETURNING *;`,
      [parsed.data.code.toUpperCase(), parsed.data.name, parsed.data.genderZone, parsed.data.capacity ?? null]
    );
    await logActivity({
      userId: req.authUser!.id,
      action: 'dormitory_created',
      entityType: 'dormitories',
      entityId: result.rows[0].id,
      description: `Menambahkan asrama ${result.rows[0].name}.`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ dormitory: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/master/rooms', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
  const parsed = createRoomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data kamar tidak valid.' });
    return;
  }
  try {
    const result = await query(
      `INSERT INTO simpak.rooms (dormitory_id, room_number, floor_number, capacity) VALUES ($1, $2, $3, $4) RETURNING *;`,
      [parsed.data.dormitoryId, parsed.data.roomNumber, parsed.data.floorNumber ?? null, parsed.data.capacity ?? null]
    );
    res.status(201).json({ room: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =============================================================================
// SANTRI
// =============================================================================
app.get('/api/students', requireAuth, requireRoles('admin', 'petugas', 'musyrif'), async (req: Request, res: Response) => {
  const user = req.authUser!;
  try {
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (user.roleCode === 'musyrif') {
      if (!user.assignedDormitoryId) {
        res.json({ students: [] });
        return;
      }
      params.push(user.assignedDormitoryId);
      conditions.push(`s.dormitory_id = $${params.length}`);
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(s.full_name ILIKE $${idx} OR s.nis ILIKE $${idx})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `
      SELECT
        s.*,
        su.name AS school_unit_name,
        c.name AS class_name,
        d.name AS dormitory_name,
        r.room_number,
        (SELECT COUNT(*)::int FROM simpak.packages p WHERE p.student_id = s.id) AS package_count
      FROM simpak.students s
      LEFT JOIN simpak.school_units su ON su.id = s.school_unit_id
      LEFT JOIN simpak.classes c ON c.id = s.class_id
      LEFT JOIN simpak.dormitories d ON d.id = s.dormitory_id
      LEFT JOIN simpak.rooms r ON r.id = s.room_id
      ${whereClause}
      ORDER BY s.full_name ASC
      LIMIT 200;
      `,
      params
    );

    res.json({ students: result.rows });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/students', requireAuth, requireRoles('admin', 'petugas'), async (req: Request, res: Response) => {
  const parsed = createStudentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data santri tidak valid.' });
    return;
  }
  try {
    const result = await query(
      `
      INSERT INTO simpak.students (
        nis, full_name, gender, school_unit_id, class_id, dormitory_id, room_id, phone_number, user_id
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING *;
      `,
      [
        parsed.data.nis,
        parsed.data.fullName,
        parsed.data.gender,
        parsed.data.schoolUnitId ?? null,
        parsed.data.classId ?? null,
        parsed.data.dormitoryId ?? null,
        parsed.data.roomId ?? null,
        parsed.data.phoneNumber || null,
        parsed.data.userId ?? null,
      ]
    );
    await logActivity({
      userId: req.authUser!.id,
      action: 'student_created',
      entityType: 'students',
      entityId: result.rows[0].id,
      description: `Menambahkan data santri ${result.rows[0].full_name} (NIS: ${result.rows[0].nis}).`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ student: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =============================================================================
// ORANG TUA / WALI & RELASI SANTRI
// =============================================================================
app.get('/api/parents', requireAuth, requireRoles('admin', 'petugas'), async (_req: Request, res: Response) => {
  try {
    const [parentsRes, relsRes] = await Promise.all([
      query(`SELECT * FROM simpak.parents ORDER BY full_name ASC LIMIT 200;`),
      query(`
        SELECT psr.*, s.full_name AS student_name, s.nis AS student_nis
        FROM simpak.parent_student_relationships psr
        JOIN simpak.students s ON s.id = psr.student_id
        ORDER BY psr.created_at DESC;
      `),
    ]);

    const relMap = new Map<string, Array<Record<string, unknown>>>();
    for (const rel of relsRes.rows) {
      const list = relMap.get(rel.parent_id) || [];
      list.push(rel);
      relMap.set(rel.parent_id, list);
    }

    res.json({
      parents: parentsRes.rows.map((p) => ({
        ...p,
        students: relMap.get(p.id) || [],
      })),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/parents', requireAuth, requireRoles('admin', 'petugas'), async (req: Request, res: Response) => {
  const parsed = createParentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data orang tua tidak valid.' });
    return;
  }
  try {
    const result = await query(
      `INSERT INTO simpak.parents (full_name, phone_whatsapp, email, address, user_id) VALUES ($1,$2,$3,$4,$5) RETURNING *;`,
      [
        parsed.data.fullName,
        parsed.data.phoneWhatsapp,
        parsed.data.email || null,
        parsed.data.address || null,
        parsed.data.userId ?? null,
      ]
    );
    await logActivity({
      userId: req.authUser!.id,
      action: 'parent_created',
      entityType: 'parents',
      entityId: result.rows[0].id,
      description: `Menambahkan data orang tua/wali ${result.rows[0].full_name}.`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ parent: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/parents/:id/link-student', requireAuth, requireRoles('admin', 'petugas'), async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  const bodyParsed = linkParentStudentSchema.safeParse(req.body);
  if (!idParsed.success || !bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.success ? 'ID wali tidak valid.' : bodyParsed.error.issues[0]?.message || 'Input relasi tidak valid.' });
    return;
  }
  try {
    const result = await query(
      `
      INSERT INTO simpak.parent_student_relationships (parent_id, student_id, relationship_type, is_primary_contact)
      VALUES ($1, $2, $3, $4)
      RETURNING *;
      `,
      [idParsed.data, bodyParsed.data.studentId, bodyParsed.data.relationshipType, Boolean(bodyParsed.data.isPrimaryContact)]
    );
    res.status(201).json({ relationship: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =============================================================================
// PENGGUNA & PERAN (ADMIN ONLY)
// =============================================================================
app.get('/api/roles', requireAuth, requireRoles('admin', 'petugas'), async (_req: Request, res: Response) => {
  try {
    const result = await query(`SELECT id, code, name, description FROM simpak.roles ORDER BY name ASC;`);
    res.json({ roles: result.rows });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/users', requireAuth, requireRoles('admin'), async (_req: Request, res: Response) => {
  try {
    const result = await query(`
      SELECT
        u.id,
        u.full_name,
        u.email,
        u.username,
        u.phone_number,
        u.is_active,
        u.last_login_at,
        u.created_at,
        u.assigned_dormitory_id,
        r.code AS role_code,
        r.name AS role_name,
        d.name AS assigned_dormitory_name
      FROM simpak.users u
      JOIN simpak.roles r ON r.id = u.role_id
      LEFT JOIN simpak.dormitories d ON d.id = u.assigned_dormitory_id
      ORDER BY u.created_at DESC;
    `);
    res.json({ users: result.rows });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/users', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data pengguna tidak valid.' });
    return;
  }
  try {
    const roleRes = await query<{ id: string }>(`SELECT id FROM simpak.roles WHERE code = $1 LIMIT 1;`, [parsed.data.roleCode]);
    if (!roleRes.rows[0]) {
      res.status(400).json({ error: 'Peran tidak ditemukan.' });
      return;
    }
    const passwordHash = await hashPassword(parsed.data.password);
    const result = await query(
      `
      INSERT INTO simpak.users (role_id, assigned_dormitory_id, full_name, email, username, phone_number, password_hash)
      VALUES ($1, $2, $3, LOWER($4), $5, $6, $7)
      RETURNING id, full_name, email, username, phone_number, is_active, assigned_dormitory_id, created_at;
      `,
      [
        roleRes.rows[0].id,
        parsed.data.assignedDormitoryId ?? null,
        parsed.data.fullName,
        parsed.data.email,
        parsed.data.username || null,
        parsed.data.phoneNumber || null,
        passwordHash,
      ]
    );
    await logActivity({
      userId: req.authUser!.id,
      action: 'user_created',
      entityType: 'users',
      entityId: result.rows[0].id,
      description: `Membuat akun pengguna ${result.rows[0].email} dengan peran ${parsed.data.roleCode}.`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ user: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/users/:id', requireAuth, requireRoles('admin'), async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  const bodyParsed = updateUserSchema.safeParse(req.body);
  if (!idParsed.success || !bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.success ? 'ID pengguna tidak valid.' : bodyParsed.error.issues[0]?.message || 'Input tidak valid.' });
    return;
  }

  try {
    let roleId: string | null = null;
    if (bodyParsed.data.roleCode) {
      const r = await query<{ id: string }>(`SELECT id FROM simpak.roles WHERE code = $1 LIMIT 1;`, [bodyParsed.data.roleCode]);
      roleId = r.rows[0]?.id ?? null;
    }
    const newHash = bodyParsed.data.newPassword ? await hashPassword(bodyParsed.data.newPassword) : null;

    const result = await query(
      `
      UPDATE simpak.users
      SET
        full_name = COALESCE($2, full_name),
        phone_number = COALESCE($3, phone_number),
        is_active = COALESCE($4, is_active),
        role_id = COALESCE($5, role_id),
        assigned_dormitory_id = CASE WHEN $6::boolean THEN $7::uuid ELSE assigned_dormitory_id END,
        password_hash = COALESCE($8, password_hash),
        token_version = CASE WHEN ($4 IS FALSE OR $8 IS NOT NULL) THEN token_version + 1 ELSE token_version END
      WHERE id = $1
      RETURNING id, full_name, email, username, phone_number, is_active, assigned_dormitory_id;
      `,
      [
        idParsed.data,
        bodyParsed.data.fullName ?? null,
        bodyParsed.data.phoneNumber ?? null,
        bodyParsed.data.isActive ?? null,
        roleId,
        bodyParsed.data.assignedDormitoryId !== undefined,
        bodyParsed.data.assignedDormitoryId ?? null,
        newHash,
      ]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    await logActivity({
      userId: req.authUser!.id,
      action: 'user_updated',
      entityType: 'users',
      entityId: idParsed.data,
      description: `Memperbarui akun pengguna ${result.rows[0].email}.`,
      ipAddress: getClientIp(req),
    });
    res.json({ user: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =============================================================================
// NOTIFIKASI WHATSAPP & LOG AKTIVITAS
// =============================================================================
app.get('/api/notifications/whatsapp', requireAuth, requireRoles('admin', 'petugas'), async (_req: Request, res: Response) => {
  try {
    const result = await query(`
      SELECT
        w.*,
        p.package_code,
        s.full_name AS student_name,
        pr.full_name AS parent_name
      FROM simpak.whatsapp_notification_logs w
      LEFT JOIN simpak.packages p ON p.id = w.package_id
      LEFT JOIN simpak.students s ON s.id = w.student_id
      LEFT JOIN simpak.parents pr ON pr.id = w.parent_id
      ORDER BY w.created_at DESC
      LIMIT 150;
    `);
    res.json({ logs: result.rows });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/notifications/whatsapp', requireAuth, requireRoles('admin', 'petugas'), async (req: Request, res: Response) => {
  const parsed = createWhatsappLogSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input notifikasi tidak valid.' });
    return;
  }
  try {
    const result = await query(
      `
      INSERT INTO simpak.whatsapp_notification_logs (
        package_id, parent_id, student_id, recipient_phone, event_type, message_body, delivery_status, created_by_user_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, 'antri', $7)
      RETURNING *;
      `,
      [
        parsed.data.packageId ?? null,
        parsed.data.parentId ?? null,
        parsed.data.studentId ?? null,
        parsed.data.recipientPhone,
        parsed.data.eventType,
        parsed.data.messageBody,
        req.authUser!.id,
      ]
    );
    await logActivity({
      userId: req.authUser!.id,
      action: 'whatsapp_queued',
      entityType: 'whatsapp_notification_logs',
      entityId: result.rows[0].id,
      description: `Menjadwalkan log notifikasi WhatsApp ke ${parsed.data.recipientPhone}.`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ log: result.rows[0] });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/activity-logs', requireAuth, requireRoles('admin'), async (_req: Request, res: Response) => {
  try {
    const result = await query(`
      SELECT
        a.*,
        u.full_name AS user_name,
        u.email AS user_email
      FROM simpak.activity_logs a
      LEFT JOIN simpak.users u ON u.id = a.user_id
      ORDER BY a.created_at DESC
      LIMIT 200;
    `);
    res.json({ logs: result.rows });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, '../dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIMPAK server berjalan pada port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal memulai server SIMPAK:', err instanceof Error ? err.message : err);
  process.exit(1);
});
