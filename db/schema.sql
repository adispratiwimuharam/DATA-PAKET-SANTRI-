-- =============================================================================
-- SIMPAK (Sistem Informasi Manajemen Paket) — PostgreSQL Schema untuk Neon
-- =============================================================================
-- Seluruh 15 tabel SIMPAK dibuat di dalam schema khusus `simpak` agar AMAN
-- dan TIDAK bertabrakan dengan tabel aplikasi lain di schema `public`
-- (seperti tabel Tahfidz atau Laundry pada project Neon yang sama).
--
-- File ini bersifat idempoten (aman dijalankan ulang di Neon Console SQL Editor).
-- Untuk melihat tabel di Neon Console: buka menu Tables -> pilih schema `simpak`.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS simpak;

-- Fungsi trigger untuk memperbarui kolom updated_at secara otomatis
CREATE OR REPLACE FUNCTION simpak.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. simpak.roles — Master peran pengguna untuk RBAC
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE CHECK (code IN ('admin', 'petugas', 'musyrif', 'santri', 'orang_tua')),
  name VARCHAR(80) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. simpak.school_units — Unit pendidikan (contoh: SMP, SMA, MA, Tahfidz)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.school_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. simpak.classes — Kelas akademik yang terhubung ke school_units
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_unit_id UUID NOT NULL REFERENCES simpak.school_units(id) ON DELETE RESTRICT,
  name VARCHAR(80) NOT NULL,
  grade_level VARCHAR(20),
  academic_year VARCHAR(20),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_unit_id, name, academic_year)
);

-- -----------------------------------------------------------------------------
-- 4. simpak.dormitories — Gedung asrama santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.dormitories (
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
-- 5. simpak.rooms — Kamar di dalam asrama
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dormitory_id UUID NOT NULL REFERENCES simpak.dormitories(id) ON DELETE RESTRICT,
  room_number VARCHAR(30) NOT NULL,
  floor_number INTEGER CHECK (floor_number IS NULL OR floor_number >= 0),
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dormitory_id, room_number)
);

-- -----------------------------------------------------------------------------
-- 6. simpak.users — Akun autentikasi backend (tanpa Firebase Auth)
-- Password disimpan dalam format hash scrypt: "<salt>:<hash>"
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES simpak.roles(id) ON DELETE RESTRICT,
  assigned_dormitory_id UUID REFERENCES simpak.dormitories(id) ON DELETE SET NULL,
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
-- 7. simpak.students — Data santri penerima paket
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES simpak.users(id) ON DELETE SET NULL,
  nis VARCHAR(50) NOT NULL UNIQUE,
  full_name VARCHAR(140) NOT NULL,
  gender VARCHAR(15) NOT NULL DEFAULT 'putra' CHECK (gender IN ('putra', 'putri')),
  school_unit_id UUID REFERENCES simpak.school_units(id) ON DELETE SET NULL,
  class_id UUID REFERENCES simpak.classes(id) ON DELETE SET NULL,
  dormitory_id UUID REFERENCES simpak.dormitories(id) ON DELETE SET NULL,
  room_id UUID REFERENCES simpak.rooms(id) ON DELETE SET NULL,
  phone_number VARCHAR(30),
  status VARCHAR(25) NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'lulus', 'nonaktif', 'cuti')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 8. simpak.parents — Data orang tua / wali santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.parents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES simpak.users(id) ON DELETE SET NULL,
  full_name VARCHAR(140) NOT NULL,
  phone_whatsapp VARCHAR(30) NOT NULL,
  email VARCHAR(180),
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 9. simpak.parent_student_relationships — Relasi many-to-many wali & santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.parent_student_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID NOT NULL REFERENCES simpak.parents(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES simpak.students(id) ON DELETE CASCADE,
  relationship_type VARCHAR(40) NOT NULL CHECK (relationship_type IN ('ayah', 'ibu', 'wali', 'keluarga')),
  is_primary_contact BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (parent_id, student_id)
);

