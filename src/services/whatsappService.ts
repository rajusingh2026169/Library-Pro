import {
  auth,
  firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  setDoc,
  sanitizeForFirestore,
} from './firebase';
import {
  PlatformWhatsAppConfig,
  RRStudent,
  WhatsAppErrorReportItem,
  WhatsAppEventType,
  WhatsAppLog,
  WhatsAppScheduleConfig,
  WhatsAppSettings,
  WhatsAppTemplate,
} from '../types';

// Library Owner-facing status (ZERO technical credentials or Meta internals!)
export interface LibraryWhatsAppServiceStatus {
  serviceAvailable: boolean;
  centralConfigured: boolean;
  libraryEnabled: boolean;
  statusLabel: 'ready' | 'setup_pending' | 'paused_by_admin';
  monthlyLimit: number;
  usedThisMonth: number;
  remainingThisMonth: number | null;
  checkedAt: string;
}

// Super Admin-only central API status (masked IDs only; tokens NEVER returned)
export interface SuperAdminWhatsAppStatus {
  configured: boolean;
  source: 'super_admin' | 'env' | 'none';
  phoneNumberIdMasked: string;
  wabaIdMasked: string;
  apiVersion: string;
  connectionStatus: 'not_configured' | 'configured' | 'connected' | 'error';
  lastVerifiedAt?: string;
  lastError?: string;
  verifiedDisplayName?: string;
  verifiedPhoneNumber?: string;
  qualityRating?: string;
  updatedAt?: string;
  volatileNotice: boolean;
  recentErrorCount: number;
}

export const DEFAULT_WHATSAPP_SCHEDULE: WhatsAppScheduleConfig = {
  beforeExpiryDays: [7, 3, 1],
  afterExpiryDays: [1, 3],
  feeDueReminderDays: [1, 3, 7],
  sendTimeLocal: '09:30',
  autoFeeDue: true,
  autoExpiry: true,
  autoPaymentConfirm: true,
  autoReceipt: true,
  autoRenewal: true,
  autoRegistration: true,
  autoAnnouncements: true,
};

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'tpl_fee_due_en',
    eventType: 'fee_due',
    name: 'Fee Due Reminder (English)',
    language: 'en',
    metaTemplateName: 'library_fee_due_reminder',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'Dear {{studentName}}, your pending library fee of ₹{{dueAmount}} at {{libraryName}} is due. Please clear the payment on or before {{expiryDate}}. Thank you!',
  },
  {
    id: 'tpl_fee_due_hi',
    eventType: 'fee_due',
    name: 'फीस बकाया रिमाइंडर (Hindi)',
    language: 'hi',
    metaTemplateName: 'library_fee_due_hi',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'प्रिय {{studentName}}, {{libraryName}} में आपकी ₹{{dueAmount}} फीस बकाया है। कृपया {{expiryDate}} से पहले भुगतान करें। धन्यवाद!',
  },
  {
    id: 'tpl_expiry_en',
    eventType: 'membership_expiry',
    name: 'Membership Expiry Reminder (English)',
    language: 'en',
    metaTemplateName: 'membership_expiry_alert',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'Hello {{studentName}}, your {{planName}} membership at {{libraryName}} (Seat: {{seatNumber}}) expires on {{expiryDate}}. Renew early to keep your seat reserved!',
  },
  {
    id: 'tpl_expiry_hi',
    eventType: 'membership_expiry',
    name: 'मेंबरशिप समाप्ति सूचना (Hindi)',
    language: 'hi',
    metaTemplateName: 'membership_expiry_hi',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'नमस्ते {{studentName}}, {{libraryName}} में आपकी {{planName}} मेंबरशिप (सीट: {{seatNumber}}) {{expiryDate}} को समाप्त हो रही है। अपनी सीट सुरक्षित रखने हेतु समय पर रिन्यू करें।',
  },
  {
    id: 'tpl_pay_confirm_en',
    eventType: 'payment_confirmation',
    name: 'Payment Confirmation (English)',
    language: 'en',
    metaTemplateName: 'payment_confirmation',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'Thank you {{studentName}}! We received ₹{{paidAmount}} on {{paymentDate}} at {{libraryName}}. Remaining due: ₹{{dueAmount}}. Receipt: {{receiptNumber}}.',
  },
  {
    id: 'tpl_pay_confirm_hi',
    eventType: 'payment_confirmation',
    name: 'भुगतान पुष्टि संदेश (Hindi)',
    language: 'hi',
    metaTemplateName: 'payment_confirmation_hi',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'धन्यवाद {{studentName}}! {{libraryName}} में {{paymentDate}} को ₹{{paidAmount}} का भुगतान प्राप्त हुआ। शेष बकाया: ₹{{dueAmount}}। रसीद संख्या: {{receiptNumber}}।',
  },
  {
    id: 'tpl_receipt_en',
    eventType: 'payment_receipt',
    name: 'Payment Receipt Notice (English)',
    language: 'en',
    metaTemplateName: 'payment_receipt_notice',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'Official Receipt #{{receiptNumber}} from {{libraryName}} for {{studentName}}: Paid ₹{{paidAmount}} on {{paymentDate}} for {{planName}}. Valid till {{expiryDate}}.',
  },
  {
    id: 'tpl_renewal_en',
    eventType: 'membership_renewal',
    name: 'Membership Renewal Confirmation (English)',
    language: 'en',
    metaTemplateName: 'membership_renewal_en',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'Hi {{studentName}}, your {{planName}} membership at {{libraryName}} has been renewed! New validity: {{expiryDate}}. Receipt: {{receiptNumber}}.',
  },
  {
    id: 'tpl_registration_en',
    eventType: 'registration_confirmation',
    name: 'Welcome & Registration (English)',
    language: 'en',
    metaTemplateName: 'student_registration_welcome',
    category: 'UTILITY',
    approvalStatus: 'approved',
    enabled: true,
    body: 'Welcome to {{libraryName}}, {{studentName}}! Your Student ID is {{studentId}}, Plan: {{planName}}, Seat: {{seatNumber}}, Valid till: {{expiryDate}}.',
  },
  {
    id: 'tpl_announcement_en',
    eventType: 'announcement',
    name: 'Important Announcement (English)',
    language: 'en',
    metaTemplateName: 'library_announcement',
    category: 'MARKETING',
    approvalStatus: 'approved',
    enabled: true,
    body: 'Important Notice from {{libraryName}}: {{announcement}}',
  },
  {
    id: 'tpl_announcement_hi',
    eventType: 'announcement',
    name: 'महत्वपूर्ण सूचना (Hindi)',
    language: 'hi',
    metaTemplateName: 'library_announcement_hi',
    category: 'MARKETING',
    approvalStatus: 'approved',
    enabled: true,
    body: '{{libraryName}} से महत्वपूर्ण सूचना: {{announcement}}',
  },
];

