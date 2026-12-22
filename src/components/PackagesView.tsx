import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Search, X, Camera, CheckCircle2, ArrowRight } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  PACKAGE_TYPE_LABELS,
  STATUS_LABELS,
  STATUS_TEXT_CLASS,
  formatDateTime,
  type AuthUser,
  type PackageHandover,
  type PackageHistoryItem,
  type PackagePhoto,
  type PackageStatus,
  type PackageSummary,
  type StudentRecord,
  type WhatsappLog,
} from '../lib/types.ts';

interface PackagesViewProps {
  user: AuthUser;
}

interface PackageDetailData {
  package: PackageSummary;
  photos: PackagePhoto[];
  history: PackageHistoryItem[];
  handover: PackageHandover | null;
  notifications: WhatsappLog[];
}

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'diterima_pos', label: 'Diterima Pos' },
  { value: 'disortir', label: 'Disortir' },
  { value: 'tiba_asrama', label: 'Tiba Asrama' },
  { value: 'menunggu_ambil', label: 'Menunggu Ambil' },
  { value: 'diserahkan', label: 'Diserahkan' },
  { value: 'bermasalah', label: 'Bermasalah' },
];

export function PackagesView({ user }: PackagesViewProps) {
  const canCreate = user.roleCode === 'admin' || user.roleCode === 'petugas';
  const canManageStatus =
    user.roleCode === 'admin' || user.roleCode === 'petugas' || user.roleCode === 'musyrif';

  const [packages, setPackages] = useState<PackageSummary[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PackageDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // State form tambah paket
  const [formStudentId, setFormStudentId] = useState('');
  const [formCourier, setFormCourier] = useState('');
  const [formTracking, setFormTracking] = useState('');
  const [formSender, setFormSender] = useState('');
  const [formType, setFormType] = useState('paket');
  const [formLocation, setFormLocation] = useState('');
  const [formWeight, setFormWeight] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formPhotoUrl, setFormPhotoUrl] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // State aksi pada detail drawer
  const [nextStatus, setNextStatus] = useState<PackageStatus>('disortir');
  const [statusNote, setStatusNote] = useState('');
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [newPhotoStage, setNewPhotoStage] = useState('penerimaan');
  const [newPhotoCaption, setNewPhotoCaption] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientRel, setRecipientRel] = useState('santri');
  const [verificationMethod, setVerificationMethod] = useState('verifikasi_petugas');
  const [proofPhotoUrl, setProofPhotoUrl] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadPackages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      const res = await apiRequest<{ packages: PackageSummary[] }>(
        `/api/packages${qs.toString() ? `?${qs.toString()}` : ''}`
      );
      setPackages(res.packages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar paket.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadPackages();
  }, [loadPackages]);

  useEffect(() => {
    if (canCreate) {
      apiRequest<{ students: StudentRecord[] }>('/api/students')
        .then((res) => setStudents(res.students))
        .catch(() => {});
    }
  }, [canCreate]);

  const loadDetail = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setActionMessage(null);
    try {
      const res = await apiRequest<PackageDetailData>(`/api/packages/${id}`);
      setDetail(res);
      setNextStatus(res.package.current_status);
      setRecipientName(res.package.student_name);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Gagal memuat detail paket.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleCreatePackage = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSubmitting(true);
    try {
      await apiRequest('/api/packages', {
        method: 'POST',
        body: JSON.stringify({
          studentId: formStudentId,
          courierName: formCourier,
          trackingNumber: formTracking,
          senderName: formSender,
          packageType: formType,
          storageLocation: formLocation,
          weightKg: formWeight ? Number(formWeight) : null,
          packageDescription: formDesc,
          initialPhotoUrl: formPhotoUrl,
        }),
      });
      setShowCreateModal(false);
      setFormStudentId('');
      setFormCourier('');
      setFormTracking('');
      setFormSender('');
      setFormLocation('');
      setFormWeight('');
      setFormDesc('');
      setFormPhotoUrl('');
      await loadPackages();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan paket.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setActionMessage(null);
    try {
      await apiRequest(`/api/packages/${selectedId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ newStatus: nextStatus, note: statusNote }),
      });
      setStatusNote('');
      setActionMessage('Status paket diperbarui di Neon PostgreSQL.');
      await Promise.all([loadDetail(selectedId), loadPackages()]);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Gagal memperbarui status.');
    }
  };

  const handleAddPhoto = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setActionMessage(null);
    try {
      await apiRequest(`/api/packages/${selectedId}/photos`, {
        method: 'POST',
        body: JSON.stringify({
          photoStage: newPhotoStage,
          fileUrl: newPhotoUrl,
          caption: newPhotoCaption,
        }),
      });
      setNewPhotoUrl('');
      setNewPhotoCaption('');
      setActionMessage('Referensi URL foto ditambahkan.');
      await Promise.all([loadDetail(selectedId), loadPackages()]);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Gagal menambahkan URL foto.');
    }
  };

  const handleHandover = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setActionMessage(null);
    try {
      await apiRequest(`/api/packages/${selectedId}/handover`, {
        method: 'POST',
        body: JSON.stringify({
          recipientName,
          recipientRelationship: recipientRel,
          verificationMethod,
          proofPhotoUrl,
        }),
      });
      setProofPhotoUrl('');
      setActionMessage('Serah terima paket tercatat dan status diubah menjadi Sudah Diserahkan.');
      await Promise.all([loadDetail(selectedId), loadPackages()]);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Gagal mencatat serah terima.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Manajemen Paket
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {user.roleCode === 'musyrif'
              ? `Menampilkan paket khusus asrama tugas Anda (${user.assignedDormitoryName || 'belum ditugaskan'}).`
              : user.roleCode === 'santri'
              ? 'Daftar seluruh paket yang ditujukan kepada Anda.'
              : user.roleCode === 'orang_tua'
              ? 'Daftar paket untuk santri yang terhubung dengan akun Anda.'
              : 'Catat paket masuk, kelola referensi foto object storage, dan verifikasi serah terima.'}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Catat Paket Masuk
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full lg:max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode paket, resi, kurir, atau santri..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatusFilter(f.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === f.value
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">
          {error}
        </div>
      )}

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[820px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">Kode / Resi</th>
              <th className="py-3 px-4">Santri Penerima</th>
              <th className="py-3 px-4">Kurir & Jenis</th>
              <th className="py-3 px-4">Lokasi Asrama</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Diterima</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {loading ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <tr key={idx}>
                  <td colSpan={6} className="py-4 px-4">
                    <div className="h-4 bg-slate-100 rounded w-3/4 animate-pulse" />
                  </td>
                </tr>
              ))
            ) : packages.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 px-4 text-center">
                  <p className="text-sm font-medium text-slate-800">
                    Belum ada data paket yang sesuai.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {canCreate
                      ? 'Pastikan data santri sudah tersedia, lalu klik "Catat Paket Masuk" untuk mulai mencatat.'
                      : 'Paket akan muncul di sini setelah dicatat oleh petugas pos di Neon PostgreSQL.'}
                  </p>
                </td>
              </tr>
            ) : (
              packages.map((pkg) => (
                <tr
                  key={pkg.id}
                  onClick={() => loadDetail(pkg.id)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <td className="py-3.5 px-4">
                    <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {pkg.package_code}
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      {pkg.tracking_number || 'Tanpa nomor resi'}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-slate-900">{pkg.student_name}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      {pkg.student_nis}
                      {pkg.school_unit_name ? ` · ${pkg.school_unit_name}` : ''}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="text-slate-800">{pkg.courier_name}</div>
                    <div className="text-xs text-slate-500">
                      {PACKAGE_TYPE_LABELS[pkg.package_type] || pkg.package_type}
                      {Number(pkg.photo_count || 0) > 0 ? ` · ${pkg.photo_count} foto` : ''}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600">
                    <div>{pkg.dormitory_name || '—'}</div>
                    <div className="text-slate-500">
                      {pkg.room_number ? `Kamar ${pkg.room_number}` : pkg.storage_location || 'Pos Paket'}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span className={`text-xs font-semibold ${STATUS_TEXT_CLASS[pkg.current_status]}`}>
                      {STATUS_LABELS[pkg.current_status]}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatDateTime(pkg.received_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Tambah Paket */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-md w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Catat Paket Masuk</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreatePackage} className="p-6 space-y-4">
              {formError && (
                <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 text-xs text-red-800 rounded-md">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Santri Penerima
                </label>
                <select
                  required
                  value={formStudentId}
                  onChange={(e) => setFormStudentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Pilih santri...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.nis}) {s.dormitory_name ? `— ${s.dormitory_name}` : ''}
                    </option>
                  ))}
                </select>
                {students.length === 0 && (
                  <p className="mt-1 text-xs text-amber-700">
                    Belum ada data santri di Neon. Tambahkan santri terlebih dahulu di menu Santri.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ekspedisi / Kurir
                  </label>
                  <input
                    type="text"
                    required
                    value={formCourier}
                    onChange={(e) => setFormCourier(e.target.value)}
                    placeholder="JNE, J&T, Pos, Wali"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nomor Resi (opsional)
                  </label>
                  <input
                    type="text"
                    value={formTracking}
                    onChange={(e) => setFormTracking(e.target.value)}
                    placeholder="Masukkan nomor resi"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jenis</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {Object.entries(PACKAGE_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lokasi Rak / Pos
                  </label>
                  <input
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="Rak A-02"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Berat (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={formWeight}
                    onChange={(e) => setFormWeight(e.target.value)}
                    placeholder="1.5"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Pengirim (opsional)
                </label>
                <input
                  type="text"
                  value={formSender}
                  onChange={(e) => setFormSender(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  URL Foto Object Storage (opsional, HTTPS bukan Base64)
                </label>
                <input
                  type="url"
                  value={formPhotoUrl}
                  onChange={(e) => setFormPhotoUrl(e.target.value)}
                  placeholder="https://cdn.domain-anda.id/paket/..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan / Deskripsi Paket
                </label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting || students.length === 0}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {formSubmitting ? 'Menyimpan...' : 'Simpan ke Neon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Slide-over Detail Paket */}
      {selectedId && (
        <div className="fixed inset-0 z-50 bg-slate-950/35 flex justify-end">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <p className="text-xs text-slate-500">Detail Paket</p>
                <h2 className="text-lg font-semibold text-slate-900 font-mono">
                  {detail?.package.package_code || 'Memuat...'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setDetail(null);
                }}
                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading || !detail ? (
              <div className="p-6 text-sm text-slate-500">Memuat rincian dari Neon PostgreSQL...</div>
            ) : (
              <div className="p-6 space-y-6">
                {actionMessage && (
                  <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 rounded-md">
                    {actionMessage}
                  </div>
                )}

                {/* Informasi Pokok */}
                <div className="grid grid-cols-2 gap-4 text-sm border-b border-slate-200 pb-5">
                  <div>
                    <p className="text-xs text-slate-500">Santri</p>
                    <p className="font-medium text-slate-900 mt-0.5">{detail.package.student_name}</p>
                    <p className="text-xs text-slate-500 font-mono">{detail.package.student_nis}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Status Saat Ini</p>
                    <p className={`font-semibold mt-0.5 ${STATUS_TEXT_CLASS[detail.package.current_status]}`}>
                      {STATUS_LABELS[detail.package.current_status]}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Kurir / Resi</p>
                    <p className="text-slate-900 mt-0.5">{detail.package.courier_name}</p>
                    <p className="text-xs font-mono text-slate-500">{detail.package.tracking_number || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Asrama & Kamar</p>
                    <p className="text-slate-900 mt-0.5">{detail.package.dormitory_name || '—'}</p>
                    <p className="text-xs text-slate-500">
                      {detail.package.room_number ? `Kamar ${detail.package.room_number}` : detail.package.storage_location || 'Pos Paket'}
                    </p>
                  </div>
                </div>

                {/* Form Update Status */}
                {canManageStatus && detail.package.current_status !== 'diserahkan' && (
                  <form onSubmit={handleUpdateStatus} className="space-y-3 border-b border-slate-200 pb-6">
                    <h3 className="text-sm font-semibold text-slate-900">Perbarui Status</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as PackageStatus)}
                        className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                      >
                        {Object.entries(STATUS_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={statusNote}
                        onChange={(e) => setStatusNote(e.target.value)}
                        placeholder="Catatan perubahan status"
                        className="px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      Simpan Status
                    </button>
                  </form>
                )}

                {/* Bukti Serah Terima */}
                <div className="border-b border-slate-200 pb-6 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">Serah Terima Paket</h3>
                  {detail.handover ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-md p-4 text-sm space-y-1">
                      <div className="flex items-center gap-2 font-semibold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4" />
                        Diserahkan kepada {detail.handover.recipient_name}
                      </div>
                      <p className="text-xs text-slate-600">
                        Hubungan: {detail.handover.recipient_relationship} · Metode: {detail.handover.verification_method}
                      </p>
                      <p className="text-xs text-slate-500 font-mono">
                        {formatDateTime(detail.handover.handed_over_at)} · Petugas: {detail.handover.handed_over_by_name || '—'}
                      </p>
                    </div>
                  ) : canManageStatus ? (
                    <form onSubmit={handleHandover} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          required
                          value={recipientName}
                          onChange={(e) => setRecipientName(e.target.value)}
                          placeholder="Nama penerima"
                          className="px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                        <select
                          value={recipientRel}
                          onChange={(e) => setRecipientRel(e.target.value)}
                          className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          <option value="santri">Santri langsung</option>
                          <option value="musyrif">Musyrif</option>
                          <option value="wali">Orang Tua / Wali</option>
                          <option value="perwakilan">Perwakilan</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <select
                          value={verificationMethod}
                          onChange={(e) => setVerificationMethod(e.target.value)}
                          className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          <option value="verifikasi_petugas">Verifikasi Petugas</option>
                          <option value="kartu_santri">Kartu Santri</option>
                          <option value="tanda_tangan">Tanda Tangan</option>
                          <option value="kode_pin">Kode PIN</option>
                        </select>
                        <input
                          type="url"
                          value={proofPhotoUrl}
                          onChange={(e) => setProofPhotoUrl(e.target.value)}
                          placeholder="URL foto bukti (opsional)"
                          className="px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                        />
                      </div>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                      >
                        Catat Serah Terima Final
                      </button>
                    </form>
                  ) : (
                    <p className="text-xs text-slate-500">Paket belum diserahterimakan.</p>
                  )}
                </div>

                {/* Referensi Foto Object Storage */}
                <div className="border-b border-slate-200 pb-6 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">Foto Paket (Object Storage URL)</h3>
                  {detail.photos.length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada referensi foto paket.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      {detail.photos.map((photo) => (
                        <a
                          key={photo.id}
                          href={photo.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="border border-slate-200 rounded-md overflow-hidden hover:border-emerald-800 transition-colors"
                        >
                          <img
                            src={photo.file_url}
                            alt={photo.caption || 'Foto paket'}
                            referrerPolicy="no-referrer"
                            className="w-full h-32 object-cover bg-slate-100"
                          />
                          <div className="p-2 text-xs text-slate-600">
                            <span className="font-medium text-slate-800">{photo.photo_stage}</span>
                            {photo.caption ? ` · ${photo.caption}` : ''}
                          </div>
                        </a>
                      ))}
                    </div>
                  )}
                  {canManageStatus && (
                    <form onSubmit={handleAddPhoto} className="space-y-2 pt-2">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={newPhotoStage}
                          onChange={(e) => setNewPhotoStage(e.target.value)}
                          className="px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="penerimaan">Penerimaan</option>
                          <option value="kondisi">Kondisi</option>
                          <option value="asrama">Asrama</option>
                          <option value="serah_terima">Serah Terima</option>
                        </select>
                        <input
                          type="url"
                          required
                          value={newPhotoUrl}
                          onChange={(e) => setNewPhotoUrl(e.target.value)}
                          placeholder="https://... (bukan Base64)"
                          className="sm:col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newPhotoCaption}
                          onChange={(e) => setNewPhotoCaption(e.target.value)}
                          placeholder="Keterangan foto (opsional)"
                          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Simpan URL
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Riwayat Status */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">Riwayat Status</h3>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {detail.history.map((item) => (
                      <div key={item.id} className="p-3 text-xs flex items-start justify-between gap-4">
                        <div>
                          <span className={`font-semibold ${STATUS_TEXT_CLASS[item.new_status]}`}>
                            {STATUS_LABELS[item.new_status]}
                          </span>
                          {item.note && <p className="text-slate-600 mt-0.5">{item.note}</p>}
                          <p className="text-slate-400 mt-0.5">Oleh: {item.changed_by_name || 'Sistem'}</p>
                        </div>
                        <span className="font-mono text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                          {formatDateTime(item.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
