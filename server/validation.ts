import { z } from 'zod';

const httpUrlSchema = z
  .string()
  .trim()
  .url('URL harus valid.')
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Hanya URL http:// atau https:// dari Object Storage yang diizinkan (bukan Base64 data URL).');

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Masukkan email atau username.').max(180),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter.').max(128),
});

export const bootstrapAdminSchema = z.object({
  fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(140),
  email: z.string().trim().email('Format email tidak valid.').max(180),
  username: z.string().trim().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/, 'Username hanya boleh huruf, angka, titik, garis bawah, atau strip.').optional(),
  phoneNumber: z.string().trim().max(30).optional(),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter.').max(128),
});

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(140),
  email: z.string().trim().email().max(180),
  username: z.string().trim().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/).optional().or(z.literal('')),
  phoneNumber: z.string().trim().max(30).optional().or(z.literal('')),
  password: z.string().min(8).max(128),
  roleCode: z.enum(['admin', 'petugas', 'musyrif', 'santri', 'orang_tua']),
  assignedDormitoryId: z.string().uuid().optional().nullable(),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(140).optional(),
  phoneNumber: z.string().trim().max(30).optional().nullable(),
  isActive: z.boolean().optional(),
  roleCode: z.enum(['admin', 'petugas', 'musyrif', 'santri', 'orang_tua']).optional(),
  assignedDormitoryId: z.string().uuid().optional().nullable(),
  newPassword: z.string().min(8).max(128).optional(),
});

export const createSchoolUnitSchema = z.object({
  code: z.string().trim().min(2).max(30),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().or(z.literal('')),
});

export const createClassSchema = z.object({
  schoolUnitId: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  gradeLevel: z.string().trim().max(20).optional().or(z.literal('')),
  academicYear: z.string().trim().max(20).optional().or(z.literal('')),
});

export const createDormitorySchema = z.object({
  code: z.string().trim().min(2).max(30),
  name: z.string().trim().min(2).max(120),
  genderZone: z.enum(['putra', 'putri', 'campuran']),
  capacity: z.number().int().min(0).max(5000).optional().nullable(),
});

export const createRoomSchema = z.object({
  dormitoryId: z.string().uuid(),
  roomNumber: z.string().trim().min(1).max(30),
  floorNumber: z.number().int().min(0).max(50).optional().nullable(),
  capacity: z.number().int().min(0).max(200).optional().nullable(),
});

export const createStudentSchema = z.object({
  nis: z.string().trim().min(2).max(50),
  fullName: z.string().trim().min(2).max(140),
  gender: z.enum(['putra', 'putri']),
  schoolUnitId: z.string().uuid().optional().nullable(),
  classId: z.string().uuid().optional().nullable(),
  dormitoryId: z.string().uuid().optional().nullable(),
  roomId: z.string().uuid().optional().nullable(),
  phoneNumber: z.string().trim().max(30).optional().or(z.literal('')),
  userId: z.string().uuid().optional().nullable(),
});

export const createParentSchema = z.object({
  fullName: z.string().trim().min(2).max(140),
  phoneWhatsapp: z.string().trim().min(6).max(30),
  email: z.string().trim().email().max(180).optional().or(z.literal('')),
  address: z.string().trim().max(500).optional().or(z.literal('')),
  userId: z.string().uuid().optional().nullable(),
});

export const linkParentStudentSchema = z.object({
  studentId: z.string().uuid(),
  relationshipType: z.enum(['ayah', 'ibu', 'wali', 'keluarga']),
  isPrimaryContact: z.boolean().optional(),
});

export const packageStatusValues = [
  'diterima_pos',
  'disortir',
  'tiba_asrama',
  'menunggu_ambil',
  'diserahkan',
  'bermasalah',
  'dikembalikan',
] as const;

export const createPackageSchema = z.object({
  trackingNumber: z.string().trim().max(100).optional().or(z.literal('')),
  courierName: z.string().trim().min(2).max(100),
  senderName: z.string().trim().max(140).optional().or(z.literal('')),
  senderPhone: z.string().trim().max(30).optional().or(z.literal('')),
  studentId: z.string().uuid(),
  packageType: z.enum(['paket', 'dokumen', 'makanan', 'pakaian', 'obat', 'lainnya']).default('paket'),
  packageDescription: z.string().trim().max(500).optional().or(z.literal('')),
  weightKg: z.number().min(0).max(500).optional().nullable(),
  storageLocation: z.string().trim().max(80).optional().or(z.literal('')),
  requiresInspection: z.boolean().optional(),
  notes: z.string().trim().max(600).optional().or(z.literal('')),
  initialPhotoUrl: httpUrlSchema.optional().or(z.literal('')),
});

export const updatePackageStatusSchema = z.object({
  newStatus: z.enum(packageStatusValues),
  storageLocation: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional().or(z.literal('')),
});

export const addPackagePhotoSchema = z.object({
  photoStage: z.enum(['penerimaan', 'kondisi', 'asrama', 'serah_terima']).default('penerimaan'),
  fileUrl: httpUrlSchema,
  storageKey: z.string().trim().max(255).optional().or(z.literal('')),
  mimeType: z.string().trim().max(80).optional().or(z.literal('')),
  fileSizeBytes: z.number().int().min(0).max(50 * 1024 * 1024).optional().nullable(),
  caption: z.string().trim().max(300).optional().or(z.literal('')),
});

export const createHandoverSchema = z.object({
  recipientName: z.string().trim().min(2).max(140),
  recipientRelationship: z.enum(['santri', 'musyrif', 'wali', 'perwakilan']).default('santri'),
  verificationMethod: z.enum(['verifikasi_petugas', 'kartu_santri', 'tanda_tangan', 'kode_pin']).default('verifikasi_petugas'),
  proofPhotoUrl: httpUrlSchema.optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const createWhatsappLogSchema = z.object({
  packageId: z.string().uuid().optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
  studentId: z.string().uuid().optional().nullable(),
  recipientPhone: z.string().trim().min(6).max(30),
  eventType: z.enum(['paket_diterima', 'tiba_asrama', 'pengingat_ambil', 'paket_diserahkan', 'manual']).default('manual'),
  messageBody: z.string().trim().min(3).max(2000),
});

export const uuidParamSchema = z.string().uuid('ID tidak valid.');
