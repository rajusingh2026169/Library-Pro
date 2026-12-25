import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageSquare,
  GraduationCap,
  FileSpreadsheet,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Search,
} from 'lucide-react';
import {
  firestore,
  collection,
  getDocs,
} from '../../services/firebase';
import { useTenant } from '../../context/TenantContext';
import {
  DataTransferLog,
  StudentPortalAccount,
  StudentPortalRequest,
  WhatsAppLog,
  WhatsAppSettings,
} from '../../types';

interface LibraryFeatureStats {
  libraryId: string;
  libraryName: string;
  libraryCode: string;
  whatsappConfigured: boolean;
  whatsappStatus: string;
  whatsappSent: number;
  whatsappFailed: number;
  whatsappPending: number;
  studentAccountsActive: number;
  studentAccountsSuspended: number;
  pendingRequests: number;
  importsCount: number;
  exportsCount: number;
}

export const FeatureMonitoringView: React.FC = () => {
  const { libraries, isSuperAdmin } = useTenant();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statsByLibrary, setStatsByLibrary] = useState<Record<string, Omit<LibraryFeatureStats, 'libraryId' | 'libraryName' | 'libraryCode'>>>({});

  const loadAggregateMetrics = async () => {
    if (!isSuperAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [waSetSnap, waLogSnap, spAccSnap, spReqSnap, dtSnap] = await Promise.all([
        getDocs(collection(firestore, 'whatsapp_settings')),
        getDocs(collection(firestore, 'whatsapp_logs')),
        getDocs(collection(firestore, 'student_portal_accounts')),
        getDocs(collection(firestore, 'student_requests')),
        getDocs(collection(firestore, 'data_transfer_logs')),
      ]);

      const map: Record<string, Omit<LibraryFeatureStats, 'libraryId' | 'libraryName' | 'libraryCode'>> = {};
      const ensure = (libId: string) => {
        if (!map[libId]) {
          map[libId] = {
            whatsappConfigured: false,
            whatsappStatus: 'not_configured',
            whatsappSent: 0,
            whatsappFailed: 0,
            whatsappPending: 0,
            studentAccountsActive: 0,
            studentAccountsSuspended: 0,
            pendingRequests: 0,
            importsCount: 0,
            exportsCount: 0,
          };
        }
        return map[libId];
      };

      waSetSnap.forEach((d) => {
        const data = d.data() as Partial<WhatsAppSettings>;
        const entry = ensure(data.libraryId || d.id);
        entry.whatsappConfigured = Boolean(data.isConfigured);
        entry.whatsappStatus = data.connectionStatus || (data.isConfigured ? 'configured' : 'not_configured');
      });

      // Aggregate counts only — do not expose message content or student contact details
      waLogSnap.forEach((d) => {
        const data = d.data() as Partial<WhatsAppLog>;
        if (!data.libraryId) return;
        const entry = ensure(data.libraryId);
        if (data.status === 'sent') entry.whatsappSent += 1;
        else if (data.status === 'failed') entry.whatsappFailed += 1;
        else if (data.status === 'pending') entry.whatsappPending += 1;
      });

      // Aggregate counts only — do not expose student PII
      spAccSnap.forEach((d) => {
        const data = d.data() as Partial<StudentPortalAccount>;
        if (!data.libraryId) return;
        const entry = ensure(data.libraryId);
        if (data.status === 'active' && data.portalEnabled !== false) {
          entry.studentAccountsActive += 1;
        } else {
          entry.studentAccountsSuspended += 1;
        }
      });

      spReqSnap.forEach((d) => {
        const data = d.data() as Partial<StudentPortalRequest>;
        if (!data.libraryId) return;
        if (data.status === 'pending') {
          ensure(data.libraryId).pendingRequests += 1;
        }
      });

      dtSnap.forEach((d) => {
        const data = d.data() as Partial<DataTransferLog>;
        if (!data.libraryId) return;
        const entry = ensure(data.libraryId);
        if (data.type === 'import') entry.importsCount += 1;
        else if (data.type === 'export') entry.exportsCount += 1;
      });

      setStatsByLibrary(map);
    } catch (err: any) {
      console.error('Feature monitoring load error:', err);
      setError(err?.message || 'Unable to load platform feature usage counts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAggregateMetrics();
  }, [isSuperAdmin]);

  const rows = useMemo<LibraryFeatureStats[]>(() => {
    const q = search.trim().toLowerCase();
    return libraries
      .filter((lib) => {
        if (!q) return true;
        return (
          lib.name.toLowerCase().includes(q) ||
          lib.code.toLowerCase().includes(q)
        );
      })
      .map((lib) => {
        const agg = statsByLibrary[lib.id];
        return {
          libraryId: lib.id,
          libraryName: lib.name,
          libraryCode: lib.code,
          whatsappConfigured: agg?.whatsappConfigured || false,
          whatsappStatus: agg?.whatsappStatus || 'not_configured',
          whatsappSent: agg?.whatsappSent || 0,
          whatsappFailed: agg?.whatsappFailed || 0,
          whatsappPending: agg?.whatsappPending || 0,
          studentAccountsActive: agg?.studentAccountsActive || 0,
          studentAccountsSuspended: agg?.studentAccountsSuspended || 0,
          pendingRequests: agg?.pendingRequests || 0,
          importsCount: agg?.importsCount || 0,
          exportsCount: agg?.exportsCount || 0,
        };
      });
  }, [libraries, statsByLibrary, search]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        waConfigured: acc.waConfigured + (r.whatsappConfigured ? 1 : 0),
        waSent: acc.waSent + r.whatsappSent,
        waFailed: acc.waFailed + r.whatsappFailed,
        studentActive: acc.studentActive + r.studentAccountsActive,
        pendingReq: acc.pendingReq + r.pendingRequests,
        imports: acc.imports + r.importsCount,
        exports: acc.exports + r.exportsCount,
      }),
      { waConfigured: 0, waSent: 0, waFailed: 0, studentActive: 0, pendingReq: 0, imports: 0, exports: 0 }
    );
  }, [rows]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white">Platform Feature Usage Monitoring</h2>
          <p className="text-xs text-slate-400 mt-1">
            Aggregate usage metrics across libraries for WhatsApp Cloud API, Student Portal, and Excel Import/Export. No private student data is shown.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAggregateMetrics()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer self-start sm:self-auto"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh Counts
        </button>
      </div>

      {/* Privacy Notice */}
      <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-200 text-xs flex items-center gap-2.5">
        <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
        <span>Privacy-first view: displays aggregate counts and configuration status only. WhatsApp tokens remain strictly server-side.</span>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400">WhatsApp Reminders</span>
            <MessageSquare className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-white">{totals.waSent} Sent</p>
          <p className="text-[11px] text-slate-400">
            {totals.waConfigured} libraries configured • {totals.waFailed} failed
          </p>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400">Student Self-Service Portal</span>
            <GraduationCap className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="text-2xl font-black text-white">{totals.studentActive} Active Logins</p>
          <p className="text-[11px] text-slate-400">
            {totals.pendingReq} pending renewal / contact requests
          </p>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400">Excel Import / Export</span>
            <FileSpreadsheet className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-black text-white">{totals.imports + totals.exports} Transfers</p>
          <p className="text-[11px] text-slate-400">
            {totals.imports} imports • {totals.exports} exports
          </p>
        </div>
      </div>

      {/* Per-Library Aggregate Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-black text-white">Usage by Library Tenant</h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by library name or code..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-indigo-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading aggregate counts...
          </div>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">No libraries found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-3 px-3 font-bold">Library</th>
                  <th className="py-3 px-3 font-bold">WhatsApp API</th>
                  <th className="py-3 px-3 font-bold">Messages (S / F / P)</th>
                  <th className="py-3 px-3 font-bold">Portal Logins</th>
                  <th className="py-3 px-3 font-bold">Pending Reqs</th>
                  <th className="py-3 px-3 font-bold">Excel (Imp / Exp)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {rows.map((r) => (
                  <tr key={r.libraryId} className="hover:bg-slate-800/40">
                    <td className="py-3.5 px-3">
                      <p className="font-bold text-white">{r.libraryName}</p>
                      <p className="text-[10px] font-mono text-slate-400">{r.libraryCode}</p>
                    </td>
                    <td className="py-3.5 px-3">
                      {r.whatsappConfigured ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> {r.whatsappStatus}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px] font-bold">
                          Not Configured
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[11px]">
                      <span className="text-emerald-400">{r.whatsappSent}</span> /{' '}
                      <span className="text-rose-400">{r.whatsappFailed}</span> /{' '}
                      <span className="text-amber-300">{r.whatsappPending}</span>
                    </td>
                    <td className="py-3.5 px-3 text-[11px]">
                      <span className="text-indigo-300 font-bold">{r.studentAccountsActive} active</span>
                      {r.studentAccountsSuspended > 0 && (
                        <span className="text-slate-400 ml-1.5">({r.studentAccountsSuspended} suspended)</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[11px] text-amber-300 font-bold">
                      {r.pendingRequests}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[11px] text-slate-200">
                      {r.importsCount} / {r.exportsCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
