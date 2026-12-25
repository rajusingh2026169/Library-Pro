import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageSquare,
  Send,
  SlidersHorizontal,
  History,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  Megaphone,
  Search,
  ShieldCheck,
  Clock,
  Users,
  Bell,
  IndianRupee,
  CalendarClock,
  Receipt,
  UserPlus,
  RotateCcw,
} from 'lucide-react';
import {
  firestore,
  collection,
  doc,
  query,
  where,
  onSnapshot,
  setDoc,
  sanitizeForFirestore,
} from '../../services/firebase';
import { useTenant } from '../../context/TenantContext';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import {
  PlatformWhatsAppConfig,
  RRStudent,
  WhatsAppEventType,
  WhatsAppLog,
  WhatsAppSettings,
  WhatsAppTemplate,
} from '../../types';
import {
  buildDefaultWhatsAppSettings,
  DEFAULT_WHATSAPP_TEMPLATES,
  fetchLibraryWhatsAppServiceStatus,
  hasValidWhatsAppConsent,
  LibraryWhatsAppServiceStatus,
  renderWhatsAppTemplate,
  sendWhatsAppMessageAndLog,
  WHATSAPP_EVENT_LABELS,
} from '../../services/whatsappService';
import { formatStoredMobile } from '../../lib/phone';

type OwnerWhatsAppTab = 'controls' | 'send' | 'history' | 'failed';

function getDaysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getTodayIso(): string {
  return new Date().toISOString().split('T')[0];
}

