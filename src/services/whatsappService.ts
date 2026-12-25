import {
  WhatsAppEventType,
  WhatsAppScheduleConfig,
  WhatsAppSettings,
  WhatsAppTemplate,
} from '../types';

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

export const DEFAULT_NOTIFICATION_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'tpl_fee_due_en',
    eventType: 'fee_due',
    name: 'Fee Due Reminder (English)',
    language: 'en',
    enabled: true,
    body: 'Dear {{studentName}}, your pending library fee of ₹{{dueAmount}} at {{libraryName}} is due. Please clear the payment on or before {{expiryDate}}. Thank you!',
  },
  {
    id: 'tpl_fee_due_hi',
    eventType: 'fee_due',
    name: 'फीस बकाया रिमाइंडर (Hindi)',
    language: 'hi',
    enabled: true,
    body: 'प्रिय {{studentName}}, {{libraryName}} में आपकी ₹{{dueAmount}} फीस बकाया है। कृपया {{expiryDate}} से पहले भुगतान करें। धन्यवाद!',
  },
  {
    id: 'tpl_expiry_en',
    eventType: 'membership_expiry',
    name: 'Membership Expiry Reminder (English)',
    language: 'en',
    enabled: true,
    body: 'Hello {{studentName}}, your {{planName}} membership at {{libraryName}} (Seat: {{seatNumber}}) expires on {{expiryDate}}. Renew early to keep your seat reserved!',
  },
  {
    id: 'tpl_expiry_hi',
    eventType: 'membership_expiry',
    name: 'मेंबरशिप समाप्ति सूचना (Hindi)',
    language: 'hi',
    enabled: true,
    body: 'नमस्ते {{studentName}}, {{libraryName}} में आपकी {{planName}} मेंबरशिप (सीट: {{seatNumber}}) {{expiryDate}} को समाप्त हो रही है। अपनी सीट सुरक्षित रखने हेतु समय पर रिन्यू करें।',
  },
  {
    id: 'tpl_pay_confirm_en',
    eventType: 'payment_confirmation',
    name: 'Payment Confirmation (English)',
    language: 'en',
    enabled: true,
    body: 'Thank you {{studentName}}! We received ₹{{paidAmount}} on {{paymentDate}} at {{libraryName}}. Remaining due: ₹{{dueAmount}}. Receipt: {{receiptNumber}}.',
  },
  {
    id: 'tpl_pay_confirm_hi',
    eventType: 'payment_confirmation',
    name: 'भुगतान पुष्टि संदेश (Hindi)',
    language: 'hi',
    enabled: true,
    body: 'धन्यवाद {{studentName}}! {{libraryName}} में {{paymentDate}} को ₹{{paidAmount}} का भुगतान प्राप्त हुआ। शेष बकाया: ₹{{dueAmount}}। रसीद संख्या: {{receiptNumber}}।',
  },
  {
    id: 'tpl_receipt_en',
    eventType: 'payment_receipt',
    name: 'Payment Receipt Notice (English)',
    language: 'en',
    enabled: true,
    body: 'Official Receipt #{{receiptNumber}} from {{libraryName}} for {{studentName}}: Paid ₹{{paidAmount}} on {{paymentDate}} for {{planName}}. Valid till {{expiryDate}}.',
  },
  {
    id: 'tpl_renewal_en',
    eventType: 'membership_renewal',
    name: 'Membership Renewal Confirmation (English)',
    language: 'en',
    enabled: true,
    body: 'Hi {{studentName}}, your {{planName}} membership at {{libraryName}} has been renewed! New validity: {{expiryDate}}. Receipt: {{receiptNumber}}.',
  },
  {
    id: 'tpl_registration_en',
    eventType: 'registration_confirmation',
    name: 'Welcome & Registration (English)',
    language: 'en',
    enabled: true,
    body: 'Welcome to {{libraryName}}, {{studentName}}! Your Student ID is {{studentId}}, Plan: {{planName}}, Seat: {{seatNumber}}, Valid till: {{expiryDate}}.',
  },
  {
    id: 'tpl_announcement_en',
    eventType: 'announcement',
    name: 'Important Announcement (English)',
    language: 'en',
    enabled: true,
    body: 'Important Notice from {{libraryName}}: {{announcement}}',
  },
  {
    id: 'tpl_announcement_hi',
    eventType: 'announcement',
    name: 'महत्वपूर्ण सूचना (Hindi)',
    language: 'hi',
    enabled: true,
    body: '{{libraryName}} से महत्वपूर्ण सूचना: {{announcement}}',
  },
];

export const DEFAULT_WHATSAPP_TEMPLATES = DEFAULT_NOTIFICATION_TEMPLATES;

export const NOTIFICATION_EVENT_LABELS: Record<WhatsAppEventType, { en: string; hi: string }> = {
  fee_due: { en: 'Fee Reminder', hi: 'फीस बकाया रिमाइंडर' },
  membership_expiry: { en: 'Membership Expiry Reminder', hi: 'मेंबरशिप समाप्ति रिमाइंडर' },
  payment_confirmation: { en: 'Payment Confirmation', hi: 'भुगतान पुष्टि' },
  payment_receipt: { en: 'Payment Receipt Notice', hi: 'भुगतान रसीद सूचना' },
  membership_renewal: { en: 'Membership Renewal', hi: 'मेंबरशिप रिन्यूअल' },
  registration_confirmation: { en: 'Student Registration Welcome', hi: 'नया छात्र पंजीकरण' },
  announcement: { en: 'Library Announcement', hi: 'लाइब्रेरी सूचना' },
};

export const WHATSAPP_EVENT_LABELS = NOTIFICATION_EVENT_LABELS;

export function buildDefaultNotificationSettings(libraryId: string): WhatsAppSettings {
  return {
    id: libraryId,
    libraryId,
    enabled: true,
    isConfigured: true,
    apiVersion: 'in-app',
    connectionStatus: 'connected',
    schedule: { ...DEFAULT_WHATSAPP_SCHEDULE },
    templates: DEFAULT_NOTIFICATION_TEMPLATES.map((t) => ({ ...t })),
    updatedAt: new Date().toISOString(),
  };
}

export function renderMessageTemplate(
  templateBody: string,
  vars: Record<string, string | number | undefined>
): string {
  return templateBody.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const val = vars[key];
    return val !== undefined && val !== null && String(val).length > 0 ? String(val) : '—';
  });
}
