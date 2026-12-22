-- =============================================================================
-- SIMPAK (Sistem Informasi Manajemen Paket) — PostgreSQL Schema untuk Neon
-- =============================================================================
-- File ini bersifat idempoten (aman dijalankan ulang di Neon Console SQL Editor).
-- Mencakup tepat 15 tabel relasional sesuai spesifikasi:
--   1.  roles
--   2.  school_units
--   3.  classes
--   4.  dormitories
--   5.  rooms
--   6.  users
--   7.  students
--   8.  parents
--   9.  parent_student_relationships
--   10. packages
--   11. package_photos
--   12. package_status_history
--   13. package_handovers
--   14. whatsapp_notification_logs
--   15. activity_logs
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Fungsi trigger untuk memperbarui kolom updated_at secara otomatis
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. roles — Master peran pengguna untuk RBAC
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE CHECK (code IN ('admin', 'petugas', 'musyrif', 'santri', 'orang_tua')),
  name VARCHAR(80) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. school_units — Unit pendidikan (contoh: SMP, SMA, MA, Tahfidz)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS school_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. classes — Kelas akademik yang terhubung ke school_units
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_unit_id UUID NOT NULL REFERENCES school_units(id) ON DELETE RESTRICT,
  name VARCHAR(80) NOT NULL,
  grade_level VARCHAR(20),
  academic_year VARCHAR(20),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_unit_id, name, academic_year)
);

-- -----------------------------------------------------------------------------
-- 4. dormitories — Gedung asrama santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dormitories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  gender_zone VARCHAR(20) NOT NULL DEFAULT 'putra' CHECK (gender_zone IN ('putra', 'putri', 'campuran')),
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 5. rooms — Kamar di dalam asrama
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dormitory_id UUID NOT NULL REFERENCES dormitories(id) ON DELETE RESTRICT,
  room_number VARCHAR(30) NOT NULL,
  floor_number INTEGER CHECK (floor_number IS NULL OR floor_number >= 0),
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dormitory_id, room_number)
);

-- -----------------------------------------------------------------------------
-- 6. users — Akun autentikasi backend (tanpa Firebase Auth)
-- Password disimpan dalam format hash scrypt: "<salt>:<hash>"
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  assigned_dormitory_id UUID REFERENCES dormitories(id) ON DELETE SET NULL,
  full_name VARCHAR(140) NOT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  username VARCHAR(80) UNIQUE,
  phone_number VARCHAR(30),
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 7. students — Data santri penerima paket
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  nis VARCHAR(50) NOT NULL UNIQUE,
  full_name VARCHAR(140) NOT NULL,
  gender VARCHAR(15) NOT NULL DEFAULT 'putra' CHECK (gender IN ('putra', 'putri')),
  school_unit_id UUID REFERENCES school_units(id) ON DELETE SET NULL,
  class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  dormitory_id UUID REFERENCES dormitories(id) ON DELETE SET NULL,
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  phone_number VARCHAR(30),
  status VARCHAR(25) NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'lulus', 'nonaktif', 'cuti')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 8. parents — Data orang tua / wali santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS parents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  full_name VARCHAR(140) NOT NULL,
  phone_whatsapp VARCHAR(30) NOT NULL,
  email VARCHAR(180),
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 9. parent_student_relationships — Relasi many-to-many wali & santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS parent_student_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  relationship_type VARCHAR(40) NOT NULL CHECK (relationship_type IN ('ayah', 'ibu', 'wali', 'keluarga')),
  is_primary_contact BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (parent_id, student_id)
);