export const WhatsAppNotificationsView: React.FC = () => {
  const { currentLibraryId, currentLibrary } = useTenant();
  const { language, hasPermission, addToast, currentUser } = useApp();
  const { students } = useReadingRoom();
  const isHindi = language === 'hi';
  const canManage = hasPermission('OWNER') || hasPermission('LIBRARIAN');
  const notify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    addToast({
      type,
      title: type === 'success' ? 'WhatsApp' : type === 'error' ? 'WhatsApp Error' : 'WhatsApp Notice',
      message,
    });
  };

  const [activeTab, setActiveTab] = useState<OwnerWhatsAppTab>('controls');
  const [waSettings, setWaSettings] = useState<WhatsAppSettings>(() =>
    buildDefaultWhatsAppSettings(currentLibraryId || 'pending')
  );
  const [platformTemplates, setPlatformTemplates] = useState<WhatsAppTemplate[]>(DEFAULT_WHATSAPP_TEMPLATES);
  const [logs, setLogs] = useState<WhatsAppLog[]>([]);
  const [serviceStatus, setServiceStatus] = useState<LibraryWhatsAppServiceStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [preferredLang, setPreferredLang] = useState<'en' | 'hi'>(isHindi ? 'hi' : 'en');

  // Sending states
  const [sendingReminders, setSendingReminders] = useState(false);
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);

  // Announcement composer
  const [announcementText, setAnnouncementText] = useState('');
  const [announcementTarget, setAnnouncementTarget] = useState<'active' | 'all' | 'expired'>('active');
  const [announcementLang, setAnnouncementLang] = useState<'en' | 'hi'>(isHindi ? 'hi' : 'en');

  // Filters
  const [historyFilter, setHistoryFilter] = useState<'all' | 'sent' | 'failed' | 'skipped'>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('all');

  const libraryName = currentLibrary?.name || 'Your Library';

  const loadServiceStatus = async () => {
    if (!currentLibraryId) return;
    setStatusLoading(true);
    setStatusError(null);
    try {
      const data = await fetchLibraryWhatsAppServiceStatus(currentLibraryId);
      setServiceStatus(data);
    } catch (err: any) {
      setStatusError(err?.message || 'Unable to check WhatsApp service availability.');
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    if (!currentLibraryId) return;
    loadServiceStatus();

    const unsubSettings = onSnapshot(
      doc(firestore, 'whatsapp_settings', currentLibraryId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as WhatsAppSettings;
          setWaSettings({
            ...buildDefaultWhatsAppSettings(currentLibraryId),
            ...data,
            id: currentLibraryId,
            libraryId: currentLibraryId,
          });
        } else {
          setWaSettings(buildDefaultWhatsAppSettings(currentLibraryId));
        }
      },
      () => {
        // non-blocking
      }
    );

    const unsubPlatform = onSnapshot(
      doc(firestore, 'platform_whatsapp_config', 'default'),
      (snap) => {
        if (snap.exists()) {
          const pData = snap.data() as PlatformWhatsAppConfig;
          if (Array.isArray(pData.templates) && pData.templates.length > 0) {
            setPlatformTemplates(pData.templates);
          }
        }
      },
      () => {
        // fallback to built-in defaults
      }
    );

    const unsubLogs = onSnapshot(
      query(collection(firestore, 'whatsapp_logs'), where('libraryId', '==', currentLibraryId)),
      (snap) => {
        const list: WhatsAppLog[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<WhatsAppLog, 'id'>) }));
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setLogs(list);
      },
      () => {
        // non-blocking
      }
    );

    return () => {
      unsubSettings();
      unsubPlatform();
      unsubLogs();
    };
  }, [currentLibraryId]);

  const existingSentEventKeys = useMemo(() => {
    const keys = new Set<string>();
    logs.forEach((l) => {
      if (l.status === 'sent' && l.eventKey) keys.add(l.eventKey);
    });
    return keys;
  }, [logs]);

  const consentStats = useMemo(() => {
    let consented = 0;
    let withdrawn = 0;
    let notAsked = 0;
    students.forEach((s) => {
      if (hasValidWhatsAppConsent(s)) consented += 1;
      else if (s.whatsappConsentStatus === 'withdrawn') withdrawn += 1;
      else notAsked += 1;
    });
    return { total: students.length, consented, withdrawn, notAsked };
  }, [students]);

  const stats = useMemo(() => {
    let sent = 0;
    let delivered = 0;
    let failed = 0;
    let skipped = 0;
    logs.forEach((l) => {
      if (l.status === 'sent') sent += 1;
      if (l.deliveryStatus === 'delivered' || l.deliveryStatus === 'read') delivered += 1;
      if (l.status === 'failed') failed += 1;
      if (l.status === 'skipped') skipped += 1;
    });
    return { sent, delivered, failed, skipped, total: logs.length };
  }, [logs]);

  const failedLogs = useMemo(() => logs.filter((l) => l.status === 'failed'), [logs]);

  const filteredHistoryLogs = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return logs.filter((l) => {
      if (historyFilter !== 'all' && l.status !== historyFilter) return false;
      if (selectedStudentId !== 'all' && l.studentId !== selectedStudentId) return false;
      if (!q) return true;
      return (
        (l.studentName || '').toLowerCase().includes(q) ||
        (l.studentCode || '').toLowerCase().includes(q) ||
        (l.mobile || '').toLowerCase().includes(q) ||
        (l.messageBody || '').toLowerCase().includes(q) ||
        (l.errorMessage || '').toLowerCase().includes(q)
      );
    });
  }, [logs, historyFilter, historySearch, selectedStudentId]);

  const resolveTemplate = (eventType: WhatsAppEventType, lang: 'en' | 'hi'): WhatsAppTemplate | undefined => {
    return (
      platformTemplates.find((t) => t.eventType === eventType && t.language === lang && t.enabled) ||
      platformTemplates.find((t) => t.eventType === eventType && t.enabled) ||
      DEFAULT_WHATSAPP_TEMPLATES.find((t) => t.eventType === eventType && t.language === lang) ||
      DEFAULT_WHATSAPP_TEMPLATES.find((t) => t.eventType === eventType)
    );
  };

  // Compute due & expiry reminder queue using ONLY saved student mobile numbers & consent
  const reminderPreview = useMemo(() => {
    const today = getTodayIso();
    const expiryTargets: { student: RRStudent; daysLeft: number; eventKey: string }[] = [];
    const feeDueTargets: { student: RRStudent; eventKey: string }[] = [];
    let skippedNoConsent = 0;
    let alreadySentToday = 0;

    students.forEach((s) => {
      const daysLeft = getDaysUntil(s.expiryDate);
      const isExpiryMatch = daysLeft !== null && [7, 3, 1].includes(daysLeft);
      const isFeeDue = Number(s.dueAmount || 0) > 0;

      if (!isExpiryMatch && !isFeeDue) return;
      if (!hasValidWhatsAppConsent(s)) {
        skippedNoConsent += 1;
        return;
      }

      if (isExpiryMatch && waSettings.schedule.autoExpiry !== false) {
        const key = `membership_expiry_${s.id}_d${daysLeft}_${today}`;
        if (existingSentEventKeys.has(key)) {
          alreadySentToday += 1;
        } else {
          expiryTargets.push({ student: s, daysLeft: daysLeft as number, eventKey: key });
        }
      }

      if (isFeeDue && waSettings.schedule.autoFeeDue !== false) {
        const key = `fee_due_${s.id}_${today}`;
        if (existingSentEventKeys.has(key)) {
          alreadySentToday += 1;
        } else {
          feeDueTargets.push({ student: s, eventKey: key });
        }
      }
    });

    return {
      expiryTargets,
      feeDueTargets,
      totalEligible: expiryTargets.length + feeDueTargets.length,
      skippedNoConsent,
      alreadySentToday,
    };
  }, [students, waSettings.schedule.autoExpiry, waSettings.schedule.autoFeeDue, existingSentEventKeys]);

  // Announcement target preview
  const announcementPreview = useMemo(() => {
    const pool = students.filter((s) => {
      if (announcementTarget === 'active') return s.status === 'active';
      if (announcementTarget === 'expired') return s.status === 'expired';
      return true;
    });
    const eligible = pool.filter((s) => hasValidWhatsAppConsent(s));
    return {
      poolCount: pool.length,
      eligible,
      skippedNoConsent: pool.length - eligible.length,
    };
  }, [students, announcementTarget]);

  const persistSettings = async (next: WhatsAppSettings, successMsg?: string) => {
    if (!currentLibraryId || !canManage) return;
    setSaving(true);
    try {
      const payload: WhatsAppSettings = {
        id: currentLibraryId,
        libraryId: currentLibraryId,
        enabled: next.enabled,
        isConfigured: next.isConfigured,
        apiVersion: next.apiVersion,
        connectionStatus: next.connectionStatus,
        schedule: next.schedule,
        templates: next.templates,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.displayName || 'Owner',
      };
      await setDoc(doc(firestore, 'whatsapp_settings', currentLibraryId), sanitizeForFirestore(payload));
      setWaSettings(payload);
      if (successMsg) notify(successMsg, 'success');
    } catch (err: any) {
      notify(err?.message || 'Failed to save WhatsApp preference.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMaster = () => {
    const nextEnabled = !waSettings.enabled;
    persistSettings(
      { ...waSettings, enabled: nextEnabled },
      nextEnabled
        ? isHindi
          ? 'WhatsApp रिमाइंडर चालू कर दिए गए हैं।'
          : 'WhatsApp reminders turned ON.'
        : isHindi
        ? 'WhatsApp रिमाइंडर बंद कर दिए गए हैं।'
        : 'WhatsApp reminders turned OFF.'
    );
  };

  const handleToggleEvent = (
    key:
      | 'autoFeeDue'
      | 'autoExpiry'
      | 'autoPaymentConfirm'
      | 'autoReceipt'
      | 'autoRenewal'
      | 'autoRegistration'
      | 'autoAnnouncements',
    label: string
  ) => {
    const nextVal = !waSettings.schedule[key];
    persistSettings(
      {
        ...waSettings,
        schedule: {
          ...waSettings.schedule,
          [key]: nextVal,
        },
      },
      `${label}: ${nextVal ? 'ON' : 'OFF'}`
    );
  };

  const handleRunDueAndExpiryReminders = async () => {
    if (!currentLibraryId) return;
    if (!waSettings.enabled) {
      notify(
        isHindi ? 'पहले WhatsApp रिमाइंडर चालू करें।' : 'Turn ON WhatsApp Reminders first.',
        'error'
      );
      return;
    }
    if (!serviceStatus?.serviceAvailable) {
      notify(
        serviceStatus?.statusLabel === 'paused_by_admin'
          ? 'WhatsApp service is currently paused for your library.'
          : 'WhatsApp service is pending activation by the platform administrator. No messages were sent.',
        'error'
      );
      return;
    }
    if (reminderPreview.totalEligible === 0) {
      notify(
        isHindi
          ? 'अभी भेजने के लिए कोई योग्य रिमाइंडर नहीं है।'
          : 'No eligible reminders waiting to be sent today.',
        'info'
      );
      return;
    }

    setSendingReminders(true);
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    const localSentKeys = new Set(existingSentEventKeys);

    try {
      const expiryTpl = resolveTemplate('membership_expiry', preferredLang);
      for (const item of reminderPreview.expiryTargets) {
        const s = item.student;
        const msg = renderWhatsAppTemplate(
          expiryTpl?.body ||
            'Hello {{studentName}}, your {{planName}} membership at {{libraryName}} expires on {{expiryDate}}.',
          {
            libraryName,
            studentName: s.name,
            studentId: s.studentId,
            planName: s.planName,
            seatNumber: s.allottedSeatNumber || 'Unassigned',
            expiryDate: s.expiryDate,
            dueAmount: s.dueAmount,
          }
        );
        const res = await sendWhatsAppMessageAndLog({
          libraryId: currentLibraryId,
          studentId: s.id,
          studentCode: s.studentId,
          studentName: s.name,
          mobile: s.mobile,
          countryCode: s.countryCode || '+91',
          whatsappConsent: s.whatsappConsent,
          whatsappConsentStatus: s.whatsappConsentStatus,
          eventType: 'membership_expiry',
          eventKey: item.eventKey,
          templateId: expiryTpl?.id,
          templateName: expiryTpl?.name,
          metaTemplateName: expiryTpl?.metaTemplateName,
          language: expiryTpl?.language || preferredLang,
          messageBody: msg,
          mode: 'text',
          existingEventKeys: localSentKeys,
          sentBy: currentUser?.displayName || 'Owner',
        });
        if (res.ok) {
          sent += 1;
          localSentKeys.add(item.eventKey);
        } else if (res.skipped) {
          skipped += 1;
        } else {
          failed += 1;
        }
      }

      const feeTpl = resolveTemplate('fee_due', preferredLang);
      for (const item of reminderPreview.feeDueTargets) {
        const s = item.student;
        const msg = renderWhatsAppTemplate(
          feeTpl?.body ||
            'Dear {{studentName}}, your pending library fee of ₹{{dueAmount}} at {{libraryName}} is due. Please clear the payment soon.',
          {
            libraryName,
            studentName: s.name,
            studentId: s.studentId,
            planName: s.planName,
            seatNumber: s.allottedSeatNumber || 'Unassigned',
            expiryDate: s.expiryDate,
            dueAmount: s.dueAmount,
          }
        );
        const res = await sendWhatsAppMessageAndLog({
          libraryId: currentLibraryId,
          studentId: s.id,
          studentCode: s.studentId,
          studentName: s.name,
          mobile: s.mobile,
          countryCode: s.countryCode || '+91',
          whatsappConsent: s.whatsappConsent,
          whatsappConsentStatus: s.whatsappConsentStatus,
          eventType: 'fee_due',
          eventKey: item.eventKey,
          templateId: feeTpl?.id,
          templateName: feeTpl?.name,
          metaTemplateName: feeTpl?.metaTemplateName,
          language: feeTpl?.language || preferredLang,
          messageBody: msg,
          mode: 'text',
          existingEventKeys: localSentKeys,
          sentBy: currentUser?.displayName || 'Owner',
        });
        if (res.ok) {
          sent += 1;
          localSentKeys.add(item.eventKey);
        } else if (res.skipped) {
          skipped += 1;
        } else {
          failed += 1;
        }
      }

      await loadServiceStatus();
      if (sent > 0 && failed === 0) {
        notify(`Sent ${sent} WhatsApp reminder(s). Skipped: ${skipped}.`, 'success');
      } else if (sent > 0 && failed > 0) {
        notify(`Sent ${sent}, failed ${failed}, skipped ${skipped}. Check Failed Reports.`, 'info');
      } else {
        notify(`No reminders delivered. Failed: ${failed}, skipped: ${skipped}.`, 'error');
      }
    } finally {
      setSendingReminders(false);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentLibraryId) return;
    if (!announcementText.trim()) {
      notify('Please enter your announcement message.', 'error');
      return;
    }
    if (!waSettings.enabled || waSettings.schedule.autoAnnouncements === false) {
      notify('Turn ON WhatsApp Reminders and Announcements in Controls first.', 'error');
      return;
    }
    if (!serviceStatus?.serviceAvailable) {
      notify(
        serviceStatus?.statusLabel === 'paused_by_admin'
          ? 'WhatsApp service is currently paused for your library.'
          : 'WhatsApp service is pending activation by the platform administrator. No messages were sent.',
        'error'
      );
      return;
    }
    if (announcementPreview.eligible.length === 0) {
      notify('No students with active WhatsApp consent match the selected audience.', 'error');
      return;
    }

    setSendingAnnouncement(true);
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    const today = getTodayIso();
    const tpl = resolveTemplate('announcement', announcementLang);
    const localSentKeys = new Set(existingSentEventKeys);

    try {
      for (const s of announcementPreview.eligible) {
        const eventKey = `announcement_${s.id}_${today}_${announcementText.trim().slice(0, 24).replace(/\W+/g, '_')}`;
        const msg = renderWhatsAppTemplate(
          tpl?.body || 'Important Notice from {{libraryName}}: {{announcement}}',
          {
            libraryName,
            studentName: s.name,
            announcement: announcementText.trim(),
          }
        );
        const res = await sendWhatsAppMessageAndLog({
          libraryId: currentLibraryId,
          studentId: s.id,
          studentCode: s.studentId,
          studentName: s.name,
          mobile: s.mobile,
          countryCode: s.countryCode || '+91',
          whatsappConsent: s.whatsappConsent,
          whatsappConsentStatus: s.whatsappConsentStatus,
          eventType: 'announcement',
          eventKey,
          templateId: tpl?.id,
          templateName: tpl?.name,
          metaTemplateName: tpl?.metaTemplateName,
          language: announcementLang,
          messageBody: msg,
          mode: 'text',
          existingEventKeys: localSentKeys,
          sentBy: currentUser?.displayName || 'Owner',
        });
        if (res.ok) {
          sent += 1;
          localSentKeys.add(eventKey);
        } else if (res.skipped) {
          skipped += 1;
        } else {
          failed += 1;
        }
      }

      await loadServiceStatus();
      if (sent > 0) {
        setAnnouncementText('');
      }
      if (sent > 0 && failed === 0) {
        notify(
          `Announcement sent to ${sent} consented student(s). Skipped unconsented: ${announcementPreview.skippedNoConsent}.`,
          'success'
        );
      } else if (sent > 0 && failed > 0) {
        notify(`Sent ${sent}, failed ${failed}, skipped ${skipped}. Check Failed Reports.`, 'info');
      } else {
        notify(`Announcement failed (${failed} failed, ${skipped} skipped).`, 'error');
      }
    } finally {
      setSendingAnnouncement(false);
    }
  };

  const handleRetryFailedLog = async (log: WhatsAppLog) => {
    if (!currentLibraryId || !log.studentId) {
      notify('Cannot retry: student record link missing.', 'error');
      return;
    }
    const student = students.find((s) => s.id === log.studentId);
    if (!student) {
      notify('Student record not found.', 'error');
      return;
    }
    if (!hasValidWhatsAppConsent(student)) {
      notify('Cannot retry: student does not have active WhatsApp consent.', 'error');
      return;
    }
    if (!serviceStatus?.serviceAvailable) {
      notify('WhatsApp service is not currently available.', 'error');
      return;
    }

    setRetryingLogId(log.id);
    try {
      const res = await sendWhatsAppMessageAndLog({
        libraryId: currentLibraryId,
        studentId: student.id,
        studentCode: student.studentId,
        studentName: student.name,
        mobile: student.mobile,
        countryCode: student.countryCode || '+91',
        whatsappConsent: student.whatsappConsent,
        whatsappConsentStatus: student.whatsappConsentStatus,
        eventType: log.eventType,
        eventKey: log.eventKey,
        templateId: log.templateId,
        templateName: log.templateName,
        language: log.language,
        messageBody: log.messageBody,
        mode: 'text',
        existingEventKeys: existingSentEventKeys,
        sentBy: `${currentUser?.displayName || 'Owner'} (Retry)`,
      });

      if (res.ok) {
        notify(`Message delivered to ${student.name}.`, 'success');
        await loadServiceStatus();
      } else {
        notify(res.error || 'Retry failed.', 'error');
      }
    } finally {
      setRetryingLogId(null);
    }
  };

  const toggleItems: {
    key:
      | 'autoFeeDue'
      | 'autoExpiry'
      | 'autoPaymentConfirm'
      | 'autoReceipt'
      | 'autoRenewal'
      | 'autoRegistration'
      | 'autoAnnouncements';
    title: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    {
      key: 'autoFeeDue',
      title: isHindi ? 'फीस बकाया रिमाइंडर' : 'Fee Reminder',
      subtitle: isHindi
        ? 'बकाया फीस वाले सहमति प्राप्त छात्रों को रिमाइंडर भेजें'
        : 'Remind students with pending fees using their saved mobile number',
      icon: IndianRupee,
    },
    {
      key: 'autoExpiry',
      title: isHindi ? 'मेंबरशिप समाप्ति रिमाइंडर' : 'Membership Expiry Reminder',
      subtitle: isHindi
        ? 'समाप्ति से 7, 3 और 1 दिन पहले स्वचालित सूचना'
        : 'Alert students 7, 3, and 1 day before their membership expires',
      icon: CalendarClock,
    },
    {
      key: 'autoPaymentConfirm',
      title: isHindi ? 'भुगतान पुष्टि संदेश' : 'Payment Confirmation',
      subtitle: isHindi
        ? 'फीस जमा होते ही तुरंत पुष्टि संदेश भेजें'
        : 'Instantly confirm every recorded fee payment',
      icon: CheckCircle2,
    },
    {
      key: 'autoRenewal',
      title: isHindi ? 'मेंबरशिप रिन्यूअल सूचना' : 'Membership Renewal',
      subtitle: isHindi
        ? 'प्लान रिन्यू होने पर नई वैधता तिथि भेजें'
        : 'Send updated validity dates whenever a student renews',
      icon: RefreshCw,
    },
    {
      key: 'autoRegistration',
      title: isHindi ? 'नया छात्र स्वागत संदेश' : 'New Student Welcome',
      subtitle: isHindi
        ? 'पंजीकरण के समय छात्र आईडी व सीट विवरण भेजें'
        : 'Welcome newly registered consented students with ID & seat details',
      icon: UserPlus,
    },
    {
      key: 'autoReceipt',
      title: isHindi ? 'भुगतान रसीद सूचना' : 'Payment Receipt Notice',
      subtitle: isHindi
        ? 'रसीद संख्या और भुगतान सारांश भेजें'
        : 'Share receipt reference numbers after payments',
      icon: Receipt,
    },
    {
      key: 'autoAnnouncements',
      title: isHindi ? 'लाइब्रेरी सूचनाएँ / घोषणाएँ' : 'Announcements',
      subtitle: isHindi
        ? 'छुट्टी या जरूरी सूचनाएँ सभी सहमति प्राप्त छात्रों को भेजें'
        : 'Allow sending important notices to opted-in students',
      icon: Megaphone,
    },
  ];

  const tabs: { id: OwnerWhatsAppTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }[] = [
    { id: 'controls', label: isHindi ? 'कंट्रोल / ऑन-ऑफ' : 'Controls', icon: SlidersHorizontal },
    { id: 'send', label: isHindi ? 'रिमाइंडर व सूचना भेजें' : 'Send & Announcements', icon: Send, badge: reminderPreview.totalEligible || undefined },
    { id: 'history', label: isHindi ? 'मैसेज हिस्ट्री' : 'Message History', icon: History, badge: logs.length || undefined },
    { id: 'failed', label: isHindi ? 'विफल रिपोर्ट' : 'Failed Reports', icon: AlertTriangle, badge: failedLogs.length || undefined },
  ];

  const quotaPct =
    serviceStatus && serviceStatus.monthlyLimit > 0
      ? Math.min(100, Math.round((serviceStatus.usedThisMonth / serviceStatus.monthlyLimit) * 100))
      : 0;

  return (
    <div className="space-y-5 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <MessageSquare className="w-5 h-5" />
            </span>
            {isHindi ? 'WhatsApp रिमाइंडर' : 'WhatsApp Reminders'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isHindi
              ? 'कोई तकनीकी सेटअप नहीं। केवल सहमति प्राप्त छात्रों के सेव किए गए मोबाइल नंबर पर स्वचालित संदेश भेजे जाते हैं।'
              : 'Zero setup required. Automatic reminders are sent directly to opted-in students using their saved mobile numbers.'}
          </p>
        </div>
        <button
          onClick={loadServiceStatus}
          disabled={statusLoading}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
          {isHindi ? 'स्थिति जांचें' : 'Refresh Status'}
        </button>
      </div>

      {/* Zero-setup service status banner */}
      <div
        className={`rounded-2xl border p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 ${
          statusLoading && !serviceStatus
            ? 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
            : serviceStatus?.serviceAvailable
            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
            : serviceStatus?.statusLabel === 'paused_by_admin'
            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60'
            : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60'
        }`}
      >
        <div className="flex items-start gap-3">
          {statusLoading && !serviceStatus ? (
            <Loader2 className="w-5 h-5 text-slate-400 animate-spin mt-0.5 shrink-0" />
          ) : serviceStatus?.serviceAvailable ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
          ) : serviceStatus?.statusLabel === 'paused_by_admin' ? (
            <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          )}
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {statusLoading && !serviceStatus
                ? 'Checking WhatsApp service status...'
                : serviceStatus?.serviceAvailable
                ? isHindi
                  ? 'WhatsApp सेवा सक्रिय और तैयार है'
                  : 'WhatsApp Service Active & Ready'
                : serviceStatus?.statusLabel === 'paused_by_admin'
                ? isHindi
                  ? 'एडमिन द्वारा अस्थायी रूप से रोका गया'
                  : 'WhatsApp Service Paused by Admin'
                : isHindi
                ? 'सेवा सक्रियण लंबित है'
                : 'WhatsApp Service Setup Pending'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {statusError
                ? statusError
                : serviceStatus?.serviceAvailable
                ? isHindi
                  ? `संदेश "${libraryName}" के नाम से स्वचालित रूप से भेजे जाते हैं।`
                  : `Messages are automatically delivered on behalf of "${libraryName}". No configuration needed.`
                : serviceStatus?.statusLabel === 'paused_by_admin'
                ? 'Your library’s WhatsApp sending is currently paused. Please contact your platform administrator.'
                : 'Central WhatsApp messaging is awaiting activation by the platform administrator. Real messages will start sending once activated.'}
            </p>
          </div>
        </div>

        {serviceStatus && serviceStatus.monthlyLimit > 0 && (
          <div className="md:w-60 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              <span>{isHindi ? 'मासिक उपयोग' : 'Monthly Usage'}</span>
              <span>
                {serviceStatus.usedThisMonth} / {serviceStatus.monthlyLimit}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/80 dark:bg-slate-900/60 overflow-hidden border border-slate-200/70 dark:border-slate-700/70">
              <div
                className={`h-full rounded-full transition-all ${
                  quotaPct >= 90 ? 'bg-rose-500' : quotaPct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'सहमति प्राप्त छात्र' : 'Consented Students'}
            </span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            {consentStats.consented}
            <span className="text-xs font-medium text-slate-400 ml-1">/ {consentStats.total}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'भेजे गए संदेश' : 'Messages Sent'}
            </span>
            <CheckCircle2 className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">{stats.sent}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'विफल संदेश' : 'Failed Messages'}
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">{stats.failed}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHindi ? 'आज के रिमाइंडर' : 'Pending Today'}
            </span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
            {reminderPreview.totalEligible}
          </p>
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
                  ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/20'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    tab.id === 'failed'
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SIMPLE ON/OFF CONTROLS */}
      {activeTab === 'controls' && (
        <div className="space-y-4">
          {/* Master Toggle */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={`p-2.5 rounded-xl ${
                  waSettings.enabled
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-500'
                }`}
              >
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'WhatsApp रिमाइंडर (मास्टर स्विच)' : 'WhatsApp Reminders'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {waSettings.enabled
                    ? isHindi
                      ? 'चालू — सभी सक्रिय प्रकार के संदेश केवल सहमति प्राप्त छात्रों को जाएंगे।'
                      : 'ON — Enabled reminders will be sent only to students with active WhatsApp consent.'
                    : isHindi
                    ? 'बंद — फिलहाल कोई भी स्वचालित संदेश नहीं भेजा जाएगा।'
                    : 'OFF — No automatic WhatsApp reminders will be sent.'}
                </p>
              </div>
            </div>
            <button
              onClick={handleToggleMaster}
              disabled={!canManage || saving}
              className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                waSettings.enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
              } disabled:opacity-60`}
              aria-label="Toggle WhatsApp Reminders"
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                  waSettings.enabled ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Language Preference */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {isHindi ? 'पसंदीदा संदेश भाषा' : 'Preferred Message Language'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHindi
                  ? 'रिमाइंडर और रिन्यूअल संदेश भेजने की डिफ़ॉल्ट भाषा चुनें।'
                  : 'Used when sending due/expiry reminders.'}
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-900/50 self-start">
              <button
                onClick={() => setPreferredLang('en')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  preferredLang === 'en'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                English
              </button>
              <button
                onClick={() => setPreferredLang('hi')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  preferredLang === 'hi'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                हिन्दी
              </button>
            </div>
          </div>

          {/* Simple ON/OFF Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
            {toggleItems.map((item) => {
              const Icon = item.icon;
              const isOn = waSettings.schedule[item.key] !== false;
              return (
                <div
                  key={item.key}
                  className={`rounded-2xl border p-4 flex items-center justify-between gap-3 transition ${
                    waSettings.enabled && isOn
                      ? 'bg-white dark:bg-slate-800 border-emerald-200/80 dark:border-emerald-800/50'
                      : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`p-2 rounded-xl shrink-0 ${
                        waSettings.enabled && isOn
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-200/70 dark:bg-slate-700 text-slate-500'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{item.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleToggleEvent(item.key, item.title)}
                    disabled={!canManage || saving || !waSettings.enabled}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      waSettings.enabled && isOn ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                    } disabled:opacity-50`}
                    aria-label={`Toggle ${item.title}`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        waSettings.enabled && isOn ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 p-3.5 text-xs text-blue-800 dark:text-blue-200 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              Students provide WhatsApp consent during registration and can withdraw it anytime from their Student
              Portal. You can also update a student’s mobile number or consent status directly in the{' '}
              <strong>Students</strong> directory.
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: SEND REMINDERS & ANNOUNCEMENTS */}
      {activeTab === 'send' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {/* One-Click Due & Expiry Reminder Runner */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <span className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <CalendarClock className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'बकाया फीस व समाप्ति रिमाइंडर भेजें' : 'Due & Expiry Reminders'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Automatically checks memberships expiring in 7, 3, or 1 day and pending fee dues. Uses each student’s
                  saved mobile number.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 p-3">
                <span className="text-slate-500 dark:text-slate-400">Expiry Alerts (7/3/1d)</span>
                <p className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  {reminderPreview.expiryTargets.length}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 p-3">
                <span className="text-slate-500 dark:text-slate-400">Pending Fee Alerts</span>
                <p className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  {reminderPreview.feeDueTargets.length}
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <p>
                • <strong>{reminderPreview.alreadySentToday}</strong> reminder(s) already sent today (duplicate
                prevention active).
              </p>
              <p>
                • <strong>{reminderPreview.skippedNoConsent}</strong> student(s) skipped (no active WhatsApp consent).
              </p>
            </div>

            <button
              onClick={handleRunDueAndExpiryReminders}
              disabled={sendingReminders || !canManage || reminderPreview.totalEligible === 0 || !serviceStatus?.serviceAvailable}
              className="mt-auto w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition disabled:opacity-50"
            >
              {sendingReminders ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending Reminders...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Send {reminderPreview.totalEligible} Eligible Reminder(s)
                </>
              )}
            </button>
            {!serviceStatus?.serviceAvailable && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 text-center">
                Sending is disabled until the central WhatsApp service is active.
              </p>
            )}
          </div>

          {/* Broadcast Announcement */}
          <form
            onSubmit={handleSendAnnouncement}
            className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 flex flex-col gap-4"
          >
            <div className="flex items-start gap-3">
              <span className="p-2.5 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
                <Megaphone className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isHindi ? 'महत्वपूर्ण लाइब्रेरी सूचना भेजें' : 'Library Announcement'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Broadcast holiday notices, timing changes, or important alerts to opted-in students.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Audience
                </label>
                <select
                  value={announcementTarget}
                  onChange={(e) => setAnnouncementTarget(e.target.value as 'active' | 'all' | 'expired')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                >
                  <option value="active">Active Students</option>
                  <option value="all">All Students</option>
                  <option value="expired">Expired Students</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Language
                </label>
                <select
                  value={announcementLang}
                  onChange={(e) => setAnnouncementLang(e.target.value as 'en' | 'hi')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                >
                  <option value="en">English</option>
                  <option value="hi">हिन्दी</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Announcement Message
              </label>
              <textarea
                rows={4}
                value={announcementText}
                onChange={(e) => setAnnouncementText(e.target.value)}
                placeholder={
                  isHindi
                    ? 'उदाहरण: कल रविवार को लाइब्रेरी सुबह 8 बजे खुलेगी।'
                    : 'e.g., Library timings tomorrow will be 8:00 AM to 9:00 PM.'
                }
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white resize-none"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-500" />
                Will send to <strong>{announcementPreview.eligible.length}</strong> opted-in student(s)
              </span>
              {announcementPreview.skippedNoConsent > 0 && (
                <span>{announcementPreview.skippedNoConsent} skipped (no consent)</span>
              )}
            </div>

            <button
              type="submit"
              disabled={sendingAnnouncement || !canManage || !announcementText.trim() || !serviceStatus?.serviceAvailable}
              className="mt-auto w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition disabled:opacity-50"
            >
              {sendingAnnouncement ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending Announcement...
                </>
              ) : (
                <>
                  <Megaphone className="w-4 h-4" />
                  Send Announcement
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: MESSAGE HISTORY */}
      {activeTab === 'history' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search student, mobile, message..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
            >
              <option value="all">All Students</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.studentId})
                </option>
              ))}
            </select>
            <select
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
            >
              <option value="all">All Status</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="skipped">Skipped</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student</th>
                  <th className="px-4 py-3 font-semibold">Saved Mobile</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Message</th>
                  <th className="px-4 py-3 font-semibold">Date & Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                {filteredHistoryLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400 text-sm">
                      No WhatsApp message logs found yet.
                    </td>
                  </tr>
                ) : (
                  filteredHistoryLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-700/20">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{log.studentName || '—'}</p>
                        <p className="text-[11px] text-slate-400">{log.studentCode || ''}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {formatStoredMobile(log.mobile)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {WHATSAPP_EVENT_LABELS[log.eventType]?.[isHindi ? 'hi' : 'en'] || log.eventType}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            log.status === 'sent'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : log.status === 'failed'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">{log.messageBody}</p>
                        {log.errorMessage && (
                          <p className="text-[11px] text-rose-500 mt-0.5 line-clamp-1">{log.errorMessage}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
                        {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: FAILED REPORTS */}
      {activeTab === 'failed' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isHindi ? 'विफल संदेश रिपोर्ट' : 'Failed Message Reports'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review delivery errors and retry once resolved. Only consented students can be retried.
              </p>
            </div>
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400">
              {failedLogs.length} failed
            </span>
          </div>

          {failedLogs.length === 0 ? (
            <div className="p-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No failed messages</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                All attempted WhatsApp notifications are clear.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-700/70">
              {failedLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {log.studentName || 'Unknown Student'}
                      </span>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {formatStoredMobile(log.mobile)}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold">
                        {WHATSAPP_EVENT_LABELS[log.eventType]?.en || log.eventType}
                      </span>
                      {log.retryCount ? (
                        <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                          Retries: {log.retryCount}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-rose-600 dark:text-rose-400 mt-1 font-medium">
                      {log.errorMessage || 'Message delivery failed.'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                    </p>
                  </div>
                  <button
                    onClick={() => handleRetryFailedLog(log)}
                    disabled={retryingLogId === log.id || !canManage || !serviceStatus?.serviceAvailable}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 text-xs font-semibold text-slate-700 dark:text-slate-200 transition disabled:opacity-50 shrink-0"
                  >
                    {retryingLogId === log.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    Retry
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
