import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigration() {
  // Gunakan koneksi direct untuk migrasi DDL apabila tersedia, fallback ke pooled DATABASE_URL
  const connectionString = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;

  if (!connectionString || !connectionString.trim()) {
    console.error(
      'ERROR: DATABASE_URL belum dikonfigurasi. Tambahkan DATABASE_URL (atau DATABASE_URL_DIRECT) di environment variables terlebih dahulu.'
    );
    process.exit(1);
  }

  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  try {
    await client.connect();
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');

    const check = await client.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name;
    `);

    console.log(`Migrasi Neon selesai. Total tabel pada schema public: ${check.rowCount}`);
    for (const row of check.rows) {
      console.log(` - ${row.table_name}`);
    }
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Abaikan jika transaksi belum dimulai
    }
    const message = error instanceof Error ? error.message : 'Unknown database error';
    console.error('Migrasi gagal:', message);
    process.exit(1);
  } finally {
    await client.end().catch(() => {});
  }
}

runMigration();