-- -----------------------------------------------------------------------------
-- 10. simpak.packages — Data utama paket masuk untuk santri
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_code VARCHAR(40) NOT NULL UNIQUE,
  tracking_number VARCHAR(100),
  courier_name VARCHAR(100) NOT NULL,
  sender_name VARCHAR(140),
  sender_phone VARCHAR(30),
  student_id UUID NOT NULL REFERENCES simpak.students(id) ON DELETE RESTRICT,
  school_unit_id UUID REFERENCES simpak.school_units(id) ON DELETE SET NULL,
  dormitory_id UUID REFERENCES simpak.dormitories(id) ON DELETE SET NULL,
  room_id UUID REFERENCES simpak.rooms(id) ON DELETE SET NULL,
  package_type VARCHAR(50) NOT NULL DEFAULT 'paket' CHECK (package_type IN ('paket', 'dokumen', 'makanan', 'pakaian', 'obat', 'lainnya')),
  package_description TEXT,
  weight_kg NUMERIC(8, 2) CHECK (weight_kg IS NULL OR weight_kg >= 0),
  storage_location VARCHAR(80),
  current_status VARCHAR(30) NOT NULL DEFAULT 'diterima_pos' CHECK (
    current_status IN ('diterima_pos', 'disortir', 'tiba_asrama', 'menunggu_ambil', 'diserahkan', 'bermasalah', 'dikembalikan')
  ),
  requires_inspection BOOLEAN NOT NULL DEFAULT FALSE,
  received_by_user_id UUID REFERENCES simpak.users(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 11. simpak.package_photos — Referensi URL foto di Object Storage (bukan Base64)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.package_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES simpak.packages(id) ON DELETE CASCADE,
  photo_stage VARCHAR(30) NOT NULL DEFAULT 'penerimaan' CHECK (photo_stage IN ('penerimaan', 'kondisi', 'asrama', 'serah_terima')),
  file_url TEXT NOT NULL CHECK (file_url ~ '^https?://'),
  storage_key TEXT,
  mime_type VARCHAR(80),
  file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  uploaded_by_user_id UUID REFERENCES simpak.users(id) ON DELETE SET NULL,
  caption TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 12. simpak.package_status_history — Jejak audit perubahan status paket
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.package_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES simpak.packages(id) ON DELETE CASCADE,
  previous_status VARCHAR(30),
  new_status VARCHAR(30) NOT NULL CHECK (
    new_status IN ('diterima_pos', 'disortir', 'tiba_asrama', 'menunggu_ambil', 'diserahkan', 'bermasalah', 'dikembalikan')
  ),
  changed_by_user_id UUID REFERENCES simpak.users(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 13. simpak.package_handovers — Bukti serah terima paket kepada santri/perwakilan
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.package_handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL UNIQUE REFERENCES simpak.packages(id) ON DELETE CASCADE,
  handed_over_by_user_id UUID NOT NULL REFERENCES simpak.users(id) ON DELETE RESTRICT,
  recipient_name VARCHAR(140) NOT NULL,
  recipient_relationship VARCHAR(50) NOT NULL DEFAULT 'santri' CHECK (recipient_relationship IN ('santri', 'musyrif', 'wali', 'perwakilan')),
  verification_method VARCHAR(40) NOT NULL DEFAULT 'verifikasi_petugas' CHECK (verification_method IN ('verifikasi_petugas', 'kartu_santri', 'tanda_tangan', 'kode_pin')),
  proof_photo_url TEXT CHECK (proof_photo_url IS NULL OR proof_photo_url ~ '^https?://'),
  notes TEXT,
  handed_over_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 14. simpak.whatsapp_notification_logs — Riwayat notifikasi WhatsApp
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.whatsapp_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID REFERENCES simpak.packages(id) ON DELETE SET NULL,
  parent_id UUID REFERENCES simpak.parents(id) ON DELETE SET NULL,
  student_id UUID REFERENCES simpak.students(id) ON DELETE SET NULL,
  recipient_phone VARCHAR(30) NOT NULL,
  event_type VARCHAR(40) NOT NULL CHECK (event_type IN ('paket_diterima', 'tiba_asrama', 'pengingat_ambil', 'paket_diserahkan', 'manual')),
  message_body TEXT NOT NULL,
  delivery_status VARCHAR(25) NOT NULL DEFAULT 'antri' CHECK (delivery_status IN ('antri', 'terkirim', 'gagal', 'dilewati')),
  provider_message_id VARCHAR(120),
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_by_user_id UUID REFERENCES simpak.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 15. simpak.activity_logs — Log aktivitas keamanan & operasional sistem
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS simpak.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES simpak.users(id) ON DELETE SET NULL,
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
CREATE INDEX IF NOT EXISTS idx_simpak_classes_school_unit ON simpak.classes(school_unit_id);
CREATE INDEX IF NOT EXISTS idx_simpak_rooms_dormitory ON simpak.rooms(dormitory_id);
CREATE INDEX IF NOT EXISTS idx_simpak_users_role ON simpak.users(role_id);
CREATE INDEX IF NOT EXISTS idx_simpak_users_dormitory ON simpak.users(assigned_dormitory_id);
CREATE INDEX IF NOT EXISTS idx_simpak_students_name ON simpak.students(full_name);
CREATE INDEX IF NOT EXISTS idx_simpak_students_school_unit ON simpak.students(school_unit_id);
CREATE INDEX IF NOT EXISTS idx_simpak_students_dorm_room ON simpak.students(dormitory_id, room_id);
CREATE INDEX IF NOT EXISTS idx_simpak_parents_phone ON simpak.parents(phone_whatsapp);
CREATE INDEX IF NOT EXISTS idx_simpak_psr_student ON simpak.parent_student_relationships(student_id);
CREATE INDEX IF NOT EXISTS idx_simpak_psr_parent ON simpak.parent_student_relationships(parent_id);
CREATE INDEX IF NOT EXISTS idx_simpak_packages_tracking ON simpak.packages(tracking_number);
CREATE INDEX IF NOT EXISTS idx_simpak_packages_student ON simpak.packages(student_id);
CREATE INDEX IF NOT EXISTS idx_simpak_packages_status ON simpak.packages(current_status);
CREATE INDEX IF NOT EXISTS idx_simpak_packages_dorm ON simpak.packages(dormitory_id);
CREATE INDEX IF NOT EXISTS idx_simpak_packages_received_at ON simpak.packages(received_at DESC);
CREATE INDEX IF NOT EXISTS idx_simpak_package_photos_pkg ON simpak.package_photos(package_id);
CREATE INDEX IF NOT EXISTS idx_simpak_pkg_status_hist_pkg ON simpak.package_status_history(package_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_simpak_handovers_handed_at ON simpak.package_handovers(handed_over_at DESC);
CREATE INDEX IF NOT EXISTS idx_simpak_wa_logs_pkg ON simpak.whatsapp_notification_logs(package_id);
CREATE INDEX IF NOT EXISTS idx_simpak_wa_logs_status ON simpak.whatsapp_notification_logs(delivery_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_simpak_activity_logs_user ON simpak.activity_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_simpak_activity_logs_created ON simpak.activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_simpak_activity_logs_entity ON simpak.activity_logs(entity_type, entity_id);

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
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON simpak.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON simpak.%I FOR EACH ROW EXECUTE FUNCTION simpak.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- =============================================================================
-- REFERENSI PERAN STANDAR (Bukan data dummy pengguna/transaksi)
-- =============================================================================
INSERT INTO simpak.roles (code, name, description)
VALUES
  ('admin', 'Administrator', 'Akses penuh ke seluruh data master, pengguna, laporan, dan log aktivitas.'),
  ('petugas', 'Petugas Pos Paket', 'Mencatat paket masuk, memperbarui status, mengelola foto, dan serah terima.'),
  ('musyrif', 'Musyrif Asrama', 'Memantau dan menyerahkan paket santri di asrama yang ditugaskan.'),
  ('santri', 'Santri', 'Melihat riwayat paket miliknya sendiri.'),
  ('orang_tua', 'Orang Tua / Wali', 'Memantau paket untuk santri yang terhubung dengan akunnya.')
ON CONFLICT (code) DO NOTHING;