export const WHATSAPP_EVENT_LABELS: Record<WhatsAppEventType, { en: string; hi: string }> = {
  fee_due: { en: 'Fee Reminder', hi: 'फीस बकाया रिमाइंडर' },
  membership_expiry: { en: 'Membership Expiry Reminder', hi: 'मेंबरशिप समाप्ति रिमाइंडर' },
  payment_confirmation: { en: 'Payment Confirmation', hi: 'भुगतान पुष्टि' },
  payment_receipt: { en: 'Payment Receipt Notice', hi: 'भुगतान रसीद सूचना' },
  membership_renewal: { en: 'Membership Renewal', hi: 'मेंबरशिप रिन्यूअल' },
  registration_confirmation: { en: 'Student Registration Welcome', hi: 'नया छात्र पंजीकरण' },
  announcement: { en: 'Library Announcement', hi: 'लाइब्रेरी सूचना' },
};

export function buildDefaultWhatsAppSettings(libraryId: string): WhatsAppSettings {
  return {
    id: libraryId,
    libraryId,
    enabled: true,
    isConfigured: true,
    apiVersion: 'v21.0',
    connectionStatus: 'configured',
    schedule: { ...DEFAULT_WHATSAPP_SCHEDULE },
    templates: DEFAULT_WHATSAPP_TEMPLATES.map((t) => ({ ...t })),
    updatedAt: new Date().toISOString(),
  };
}

export function buildDefaultPlatformWhatsAppConfig(): PlatformWhatsAppConfig {
  return {
    id: 'default',
    enabled: true,
    isConfigured: false,
    connectionStatus: 'not_configured',
    defaultMonthlyLimit: 500,
    defaultPricePerMessage: 0.5,
    templates: DEFAULT_WHATSAPP_TEMPLATES.map((t) => ({ ...t })),
    updatedAt: new Date().toISOString(),
  };
}

export function renderWhatsAppTemplate(
  templateBody: string,
  vars: Record<string, string | number | undefined>
): string {
  return templateBody.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const val = vars[key];
    return val !== undefined && val !== null && String(val).length > 0 ? String(val) : '—';
  });
}

