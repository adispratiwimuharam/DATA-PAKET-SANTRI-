export type RoleCode = 'admin' | 'petugas' | 'musyrif' | 'santri' | 'orang_tua';

export type PackageStatus =
  | 'diterima_pos'
  | 'disortir'
  | 'tiba_asrama'
  | 'menunggu_ambil'
  | 'diserahkan'
  | 'bermasalah'
  | 'dikembalikan';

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
  backendUnreachable?: boolean;
  checkedAt: string;
  message: string;
}

export interface DashboardResponse {
  stats: {
    total: number;
    today: number;
    diterimaPos: number;
    disortir: number;
    tibaAsrama: number;
    menungguAmbil: number;
    diserahkan: number;
    bermasalah: number;
    studentCount: number | null;
    dormitoryCount: number | null;
    pendingWaCount: number | null;
  };
  recentPackages: PackageSummary[];
}

export interface PackageSummary {
  id: string;
  package_code: string;
  tracking_number: string | null;
  courier_name: string;
  sender_name?: string | null;
  package_type: string;
  package_description?: string | null;
  weight_kg?: string | number | null;
  storage_location: string | null;
  current_status: PackageStatus;
  requires_inspection?: boolean;
  received_at: string;
  delivered_at?: string | null;
  notes?: string | null;
  student_id?: string;
  student_name: string;
  student_nis: string;
  school_unit_name?: string | null;
  dormitory_name: string | null;
  room_number: string | null;
  received_by_name?: string | null;
  photo_count?: number;
}

export interface PackagePhoto {
  id: string;
  photo_stage: string;
  file_url: string;
  storage_key: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  caption: string | null;
  uploaded_by_name: string | null;
  created_at: string;
}

export interface PackageHistoryItem {
  id: string;
  previous_status: string | null;
  new_status: PackageStatus;
  note: string | null;
  changed_by_name: string | null;
  created_at: string;
}

export interface PackageHandover {
  id: string;
  recipient_name: string;
  recipient_relationship: string;
  verification_method: string;
  proof_photo_url: string | null;
  notes: string | null;
  handed_over_by_name: string | null;
  handed_over_at: string;
}

export interface WhatsappLog {
  id: string;
  package_code?: string | null;
  student_name?: string | null;
  parent_name?: string | null;
  recipient_phone: string;
  event_type: string;
  message_body: string;
  delivery_status: string;
  sent_at: string | null;
  created_at: string;
}

export interface StudentRecord {
  id: string;
  nis: string;
  full_name: string;
  gender: 'putra' | 'putri';
  school_unit_id: string | null;
  school_unit_name: string | null;
  class_id: string | null;
  class_name: string | null;
  dormitory_id: string | null;
  dormitory_name: string | null;
  room_id: string | null;
  room_number: string | null;
  phone_number: string | null;
  status: string;
  package_count?: number;
}

export interface SchoolUnit {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
}

export interface ClassRecord {
  id: string;
  school_unit_id: string;
  school_unit_name: string;
  name: string;
  grade_level: string | null;
  academic_year: string | null;
}

export interface Dormitory {
  id: string;
  code: string;
  name: string;
  gender_zone: string;
  capacity: number | null;
  is_active: boolean;
}

export interface RoomRecord {
  id: string;
  dormitory_id: string;
  dormitory_name: string;
  room_number: string;
  floor_number: number | null;
  capacity: number | null;
}

export interface ParentRecord {
  id: string;
  full_name: string;
  phone_whatsapp: string;
  email: string | null;
  address: string | null;
  students: Array<{
    id: string;
    student_id: string;
    student_name: string;
    student_nis: string;
    relationship_type: string;
    is_primary_contact: boolean;
  }>;
}

export interface UserRecord {
  id: string;
  full_name: string;
  email: string;
  username: string | null;
  phone_number: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  role_code: RoleCode;
  role_name: string;
  assigned_dormitory_id: string | null;
  assigned_dormitory_name: string | null;
}

export interface ActivityLog {
  id: string;
  action: string;
  entity_type: string | null;
  description: string;
  user_name: string | null;
  user_email: string | null;
  ip_address: string | null;
  created_at: string;
}

export const ROLE_LABELS: Record<RoleCode, string> = {
  admin: 'Administrator',
  petugas: 'Petugas Pos',
  musyrif: 'Musyrif Asrama',
  santri: 'Santri',
  orang_tua: 'Orang Tua / Wali',
};

export const STATUS_LABELS: Record<PackageStatus, string> = {
  diterima_pos: 'Diterima di Pos',
  disortir: 'Disortir',
  tiba_asrama: 'Tiba di Asrama',
  menunggu_ambil: 'Menunggu Diambil',
  diserahkan: 'Sudah Diserahkan',
  bermasalah: 'Bermasalah',
  dikembalikan: 'Dikembalikan',
};

export const STATUS_TEXT_CLASS: Record<PackageStatus, string> = {
  diterima_pos: 'text-slate-700',
  disortir: 'text-slate-800',
  tiba_asrama: 'text-emerald-800',
  menunggu_ambil: 'text-amber-700',
  diserahkan: 'text-emerald-700',
  bermasalah: 'text-red-700',
  dikembalikan: 'text-red-600',
};

export const PACKAGE_TYPE_LABELS: Record<string, string> = {
  paket: 'Paket Umum',
  dokumen: 'Dokumen',
  makanan: 'Makanan',
  pakaian: 'Pakaian',
  obat: 'Obat-obatan',
  lainnya: 'Lainnya',
};

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export interface TableDoc {
  name: string;
  group: 'Autentikasi & Peran' | 'Master Akademik & Asrama' | 'Santri & Wali' | 'Operasional Paket' | 'Notifikasi & Audit';
  purpose: string;
  primaryKey: string;
  foreignKeys: string[];
  notes: string;
}

