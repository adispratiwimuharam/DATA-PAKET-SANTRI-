import { useEffect, useState } from 'react';
import { Check, Copy, Download, RefreshCw, Database, ExternalLink, Play } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { SCHEMA_TABLE_DOCS, formatDateTime, type NeonHealthResult } from '../lib/types.ts';

interface DatabaseGuideViewProps {
  health: NeonHealthResult | null;
  checking: boolean;
  onRecheck: () => void;
  onMigrated?: (updatedHealth: NeonHealthResult) => void;
  compactHeader?: boolean;
}

const GROUPS = [
  'Semua',
  'Autentikasi & Peran',
  'Master Akademik & Asrama',
  'Santri & Wali',
  'Operasional Paket',
  'Notifikasi & Audit',
] as const;

export function DatabaseGuideView({
  health,
  checking,
  onRecheck,
  onMigrated,
  compactHeader = false,
}: DatabaseGuideViewProps) {
  const [schemaSql, setSchemaSql] = useState<string>('');
  const [sqlLoading, setSqlLoading] = useState<boolean>(true);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [migrating, setMigrating] = useState<boolean>(false);
  const [migrateFeedback, setMigrateFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [activeGroup, setActiveGroup] = useState<string>('Semua');
  const [selectedTab, setSelectedTab] = useState<'panduan' | 'tabel' | 'sql'>('panduan');

  useEffect(() => {
    let active = true;
    setSqlLoading(true);
    apiRequest<{ filename: string; sql: string }>('/api/database/schema-sql')
      .then((res) => {
        if (active) {
          setSchemaSql(res.sql);
          setSqlError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setSqlError(err instanceof Error ? err.message : 'Gagal memuat file schema.sql');
        }
      })
      .finally(() => {
        if (active) setSqlLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRunMigration = async () => {
    setMigrating(true);
    setMigrateFeedback(null);
    try {
      const updated = await apiRequest<NeonHealthResult>('/api/database/migrate', {
        method: 'POST',
      });
      setMigrateFeedback({
        type: 'ok',
        text: `Migrasi berhasil: ${updated.tablesFound}/${updated.tablesExpected} tabel tersedia pada schema "${updated.schemaName}".`,
      });
      if (onMigrated) {
        onMigrated(updated);
      } else {
        onRecheck();
      }
    } catch (err) {
      setMigrateFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Migrasi schema simpak gagal dijalankan.',
      });
    } finally {
      setMigrating(false);
    }
  };

  const handleCopySql = async () => {
    if (!schemaSql) return;
    await navigator.clipboard.writeText(schemaSql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSql = () => {
    if (!schemaSql) return;
    const blob = new Blob([schemaSql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'simpak-neon-schema.sql';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const missingSet = new Set(health?.missingTables || []);
  const filteredTables =
    activeGroup === 'Semua'
      ? SCHEMA_TABLE_DOCS
      : SCHEMA_TABLE_DOCS.filter((t) => t.group === activeGroup);

  const schemaName = health?.schemaName || 'simpak';

  const connectionStateLabel = !health
    ? 'Memeriksa status...'
    : health.backendUnreachable
    ? 'Backend API tidak terjangkau'
    : !health.configured
    ? 'DATABASE_URL belum diatur'
    : !health.connected
    ? 'Koneksi gagal diuji'
    : !health.schemaReady
    ? 'Terhubung — migrasi belum lengkap'
    : 'Terhubung & siap digunakan';

  const connectionStateTone = !health
    ? 'text-slate-600'
    : health.connected && health.schemaReady
    ? 'text-emerald-700'
    : health.connected
    ? 'text-amber-700'
    : 'text-red-700';

  return (
    <div className="space-y-8">
      {!compactHeader && (
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-emerald-800 tracking-wide">
              Basis Data Utama · Neon PostgreSQL · Schema {schemaName}
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
              Koneksi Neon Console & Struktur Tabel
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Seluruh 15 tabel SIMPAK disimpan terpisah di dalam schema khusus <code className="font-mono text-slate-800">{schemaName}</code> agar aman dan tidak mengganggu tabel aplikasi lain di schema <code className="font-mono text-slate-800">public</code>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {health?.connected && !health.schemaReady && (
              <button
                type="button"
                onClick={handleRunMigration}
                disabled={migrating}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                {migrating ? 'Menjalankan Migrasi...' : 'Jalankan Migrasi Sekarang'}
              </button>
            )}
            <button
              type="button"
              onClick={onRecheck}
              disabled={checking}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                health?.connected && !health.schemaReady
                  ? 'text-slate-800 bg-white border border-slate-300 hover:bg-slate-50'
                  : 'text-white bg-emerald-900 hover:bg-emerald-800'
              }`}
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Menguji Koneksi...' : 'Uji Koneksi Neon'}
            </button>
          </div>
        </div>
      )}

      {/* Ringkasan Status Pemeriksaan Koneksi */}
      <div className="bg-white border border-slate-200 rounded-md grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Status Koneksi</p>
          <p className={`mt-1.5 text-sm font-semibold ${connectionStateTone}`}>
            {connectionStateLabel}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {health ? formatDateTime(health.checkedAt) : '—'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Tabel Ditemukan</p>
          <p className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {health ? `${health.tablesFound} / ${health.tablesExpected}` : '0 / 15'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono">
            Schema: {schemaName}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Konfigurasi Env</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">
            {health?.backendUnreachable
              ? 'Belum dapat diperiksa'
              : health?.configured
              ? 'DATABASE_URL tersedia'
              : 'DATABASE_URL kosong'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {health?.backendUnreachable
              ? 'Endpoint /api belum merespons'
              : health?.directConfigured
              ? 'DATABASE_URL_DIRECT tersedia'
              : 'Direct URL opsional belum diisi'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Object Storage Foto</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">
            {health?.storageConfigured ? 'Terkonfigurasi' : 'Mode URL HTTPS eksternal'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Base64 ditolak oleh schema SQL
          </p>
        </div>
      </div>

      {/* Feedback Migrasi atau Pesan Koneksi */}
      {migrateFeedback && (
        <div
          className={`px-5 py-4 rounded-md border text-sm ${
            migrateFeedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {migrateFeedback.text}
        </div>
      )}

      {health && (
        <div className="bg-white border border-slate-200 rounded-md px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
            <p className="text-sm text-slate-700 leading-relaxed">{health.message}</p>
          </div>
          {compactHeader && (
            <button
              type="button"
              onClick={onRecheck}
              disabled={checking}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              Uji Ulang
            </button>
          )}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
        <button
          type="button"
          onClick={() => setSelectedTab('panduan')}
          className={`px-4 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedTab === 'panduan'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Langkah Setup Neon
        </button>
        <button
          type="button"
          onClick={() => setSelectedTab('tabel')}
          className={`px-4 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedTab === 'tabel'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Relasi 15 Tabel
        </button>
        <button
          type="button"
          onClick={() => setSelectedTab('sql')}
          className={`px-4 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedTab === 'sql'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          File db/schema.sql
        </button>
      </div>

      {selectedTab === 'panduan' && (
        <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
          {[
            {
              step: '01',
              title: 'Isolasi Aman pada Schema Khusus simpak',
              body: 'SIMPAK membuat seluruh 15 tabel di dalam schema PostgreSQL bernama "simpak". Tabel aplikasi lain yang sudah ada di schema "public" pada project Neon Anda tetap aman dan tidak tersentuh.',
            },
            {
              step: '02',
              title: 'Konfigurasi DATABASE_URL di Secrets',
              body: 'Gunakan Pooled connection string (dengan akhiran -pooler) pada environment variable DATABASE_URL, dan Direct connection string pada DATABASE_URL_DIRECT untuk migrasi DDL.',
            },
            {
              step: '03',
              title: 'Jalankan Migrasi Tabel (Satu Klik atau SQL Editor)',
              body: 'Klik tombol "Jalankan Migrasi Sekarang" di atas, atau salin isi tab "File db/schema.sql" ke menu SQL Editor di Neon Console. Untuk memeriksa hasilnya di Neon Console, buka menu Tables lalu pilih schema "simpak".',
            },
            {
              step: '04',
              title: 'Buat Akun Administrator Pertama',
              body: 'Begitu 15/15 tabel tersedia di schema simpak, aplikasi langsung membuka formulir pembuatan akun Administrator pertama yang disimpan dengan hash password scrypt di tabel simpak.users.',
            },
          ].map((item) => (
            <div key={item.step} className="p-6 flex flex-col sm:flex-row gap-4 sm:gap-8">
              <div className="font-mono text-sm font-semibold text-emerald-800 tabular-nums w-10 shrink-0">
                {item.step}.
              </div>
              <div className="max-w-3xl">
                <h2 className="text-base font-semibold text-slate-900">{item.title}</h2>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{item.body}</p>
              </div>
            </div>
          ))}
          <div className="p-5 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <span>Dokumentasi lengkap tersedia di <code className="font-mono text-slate-800">db/DATABASE_DOCS.md</code>.</span>
            <a
              href="https://console.neon.tech"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-emerald-900 hover:underline whitespace-nowrap shrink-0"
            >
              Buka Neon Console
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

      {selectedTab === 'tabel' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {GROUPS.map((group) => (
              <button
                key={group}
                type="button"
                onClick={() => setActiveGroup(group)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeGroup === group
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                }`}
              >
                {group}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Nama Tabel</th>
                  <th className="py-3 px-4">Kelompok & Fungsi</th>
                  <th className="py-3 px-4">Foreign Keys</th>
                  <th className="py-3 px-4">Status di Neon</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredTables.map((tbl) => {
                  const isMissing = !health?.connected || missingSet.has(tbl.name);
                  return (
                    <tr key={tbl.name} className="hover:bg-slate-50/80 align-top">
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {schemaName}.{tbl.name}
                        </div>
                        <div className="mt-1 text-xs text-slate-500 font-mono">
                          PK: {tbl.primaryKey}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-sm">
                        <div className="text-xs text-slate-500">{tbl.group}</div>
                        <div className="mt-0.5 text-sm text-slate-800">{tbl.purpose}</div>
                        <div className="mt-1 text-xs text-slate-500">{tbl.notes}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        {tbl.foreignKeys.length === 0 ? (
                          <span className="text-xs text-slate-400">Tabel induk (tanpa FK)</span>
                        ) : (
                          <ul className="space-y-1">
                            {tbl.foreignKeys.map((fk) => (
                              <li key={fk} className="font-mono text-xs text-slate-700">
                                {fk}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium">
                        {!health?.connected ? (
                          <span className="text-slate-500">Belum terhubung</span>
                        ) : isMissing ? (
                          <span className="text-amber-700">Belum dibuat</span>
                        ) : (
                          <span className="text-emerald-700">Tersedia</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedTab === 'sql' && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-700 font-mono">
              db/schema.sql · schema {schemaName} (15 tabel)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySql}
                disabled={!schemaSql}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Disalin' : 'Salin SQL'}
              </button>
              <button
                type="button"
                onClick={handleDownloadSql}
                disabled={!schemaSql}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh .sql
              </button>
            </div>
          </div>
          {sqlLoading ? (
            <div className="p-6 text-sm text-slate-500">Memuat isi db/schema.sql...</div>
          ) : sqlError ? (
            <div className="p-6 text-sm text-red-700">{sqlError}</div>
          ) : (
            <pre className="p-5 text-xs font-mono text-slate-800 bg-slate-950/3 overflow-x-auto max-h-[540px] leading-relaxed">
              {schemaSql}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
