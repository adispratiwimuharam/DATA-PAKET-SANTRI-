import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;

export const SIMPAK_SCHEMA = 'simpak';

export const EXPECTED_TABLES = [
  'roles',
  'school_units',
  'classes',
  'dormitories',
  'rooms',
  'users',
  'students',
  'parents',
  'parent_student_relationships',
  'packages',
  'package_photos',
  'package_status_history',
  'package_handovers',
  'whatsapp_notification_logs',
  'activity_logs',
] as const;

let pool: pg.Pool | null = null;
let cachedConnectionString = '';

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith('postgres://') || url.startsWith('postgresql://')));
}

export function isObjectStorageConfigured(): boolean {
  return Boolean(
    process.env.STORAGE_PUBLIC_BASE_URL?.trim() &&
      process.env.STORAGE_BUCKET?.trim() &&
      process.env.STORAGE_ENDPOINT?.trim() &&
      process.env.STORAGE_ACCESS_KEY_ID?.trim() &&
      process.env.STORAGE_SECRET_ACCESS_KEY?.trim()
  );
}

export function getPool(): pg.Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString || (!connectionString.startsWith('postgres://') && !connectionString.startsWith('postgresql://'))) {
    const err = new Error('DATABASE_URL belum dikonfigurasi.');
    (err as Error & { code?: string }).code = 'DB_NOT_CONFIGURED';
    throw err;
  }

  if (!pool || cachedConnectionString !== connectionString) {
    if (pool) {
      pool.end().catch(() => {});
    }
    pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    pool.on('error', () => {
      // Cegah crash tak tertangani pada koneksi idle pooler Neon
    });
    cachedConnectionString = connectionString;
  }

  return pool;
}

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<pg.QueryResult<T>> {
  const activePool = getPool();
  return activePool.query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const activePool = getPool();
  const client = await activePool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export interface NeonHealthResult {
  configured: boolean;
  connected: boolean;
  schemaName: string;
  schemaReady: boolean;
  tablesFound: number;
  tablesExpected: number;
  missingTables: string[];
  hasAdmin: boolean;
  storageConfigured: boolean;
  usingPooledHint: boolean;
  directConfigured: boolean;
  checkedAt: string;
  message: string;
}

export async function checkNeonHealth(): Promise<NeonHealthResult> {
  const configured = isDatabaseConfigured();
  const directConfigured = Boolean(process.env.DATABASE_URL_DIRECT?.trim());
  const rawUrl = process.env.DATABASE_URL?.trim() || '';
  const usingPooledHint = rawUrl.includes('-pooler');
  const storageConfigured = isObjectStorageConfigured();
  const checkedAt = new Date().toISOString();

  if (!configured) {
    return {
      configured: false,
      connected: false,
      schemaName: SIMPAK_SCHEMA,
      schemaReady: false,
      tablesFound: 0,
      tablesExpected: EXPECTED_TABLES.length,
      missingTables: [...EXPECTED_TABLES],
      hasAdmin: false,
      storageConfigured,
      usingPooledHint: false,
      directConfigured,
      checkedAt,
      message: 'Variabel lingkungan DATABASE_URL belum diatur. Tambahkan connection string Neon PostgreSQL secara aman melalui panel Secrets / Environment Variables.',
    };
  }

  try {
    const res = await query<{ table_name: string }>(
      `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = $1;
      `,
      [SIMPAK_SCHEMA]
    );
    const foundSet = new Set(res.rows.map((r) => r.table_name));
    const missingTables = EXPECTED_TABLES.filter((t) => !foundSet.has(t));
    const schemaReady = missingTables.length === 0;

    let hasAdmin = false;
    if (schemaReady) {
      const adminRes = await query<{ count: string }>(`
        SELECT COUNT(*)::text AS count
        FROM simpak.users u
        JOIN simpak.roles r ON r.id = u.role_id
        WHERE r.code = 'admin' AND u.is_active = TRUE;
      `);
      hasAdmin = Number(adminRes.rows[0]?.count || '0') > 0;
    }

    return {
      configured: true,
      connected: true,
      schemaName: SIMPAK_SCHEMA,
      schemaReady,
      tablesFound: EXPECTED_TABLES.length - missingTables.length,
      tablesExpected: EXPECTED_TABLES.length,
      missingTables,
      hasAdmin,
      storageConfigured,
      usingPooledHint,
      directConfigured,
      checkedAt,
      message: schemaReady
        ? hasAdmin
          ? 'Terhubung ke Neon PostgreSQL (schema simpak) dan seluruh 15 tabel siap digunakan.'
          : 'Terhubung ke Neon PostgreSQL (schema simpak) dan seluruh 15 tabel siap. Buat akun Administrator pertama untuk mulai menggunakan SIMPAK.'
        : `Terhubung ke Neon PostgreSQL, tetapi ${missingTables.length} tabel SIMPAK belum dibuat di schema "${SIMPAK_SCHEMA}". Klik "Jalankan Migrasi Sekarang" untuk membuat seluruh tabel dengan aman tanpa mengganggu schema public.`,
    };
  } catch {
    return {
      configured: true,
      connected: false,
      schemaName: SIMPAK_SCHEMA,
      schemaReady: false,
      tablesFound: 0,
      tablesExpected: EXPECTED_TABLES.length,
      missingTables: [...EXPECTED_TABLES],
      hasAdmin: false,
      storageConfigured,
      usingPooledHint,
      directConfigured,
      checkedAt,
      message: 'Gagal terhubung ke Neon PostgreSQL. Periksa kembali nilai DATABASE_URL, status project di Neon Console, dan pengaturan SSL.',
    };
  }
}

export async function runSimpakMigration(): Promise<NeonHealthResult> {
  const migrationUrl = (process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL || '').trim();
  if (!migrationUrl) {
    const err = new Error('DATABASE_URL belum dikonfigurasi.');
    (err as Error & { code?: string }).code = 'DB_NOT_CONFIGURED';
    throw err;
  }

  const candidates = [
    path.resolve(process.cwd(), 'db/schema.sql'),
    path.resolve(process.cwd(), '../db/schema.sql'),
  ];
  const schemaPath = candidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error('File db/schema.sql tidak ditemukan pada bundle server.');
  }
  const sql = fs.readFileSync(schemaPath, 'utf8');

  const client = new pg.Client({
    connectionString: migrationUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  try {
    await client.connect();
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end().catch(() => {});
  }

  return checkNeonHealth();
}

export function sanitizeDbError(error: unknown): { status: number; message: string } {
  const err = error as { code?: string; message?: string };
  if (err?.code === 'DB_NOT_CONFIGURED') {
    return {
      status: 503,
      message: 'DATABASE_URL belum dikonfigurasi. Hubungkan database Neon PostgreSQL terlebih dahulu.',
    };
  }
  if (err?.code === '23505') {
    return { status: 409, message: 'Data sudah terdaftar (terjadi duplikasi nilai unik).' };
  }
  if (err?.code === '23503') {
    return { status: 400, message: 'Referensi data terkait tidak valid atau masih digunakan oleh data lain.' };
  }
  if (err?.code === '23514') {
    return { status: 400, message: 'Format atau nilai data tidak memenuhi aturan validasi database.' };
  }
  if (err?.code === '22P02') {
    return { status: 400, message: 'Format ID atau tipe data tidak valid.' };
  }
  if (err?.code === '42P01') {
    return {
      status: 503,
      message: 'Tabel database belum tersedia di schema simpak. Jalankan migrasi db/schema.sql terlebih dahulu.',
    };
  }
  return {
    status: 500,
    message: 'Terjadi kesalahan saat memproses permintaan database. Pastikan koneksi Neon aktif.',
  };
}