export function hasValidWhatsAppConsent(student: Pick<RRStudent, 'whatsappConsent' | 'whatsappConsentStatus'>): boolean {
  return student.whatsappConsent === true && student.whatsappConsentStatus !== 'withdrawn';
}

async function getBearerHeaders(): Promise<HeadersInit> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to access WhatsApp notifications.');
  }
  const token = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

// =========================================================================
// LIBRARY OWNER ZERO-SETUP SERVICE CLIENT
// =========================================================================

export async function fetchLibraryWhatsAppServiceStatus(
  libraryId: string
): Promise<LibraryWhatsAppServiceStatus> {
  const headers = await getBearerHeaders();
  const resp = await fetch(
    `/api/whatsapp/service-status?libraryId=${encodeURIComponent(libraryId)}`,
    { method: 'GET', headers }
  );
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || 'Unable to check WhatsApp service availability.');
  }
  return data as LibraryWhatsAppServiceStatus;
}

// =========================================================================
// SUPER ADMIN CENTRAL API CLIENT
// =========================================================================

export async function fetchSuperAdminWhatsAppStatus(): Promise<SuperAdminWhatsAppStatus> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/super-admin/whatsapp/status', { method: 'GET', headers });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || 'Unable to load central WhatsApp API status.');
  }
  return data as SuperAdminWhatsAppStatus;
}

export async function fetchSuperAdminWhatsAppErrors(): Promise<WhatsAppErrorReportItem[]> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/super-admin/whatsapp/errors', { method: 'GET', headers });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || 'Unable to load error reports.');
  }
  return (data?.errors || []) as WhatsAppErrorReportItem[];
}

export async function saveSuperAdminWhatsAppConfig(params: {
  phoneNumberId?: string;
  wabaId?: string;
  accessToken?: string;
  apiVersion?: string;
  clear?: boolean;
}): Promise<{ success: boolean; status: SuperAdminWhatsAppStatus; message?: string }> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/super-admin/whatsapp/config', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || 'Failed to save central WhatsApp API credentials.');
  }
  return data;
}

export async function testSuperAdminWhatsAppConnection(params: {
  recipientPhone?: string;
  countryCode?: string;
  testMessage?: string;
}): Promise<{
  success: boolean;
  verified?: boolean;
  messageSent?: boolean;
  messageId?: string;
  error?: string;
  account?: {
    verifiedName: string;
    displayPhoneNumber: string;
    qualityRating: string;
  };
  status: SuperAdminWhatsAppStatus;
}> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/super-admin/whatsapp/test', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  if (!resp.ok && !data?.status) {
    throw new Error(data?.error || 'Failed to test central WhatsApp API.');
  }
  return data;
}

// =========================================================================
// CENTRALIZED SEND & LOG WITH CONSENT + DEDUPLICATION
// =========================================================================