-- -----------------------------------------------------------------------------
-- 10. packages — Data utama paket masuk untuk santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_code VARCHAR(40) NOT NULL UNIQUE,
  tracking_number VARCHAR(100),
  courier_name VARCHAR(100) NOT NULL,
  sender_name VARCHAR(140),
  sender_phone VARCHAR(30),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  school_unit_id UUID REFERENCES school_units(id) ON DELETE SET NULL,
  dormitory_id UUID REFERENCES dormitories(id) ON DELETE SET NULL,
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  package_type VARCHAR(50) NOT NULL DEFAULT 'paket' CHECK (package_type IN ('paket', 'dokumen', 'makanan', 'pakaian', 'obat', 'lainnya')),
  package_description TEXT,
  weight_kg NUMERIC(8, 2) CHECK (weight_kg IS NULL OR weight_kg >= 0),
  storage_location VARCHAR(80),
  current_status VARCHAR(30) NOT NULL DEFAULT 'diterima_pos' CHECK (
    current_status IN ('diterima_pos', 'disortir', 'tiba_asrama', 'menunggu_ambil', 'diserahkan', 'bermasalah', 'dikembalikan')
  ),
  requires_inspection BOOLEAN NOT NULL DEFAULT FALSE,
  received_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 11. package_photos — Referensi URL foto paket di Object Storage (bukan Base64)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS package_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  photo_stage VARCHAR(30) NOT NULL DEFAULT 'penerimaan' CHECK (photo_stage IN ('penerimaan', 'kondisi', 'asrama', 'serah_terima')),
  file_url TEXT NOT NULL CHECK (file_url ~ '^https?://'),
  storage_key TEXT,
  mime_type VARCHAR(80),
  file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  caption TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 12. package_status_history — Jejak audit perubahan status paket
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS package_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  previous_status VARCHAR(30),
  new_status VARCHAR(30) NOT NULL CHECK (
    new_status IN ('diterima_pos', 'disortir', 'tiba_asrama', 'menunggu_ambil', 'diserahkan', 'bermasalah', 'dikembalikan')
  ),
  changed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 13. package_handovers — Bukti serah terima paket kepada santri/perwakilan
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS package_handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL UNIQUE REFERENCES packages(id) ON DELETE CASCADE,
  handed_over_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  recipient_name VARCHAR(140) NOT NULL,
  recipient_relationship VARCHAR(50) NOT NULL DEFAULT 'santri' CHECK (recipient_relationship IN ('santri', 'musyrif', 'wali', 'perwakilan')),
  verification_method VARCHAR(40) NOT NULL DEFAULT 'verifikasi_petugas' CHECK (verification_method IN ('verifikasi_petugas', 'kartu_santri', 'tanda_tangan', 'kode_pin')),
  proof_photo_url TEXT CHECK (proof_photo_url IS NULL OR proof_photo_url ~ '^https?://'),
  notes TEXT,
  handed_over_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 14. whatsapp_notification_logs — Riwayat notifikasi WhatsApp ke wali/santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS whatsapp_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID REFERENCES packages(id) ON DELETE SET NULL,
  parent_id UUID REFERENCES parents(id) ON DELETE SET NULL,
  student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  recipient_phone VARCHAR(30) NOT NULL,
  event_type VARCHAR(40) NOT NULL CHECK (event_type IN ('paket_diterima', 'tiba_asrama', 'pengingat_ambil', 'paket_diserahkan', 'manual')),
  message_body TEXT NOT NULL,
  delivery_status VARCHAR(25) NOT NULL DEFAULT 'antri' CHECK (delivery_status IN ('antri', 'terkirim', 'gagal', 'dilewati')),
  provider_message_id VARCHAR(120),
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 15. activity_logs — Log aktivitas keamanan & operasional sistem
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60),
  entity_id UUID,
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- INDEX UNTUK PENCARIAN & PERFORMA QUERY
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_classes_school_unit ON classes(school_unit_id);
CREATE INDEX IF NOT EXISTS idx_rooms_dormitory ON rooms(dormitory_id);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_dormitory ON users(assigned_dormitory_id);
CREATE INDEX IF NOT EXISTS idx_students_name ON students(full_name);
CREATE INDEX IF NOT EXISTS idx_students_school_unit ON students(school_unit_id);
CREATE INDEX IF NOT EXISTS idx_students_dorm_room ON students(dormitory_id, room_id);
CREATE INDEX IF NOT EXISTS idx_parents_phone ON parents(phone_whatsapp);
CREATE INDEX IF NOT EXISTS idx_psr_student ON parent_student_relationships(student_id);
CREATE INDEX IF NOT EXISTS idx_psr_parent ON parent_student_relationships(parent_id);
CREATE INDEX IF NOT EXISTS idx_packages_tracking ON packages(tracking_number);
CREATE INDEX IF NOT EXISTS idx_packages_student ON packages(student_id);
CREATE INDEX IF NOT EXISTS idx_packages_status ON packages(current_status);
CREATE INDEX IF NOT EXISTS idx_packages_dorm ON packages(dormitory_id);
CREATE INDEX IF NOT EXISTS idx_packages_received_at ON packages(received_at DESC);
CREATE INDEX IF NOT EXISTS idx_package_photos_pkg ON package_photos(package_id);
CREATE INDEX IF NOT EXISTS idx_pkg_status_hist_pkg ON package_status_history(package_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_handovers_handed_at ON package_handovers(handed_over_at DESC);
CREATE INDEX IF NOT EXISTS idx_wa_logs_pkg ON whatsapp_notification_logs(package_id);
CREATE INDEX IF NOT EXISTS idx_wa_logs_status ON whatsapp_notification_logs(delivery_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user ON activity_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity ON activity_logs(entity_type, entity_id);

-- =============================================================================
-- TRIGGER AUTO-UPDATE updated_at
-- =============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'roles',
    'school_units',
    'classes',
    'dormitories',
    'rooms',
    'users',
    'students',
    'parents',
    'packages'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- =============================================================================
-- REFERENSI PERAN STANDAR (Bukan data dummy pengguna/transaksi)
-- =============================================================================
INSERT INTO roles (code, name, description)
VALUES
  ('admin', 'Administrator', 'Akses penuh ke seluruh data master, pengguna, laporan, dan log aktivitas.'),
  ('petugas', 'Petugas Pos Paket', 'Mencatat paket masuk, memperbarui status, mengelola foto, dan serah terima.'),
  ('musyrif', 'Musyrif Asrama', 'Memantau dan menyerahkan paket santri di asrama yang ditugaskan.'),
  ('santri', 'Santri', 'Melihat riwayat paket miliknya sendiri.'),
  ('orang_tua', 'Orang Tua / Wali', 'Memantau paket untuk santri yang terhubung dengan akunnya.')
ON CONFLICT (code) DO NOTHING;
