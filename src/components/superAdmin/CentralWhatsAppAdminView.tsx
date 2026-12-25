import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageSquare,
  KeyRound,
  FileText,
  Building2,
  BarChart3,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  Send,
  Plus,
  Edit3,
  Trash2,
  Save,
  ShieldCheck,
  Search,
} from 'lucide-react';
import {
  firestore,
  collection,
  doc,
  onSnapshot,
  setDoc,
  sanitizeForFirestore,
} from '../../services/firebase';
import { useTenant } from '../../context/TenantContext';
import {
  LibraryWhatsAppLimit,
  PlatformWhatsAppConfig,
  WhatsAppErrorReportItem,
  WhatsAppEventType,
  WhatsAppLog,
  WhatsAppTemplate,
} from '../../types';
import {
  buildDefaultPlatformWhatsAppConfig,
  fetchSuperAdminWhatsAppErrors,
  fetchSuperAdminWhatsAppStatus,
  saveSuperAdminWhatsAppConfig,
  SuperAdminWhatsAppStatus,
  testSuperAdminWhatsAppConnection,
  WHATSAPP_EVENT_LABELS,
} from '../../services/whatsappService';
import { COUNTRY_CODES } from '../../lib/phone';

type CentralTab = 'api' | 'templates' | 'usage' | 'reports';

const VARIABLE_CHIPS = [
  '{{libraryName}}',
  '{{studentName}}',
  '{{studentId}}',
  '{{planName}}',
  '{{seatNumber}}',
  '{{expiryDate}}',
  '{{dueAmount}}',
  '{{paidAmount}}',
  '{{paymentDate}}',
  '{{receiptNumber}}',
  '{{announcement}}',
];