export const SCHEMA_TABLE_DOCS: TableDoc[] = [
  {
    name: 'roles',
    group: 'Autentikasi & Peran',
    purpose: 'Master peran RBAC (admin, petugas, musyrif, santri, orang_tua).',
    primaryKey: 'id (UUID)',
    foreignKeys: [],
    notes: 'Memiliki constraint CHECK pada kolom code agar nama peran konsisten.',
  },
  {
    name: 'users',
    group: 'Autentikasi & Peran',
    purpose: 'Akun autentikasi backend sendiri dengan hash password scrypt.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['role_id → roles.id', 'assigned_dormitory_id → dormitories.id'],
    notes: 'token_version digunakan untuk mencabut sesi saat logout atau akun dinonaktifkan.',
  },
  {
    name: 'school_units',
    group: 'Master Akademik & Asrama',
    purpose: 'Unit pendidikan (misalnya SMP, SMA, MA, Program Tahfidz).',
    primaryKey: 'id (UUID)',
    foreignKeys: [],
    notes: 'Kolom code bersifat unik untuk mempermudah pengelompokan laporan.',
  },
  {
    name: 'classes',
    group: 'Master Akademik & Asrama',
    purpose: 'Daftar kelas akademik per unit dan tahun ajaran.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['school_unit_id → school_units.id'],
    notes: 'Unik pada kombinasi (school_unit_id, name, academic_year).',
  },
  {
    name: 'dormitories',
    group: 'Master Akademik & Asrama',
    purpose: 'Data gedung asrama santri (zona putra/putri/campuran).',
    primaryKey: 'id (UUID)',
    foreignKeys: [],
    notes: 'Digunakan pula sebagai batasan akses paket bagi akun Musyrif.',
  },
  {
    name: 'rooms',
    group: 'Master Akademik & Asrama',
    purpose: 'Daftar kamar dalam setiap gedung asrama.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['dormitory_id → dormitories.id'],
    notes: 'Unik pada kombinasi (dormitory_id, room_number).',
  },
  {
    name: 'students',
    group: 'Santri & Wali',
    purpose: 'Data induk santri penerima paket.',
    primaryKey: 'id (UUID)',
    foreignKeys: [
      'user_id → users.id (opsional, unik)',
      'school_unit_id → school_units.id',
      'class_id → classes.id',
      'dormitory_id → dormitories.id',
      'room_id → rooms.id',
    ],
    notes: 'Menyimpan NIS unik dan status aktif/cuti/lulus/nonaktif.',
  },
  {
    name: 'parents',
    group: 'Santri & Wali',
    purpose: 'Data kontak orang tua / wali santri untuk notifikasi dan akses portal.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['user_id → users.id (opsional, unik)'],
    notes: 'Nomor phone_whatsapp diindeks untuk pencarian cepat.',
  },
  {
    name: 'parent_student_relationships',
    group: 'Santri & Wali',
    purpose: 'Tabel penghubung many-to-many antara wali dan santri.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['parent_id → parents.id', 'student_id → students.id'],
    notes: 'Satu orang tua bisa memantau beberapa anak di pesantren yang sama.',
  },
  {
    name: 'packages',
    group: 'Operasional Paket',
    purpose: 'Catatan utama setiap paket masuk di pos penerimaan.',
    primaryKey: 'id (UUID)',
    foreignKeys: [
      'student_id → students.id',
      'school_unit_id → school_units.id',
      'dormitory_id → dormitories.id',
      'room_id → rooms.id',
      'received_by_user_id → users.id',
    ],
    notes: 'Kode paket (PKT-YYMMDD-XXXX) unik; nomor resi & status memiliki B-tree index.',
  },
  {
    name: 'package_photos',
    group: 'Operasional Paket',
    purpose: 'Referensi URL foto paket pada object storage eksternal.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['package_id → packages.id', 'uploaded_by_user_id → users.id'],
    notes: 'CHECK constraint menolak teks Base64 — hanya URL http:// atau https://.',
  },
  {
    name: 'package_status_history',
    group: 'Operasional Paket',
    purpose: 'Riwayat kronologis setiap perubahan status paket.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['package_id → packages.id', 'changed_by_user_id → users.id'],
    notes: 'Terisi otomatis dalam transaksi database saat paket diterima/diubah/diserahkan.',
  },
  {
    name: 'package_handovers',
    group: 'Operasional Paket',
    purpose: 'Bukti final serah terima paket kepada santri atau perwakilan.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['package_id → packages.id (unik)', 'handed_over_by_user_id → users.id'],
    notes: 'Relasi 1-ke-1 dengan packages agar satu paket tidak diserahterimakan ganda.',
  },
  {
    name: 'whatsapp_notification_logs',
    group: 'Notifikasi & Audit',
    purpose: 'Antrean dan riwayat status pengiriman notifikasi WhatsApp.',
    primaryKey: 'id (UUID)',
    foreignKeys: [
      'package_id → packages.id',
      'parent_id → parents.id',
      'student_id → students.id',
      'created_by_user_id → users.id',
    ],
    notes: 'Diisi otomatis saat paket baru diterima jika santri memiliki kontak wali utama.',
  },
  {
    name: 'activity_logs',
    group: 'Notifikasi & Audit',
    purpose: 'Audit trail aktivitas operasional dan keamanan sistem.',
    primaryKey: 'id (UUID)',
    foreignKeys: ['user_id → users.id'],
    notes: 'Menyimpan kolom metadata JSONB dan IP Address untuk pemeriksaan Administrator.',
  },
];
