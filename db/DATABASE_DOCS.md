# Dokumentasi Database Neon PostgreSQL — SIMPAK

Dokumen ini menjelaskan cara mengelola **15 tabel** SIMPAK pada **Neon Console** di dalam schema khusus **`simpak`**.

## Kenapa Menggunakan Schema Khusus `simpak`?

Project Neon PostgreSQL Anda sudah berisi tabel aplikasi lain pada schema `public` (misalnya `users`, `students`, `classes`, `parents`, dan tabel aplikasi Tahfidz / Laundry). Dengan menempatkan seluruh tabel SIMPAK di dalam schema **`simpak`**:

- Data aplikasi lain di schema `public` **100% aman dan tidak tersentuh**.
- Tidak ada benturan nama tabel atau perbedaan kolom antara `simpak.users` dan `public.users`.
- Di **Neon Console → Tables**, Anda cukup memilih schema **`simpak`** pada pilihan schema di kiri atas untuk melihat dan mengelola seluruh 15 tabel SIMPAK.

## Menjalankan Migrasi

### Cara A — Tombol Satu Klik di Aplikasi
Jika `DATABASE_URL` sudah terhubung, klik tombol **Jalankan Migrasi Sekarang** di halaman status koneksi SIMPAK.

### Cara B — Neon Console SQL Editor
1. Buka **SQL Editor** di Neon Console.
2. Salin isi file `db/schema.sql`.
3. Klik **Run**.

### Cara C — Perintah Terminal
```bash
npm run db:migrate
```

## Contoh Query di Neon Console

```sql
-- Melihat seluruh 15 tabel SIMPAK
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'simpak'
ORDER BY table_name;

-- Daftar paket lengkap dengan santri, asrama, dan kamar
SELECT p.package_code, p.courier_name, p.current_status,
       s.full_name AS santri, d.name AS asrama, r.room_number AS kamar
FROM simpak.packages p
JOIN simpak.students s ON s.id = p.student_id
LEFT JOIN simpak.dormitories d ON d.id = p.dormitory_id
LEFT JOIN simpak.rooms r ON r.id = p.room_id
ORDER BY p.received_at DESC
LIMIT 20;
```