export const CentralWhatsAppAdminView: React.FC<{
  showToast: (msg: string, type?: 'success' | 'error') => void;
}> = ({ showToast }) => {
  const { libraries, isSuperAdmin } = useTenant();

  const [activeTab, setActiveTab] = useState<CentralTab>('api');
  const [backendStatus, setBackendStatus] = useState<SuperAdminWhatsAppStatus | null>(null);
  const [errorsList, setErrorsList] = useState<WhatsAppErrorReportItem[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformWhatsAppConfig>(
    buildDefaultPlatformWhatsAppConfig()
  );
  const [limitsMap, setLimitsMap] = useState<Record<string, LibraryWhatsAppLimit>>({});
  const [aggByLibrary, setAggByLibrary] = useState<
    Record<string, { sent: number; delivered: number; failed: number; pending: number; skipped: number }>
  >({});

  const [loadingStatus, setLoadingStatus] = useState(false);
  const [savingApi, setSavingApi] = useState(false);
  const [testingApi, setTestingApi] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingLimitId, setSavingLimitId] = useState<string | null>(null);

  // Central API credential inputs (never saved to Firestore or localStorage)
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [apiVersion, setApiVersion] = useState('v21.0');
  const [testCountryCode, setTestCountryCode] = useState('+91');
  const [testRecipient, setTestRecipient] = useState('');
  const [testMessage, setTestMessage] = useState('LibraryPro centralized WhatsApp API test message.');

  // Templates state
  const [editingTemplate, setEditingTemplate] = useState<WhatsAppTemplate | null>(null);
  const [isNewTemplate, setIsNewTemplate] = useState(false);

  // Usage table filter & local edits
  const [usageSearch, setUsageSearch] = useState('');
  const [limitDrafts, setLimitDrafts] = useState<
    Record<string, { enabled: boolean; monthlyLimit: string; pricePerMessage: string }>
  >({});

  const refreshBackend = async () => {
    if (!isSuperAdmin) return;
    setLoadingStatus(true);
    try {
      const [status, errs] = await Promise.all([
        fetchSuperAdminWhatsAppStatus(),
        fetchSuperAdminWhatsAppErrors(),
      ]);
      setBackendStatus(status);
      setApiVersion(status.apiVersion || 'v21.0');
      setErrorsList(errs);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load central WhatsApp status.', 'error');
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    if (!isSuperAdmin) return;
    refreshBackend();

    const unsubPlatform = onSnapshot(
      doc(firestore, 'platform_whatsapp_config', 'default'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PlatformWhatsAppConfig;
          setPlatformConfig({
            ...buildDefaultPlatformWhatsAppConfig(),
            ...data,
            id: 'default',
          });
        }
      },
      () => {}
    );

    const unsubLimits = onSnapshot(
      collection(firestore, 'whatsapp_library_limits'),
      (snap) => {
        const next: Record<string, LibraryWhatsAppLimit> = {};
        snap.forEach((d) => {
          const data = d.data() as LibraryWhatsAppLimit;
          next[data.libraryId || d.id] = { ...data, id: d.id, libraryId: data.libraryId || d.id };
        });
        setLimitsMap(next);
      },
      () => {}
    );

    // Aggregate counts ONLY per library (never display student PII or message bodies)
    const unsubLogs = onSnapshot(
      collection(firestore, 'whatsapp_logs'),
      (snap) => {
        const map: Record<
          string,
          { sent: number; delivered: number; failed: number; pending: number; skipped: number }
        > = {};
        snap.forEach((d) => {
          const data = d.data() as Partial<WhatsAppLog>;
          if (!data.libraryId) return;
          if (!map[data.libraryId]) {
            map[data.libraryId] = { sent: 0, delivered: 0, failed: 0, pending: 0, skipped: 0 };
          }
          if (data.status === 'sent') map[data.libraryId].sent += 1;
          else if (data.status === 'failed') map[data.libraryId].failed += 1;
          else if (data.status === 'pending') map[data.libraryId].pending += 1;
          else if (data.status === 'skipped') map[data.libraryId].skipped += 1;

          if (data.deliveryStatus === 'delivered' || data.deliveryStatus === 'read') {
            map[data.libraryId].delivered += 1;
          }
        });
        setAggByLibrary(map);
      },
      () => {}
    );

    return () => {
      unsubPlatform();
      unsubLimits();
      unsubLogs();
    };
  }, [isSuperAdmin]);

  const totals = useMemo(() => {
    let sent = 0;
    let delivered = 0;
    let failed = 0;
    let pending = 0;
    let estRevenue = 0;

    libraries.forEach((lib) => {
      const counts = aggByLibrary[lib.id] || { sent: 0, delivered: 0, failed: 0, pending: 0, skipped: 0 };
      const price = limitsMap[lib.id]?.pricePerMessage ?? platformConfig.defaultPricePerMessage ?? 0.5;
      sent += counts.sent;
      delivered += counts.delivered;
      failed += counts.failed;
      pending += counts.pending;
      estRevenue += counts.sent * price;
    });

    return { sent, delivered, failed, pending, estRevenue };
  }, [libraries, aggByLibrary, limitsMap, platformConfig.defaultPricePerMessage]);

  const filteredLibraries = useMemo(() => {
    const q = usageSearch.trim().toLowerCase();
    return libraries.filter((l) => {
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q) ||
        l.ownerEmail.toLowerCase().includes(q)
      );
    });
  }, [libraries, usageSearch]);

  const handleSaveCentralCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumberId.trim() || !accessToken.trim()) {
      showToast('Phone Number ID and Permanent Access Token are required.', 'error');
      return;
    }
    setSavingApi(true);
    try {
      const res = await saveSuperAdminWhatsAppConfig({
        phoneNumberId: phoneNumberId.trim(),
        wabaId: wabaId.trim(),
        accessToken: accessToken.trim(),
        apiVersion: apiVersion.trim() || 'v21.0',
      });
      setBackendStatus(res.status);
      setPhoneNumberId('');
      setWabaId('');
      setAccessToken('');

      // Sync non-sensitive status metadata to Firestore
      await setDoc(
        doc(firestore, 'platform_whatsapp_config', 'default'),
        sanitizeForFirestore({
          ...platformConfig,
          id: 'default',
          isConfigured: res.status.configured,
          connectionStatus: res.status.connectionStatus,
          updatedAt: new Date().toISOString(),
          updatedBy: 'Super Admin',
        }),
        { merge: true }
      );
      showToast('Central WhatsApp Business Cloud API credentials saved securely on backend.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save credentials.', 'error');
    } finally {
      setSavingApi(false);
    }
  };

  const handleClearCentralCredentials = async () => {
    setSavingApi(true);
    try {
      const res = await saveSuperAdminWhatsAppConfig({ clear: true });
      setBackendStatus(res.status);
      await setDoc(
        doc(firestore, 'platform_whatsapp_config', 'default'),
        sanitizeForFirestore({
          ...platformConfig,
          id: 'default',
          isConfigured: false,
          connectionStatus: 'not_configured',
          updatedAt: new Date().toISOString(),
          updatedBy: 'Super Admin',
        }),
        { merge: true }
      );
      showToast('Central backend credentials cleared.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to clear credentials.', 'error');
    } finally {
      setSavingApi(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingApi(true);
    try {
      const res = await testSuperAdminWhatsAppConnection({
        recipientPhone: testRecipient.trim() || undefined,
        countryCode: testCountryCode,
        testMessage: testMessage.trim() || undefined,
      });
      setBackendStatus(res.status);
      await setDoc(
        doc(firestore, 'platform_whatsapp_config', 'default'),
        sanitizeForFirestore({
          ...platformConfig,
          id: 'default',
          isConfigured: res.status.configured,
          connectionStatus: res.status.connectionStatus,
          verifiedDisplayName: res.status.verifiedDisplayName,
          verifiedPhoneNumber: res.status.verifiedPhoneNumber,
          qualityRating: res.status.qualityRating,
          lastTestedAt: res.status.lastVerifiedAt || new Date().toISOString(),
          lastError: res.error || '',
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
      if (res.success) {
        showToast(
          res.messageSent
            ? 'API verified and test WhatsApp message sent!'
            : 'Meta WhatsApp Cloud API connection verified successfully.',
          'success'
        );
      } else {
        showToast(res.error || 'Verification failed.', 'error');
      }
      await refreshBackend();
    } catch (err: any) {
      showToast(err?.message || 'Connection test failed.', 'error');
    } finally {
      setTestingApi(false);
    }
  };

  const handleSaveTemplates = async (nextTemplates: WhatsAppTemplate[]) => {
    setSavingConfig(true);
    try {
      const next: PlatformWhatsAppConfig = {
        ...platformConfig,
        id: 'default',
        templates: nextTemplates,
        updatedAt: new Date().toISOString(),
        updatedBy: 'Super Admin',
      };
      await setDoc(doc(firestore, 'platform_whatsapp_config', 'default'), sanitizeForFirestore(next));
      setPlatformConfig(next);
      showToast('Approved templates updated platform-wide.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save templates.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveTemplateModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplate) return;
    if (!editingTemplate.name.trim() || !editingTemplate.body.trim()) {
      showToast('Template name and body are required.', 'error');
      return;
    }
    const clean: WhatsAppTemplate = {
      ...editingTemplate,
      updatedAt: new Date().toISOString(),
    };
    const nextList = isNewTemplate
      ? [...platformConfig.templates, clean]
      : platformConfig.templates.map((t) => (t.id === clean.id ? clean : t));
    await handleSaveTemplates(nextList);
    setEditingTemplate(null);
    setIsNewTemplate(false);
  };

  const handleDeleteTemplate = async (id: string) => {
    const nextList = platformConfig.templates.filter((t) => t.id !== id);
    await handleSaveTemplates(nextList);
  };

  const getDraftForLib = (libraryId: string) => {
    if (limitDrafts[libraryId]) return limitDrafts[libraryId];
    const existing = limitsMap[libraryId];
    return {
      enabled: existing ? existing.enabled !== false : true,
      monthlyLimit: String(existing?.monthlyLimit ?? platformConfig.defaultMonthlyLimit ?? 500),
      pricePerMessage: String(existing?.pricePerMessage ?? platformConfig.defaultPricePerMessage ?? 0.5),
    };
  };

  const handleSaveLibraryLimit = async (libraryId: string) => {
    const draft = getDraftForLib(libraryId);
    const monthlyLimit = Math.max(0, Math.floor(Number(draft.monthlyLimit) || 0));
    const pricePerMessage = Math.max(0, Number(draft.pricePerMessage) || 0);
    setSavingLimitId(libraryId);
    try {
      const payload: LibraryWhatsAppLimit = {
        id: libraryId,
        libraryId,
        enabled: draft.enabled,
        monthlyLimit,
        pricePerMessage,
        updatedAt: new Date().toISOString(),
        updatedBy: 'Super Admin',
      };
      await setDoc(doc(firestore, 'whatsapp_library_limits', libraryId), sanitizeForFirestore(payload));
      showToast('Library WhatsApp limit & pricing saved.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save library limit.', 'error');
    } finally {
      setSavingLimitId(null);
    }
  };

  const tabs: { id: CentralTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }[] = [
    { id: 'api', label: 'Central API Setup', icon: KeyRound },
    { id: 'templates', label: 'Approved Templates', icon: FileText, badge: platformConfig.templates.length },
    { id: 'usage', label: 'Library Usage & Limits', icon: Building2, badge: libraries.length },
    { id: 'reports', label: 'Reports & Errors', icon: BarChart3, badge: errorsList.length || undefined },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
              <MessageSquare className="w-5 h-5" />
            </span>
            Centralized WhatsApp Control
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Manage the single official Meta WhatsApp Business Cloud API powering all registered libraries. Library
            owners never see or enter API credentials.
          </p>
        </div>
        <button
          onClick={refreshBackend}
          disabled={loadingStatus}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* Persistent Setup Warning Banner when unconfigured */}
      {!backendStatus?.configured && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-amber-300">
              Action Required: Central WhatsApp Business API Not Configured
            </p>
            <p className="text-xs text-amber-200/80 mt-0.5">
              Library owners currently see “WhatsApp Service Setup Pending”. Enter your official Meta Phone Number ID
              and Permanent Access Token below (or set <code className="text-amber-100">WHATSAPP_PHONE_NUMBER_ID</code>{' '}
              and <code className="text-amber-100">WHATSAPP_ACCESS_TOKEN</code> environment variables on the server) to
              activate real delivery for all libraries.
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-800 pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-t-xl text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition ${
                active
                  ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
              {t.badge !== undefined && t.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    t.id === 'reports' ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CENTRAL API SETUP */}
      {activeTab === 'api' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Status & Credentials Form */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white">Meta Cloud API Credentials</h3>
                <p className="text-xs text-slate-400">Encrypted in server memory; never saved to client Firestore.</p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  backendStatus?.connectionStatus === 'connected'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : backendStatus?.configured
                    ? 'bg-blue-500/15 text-blue-400'
                    : 'bg-amber-500/15 text-amber-400'
                }`}
              >
                {backendStatus?.connectionStatus === 'connected' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                {backendStatus?.connectionStatus || 'not_configured'}
              </span>
            </div>

            {backendStatus?.configured && (
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-400">Source:</span>
                  <span className="text-slate-200 font-semibold uppercase">{backendStatus.source}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Phone Number ID:</span>
                  <span className="text-slate-200 font-mono">{backendStatus.phoneNumberIdMasked}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">WABA ID:</span>
                  <span className="text-slate-200 font-mono">{backendStatus.wabaIdMasked || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Graph API Version:</span>
                  <span className="text-slate-200 font-mono">{backendStatus.apiVersion}</span>
                </div>
                {backendStatus.verifiedDisplayName && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Verified Business:</span>
                    <span className="text-emerald-400 font-semibold">
                      {backendStatus.verifiedDisplayName} ({backendStatus.verifiedPhoneNumber})
                    </span>
                  </div>
                )}
                {backendStatus.volatileNotice && (
                  <p className="text-[11px] text-amber-300/90 pt-1.5 border-t border-slate-800">
                    Credentials entered here are encrypted in backend memory and reset on server restart. For permanent
                    production uptime, configure <code className="text-amber-200">WHATSAPP_*</code> server env vars.
                  </p>
                )}
              </div>
            )}

            <form onSubmit={handleSaveCentralCredentials} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Phone Number ID *</label>
                <input
                  type="text"
                  value={phoneNumberId}
                  onChange={(e) => setPhoneNumberId(e.target.value)}
                  placeholder="e.g. 123456789012345"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  WhatsApp Business Account ID (WABA ID)
                </label>
                <input
                  type="text"
                  value={wabaId}
                  onChange={(e) => setWabaId(e.target.value)}
                  placeholder="Optional WABA ID"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Permanent Access Token *</label>
                <input
                  type="password"
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder="EAAG..."
                  autoComplete="new-password"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Graph API Version</label>
                <input
                  type="text"
                  value={apiVersion}
                  onChange={(e) => setApiVersion(e.target.value)}
                  placeholder="v21.0"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingApi}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition disabled:opacity-50"
                >
                  {savingApi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save Central API
                </button>
                {backendStatus?.configured && backendStatus.source === 'super_admin' && (
                  <button
                    type="button"
                    onClick={handleClearCentralCredentials}
                    disabled={savingApi}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-rose-600/20 border border-slate-700 hover:border-rose-500/40 text-xs font-semibold text-rose-300 transition"
                  >
                    Clear
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Verify & Send Test Message */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                Verify Connection & Send Test
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Checks your Meta credentials live against Graph API and optionally sends a real test message.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-1">
                <label className="block text-xs font-semibold text-slate-300 mb-1">Code</label>
                <select
                  value={testCountryCode}
                  onChange={(e) => setTestCountryCode(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.iso} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Test Mobile (optional)
                </label>
                <input
                  type="tel"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Test Message Body</label>
              <textarea
                rows={3}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white resize-none"
              />
            </div>

            <button
              onClick={handleTestConnection}
              disabled={testingApi || !backendStatus?.configured}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition disabled:opacity-50"
            >
              {testingApi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {testRecipient.trim() ? 'Verify & Send Test Message' : 'Verify Meta API Connection'}
            </button>

            {backendStatus?.lastError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 flex items-start gap-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{backendStatus.lastError}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: APPROVED TEMPLATES */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-slate-400">
              Templates configured here are automatically shared across all libraries. Use placeholders like{' '}
              <code className="text-emerald-300">{'{{libraryName}}'}</code> so each message shows the correct library.
            </p>
            <button
              onClick={() => {
                setIsNewTemplate(true);
                setEditingTemplate({
                  id: `tpl_${Date.now()}`,
                  eventType: 'fee_due',
                  name: '',
                  language: 'en',
                  metaTemplateName: '',
                  category: 'UTILITY',
                  approvalStatus: 'approved',
                  enabled: true,
                  body: '',
                });
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0"
            >
              <Plus className="w-4 h-4" />
              New Template
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {platformConfig.templates.map((tpl) => (
              <div key={tpl.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-white">{tpl.name}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {WHATSAPP_EVENT_LABELS[tpl.eventType]?.en || tpl.eventType}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 uppercase">
                        {tpl.language}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          tpl.approvalStatus === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {tpl.approvalStatus || 'approved'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setIsNewTemplate(false);
                        setEditingTemplate({ ...tpl });
                      }}
                      className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
                      title="Edit template"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteTemplate(tpl.id)}
                      className="p-1.5 rounded-lg hover:bg-rose-500/15 text-slate-400 hover:text-rose-400"
                      title="Delete template"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-300 bg-slate-950/70 rounded-xl p-3 border border-slate-800/80 whitespace-pre-wrap">
                  {tpl.body}
                </p>
                {tpl.metaTemplateName && (
                  <p className="text-[11px] font-mono text-slate-500">Meta Template: {tpl.metaTemplateName}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: LIBRARY USAGE & LIMITS */}
      {activeTab === 'usage' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Per-Library WhatsApp Quotas & Pricing (INR)</h3>
              <p className="text-xs text-slate-400">Set monthly message limits (0 = unlimited) and pause/enable access per library.</p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={usageSearch}
                onChange={(e) => setUsageSearch(e.target.value)}
                placeholder="Search library..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/70 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Library</th>
                  <th className="px-3 py-3 text-center">Sent</th>
                  <th className="px-3 py-3 text-center">Delivered</th>
                  <th className="px-3 py-3 text-center">Failed</th>
                  <th className="px-3 py-3 text-center">Est. Cost</th>
                  <th className="px-3 py-3 text-center">Enabled</th>
                  <th className="px-3 py-3">Monthly Limit</th>
                  <th className="px-3 py-3">Price/Msg (₹)</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredLibraries.map((lib) => {
                  const counts = aggByLibrary[lib.id] || {
                    sent: 0,
                    delivered: 0,
                    failed: 0,
                    pending: 0,
                    skipped: 0,
                  };
                  const draft = getDraftForLib(lib.id);
                  const estCost = counts.sent * (Number(draft.pricePerMessage) || 0);
                  return (
                    <tr key={lib.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{lib.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{lib.code}</p>
                      </td>
                      <td className="px-3 py-3 text-center text-emerald-400 font-bold">{counts.sent}</td>
                      <td className="px-3 py-3 text-center text-blue-400 font-semibold">{counts.delivered}</td>
                      <td className="px-3 py-3 text-center text-rose-400 font-semibold">{counts.failed}</td>
                      <td className="px-3 py-3 text-center text-slate-200 font-semibold">₹{estCost.toFixed(2)}</td>
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={draft.enabled}
                          onChange={(e) =>
                            setLimitDrafts((prev) => ({
                              ...prev,
                              [lib.id]: { ...draft, enabled: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 accent-emerald-500"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          min={0}
                          value={draft.monthlyLimit}
                          onChange={(e) =>
                            setLimitDrafts((prev) => ({
                              ...prev,
                              [lib.id]: { ...draft, monthlyLimit: e.target.value },
                            }))
                          }
                          className="w-24 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          min={0}
                          step="0.05"
                          value={draft.pricePerMessage}
                          onChange={(e) =>
                            setLimitDrafts((prev) => ({
                              ...prev,
                              [lib.id]: { ...draft, pricePerMessage: e.target.value },
                            }))
                          }
                          className="w-20 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleSaveLibraryLimit(lib.id)}
                          disabled={savingLimitId === lib.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold disabled:opacity-50"
                        >
                          {savingLimitId === lib.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Save className="w-3 h-3" />
                          )}
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: REPORTS & ERRORS */}
      {activeTab === 'reports' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total Sent', value: totals.sent, color: 'text-emerald-400' },
              { label: 'Delivered', value: totals.delivered, color: 'text-blue-400' },
              { label: 'Failed', value: totals.failed, color: 'text-rose-400' },
              { label: 'Pending', value: totals.pending, color: 'text-amber-400' },
              { label: 'Est. Usage Value', value: `₹${totals.estRevenue.toFixed(2)}`, color: 'text-white' },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <p className="text-[11px] font-medium text-slate-400">{card.label}</p>
                <p className={`text-xl font-bold mt-1 ${card.color}`}>{card.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Recent Backend API Error Log</h3>
                <p className="text-xs text-slate-400">Sanitized delivery errors without student PII or access tokens.</p>
              </div>
              <button
                onClick={refreshBackend}
                className="text-xs font-semibold text-emerald-400 hover:underline"
              >
                Reload
              </button>
            </div>
            {errorsList.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
                No recent backend WhatsApp API errors recorded.
              </div>
            ) : (
              <div className="divide-y divide-slate-800">
                {errorsList.map((err) => (
                  <div key={err.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-300 font-semibold">{err.libraryId}</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">{err.eventType}</span>
                        {err.httpStatus && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400">
                            HTTP {err.httpStatus}
                          </span>
                        )}
                      </div>
                      <p className="text-rose-300 mt-1">{err.error}</p>
                    </div>
                    <span className="text-slate-500 shrink-0">
                      {err.createdAt ? new Date(err.createdAt).toLocaleString() : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Template Edit Modal */}
      {editingTemplate && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTemplateModal}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-bold text-white">
              {isNewTemplate ? 'Create Approved Template' : 'Edit Template'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Display Name *</label>
                <input
                  type="text"
                  value={editingTemplate.name}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Event Type</label>
                <select
                  value={editingTemplate.eventType}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, eventType: e.target.value as WhatsAppEventType })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                >
                  {(Object.keys(WHATSAPP_EVENT_LABELS) as WhatsAppEventType[]).map((ev) => (
                    <option key={ev} value={ev}>
                      {WHATSAPP_EVENT_LABELS[ev].en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Language</label>
                <select
                  value={editingTemplate.language}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, language: e.target.value as 'en' | 'hi' })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Approval Status</label>
                <select
                  value={editingTemplate.approvalStatus || 'approved'}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      approvalStatus: e.target.value as 'approved' | 'pending' | 'draft',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                >
                  <option value="approved">Approved</option>
                  <option value="pending">Pending Meta Review</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Meta Template Name</label>
              <input
                type="text"
                value={editingTemplate.metaTemplateName || ''}
                onChange={(e) => setEditingTemplate({ ...editingTemplate, metaTemplateName: e.target.value })}
                placeholder="e.g. library_fee_due_reminder"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Message Body *</label>
              <textarea
                rows={4}
                value={editingTemplate.body}
                onChange={(e) => setEditingTemplate({ ...editingTemplate, body: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {VARIABLE_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setEditingTemplate({ ...editingTemplate, body: `${editingTemplate.body} ${chip}` })}
                    className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-emerald-600/20 text-[10px] font-mono text-emerald-300"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={editingTemplate.enabled}
                onChange={(e) => setEditingTemplate({ ...editingTemplate, enabled: e.target.checked })}
                className="accent-emerald-500"
              />
              Template active for all libraries
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white disabled:opacity-50"
              >
                {savingConfig ? 'Saving...' : 'Save Template'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
