import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  IndianRupee,
  CalendarClock,
  Receipt,
  Megaphone,
  FileText,
  Copy,
  Check,
  Phone,
  Search,
  Edit3,
  Plus,
  Trash2,
  Save,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  X,
} from 'lucide-react';
import {
  firestore,
  doc,
  onSnapshot,
  setDoc,
  sanitizeForFirestore,
} from '../../services/firebase';
import { useTenant } from '../../context/TenantContext';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import {
  RRPayment,
  RRStudent,
  StudentPortalSettings,
  WhatsAppEventType,
  WhatsAppSettings,
  WhatsAppTemplate,
} from '../../types';
import {
  buildDefaultNotificationSettings,
  DEFAULT_NOTIFICATION_TEMPLATES,
  NOTIFICATION_EVENT_LABELS,
  renderMessageTemplate,
} from '../../services/whatsappService';
import { formatStoredMobile } from '../../lib/phone';

type AlertsTab = 'dues' | 'expiry' | 'payments' | 'announcements' | 'templates';

const TEMPLATE_VARS = [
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

function getDaysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export const WhatsAppNotificationsView: React.FC = () => {
  const { currentLibraryId, currentLibrary } = useTenant();
  const { language, hasPermission, addToast, currentUser } = useApp();
  const { students, payments } = useReadingRoom();
  const isHindi = language === 'hi';
  const canManage = hasPermission('OWNER') || hasPermission('LIBRARIAN');

  const notify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    addToast({
      type,
      title:
        type === 'success'
          ? isHindi
            ? 'सूचना'
            : 'Done'
          : type === 'error'
          ? isHindi
            ? 'त्रुटि'
            : 'Error'
          : isHindi
          ? 'जानकारी'
          : 'Notice',
      message,
    });
  };

  const [activeTab, setActiveTab] = useState<AlertsTab>('dues');
  const [templateLang, setTemplateLang] = useState<'en' | 'hi'>(isHindi ? 'hi' : 'en');
  const [searchQuery, setSearchQuery] = useState('');
  const [expiryFilter, setExpiryFilter] = useState<'soon' | 'expired' | 'all'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Saved templates (stored in existing library settings doc, zero external APIs)
  const [settingsDoc, setSettingsDoc] = useState<WhatsAppSettings>(() =>
    buildDefaultNotificationSettings(currentLibraryId || 'pending')
  );
  const [editingTemplate, setEditingTemplate] = useState<WhatsAppTemplate | null>(null);
  const [isNewTemplate, setIsNewTemplate] = useState(false);
  const [savingTemplates, setSavingTemplates] = useState(false);

  // Free internal announcement (displayed inside Student Portal)
  const [portalSettings, setPortalSettings] = useState<StudentPortalSettings | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  const libraryName = currentLibrary?.name || 'Your Library';

  useEffect(() => {
    if (!currentLibraryId) return;

    const unsubSettings = onSnapshot(
      doc(firestore, 'whatsapp_settings', currentLibraryId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as WhatsAppSettings;
          setSettingsDoc({
            ...buildDefaultNotificationSettings(currentLibraryId),
            ...data,
            id: currentLibraryId,
            libraryId: currentLibraryId,
            templates:
              Array.isArray(data.templates) && data.templates.length > 0
                ? data.templates
                : DEFAULT_NOTIFICATION_TEMPLATES.map((t) => ({ ...t })),
          });
        } else {
          setSettingsDoc(buildDefaultNotificationSettings(currentLibraryId));
        }
      },
      () => {}
    );

    const unsubPortal = onSnapshot(
      doc(firestore, 'student_portal_settings', currentLibraryId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as StudentPortalSettings;
          setPortalSettings(data);
          setAnnouncementDraft(data.announcementMessage || '');
        } else {
          setPortalSettings(null);
          setAnnouncementDraft('');
        }
      },
      () => {}
    );

    return () => {
      unsubSettings();
      unsubPortal();
    };
  }, [currentLibraryId]);

  const templates = settingsDoc.templates || DEFAULT_NOTIFICATION_TEMPLATES;

  const resolveTemplate = (eventType: WhatsAppEventType, lang: 'en' | 'hi'): WhatsAppTemplate | undefined => {
    return (
      templates.find((t) => t.eventType === eventType && t.language === lang && t.enabled) ||
      templates.find((t) => t.eventType === eventType && t.enabled) ||
      DEFAULT_NOTIFICATION_TEMPLATES.find((t) => t.eventType === eventType && t.language === lang) ||
      DEFAULT_NOTIFICATION_TEMPLATES.find((t) => t.eventType === eventType)
    );
  };

  const handleCopy = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      notify(`${label} copied to clipboard.`, 'success');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      notify('Unable to copy text. Please select and copy manually.', 'error');
    }
  };

  const buildStudentVars = (s: RRStudent) => ({
    libraryName,
    studentName: s.name,
    studentId: s.studentId,
    planName: s.planName,
    seatNumber: s.allottedSeatNumber || 'Unassigned',
    expiryDate: s.expiryDate || '—',
    dueAmount: s.dueAmount || 0,
    paidAmount: s.paidAmount || 0,
  });

  const buildPaymentVars = (p: RRPayment) => {
    const matchedStudent = students.find((s) => s.id === p.studentId);
    return {
      libraryName,
      studentName: p.studentName,
      studentId: p.studentCode,
      planName: p.planName,
      seatNumber: p.seatNumber || matchedStudent?.allottedSeatNumber || 'Unassigned',
      paidAmount: p.netAmount ?? p.amount,
      dueAmount: matchedStudent?.dueAmount ?? 0,
      paymentDate: p.paymentDate,
      receiptNumber: p.receiptNumber,
      expiryDate: p.periodEnd || matchedStudent?.expiryDate || '—',
    };
  };

  // Live Pending Fee Dues
  const pendingFeeStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students
      .filter((s) => Number(s.dueAmount || 0) > 0)
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          (s.mobile || '').includes(q) ||
          (s.allottedSeatNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.dueAmount || 0) - Number(a.dueAmount || 0));
  }, [students, searchQuery]);

  const totalPendingAmount = useMemo(
    () => students.reduce((sum, s) => sum + Math.max(0, Number(s.dueAmount || 0)), 0),
    [students]
  );

  // Live Membership Expiry Alerts (within 7 days or already expired)
  const expiryItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students
      .map((s) => ({ student: s, daysLeft: getDaysUntil(s.expiryDate) }))
      .filter((item) => item.daysLeft !== null && (item.daysLeft <= 7 || item.student.status === 'expired'))
      .filter((item) => {
        const d = item.daysLeft as number;
        if (expiryFilter === 'soon') return d >= 0 && d <= 7 && item.student.status !== 'expired';
        if (expiryFilter === 'expired') return d < 0 || item.student.status === 'expired';
        return true;
      })
      .filter(({ student: s }) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          (s.mobile || '').includes(q) ||
          (s.allottedSeatNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
  }, [students, searchQuery, expiryFilter]);

  const expiringSoonCount = useMemo(
    () =>
      students.filter((s) => {
        const d = getDaysUntil(s.expiryDate);
        return d !== null && d >= 0 && d <= 7 && s.status !== 'expired';
      }).length,
    [students]
  );

  const expiredCount = useMemo(
    () =>
      students.filter((s) => {
        const d = getDaysUntil(s.expiryDate);
        return (d !== null && d < 0) || s.status === 'expired';
      }).length,
    [students]
  );

  // Recent payment alerts
  const recentPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...payments]
      .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''))
      .filter((p) => {
        if (!q) return true;
        return (
          (p.studentName || '').toLowerCase().includes(q) ||
          (p.studentCode || '').toLowerCase().includes(q) ||
          (p.receiptNumber || '').toLowerCase().includes(q) ||
          (p.mobile || '').includes(q)
        );
      })
      .slice(0, 60);
  }, [payments, searchQuery]);

  // Save internal announcement to Student Portal settings (100% free, zero external API)
  const handleSaveAnnouncement = async (clear = false) => {
    if (!currentLibraryId || !canManage) return;
    setSavingAnnouncement(true);
    try {
      const nextMessage = clear ? '' : announcementDraft.trim();
      const payload: Partial<StudentPortalSettings> = {
        id: currentLibraryId,
        libraryId: currentLibraryId,
        portalEnabled: portalSettings?.portalEnabled ?? true,
        allowContactEditRequests: portalSettings?.allowContactEditRequests ?? true,
        allowRenewalRequests: portalSettings?.allowRenewalRequests ?? true,
        allowIdCardDownload: portalSettings?.allowIdCardDownload ?? true,
        allowReceiptPrint: portalSettings?.allowReceiptPrint ?? true,
        announcementMessage: nextMessage,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(
        doc(firestore, 'student_portal_settings', currentLibraryId),
        sanitizeForFirestore(payload),
        { merge: true }
      );
      if (clear) setAnnouncementDraft('');
      notify(
        clear
          ? isHindi
            ? 'लाइब्रेरी सूचना हटा दी गई।'
            : 'Internal announcement cleared.'
          : isHindi
          ? 'सूचना छात्र पोर्टल पर प्रकाशित कर दी गई।'
          : 'Announcement published to Student Portal.',
        'success'
      );
    } catch (err: any) {
      notify(err?.message || 'Failed to update announcement.', 'error');
    } finally {
      setSavingAnnouncement(false);
    }
  };

  // Persist edited templates
  const persistTemplates = async (nextTemplates: WhatsAppTemplate[], msg: string) => {
    if (!currentLibraryId || !canManage) return;
    setSavingTemplates(true);
    try {
      const payload: WhatsAppSettings = {
        id: currentLibraryId,
        libraryId: currentLibraryId,
        enabled: true,
        isConfigured: true,
        apiVersion: 'in-app',
        connectionStatus: 'connected',
        schedule: settingsDoc.schedule,
        templates: nextTemplates,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.displayName || 'Owner',
      };
      await setDoc(doc(firestore, 'whatsapp_settings', currentLibraryId), sanitizeForFirestore(payload));
      setSettingsDoc(payload);
      notify(msg, 'success');
    } catch (err: any) {
      notify(err?.message || 'Failed to save message templates.', 'error');
    } finally {
      setSavingTemplates(false);
    }
  };

  const handleSaveTemplateModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplate) return;
    if (!editingTemplate.name.trim() || !editingTemplate.body.trim()) {
      notify('Template name and message text are required.', 'error');
      return;
    }
    const clean: WhatsAppTemplate = {
      id: editingTemplate.id,
      eventType: editingTemplate.eventType,
      name: editingTemplate.name.trim(),
      language: editingTemplate.language,
      enabled: editingTemplate.enabled,
      body: editingTemplate.body.trim(),
      updatedAt: new Date().toISOString(),
    };
    const nextList = isNewTemplate
      ? [...templates, clean]
      : templates.map((t) => (t.id === clean.id ? clean : t));
    await persistTemplates(nextList, 'Message template saved.');
    setEditingTemplate(null);
    setIsNewTemplate(false);
  };

  const handleDeleteTemplate = async (id: string) => {
    const nextList = templates.filter((t) => t.id !== id);
    await persistTemplates(nextList, 'Template deleted.');
  };

  const handleResetTemplates = async () => {
    await persistTemplates(
      DEFAULT_NOTIFICATION_TEMPLATES.map((t) => ({ ...t })),
      'Default bilingual templates restored.'
    );
  };

  const tabs: { id: AlertsTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }[] = [
    {
      id: 'dues',
      label: isHindi ? 'बकाया फीस' : 'Pending Fees',
      icon: IndianRupee,
      badge: pendingFeeStudents.length || undefined,
    },
    {
      id: 'expiry',
      label: isHindi ? 'समाप्ति अलर्ट' : 'Expiry Alerts',
      icon: CalendarClock,
      badge: expiryItems.length || undefined,
    },
    {
      id: 'payments',
      label: isHindi ? 'भुगतान सूचना' : 'Payments',
      icon: Receipt,
      badge: recentPayments.length || undefined,
    },
    {
      id: 'announcements',
      label: isHindi ? 'घोषणाएँ' : 'Announcements',
      icon: Megaphone,
    },
    {
      id: 'templates',
      label: isHindi ? 'मैसेज टेम्पलेट' : 'Message Templates',
      icon: FileText,
    },
  ];

  return (
    <div className="space-y-5 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Bell className="w-5 h-5" />
            </span>
            {isHindi ? 'सूचनाएँ और रिमाइंडर' : 'Notifications & Alerts'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isHindi
              ? 'बकाया फीस, मेंबरशिप समाप्ति, भुगतान रसीद और छात्र पोर्टल घोषणाएँ एक ही जगह देखें — बिना किसी अतिरिक्त शुल्क के।'
              : 'Track pending fees, upcoming expiries, recent payments, internal announcements, and copy-ready message templates inside LibraryPro.'}
          </p>
        </div>

        {/* Template Language Switch */}
        <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTemplateLang('en')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              templateLang === 'en'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => setTemplateLang('hi')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              templateLang === 'hi'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            हिन्दी
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'कुल बकाया फीस' : 'Pending Fees'}
            </span>
            <IndianRupee className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            ₹{totalPendingAmount.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {pendingFeeStudents.length} {isHindi ? 'छात्र' : 'student(s)'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'जल्द समाप्त (7 दिन)' : 'Expiring in 7 Days'}
            </span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            {expiringSoonCount}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">{isHindi ? 'नवीनीकरण अलर्ट' : 'Renewal alerts'}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'समाप्त सदस्यताएँ' : 'Expired Members'}
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            {expiredCount}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">{isHindi ? 'सक्रिय फॉलो-अप' : 'Needs follow-up'}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'हाल के भुगतान' : 'Recorded Payments'}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            {payments.length}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">{isHindi ? 'रसीद तैयार' : 'Receipts ready'}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-700">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-t-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition border-b-2 ${
                active
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/30'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search bar for list tabs */}
      {(activeTab === 'dues' || activeTab === 'expiry' || activeTab === 'payments') && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isHindi ? 'नाम, छात्र आईडी, मोबाइल या सीट से खोजें...' : 'Search by student name, ID, mobile, seat, or receipt...'
              }
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>
          {activeTab === 'expiry' && (
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 self-start">
              {(
                [
                  { id: 'all', label: isHindi ? 'सभी' : 'All' },
                  { id: 'soon', label: isHindi ? '7 दिन में' : 'Expiring Soon' },
                  { id: 'expired', label: isHindi ? 'समाप्त' : 'Expired' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setExpiryFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    expiryFilter === f.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: PENDING FEES */}
      {activeTab === 'dues' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
          {pendingFeeStudents.length === 0 ? (
            <div className="p-10 text-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {isHindi ? 'कोई बकाया फीस नहीं है!' : 'All caught up — no pending fees!'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isHindi ? 'सभी छात्रों की फीस जमा है।' : 'Every matching student has a zero balance.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm min-w-[680px]">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-[11px] uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Saved Mobile</th>
                    <th className="px-4 py-3 font-semibold">Plan / Seat</th>
                    <th className="px-4 py-3 font-semibold">Due Amount</th>
                    <th className="px-4 py-3 font-semibold">Expiry Date</th>
                    <th className="px-4 py-3 font-semibold text-right">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                  {pendingFeeStudents.map((s) => {
                    const tpl = resolveTemplate('fee_due', templateLang);
                    const msgText = renderMessageTemplate(
                      tpl?.body || 'Dear {{studentName}}, pending fee ₹{{dueAmount}} at {{libraryName}}.',
                      buildStudentVars(s)
                    );
                    const copyKey = `due_${s.id}`;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-700/20">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                          <p className="text-[11px] text-slate-400 font-mono">{s.studentId}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {formatStoredMobile(s.mobile, s.countryCode)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          <p className="font-medium">{s.planName}</p>
                          <p className="text-[11px] text-slate-400">Seat: {s.allottedSeatNumber || 'Unassigned'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold text-xs">
                            ₹{Number(s.dueAmount || 0).toLocaleString('en-IN')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {s.expiryDate || '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {s.mobile && (
                              <a
                                href={`tel:${s.countryCode || '+91'}${s.mobile}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                              >
                                <Phone className="w-3.5 h-3.5" />
                                Call
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopy(copyKey, msgText, 'Fee reminder')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                            >
                              {copiedId === copyKey ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              {copiedId === copyKey ? 'Copied' : 'Copy Text'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: EXPIRY ALERTS */}
      {activeTab === 'expiry' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
          {expiryItems.length === 0 ? (
            <div className="p-10 text-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {isHindi ? 'कोई समाप्ति अलर्ट नहीं है।' : 'No membership expiry alerts found.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isHindi ? 'कोई भी सदस्यता अगले 7 दिनों में समाप्त नहीं हो रही।' : 'No matching memberships are expiring within 7 days.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm min-w-[680px]">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-[11px] uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Saved Mobile</th>
                    <th className="px-4 py-3 font-semibold">Plan / Seat</th>
                    <th className="px-4 py-3 font-semibold">Expiry Date</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                  {expiryItems.map(({ student: s, daysLeft }) => {
                    const isExpired = (daysLeft !== null && daysLeft < 0) || s.status === 'expired';
                    const tpl = resolveTemplate('membership_expiry', templateLang);
                    const msgText = renderMessageTemplate(
                      tpl?.body ||
                        'Hello {{studentName}}, your {{planName}} membership at {{libraryName}} expires on {{expiryDate}}.',
                      buildStudentVars(s)
                    );
                    const copyKey = `exp_${s.id}`;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-700/20">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                          <p className="text-[11px] text-slate-400 font-mono">{s.studentId}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {formatStoredMobile(s.mobile, s.countryCode)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          <p className="font-medium">{s.planName}</p>
                          <p className="text-[11px] text-slate-400">Seat: {s.allottedSeatNumber || 'Unassigned'}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-200">
                          {s.expiryDate || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              isExpired
                                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                : (daysLeft ?? 7) <= 1
                                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                : (daysLeft ?? 7) <= 3
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            {isExpired
                              ? 'Expired'
                              : daysLeft === 0
                              ? 'Expires Today'
                              : `${daysLeft} day(s) left`}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {s.mobile && (
                              <a
                                href={`tel:${s.countryCode || '+91'}${s.mobile}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                              >
                                <Phone className="w-3.5 h-3.5" />
                                Call
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopy(copyKey, msgText, 'Expiry reminder')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                            >
                              {copiedId === copyKey ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              {copiedId === copyKey ? 'Copied' : 'Copy Text'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: RECENT PAYMENT NOTIFICATIONS */}
      {activeTab === 'payments' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
          {recentPayments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {isHindi ? 'अभी कोई भुगतान रिकॉर्ड नहीं है।' : 'No payment records found yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm min-w-[680px]">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-[11px] uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Receipt</th>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Amount</th>
                    <th className="px-4 py-3 font-semibold">Method</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold text-right">Copy Confirmation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                  {recentPayments.map((p) => {
                    const tpl = resolveTemplate('payment_confirmation', templateLang);
                    const msgText = renderMessageTemplate(
                      tpl?.body ||
                        'Thank you {{studentName}}! Received ₹{{paidAmount}} on {{paymentDate}} at {{libraryName}}. Receipt: {{receiptNumber}}.',
                      buildPaymentVars(p)
                    );
                    const copyKey = `pay_${p.id}`;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-700/20">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          {p.receiptNumber}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{p.studentName}</p>
                          <p className="text-[11px] text-slate-400 font-mono">{p.studentCode}</p>
                        </td>
                        <td className="px-4 py-3 font-bold text-emerald-600 dark:text-emerald-400">
                          ₹{Number(p.netAmount ?? p.amount).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {p.paymentMethod}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {p.paymentDate}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleCopy(copyKey, msgText, 'Payment confirmation')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                          >
                            {copiedId === copyKey ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedId === copyKey ? 'Copied' : 'Copy Receipt'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FREE INTERNAL ANNOUNCEMENTS */}
      {activeTab === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <span className="p-2.5 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Megaphone className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'छात्र पोर्टल घोषणा' : 'Internal Library Announcement'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isHindi
                    ? 'यहाँ से प्रकाशित सूचना सभी छात्रों को उनके Student Portal में तुरंत दिखाई देगी।'
                    : 'Published notices appear instantly inside the Student Portal for all your students.'}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {isHindi ? 'सूचना संदेश' : 'Announcement Message'}
              </label>
              <textarea
                rows={5}
                value={announcementDraft}
                onChange={(e) => setAnnouncementDraft(e.target.value)}
                placeholder={
                  isHindi
                    ? 'उदाहरण: कल रविवार को लाइब्रेरी सुबह 8 बजे से रात 9 बजे तक खुली रहेगी।'
                    : 'e.g., Library timings tomorrow will be 8:00 AM to 9:00 PM.'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white resize-none"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSaveAnnouncement(false)}
                disabled={savingAnnouncement || !canManage || !announcementDraft.trim()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold disabled:opacity-50"
              >
                {savingAnnouncement ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {isHindi ? 'पोर्टल पर प्रकाशित करें' : 'Publish to Student Portal'}
              </button>

              {announcementDraft.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const tpl = resolveTemplate('announcement', templateLang);
                    const formatted = renderMessageTemplate(
                      tpl?.body || 'Important Notice from {{libraryName}}: {{announcement}}',
                      { libraryName, announcement: announcementDraft.trim() }
                    );
                    handleCopy('ann_copy', formatted, 'Announcement text');
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                >
                  {copiedId === 'ann_copy' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {isHindi ? 'कॉपी करें' : 'Copy Notice'}
                </button>
              )}

              {portalSettings?.announcementMessage && (
                <button
                  type="button"
                  onClick={() => handleSaveAnnouncement(true)}
                  disabled={savingAnnouncement || !canManage}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs sm:text-sm font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isHindi ? 'लाइव पोर्टल प्रीव्यू' : 'Live Student Portal Banner Preview'}
            </h3>
            {portalSettings?.announcementMessage ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2.5">
                <Megaphone className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <p className="font-bold text-xs uppercase tracking-wider text-amber-700 mb-0.5">
                    {libraryName} Notice
                  </p>
                  <p className="whitespace-pre-wrap">{portalSettings.announcementMessage}</p>
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                No active announcement published right now.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: REUSABLE MESSAGE TEMPLATES */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {isHindi
                ? 'अपने स्वयं के संदेश टेम्पलेट सहेजें और किसी भी छात्र के लिए एक क्लिक में कॉपी करें।'
                : 'Customize free bilingual message templates used for one-click copying in Pending Fees, Expiry Alerts, and Payments.'}
            </p>
            {canManage && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResetTemplates}
                  disabled={savingTemplates}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsNewTemplate(true);
                    setEditingTemplate({
                      id: `tpl_${Date.now()}`,
                      eventType: 'fee_due',
                      name: '',
                      language: templateLang,
                      enabled: true,
                      body: '',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Template
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{tpl.name}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                        {NOTIFICATION_EVENT_LABELS[tpl.eventType]?.[isHindi ? 'hi' : 'en'] || tpl.eventType}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 uppercase">
                        {tpl.language}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(tpl.id, tpl.body, 'Template')}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"
                      title="Copy template"
                    >
                      {copiedId === tpl.id ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                    </button>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewTemplate(false);
                            setEditingTemplate({ ...tpl });
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"
                          title="Edit template"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTemplate(tpl.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600"
                          title="Delete template"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60 whitespace-pre-wrap">
                  {tpl.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Template Edit Modal */}
      {editingTemplate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTemplateModal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isNewTemplate ? 'New Message Template' : 'Edit Message Template'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Template Name *
                </label>
                <input
                  type="text"
                  value={editingTemplate.name}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Category
                </label>
                <select
                  value={editingTemplate.eventType}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, eventType: e.target.value as WhatsAppEventType })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  {(Object.keys(NOTIFICATION_EVENT_LABELS) as WhatsAppEventType[]).map((ev) => (
                    <option key={ev} value={ev}>
                      {NOTIFICATION_EVENT_LABELS[ev].en}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Language</label>
              <select
                value={editingTemplate.language}
                onChange={(e) =>
                  setEditingTemplate({ ...editingTemplate, language: e.target.value as 'en' | 'hi' })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="en">English</option>
                <option value="hi">Hindi</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Message Text *
              </label>
              <textarea
                rows={4}
                value={editingTemplate.body}
                onChange={(e) => setEditingTemplate({ ...editingTemplate, body: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {TEMPLATE_VARS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setEditingTemplate({ ...editingTemplate, body: `${editingTemplate.body} ${v}` })}
                    className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-[10px] font-mono text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100"
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTemplates}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white disabled:opacity-50"
              >
                {savingTemplates ? 'Saving...' : 'Save Template'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
