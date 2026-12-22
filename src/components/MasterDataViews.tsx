import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  ROLE_LABELS,
  formatDateTime,
  type ActivityLog,
  type AuthUser,
  type ClassRecord,
  type Dormitory,
  type ParentRecord,
  type RoleCode,
  type RoomRecord,
  type SchoolUnit,
  type StudentRecord,
  type UserRecord,
  type WhatsappLog,
} from '../lib/types.ts';

// -----------------------------------------------------------------------------
// DATA SANTRI
// -----------------------------------------------------------------------------
export function StudentsView({ user }: { user: AuthUser }) {
  const canCreate = user.roleCode === 'admin' || user.roleCode === 'petugas';
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [units, setUnits] = useState<SchoolUnit[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [dorms, setDorms] = useState<Dormitory[]>([]);
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [nis, setNis] = useState('');
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'putra' | 'putri'>('putra');
  const [unitId, setUnitId] = useState('');
  const [classId, setClassId] = useState('');
  const [dormId, setDormId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [phone, setPhone] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const [sRes, mRes] = await Promise.all([
        apiRequest<{ students: StudentRecord[] }>(`/api/students${qs}`),
        apiRequest<{
          schoolUnits: SchoolUnit[];
          classes: ClassRecord[];
          dormitories: Dormitory[];
          rooms: RoomRecord[];
        }>('/api/master/overview'),
      ]);
      setStudents(sRes.students);
      setUnits(mRes.schoolUnits);
      setClasses(mRes.classes);
      setDorms(mRes.dormitories);
      setRooms(mRes.rooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data santri.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/students', {
        method: 'POST',
        body: JSON.stringify({
          nis,
          fullName,
          gender,
          schoolUnitId: unitId || null,
          classId: classId || null,
          dormitoryId: dormId || null,
          roomId: roomId || null,
          phoneNumber: phone,
        }),
      });
      setNis('');
      setFullName('');
      setPhone('');
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan santri.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Data Santri</h1>
          <p className="mt-1 text-sm text-slate-600">Master data santri penerima paket terhubung dengan unit, kelas, asrama, dan kamar.</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Santri
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">{error}</div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Registrasi Santri Baru</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input required value={nis} onChange={(e) => setNis(e.target.value)} placeholder="NIS" className="px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nama lengkap santri" className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <select value={gender} onChange={(e) => setGender(e.target.value as 'putra' | 'putri')} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="putra">Putra</option>
              <option value="putri">Putri</option>
            </select>
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="">Unit pendidikan (opsional)</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <select value={classId} onChange={(e) => setClassId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="">Kelas (opsional)</option>
              {classes.filter((c) => !unitId || c.school_unit_id === unitId).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.school_unit_name}</option>)}
            </select>
            <select value={dormId} onChange={(e) => setDormId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="">Asrama (opsional)</option>
              {dorms.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="">Kamar (opsional)</option>
              {rooms.filter((r) => !dormId || r.dormitory_id === dormId).map((r) => <option key={r.id} value={r.id}>Kamar {r.room_number} ({r.dormitory_name})</option>)}
            </select>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="No. telepon (opsional)" className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-md cursor-pointer">Batal</button>
            <button type="submit" className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-900 rounded-md cursor-pointer">Simpan Santri</button>
          </div>
        </form>
      )}

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama atau NIS santri..."
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">NIS</th>
              <th className="py-3 px-4">Nama Santri</th>
              <th className="py-3 px-4">Unit / Kelas</th>
              <th className="py-3 px-4">Asrama / Kamar</th>
              <th className="py-3 px-4 text-right">Total Paket</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {loading ? (
              <tr><td colSpan={5} className="py-6 px-4 text-slate-500">Memuat data santri...</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan={5} className="py-10 px-4 text-center text-slate-500 text-sm">Belum ada data santri di Neon PostgreSQL.</td></tr>
            ) : (
              students.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs text-slate-700">{s.nis}</td>
                  <td className="py-3 px-4 font-medium text-slate-900">{s.full_name}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{s.school_unit_name || '—'} {s.class_name ? `· ${s.class_name}` : ''}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{s.dormitory_name || '—'} {s.room_number ? `· Kamar ${s.room_number}` : ''}</td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-800">{s.package_count ?? 0}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// UNIT PENDIDIKAN, KELAS, ASRAMA & KAMAR
// -----------------------------------------------------------------------------
export function UnitsDormitoriesView({ user }: { user: AuthUser }) {
  const isAdmin = user.roleCode === 'admin';
  const [units, setUnits] = useState<SchoolUnit[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [dorms, setDorms] = useState<Dormitory[]>([]);
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [unitCode, setUnitCode] = useState('');
  const [unitName, setUnitName] = useState('');
  const [classUnitId, setClassUnitId] = useState('');
  const [className, setClassName] = useState('');
  const [dormCode, setDormCode] = useState('');
  const [dormName, setDormName] = useState('');
  const [dormZone, setDormZone] = useState<'putra' | 'putri' | 'campuran'>('putra');
  const [roomDormId, setRoomDormId] = useState('');
  const [roomNumber, setRoomNumber] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{
        schoolUnits: SchoolUnit[];
        classes: ClassRecord[];
        dormitories: Dormitory[];
        rooms: RoomRecord[];
      }>('/api/master/overview');
      setUnits(res.schoolUnits);
      setClasses(res.classes);
      setDorms(res.dormitories);
      setRooms(res.rooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data master.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addUnit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/master/units', { method: 'POST', body: JSON.stringify({ code: unitCode, name: unitName }) });
      setUnitCode(''); setUnitName(''); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menambah unit.'); }
  };

  const addClass = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/master/classes', { method: 'POST', body: JSON.stringify({ schoolUnitId: classUnitId, name: className }) });
      setClassName(''); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menambah kelas.'); }
  };

  const addDorm = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/master/dormitories', { method: 'POST', body: JSON.stringify({ code: dormCode, name: dormName, genderZone: dormZone }) });
      setDormCode(''); setDormName(''); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menambah asrama.'); }
  };

  const addRoom = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/master/rooms', { method: 'POST', body: JSON.stringify({ dormitoryId: roomDormId, roomNumber }) });
      setRoomNumber(''); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menambah kamar.'); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Unit, Kelas, Asrama & Kamar</h1>
        <p className="mt-1 text-sm text-slate-600">Struktur referensi akademik dan tempat tinggal santri pada tabel Neon PostgreSQL.</p>
      </div>

      {error && <div className="px-4 py-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Unit Pendidikan ({units.length})</h2>
          {isAdmin && (
            <form onSubmit={addUnit} className="flex flex-wrap gap-2">
              <input required value={unitCode} onChange={(e) => setUnitCode(e.target.value)} placeholder="Kode (SMP)" className="w-28 px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
              <input required value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="Nama unit" className="flex-1 min-w-[140px] px-3 py-2 text-xs border border-slate-300 rounded-md" />
              <button type="submit" className="px-3 py-2 text-xs font-medium text-white bg-emerald-900 rounded-md cursor-pointer">Tambah</button>
            </form>
          )}
          <div className="divide-y divide-slate-200 text-sm">
            {units.length === 0 ? <p className="text-xs text-slate-500 py-2">Belum ada unit pendidikan.</p> : units.map((u) => (
              <div key={u.id} className="py-2.5 flex justify-between">
                <span className="font-medium text-slate-900">{u.name}</span>
                <span className="font-mono text-xs text-slate-500">{u.code}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Kelas ({classes.length})</h2>
          {isAdmin && (
            <form onSubmit={addClass} className="flex flex-wrap gap-2">
              <select required value={classUnitId} onChange={(e) => setClassUnitId(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                <option value="">Unit...</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <input required value={className} onChange={(e) => setClassName(e.target.value)} placeholder="Nama kelas (7A)" className="flex-1 min-w-[140px] px-3 py-2 text-xs border border-slate-300 rounded-md" />
              <button type="submit" className="px-3 py-2 text-xs font-medium text-white bg-emerald-900 rounded-md cursor-pointer">Tambah</button>
            </form>
          )}
          <div className="divide-y divide-slate-200 text-sm">
            {classes.length === 0 ? <p className="text-xs text-slate-500 py-2">Belum ada kelas.</p> : classes.map((c) => (
              <div key={c.id} className="py-2.5 flex justify-between">
                <span className="font-medium text-slate-900">{c.name}</span>
                <span className="text-xs text-slate-500">{c.school_unit_name}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Asrama ({dorms.length})</h2>
          {isAdmin && (
            <form onSubmit={addDorm} className="flex flex-wrap gap-2">
              <input required value={dormCode} onChange={(e) => setDormCode(e.target.value)} placeholder="Kode" className="w-24 px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
              <input required value={dormName} onChange={(e) => setDormName(e.target.value)} placeholder="Nama asrama" className="flex-1 min-w-[120px] px-3 py-2 text-xs border border-slate-300 rounded-md" />
              <select value={dormZone} onChange={(e) => setDormZone(e.target.value as 'putra' | 'putri' | 'campuran')} className="px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white">
                <option value="putra">Putra</option>
                <option value="putri">Putri</option>
                <option value="campuran">Campuran</option>
              </select>
              <button type="submit" className="px-3 py-2 text-xs font-medium text-white bg-emerald-900 rounded-md cursor-pointer">Tambah</button>
            </form>
          )}
          <div className="divide-y divide-slate-200 text-sm">
            {dorms.length === 0 ? <p className="text-xs text-slate-500 py-2">Belum ada asrama.</p> : dorms.map((d) => (
              <div key={d.id} className="py-2.5 flex justify-between">
                <span className="font-medium text-slate-900">{d.name}</span>
                <span className="text-xs text-slate-500">{d.code} · {d.gender_zone}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Kamar ({rooms.length})</h2>
          {isAdmin && (
            <form onSubmit={addRoom} className="flex flex-wrap gap-2">
              <select required value={roomDormId} onChange={(e) => setRoomDormId(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                <option value="">Asrama...</option>
                {dorms.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input required value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} placeholder="Nomor kamar (101)" className="flex-1 min-w-[120px] px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
              <button type="submit" className="px-3 py-2 text-xs font-medium text-white bg-emerald-900 rounded-md cursor-pointer">Tambah</button>
            </form>
          )}
          <div className="divide-y divide-slate-200 text-sm">
            {rooms.length === 0 ? <p className="text-xs text-slate-500 py-2">Belum ada kamar.</p> : rooms.map((r) => (
              <div key={r.id} className="py-2.5 flex justify-between">
                <span className="font-medium text-slate-900 font-mono">Kamar {r.room_number}</span>
                <span className="text-xs text-slate-500">{r.dormitory_name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// ORANG TUA / WALI & RELASI SANTRI
// -----------------------------------------------------------------------------
export function ParentsView() {
  const [parents, setParents] = useState<ParentRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [linkParentId, setLinkParentId] = useState('');
  const [linkStudentId, setLinkStudentId] = useState('');
  const [linkType, setLinkType] = useState<'ayah' | 'ibu' | 'wali' | 'keluarga'>('wali');

  const load = useCallback(async () => {
    try {
      const [pRes, sRes] = await Promise.all([
        apiRequest<{ parents: ParentRecord[] }>('/api/parents'),
        apiRequest<{ students: StudentRecord[] }>('/api/students'),
      ]);
      setParents(pRes.parents);
      setStudents(sRes.students);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data wali.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addParent = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/parents', {
        method: 'POST',
        body: JSON.stringify({ fullName, phoneWhatsapp: phone, email }),
      });
      setFullName(''); setPhone(''); setEmail('');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan wali.'); }
  };

  const linkStudent = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(`/api/parents/${linkParentId}/link-student`, {
        method: 'POST',
        body: JSON.stringify({ studentId: linkStudentId, relationshipType: linkType, isPrimaryContact: true }),
      });
      setLinkParentId(''); setLinkStudentId('');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menautkan relasi.'); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Orang Tua / Wali</h1>
        <p className="mt-1 text-sm text-slate-600">Kelola kontak WhatsApp wali santri dan relasi many-to-many ke santri.</p>
      </div>
      {error && <div className="px-4 py-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">{error}</div>}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={addParent} className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Tambah Wali Santri</h2>
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nama lengkap wali" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          <div className="grid grid-cols-2 gap-3">
            <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="No. WhatsApp" className="px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (opsional)" className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-emerald-900 rounded-md cursor-pointer">Simpan Wali</button>
        </form>
        <form onSubmit={linkStudent} className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Tautkan Relasi Wali & Santri</h2>
          <select required value={linkParentId} onChange={(e) => setLinkParentId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
            <option value="">Pilih wali...</option>
            {parents.map((p) => <option key={p.id} value={p.id}>{p.full_name} ({p.phone_whatsapp})</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <select required value={linkStudentId} onChange={(e) => setLinkStudentId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="">Pilih santri...</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.nis})</option>)}
            </select>
            <select value={linkType} onChange={(e) => setLinkType(e.target.value as 'ayah' | 'ibu' | 'wali' | 'keluarga')} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="ayah">Ayah</option>
              <option value="ibu">Ibu</option>
              <option value="wali">Wali</option>
              <option value="keluarga">Keluarga</option>
            </select>
          </div>
          <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md cursor-pointer">Simpan Relasi</button>
        </form>
      </div>
      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">Nama Wali</th>
              <th className="py-3 px-4">WhatsApp</th>
              <th className="py-3 px-4">Santri Terhubung</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {parents.length === 0 ? (
              <tr><td colSpan={3} className="py-8 px-4 text-center text-slate-500 text-sm">Belum ada data orang tua / wali.</td></tr>
            ) : (
              parents.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 font-medium text-slate-900">{p.full_name}</td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700">{p.phone_whatsapp}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {p.students.length === 0
                      ? 'Belum ditautkan'
                      : p.students.map((st) => `${st.student_name} (${st.relationship_type})`).join(' · ')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// PENGGUNA & PERAN (ADMIN ONLY)
// -----------------------------------------------------------------------------
export function UsersView() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [dorms, setDorms] = useState<Dormitory[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleCode, setRoleCode] = useState<RoleCode>('petugas');
  const [dormId, setDormId] = useState('');

  const load = useCallback(async () => {
    try {
      const [uRes, mRes] = await Promise.all([
        apiRequest<{ users: UserRecord[] }>('/api/users'),
        apiRequest<{ dormitories: Dormitory[] }>('/api/master/overview'),
      ]);
      setUsers(uRes.users);
      setDorms(mRes.dormitories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          password,
          roleCode,
          assignedDormitoryId: roleCode === 'musyrif' && dormId ? dormId : null,
        }),
      });
      setFullName(''); setEmail(''); setPassword(''); setDormId('');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal membuat akun pengguna.'); }
  };

  const toggleActive = async (u: UserRecord) => {
    setError(null);
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.is_active }),
      });
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal mengubah status akun.'); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Pengguna & Peran</h1>
        <p className="mt-1 text-sm text-slate-600">Seluruh password di-hash dengan scrypt dan disimpan di tabel users pada Neon PostgreSQL.</p>
      </div>
      {error && <div className="px-4 py-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">{error}</div>}
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Tambah Akun Pengguna Baru</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nama lengkap" className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Kata sandi min. 8" className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          <select value={roleCode} onChange={(e) => setRoleCode(e.target.value as RoleCode)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
            {Object.entries(ROLE_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          {roleCode === 'musyrif' ? (
            <select value={dormId} onChange={(e) => setDormId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="">Asrama tugas...</option>
              {dorms.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          ) : (
            <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-emerald-900 rounded-md cursor-pointer">Buat Akun</button>
          )}
        </div>
        {roleCode === 'musyrif' && (
          <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-emerald-900 rounded-md cursor-pointer">Buat Akun Musyrif</button>
        )}
      </form>
      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">Nama / Email</th>
              <th className="py-3 px-4">Peran</th>
              <th className="py-3 px-4">Asrama Tugas</th>
              <th className="py-3 px-4">Login Terakhir</th>
              <th className="py-3 px-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-3 px-4">
                  <div className="font-medium text-slate-900">{u.full_name}</div>
                  <div className="text-xs text-slate-500 font-mono">{u.email}</div>
                </td>
                <td className="py-3 px-4 text-xs font-medium text-slate-700">{ROLE_LABELS[u.role_code]}</td>
                <td className="py-3 px-4 text-xs text-slate-600">{u.assigned_dormitory_name || '—'}</td>
                <td className="py-3 px-4 text-xs font-mono text-slate-500 tabular-nums">{formatDateTime(u.last_login_at)}</td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleActive(u)}
                    className={`text-xs font-semibold cursor-pointer ${u.is_active ? 'text-emerald-700 hover:text-red-700' : 'text-red-700 hover:text-emerald-700'}`}
                  >
                    {u.is_active ? 'Aktif' : 'Nonaktif'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// LOG NOTIFIKASI WHATSAPP
// -----------------------------------------------------------------------------
export function WhatsappLogsView() {
  const [logs, setLogs] = useState<WhatsappLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ logs: WhatsappLog[] }>('/api/notifications/whatsapp');
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat log WhatsApp.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleQueue = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/notifications/whatsapp', {
        method: 'POST',
        body: JSON.stringify({ recipientPhone: phone, messageBody: message, eventType: 'manual' }),
      });
      setPhone(''); setMessage('');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal mencatat antrean notifikasi.'); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Log Notifikasi WhatsApp</h1>
        <p className="mt-1 text-sm text-slate-600">Catatan antrean dan status pengiriman pesan ke wali santri pada tabel whatsapp_notification_logs.</p>
      </div>
      {error && <div className="px-4 py-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">{error}</div>}
      <form onSubmit={handleQueue} className="bg-white border border-slate-200 rounded-md p-5 flex flex-col sm:flex-row gap-3">
        <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Nomor WhatsApp tujuan" className="sm:w-52 px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
        <input required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Isi pesan pemberitahuan" className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md" />
        <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-emerald-900 rounded-md whitespace-nowrap shrink-0 cursor-pointer">Catat Antrean</button>
      </form>
      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[740px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">Waktu</th>
              <th className="py-3 px-4">Tujuan</th>
              <th className="py-3 px-4">Jenis / Paket</th>
              <th className="py-3 px-4">Pesan</th>
              <th className="py-3 px-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {logs.length === 0 ? (
              <tr><td colSpan={5} className="py-8 px-4 text-center text-slate-500">Belum ada log notifikasi WhatsApp.</td></tr>
            ) : logs.map((l) => (
              <tr key={l.id}>
                <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                <td className="py-3 px-4 font-mono text-xs text-slate-800">{l.recipient_phone}</td>
                <td className="py-3 px-4 text-xs text-slate-600">{l.event_type}{l.package_code ? ` · ${l.package_code}` : ''}</td>
                <td className="py-3 px-4 text-xs text-slate-700 max-w-md">{l.message_body}</td>
                <td className="py-3 px-4 text-right text-xs font-semibold text-slate-700">{l.delivery_status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// LOG AKTIVITAS (ADMIN ONLY)
// -----------------------------------------------------------------------------
export function ActivityLogsView() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ logs: ActivityLog[] }>('/api/activity-logs')
      .then((res) => setLogs(res.logs))
      .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat log aktivitas.'));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Log Aktivitas Sistem</h1>
        <p className="mt-1 text-sm text-slate-600">Jejak audit login, perubahan data, dan operasional paket yang tersimpan di Neon PostgreSQL.</p>
      </div>
      {error && <div className="px-4 py-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">{error}</div>}
      <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[740px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">Waktu</th>
              <th className="py-3 px-4">Pengguna</th>
              <th className="py-3 px-4">Aksi</th>
              <th className="py-3 px-4">Keterangan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {logs.length === 0 ? (
              <tr><td colSpan={4} className="py-8 px-4 text-center text-slate-500">Belum ada catatan aktivitas.</td></tr>
            ) : logs.map((l) => (
              <tr key={l.id}>
                <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                <td className="py-3 px-4 text-xs text-slate-800">{l.user_name || 'Sistem'}</td>
                <td className="py-3 px-4 font-mono text-xs text-slate-600">{l.action}</td>
                <td className="py-3 px-4 text-xs text-slate-700">{l.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