export async function sendWhatsAppMessageAndLog(params: {
  libraryId: string;
  studentId: string;
  studentCode?: string;
  studentName?: string;
  mobile: string;
  countryCode?: string;
  whatsappConsent?: boolean;
  whatsappConsentStatus?: 'granted' | 'withdrawn' | 'not_asked';
  eventType: WhatsAppEventType;
  eventKey: string;
  templateId?: string;
  templateName?: string;
  metaTemplateName?: string;
  language: 'en' | 'hi';
  messageBody: string;
  mode?: 'text' | 'template';
  bodyParameters?: string[];
  existingEventKeys: Set<string>;
  sentBy?: string;
}): Promise<{ ok: boolean; skipped?: boolean; log: WhatsAppLog; error?: string }> {
  const nowIso = new Date().toISOString();
  const logId = `wa_${params.libraryId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  // 1. Strict consent gate (never send without active consent)
  if (!hasValidWhatsAppConsent(params)) {
    const skippedLog: WhatsAppLog = {
      id: logId,
      libraryId: params.libraryId,
      studentId: params.studentId,
      studentCode: params.studentCode,
      studentName: params.studentName,
      mobile: params.mobile,
      eventType: params.eventType,
      eventKey: params.eventKey,
      templateId: params.templateId,
      templateName: params.templateName,
      language: params.language,
      messageBody: params.messageBody,
      status: 'skipped',
      deliveryStatus: 'pending',
      errorMessage: 'Skipped: student has not provided active WhatsApp consent.',
      sentBy: params.sentBy,
      createdAt: nowIso,
    };
    return { ok: false, skipped: true, log: skippedLog, error: skippedLog.errorMessage };
  }

  // 2. Strict duplicate prevention
  if (params.existingEventKeys.has(params.eventKey)) {
    const skippedLog: WhatsAppLog = {
      id: logId,
      libraryId: params.libraryId,
      studentId: params.studentId,
      studentCode: params.studentCode,
      studentName: params.studentName,
      mobile: params.mobile,
      eventType: params.eventType,
      eventKey: params.eventKey,
      templateId: params.templateId,
      templateName: params.templateName,
      language: params.language,
      messageBody: params.messageBody,
      status: 'skipped',
      deliveryStatus: 'pending',
      errorMessage: 'Duplicate prevented: message already sent for this event.',
      sentBy: params.sentBy,
      createdAt: nowIso,
    };
    return { ok: false, skipped: true, log: skippedLog, error: skippedLog.errorMessage };
  }

  try {
    const headers = await getBearerHeaders();
    const resp = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        libraryId: params.libraryId,
        studentId: params.studentId,
        to: params.mobile,
        countryCode: params.countryCode || '+91',
        eventType: params.eventType,
        mode: params.mode || 'text',
        templateName: params.metaTemplateName,
        languageCode: params.language === 'hi' ? 'hi' : 'en',
        bodyParameters: params.bodyParameters || [],
        messageText: params.messageBody,
      }),
    });
    const data = await resp.json();

    if (!resp.ok || !data?.success) {
      const failedLog: WhatsAppLog = {
        id: logId,
        libraryId: params.libraryId,
        studentId: params.studentId,
        studentCode: params.studentCode,
        studentName: params.studentName,
        mobile: params.mobile,
        eventType: params.eventType,
        eventKey: params.eventKey,
        templateId: params.templateId,
        templateName: params.templateName,
        language: params.language,
        messageBody: params.messageBody,
        status: data?.code === 'CONSENT_REQUIRED' ? 'skipped' : 'failed',
        deliveryStatus: data?.code === 'CONSENT_REQUIRED' ? 'pending' : 'failed',
        errorMessage: data?.error || `HTTP ${resp.status}`,
        retryCount: Number(data?.retryCount || 0),
        sentBy: params.sentBy,
        createdAt: nowIso,
      };
      await setDoc(doc(firestore, 'whatsapp_logs', logId), sanitizeForFirestore(failedLog));
      return {
        ok: false,
        skipped: data?.code === 'CONSENT_REQUIRED',
        log: failedLog,
        error: failedLog.errorMessage,
      };
    }

    const sentLog: WhatsAppLog = {
      id: logId,
      libraryId: params.libraryId,
      studentId: params.studentId,
      studentCode: params.studentCode,
      studentName: params.studentName,
      mobile: params.mobile,
      eventType: params.eventType,
      eventKey: params.eventKey,
      templateId: params.templateId,
      templateName: params.templateName,
      language: params.language,
      messageBody: params.messageBody,
      status: 'sent',
      deliveryStatus: 'sent',
      metaMessageId: data.metaMessageId || '',
      retryCount: Number(data?.retryCount || 0),
      sentBy: params.sentBy,
      createdAt: nowIso,
      sentAt: nowIso,
    };
    await setDoc(doc(firestore, 'whatsapp_logs', logId), sanitizeForFirestore(sentLog));
    return { ok: true, log: sentLog };
  } catch (err: any) {
    const failedLog: WhatsAppLog = {
      id: logId,
      libraryId: params.libraryId,
      studentId: params.studentId,
      studentCode: params.studentCode,
      studentName: params.studentName,
      mobile: params.mobile,
      eventType: params.eventType,
      eventKey: params.eventKey,
      templateId: params.templateId,
      templateName: params.templateName,
      language: params.language,
      messageBody: params.messageBody,
      status: 'failed',
      deliveryStatus: 'failed',
      errorMessage: err?.message || 'Network error calling WhatsApp service.',
      sentBy: params.sentBy,
      createdAt: nowIso,
    };
    try {
      await setDoc(doc(firestore, 'whatsapp_logs', logId), sanitizeForFirestore(failedLog));
    } catch {
      // non-blocking
    }
    return { ok: false, log: failedLog, error: failedLog.errorMessage };
  }
}

function isEventToggleEnabled(settings: WhatsAppSettings, eventType: WhatsAppEventType): boolean {
  if (!settings.enabled) return false;
  const s = settings.schedule;
  if (!s) return true;
  switch (eventType) {
    case 'fee_due':
      return s.autoFeeDue !== false;
    case 'membership_expiry':
      return s.autoExpiry !== false;
    case 'payment_confirmation':
      return s.autoPaymentConfirm !== false;
    case 'payment_receipt':
      return s.autoReceipt !== false;
    case 'membership_renewal':
      return s.autoRenewal !== false;
    case 'registration_confirmation':
      return s.autoRegistration !== false;
    case 'announcement':
      return s.autoAnnouncements !== false;
    default:
      return false;
  }
}

// Non-blocking automatic event trigger called from ReadingRoomContext (registration, payment, renewal)
export async function triggerAutoWhatsAppEvent(params: {
  libraryId: string;
  libraryName: string;
  student: RRStudent;
  eventType: WhatsAppEventType;
  eventKey: string;
  vars: Record<string, string | number | undefined>;
  preferredLanguage?: 'en' | 'hi';
}): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  try {
    if (!params.libraryId || !params.student?.id) return { ok: false, skipped: true };
    if (!hasValidWhatsAppConsent(params.student)) {
      return { ok: false, skipped: true, error: 'No active WhatsApp consent.' };
    }

    // Load library's simple ON/OFF toggles
    const settingsSnap = await getDoc(doc(firestore, 'whatsapp_settings', params.libraryId));
    const settings = settingsSnap.exists()
      ? { ...buildDefaultWhatsAppSettings(params.libraryId), ...(settingsSnap.data() as WhatsAppSettings) }
      : buildDefaultWhatsAppSettings(params.libraryId);

    if (!isEventToggleEnabled(settings, params.eventType)) {
      return { ok: false, skipped: true, error: 'Disabled in library WhatsApp settings.' };
    }

    // Deduplicate against existing logs for this eventKey
    const existingSnap = await getDocs(
      query(
        collection(firestore, 'whatsapp_logs'),
        where('libraryId', '==', params.libraryId),
        where('eventKey', '==', params.eventKey)
      )
    );
    const existingKeys = new Set<string>();
    existingSnap.forEach((d) => {
      const st = d.data()?.status;
      if (st === 'sent') existingKeys.add(params.eventKey);
    });
    if (existingKeys.has(params.eventKey)) {
      return { ok: false, skipped: true, error: 'Already sent.' };
    }

    // Resolve centrally managed template (fallback to built-in default templates)
    let templatePool = DEFAULT_WHATSAPP_TEMPLATES;
    try {
      const platformSnap = await getDoc(doc(firestore, 'platform_whatsapp_config', 'default'));
      if (platformSnap.exists()) {
        const pData = platformSnap.data() as PlatformWhatsAppConfig;
        if (Array.isArray(pData.templates) && pData.templates.length > 0) {
          templatePool = pData.templates;
        }
      }
    } catch {
      // fallback to built-in defaults
    }

    const lang = params.preferredLanguage || 'en';
    const tpl =
      templatePool.find((t) => t.eventType === params.eventType && t.language === lang && t.enabled) ||
      templatePool.find((t) => t.eventType === params.eventType && t.enabled) ||
      DEFAULT_WHATSAPP_TEMPLATES.find((t) => t.eventType === params.eventType);

    const rendered = renderWhatsAppTemplate(tpl?.body || 'Notification from {{libraryName}}.', {
      libraryName: params.libraryName,
      studentName: params.student.name,
      studentId: params.student.studentId,
      planName: params.student.planName,
      seatNumber: params.student.allottedSeatNumber || 'Unassigned',
      expiryDate: params.student.expiryDate,
      dueAmount: params.student.dueAmount,
      paidAmount: params.student.paidAmount,
      ...params.vars,
    });

    const result = await sendWhatsAppMessageAndLog({
      libraryId: params.libraryId,
      studentId: params.student.id,
      studentCode: params.student.studentId,
      studentName: params.student.name,
      mobile: params.student.mobile,
      countryCode: params.student.countryCode || '+91',
      whatsappConsent: params.student.whatsappConsent,
      whatsappConsentStatus: params.student.whatsappConsentStatus,
      eventType: params.eventType,
      eventKey: params.eventKey,
      templateId: tpl?.id,
      templateName: tpl?.name,
      metaTemplateName: tpl?.metaTemplateName,
      language: tpl?.language || lang,
      messageBody: rendered,
      mode: 'text',
      existingEventKeys: existingKeys,
      sentBy: 'Auto Trigger',
    });

    return { ok: result.ok, skipped: result.skipped, error: result.error };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Auto WhatsApp trigger failed.' };
  }
}
