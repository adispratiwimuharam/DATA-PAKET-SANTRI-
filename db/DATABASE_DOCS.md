# Dokumentasi Database Neon PostgreSQL — SIMPAK

Dokumen ini menjelaskan cara membuat database di **Neon Console**, menjalankan migrasi schema, dan memahami relasi antar **15 tabel** pada aplikasi **SIMPAK (Sistem Informasi Manajemen Paket)**.

## 1. Persiapan Database di Neon Console

1. Buka [Neon Console](https://console.neon.tech) dan buat project baru (disarankan region terdekat, misalnya Singapore `ap-southeast-1`).
2. Di dashboard project Neon, klik **Connection Details**:
   - **Pooled connection** (URL mengandung `-pooler`) → simpan sebagai environment variable `DATABASE_URL` untuk trafik aplikasi harian.
   - **Direct connection** (URL tanpa `-pooler`) → simpan sebagai `DATABASE_URL_DIRECT` untuk menjalankan migrasi DDL (opsional, direkomendasikan).
3. Jangan pernah membagikan atau menuliskan password / connection string ke dalam kode maupun antarmuka aplikasi.

## 2. Menjalankan Migrasi Schema

Ada dua cara yang dapat Anda pilih:

### Cara A — Melalui Neon Console SQL Editor (direkomendasikan untuk belajar)
1. Buka menu **SQL Editor** di Neon Console.
2. Salin seluruh isi file `db/schema.sql`.
3. Klik **Run** untuk membuat 15 tabel, index, constraint, trigger `updated_at`, dan 5 data referensi peran (`roles`).
4. Buka menu **Tables** untuk memeriksa seluruh tabel yang sudah terbentuk.

### Cara B — Melalui Perintah Terminal
Pastikan `DATABASE_URL` (dan opsional `DATABASE_URL_DIRECT`) sudah terpasang pada environment, lalu jalankan:
```bash
npm run db:migrate
```

## 3. Diagram Relasi Antar Tabel (ERD Ringkas)

```text
school_units (1) ──< classes (N)
school_units (1) ──< students (N)
classes      (1) ──< students (N)

dormitories  (1) ──< rooms (N)
dormitories  (1) ──< students (N)
rooms        (1) ──< students (N)
dormitories  (1) ──< users (N)       [assigned_dormitory_id untuk Musyrif]

roles        (1) ──< users (N)
users        (1) ─── (0..1) students [user_id opsional untuk login Santri]
users        (1) ─── (0..1) parents  [user_id opsional untuk login Orang Tua]

parents (M) ──< parent_student_relationships >── (N) students

students     (1) ──< packages (N)
school_units (1) ──< packages (N)
dormitories  (1) ──< packages (N)
rooms        (1) ──< packages (N)
users        (1) ──< packages (N)    [received_by_user_id]

packages     (1) ──< package_photos (N)
packages     (1) ──< package_status_history (N)
packages     (1) ─── (0..1) package_handovers (1)
packages     (1) ──< whatsapp_notification_logs (N)
users        (1) ──< activity_logs (N)
```

## 4. Penjelasan 15 Tabel

| No | Tabel | Fungsi Utama | Relasi Penting |
| --- | --- | --- | --- |
| 1 | `roles` | Master peran RBAC (`admin`, `petugas`, `musyrif`, `santri`, `orang_tua`). | Direferensikan oleh `users.role_id`. |
| 2 | `school_units` | Unit pendidikan (SMP, SMA, MA, Tahfidz). | Induk dari `classes`, `students`, `packages`. |
| 3 | `classes` | Daftar kelas per unit dan tahun ajaran. | `school_unit_id -> school_units.id`. |
| 4 | `dormitories` | Gedung asrama santri. | Induk dari `rooms`, `students`, `users` (Musyrif). |
| 5 | `rooms` | Kamar di dalam asrama. | `dormitory_id -> dormitories.id`. |
| 6 | `users` | Akun autentikasi backend dengan hash password `scrypt`. | `role_id -> roles.id`, `assigned_dormitory_id -> dormitories.id`. |
| 7 | `students` | Master data santri penerima paket. | Terhubung ke `users`, `school_units`, `classes`, `dormitories`, `rooms`. |
| 8 | `parents` | Master data orang tua / wali santri. | Terhubung opsional ke `users.id`. |
| 9 | `parent_student_relationships` | Penghubung many-to-many antara wali dan santri. | `parent_id -> parents.id`, `student_id -> students.id`. |
| 10 | `packages` | Transaksi utama paket masuk. | `student_id -> students.id`, `received_by_user_id -> users.id`. |
| 11 | `package_photos` | Referensi URL foto di Object Storage (bukan Base64). | `package_id -> packages.id`. |
| 12 | `package_status_history` | Riwayat kronologis perubahan status paket. | `package_id -> packages.id`, `changed_by_user_id -> users.id`. |
| 13 | `package_handovers` | Bukti serah terima final paket (1-ke-1 dengan paket). | `package_id -> packages.id`, `handed_over_by_user_id -> users.id`. |
| 14 | `whatsapp_notification_logs` | Log antrean & status kirim notifikasi WhatsApp. | Terhubung opsional ke `packages`, `parents`, `students`, `users`. |
| 15 | `activity_logs` | Audit trail aktivitas penting pengguna & sistem. | `user_id -> users.id`. |

## 5. Penyimpanan Foto Paket

Database Neon hanya menyimpan URL (`file_url`) dan metadata file (`storage_key`, `mime_type`, `file_size_bytes`) pada tabel `package_photos` dan `package_handovers.proof_photo_url`. Schema memiliki `CHECK` constraint agar hanya URL `http://` atau `https://` yang diterima — mencegah penyimpanan teks Base64 berukuran besar di dalam PostgreSQL.

## 6. Contoh Query Belajar di Neon Console

```sql
-- Cek jumlah baris seluruh tabel utama
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;

-- Daftar paket lengkap dengan nama santri, asrama, dan kamar
SELECT p.package_code, p.courier_name, p.current_status,
       s.full_name AS santri, d.name AS asrama, r.room_number AS kamar
FROM packages p
JOIN students s ON s.id = p.student_id
LEFT JOIN dormitories d ON d.id = p.dormitory_id
LEFT JOIN rooms r ON r.id = p.room_id
ORDER BY p.received_at DESC
LIMIT 20;
```
