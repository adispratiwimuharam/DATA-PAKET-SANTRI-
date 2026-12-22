import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Database,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './lib/api.ts';
import {
  ROLE_LABELS,
  STATUS_LABELS,
  STATUS_TEXT_CLASS,
  formatDateTime,
  type AuthUser,
  type DashboardResponse,
  type NeonHealthResult,
} from './lib/types.ts';
import { DatabaseGuideView } from './components/DatabaseGuideView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { PackagesView } from './components/PackagesView.tsx';
import {
  ActivityLogsView,
  ParentsView,
  StudentsView,
  UnitsDormitoriesView,
  UsersView,
  WhatsappLogsView,
} from './components/MasterDataViews.tsx';

type NavKey =
  | 'dashboard'
  | 'packages'
  | 'students'
  | 'master'
  | 'parents'
  | 'whatsapp'
  | 'users'
  | 'activity'
  | 'schema';

interface NavItem {
  key: NavKey;
  label: string;
  icon: typeof LayoutDashboard;
  roles: AuthUser['roleCode'][];
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard, roles: ['admin', 'petugas', 'musyrif', 'santri', 'orang_tua'] },
  { key: 'packages', label: 'Paket', icon: Package, roles: ['admin', 'petugas', 'musyrif', 'santri', 'orang_tua'] },
  { key: 'students', label: 'Santri', icon: Users, roles: ['admin', 'petugas', 'musyrif'] },
  { key: 'master', label: 'Unit & Asrama', icon: Building2, roles: ['admin', 'petugas', 'musyrif'] },
  { key: 'parents', label: 'Wali Santri', icon: UserCheck, roles: ['admin', 'petugas'] },
  { key: 'whatsapp', label: 'Notifikasi WA', icon: MessageSquare, roles: ['admin', 'petugas'] },
  { key: 'users', label: 'Pengguna', icon: ShieldCheck, roles: ['admin'] },
  { key: 'activity', label: 'Log Aktivitas', icon: Activity, roles: ['admin'] },
  { key: 'schema', label: 'Skema Neon', icon: Database, roles: ['admin', 'petugas', 'musyrif'] },
];

export default function App() {
  const [health, setHealth] = useState<NeonHealthResult | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showPublicSchema, setShowPublicSchema] = useState(false);
  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await apiRequest<NeonHealthResult>('/api/health/db');
      setHealth(res);
    } catch {
      setHealth({
        configured: false,
        connected: false,
        schemaName: 'simpak',
        schemaReady: false,
        tablesFound: 0,
        tablesExpected: 15,
        missingTables: [],
        hasAdmin: false,
        storageConfigured: false,
        usingPooledHint: false,
        directConfigured: false,
        backendUnreachable: true,
        checkedAt: new Date().toISOString(),
        message: 'Backend API SIMPAK tidak dapat dijangkau (/api/health/db). Jika di-deploy ke Vercel, pastikan vercel.json ikut ter-commit, npm run build berhasil membuat api/index.js, dan redeploy project.',
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setDashboardLoading(true);
    setDashboardError(null);
    try {
      const res = await apiRequest<DashboardResponse>('/api/dashboard');
      setDashboard(res);
    } catch (err) {
      setDashboardError(err instanceof Error ? err.message : 'Gagal memuat ringkasan.');
    } finally {
      setDashboardLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user && activeNav === 'dashboard') {
      loadDashboard();
    }
  }, [user, activeNav, loadDashboard]);

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Tetap bersihkan sesi memori di sisi klien
    }
    setAuthToken(null);
    setUser(null);
    setDashboard(null);
    setActiveNav('dashboard');
    checkHealth();
  };

  // 1. Layar pemeriksaan awal
  if (!health && checkingHealth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="text-lg font-bold tracking-tight text-slate-900 font-display">SIMPAK</div>
          <p className="text-sm text-slate-600">Memeriksa koneksi database Neon PostgreSQL...</p>
        </div>
      </div>
    );
  }

  // 2. Neon belum dikonfigurasi, koneksi gagal, atau migrasi 15 tabel belum lengkap
  if (!health || !health.connected || !health.schemaReady) {
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-8">
          <div className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
            SIMPAK
          </div>
          <div className="text-xs text-slate-600 whitespace-nowrap shrink-0">
            {health?.backendUnreachable
              ? 'Backend API tidak terjangkau'
              : health?.configured
              ? 'Menunggu verifikasi skema Neon'
              : 'Menunggu konfigurasi DATABASE_URL'}
          </div>
        </header>
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
          <DatabaseGuideView
            health={health}
            checking={checkingHealth}
            onRecheck={checkHealth}
            onMigrated={(updated) => setHealth(updated)}
          />
        </main>
      </div>
    );
  }

  // 3. Jika pengguna membuka tampilan skema dari layar login/bootstrap
  if (!user && showPublicSchema) {
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-8">
          <div className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
            SIMPAK
          </div>
          <button
            type="button"
            onClick={() => setShowPublicSchema(false)}
            className="px-4 py-2 text-xs font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {health.hasAdmin ? 'Kembali ke Login' : 'Buat Akun Admin'}
          </button>
        </header>
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
          <DatabaseGuideView health={health} checking={checkingHealth} onRecheck={checkHealth} />
        </main>
      </div>
    );
  }

  // 4. Belum login -> First-Run Admin Bootstrap atau Login Neon
  if (!user) {
    return (
      <AuthScreen
        mode={health.hasAdmin ? 'login' : 'bootstrap'}
        health={health}
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
          setActiveNav('dashboard');
          checkHealth();
        }}
        onOpenSchemaGuide={() => setShowPublicSchema(true)}
      />
    );
  }

  const allowedNav = NAV_ITEMS.filter((item) => item.roles.includes(user.roleCode));
  const currentNavLabel = allowedNav.find((n) => n.key === activeNav)?.label || 'Ringkasan';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
            SIMPAK
          </span>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveNav(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-slate-900 truncate">{user.fullName}</div>
            <div className="text-slate-500 mt-0.5">{ROLE_LABELS[user.roleCode]}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Drawer Sidebar Mobile */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/40" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-64 bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-lg font-bold tracking-tight text-slate-900 font-display">SIMPAK</span>
              <button type="button" onClick={() => setSidebarOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {allowedNav.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.key);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md cursor-pointer ${
                      active ? 'bg-emerald-50 text-emerald-900' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-md cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Area Konten Utama */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 flex items-center gap-2 truncate">
              <span className="hidden sm:inline">SIMPAK</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-medium text-slate-900 truncate">{currentNavLabel}</span>
            </div>
          </div>
          <div className="text-xs text-slate-600 whitespace-nowrap shrink-0">
            {ROLE_LABELS[user.roleCode]}
            {user.assignedDormitoryName ? ` · ${user.assignedDormitoryName}` : ''}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
          {activeNav === 'dashboard' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                    Ringkasan Operasional
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Data dibaca langsung dari Neon PostgreSQL sesuai kewenangan akun {ROLE_LABELS[user.roleCode]}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav('packages')}
                  className="px-4 py-2.5 text-sm font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Buka Daftar Paket
                </button>
              </div>

              {dashboardError && (
                <div className="px-4 py-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">
                  {dashboardError}
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-md grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="p-5">
                  <p className="text-xs text-slate-500">Total Paket</p>
                  <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {dashboardLoading || !dashboard ? '—' : dashboard.stats.total}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Masuk hari ini: <span className="font-mono tabular-nums">{dashboard?.stats.today ?? 0}</span>
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Menunggu Diambil</p>
                  <p className="mt-1.5 text-2xl font-semibold text-amber-700 font-mono tabular-nums">
                    {dashboardLoading || !dashboard ? '—' : dashboard.stats.menungguAmbil + dashboard.stats.tibaAsrama}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Tiba di asrama & siap diambil
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Sudah Diserahkan</p>
                  <p className="mt-1.5 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
                    {dashboardLoading || !dashboard ? '—' : dashboard.stats.diserahkan}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Terverifikasi serah terima
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">
                    {dashboard?.stats.studentCount !== null ? 'Santri Aktif' : 'Bermasalah'}
                  </p>
                  <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {dashboardLoading || !dashboard
                      ? '—'
                      : dashboard.stats.studentCount !== null
                      ? dashboard.stats.studentCount
                      : dashboard.stats.bermasalah}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {dashboard?.stats.dormitoryCount !== null
                      ? `${dashboard?.stats.dormitoryCount} asrama · ${dashboard?.stats.pendingWaCount} antrean WA`
                      : 'Perlu perhatian petugas'}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-base font-semibold text-slate-900">Paket Terbaru</h2>
                <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[700px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Kode</th>
                        <th className="py-3 px-4">Santri</th>
                        <th className="py-3 px-4">Kurir</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Diterima</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {dashboardLoading ? (
                        <tr><td colSpan={5} className="py-6 px-4 text-slate-500">Memuat data...</td></tr>
                      ) : !dashboard || dashboard.recentPackages.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 px-4 text-center text-sm text-slate-500">
                            Belum ada paket yang tercatat pada Neon PostgreSQL.
                          </td>
                        </tr>
                      ) : (
                        dashboard.recentPackages.map((pkg) => (
                          <tr
                            key={pkg.id}
                            onClick={() => setActiveNav('packages')}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">{pkg.package_code}</td>
                            <td className="py-3 px-4 text-slate-900">{pkg.student_name}</td>
                            <td className="py-3 px-4 text-xs text-slate-600">{pkg.courier_name}</td>
                            <td className="py-3 px-4">
                              <span className={`text-xs font-semibold ${STATUS_TEXT_CLASS[pkg.current_status]}`}>
                                {STATUS_LABELS[pkg.current_status]}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 tabular-nums">
                              {formatDateTime(pkg.received_at)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeNav === 'packages' && <PackagesView user={user} />}
          {activeNav === 'students' && <StudentsView user={user} />}
          {activeNav === 'master' && <UnitsDormitoriesView user={user} />}
          {activeNav === 'parents' && <ParentsView />}
          {activeNav === 'whatsapp' && <WhatsappLogsView />}
          {activeNav === 'users' && <UsersView />}
          {activeNav === 'activity' && <ActivityLogsView />}
          {activeNav === 'schema' && (
            <DatabaseGuideView
              health={health}
              checking={checkingHealth}
              onRecheck={checkHealth}
              compactHeader
            />
          )}
        </main>
      </div>
    </div>
  );
}
