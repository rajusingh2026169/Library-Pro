export type WhatsAppEventType =
  | 'fee_due'
  | 'membership_expiry'
  | 'payment_confirmation'
  | 'payment_receipt'
  | 'membership_renewal'
  | 'registration_confirmation'
  | 'announcement';

export type WhatsAppMessageStatus = 'sent' | 'failed' | 'pending' | 'skipped';
export type WhatsAppDeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed' | 'pending';

export interface WhatsAppTemplate {
  id: string;
  eventType: WhatsAppEventType;
  name: string;
  language: 'en' | 'hi';
  metaTemplateName?: string;
  category?: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  approvalStatus?: 'approved' | 'pending' | 'draft';
  enabled: boolean;
  body: string;
  updatedAt?: string;
}

export interface WhatsAppScheduleConfig {
  beforeExpiryDays: number[]; // e.g. [7, 3, 1]
  afterExpiryDays: number[]; // e.g. [1, 3]
  feeDueReminderDays: number[]; // e.g. [1, 3, 7]
  sendTimeLocal: string; // e.g. "09:30"
  autoFeeDue: boolean;
  autoExpiry: boolean;
  autoPaymentConfirm: boolean;
  autoReceipt: boolean;
  autoRenewal: boolean;
  autoRegistration: boolean;
  autoAnnouncements: boolean;
}

export interface WhatsAppSettings {
  id: string; // libraryId
  libraryId: string;
  enabled: boolean;
  isConfigured: boolean;
  phoneNumberIdMasked?: string;
  wabaIdMasked?: string;
  apiVersion: string;
  connectionStatus: 'not_configured' | 'configured' | 'connected' | 'error';
  lastTestedAt?: string;
  lastError?: string;
  verifiedDisplayName?: string;
  verifiedPhoneNumber?: string;
  schedule: WhatsAppScheduleConfig;
  templates: WhatsAppTemplate[];
  updatedAt: string;
  updatedBy?: string;
}

export interface WhatsAppLog {
  id: string;
  libraryId: string;
  studentId?: string;
  studentCode?: string;
  studentName?: string;
  mobile: string;
  eventType: WhatsAppEventType;
  eventKey: string; // unique dedupe key per event/day/student
  templateId?: string;
  templateName?: string;
  language: 'en' | 'hi';
  messageBody: string;
  status: WhatsAppMessageStatus;
  deliveryStatus: WhatsAppDeliveryStatus;
  metaMessageId?: string;
  errorMessage?: string;
  retryCount?: number;
  sentBy?: string;
  createdAt: string;
  sentAt?: string;
}

export interface PlatformWhatsAppConfig {
  id: string; // 'default'
  enabled: boolean;
  isConfigured: boolean;
  connectionStatus: 'not_configured' | 'configured' | 'connected' | 'error';
  verifiedDisplayName?: string;
  verifiedPhoneNumber?: string;
  qualityRating?: string;
  lastTestedAt?: string;
  lastError?: string;
  defaultMonthlyLimit: number;
  defaultPricePerMessage: number; // INR
  templates: WhatsAppTemplate[];
  updatedAt: string;
  updatedBy?: string;
}

export interface LibraryWhatsAppLimit {
  id: string; // libraryId
  libraryId: string;
  enabled: boolean;
  monthlyLimit: number; // 0 = unlimited
  pricePerMessage: number; // INR
  notes?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface WhatsAppErrorReportItem {
  id: string;
  libraryId: string;
  eventType: string;
  error: string;
  httpStatus?: number;
  createdAt: string;
}

export interface StudentPortalPermissions {
  canViewAttendance: boolean;
  canViewFees: boolean;
  canViewReceipts: boolean;
  canDownloadIdCard: boolean;
  canRequestRenewal: boolean;
  canUpdateContact: boolean;
}

export interface StudentPortalAccount {
  id: string; // Firebase Auth UID
  authUid: string;
  libraryId: string;
  libraryCode?: string;
  libraryName?: string;
  studentDocId: string; // rr_students doc ID
  studentCode: string; // e.g. RR-2026-001
  studentName: string;
  email: string; // auth login email (real email or mobile-derived)
  loginType: 'email' | 'mobile';
  mobile: string;
  portalEnabled: boolean;
  status: 'active' | 'suspended';
  permissions: StudentPortalPermissions;
  lastLoginAt?: string;
  loginCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudentPortalSettings {
  id: string; // libraryId
  libraryId: string;
  portalEnabled: boolean;
  allowContactEditRequests: boolean;
  allowRenewalRequests: boolean;
  allowIdCardDownload: boolean;
  allowReceiptPrint: boolean;
  announcementMessage?: string;
  updatedAt: string;
}

export type StudentRequestType =
  | 'renewal'
  | 'contact_update'
  | 'leave_request'
  | 'complaint';
export type StudentRequestStatus = 'pending' | 'approved' | 'rejected';

export interface StudentPortalRequest {
  id: string;
  libraryId: string;
  studentDocId: string;
  studentCode: string;
  studentName: string;
  authUid: string;
  requestType: StudentRequestType;
  requestedPlanId?: string;
  requestedPlanName?: string;
  requestedChanges?: {
    mobile?: string;
    email?: string;
    address?: string;
    emergencyContact?: string;
  };
  leaveFrom?: string;
  leaveTo?: string;
  feedbackCategory?: 'complaint' | 'suggestion';
  subject?: string;
  notes?: string;
  status: StudentRequestStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type StudentUpiPaymentStatus =
  | 'pending_verification'
  | 'verified'
  | 'rejected';

export type UpiAppChoice = 'any' | 'gpay' | 'phonepe' | 'paytm';

export interface StudentUpiPayment {
  id: string;
  libraryId: string;
  studentDocId: string;
  studentCode: string;
  studentName: string;
  authUid: string;
  planId: string;
  planName: string;
  amount: number;
  libraryUpiId: string;
  libraryPayeeName: string;
  paymentReference: string;
  membershipPeriod?: string;
  transactionId?: string;
  appChoice: UpiAppChoice;
  status: StudentUpiPaymentStatus;
  receiptNumber?: string;
  linkedPaymentId?: string;
  reviewNote?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type SubscriptionUpiPaymentStatus =
  | 'pending_verification'
  | 'verified'
  | 'rejected';

export interface SubscriptionUpiPayment {
  id: string;
  libraryId: string;
  libraryName: string;
  libraryCode: string;
  ownerName: string;
  ownerEmail: string;
  createdByUid: string;
  subscriptionId: string;
  planId: string;
  planName: string;
  billingCycle: string;
  durationDays: number;
  basePrice: number;
  discountType: 'none' | 'percentage' | 'fixed';
  discountValue: number;
  discountAmount: number;
  couponCode?: string;
  offerId?: string;
  offerName?: string;
  taxableAmount: number;
  gstEnabled: boolean;
  gstRate: number;
  gstInclusive: boolean;
  gstAmount: number;
  finalAmount: number;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  superAdminUpiId: string;
  superAdminPayeeName: string;
  paymentReference: string;
  transactionId?: string;
  appChoice: UpiAppChoice;
  status: SubscriptionUpiPaymentStatus;
  linkedPaymentId?: string;
  invoiceNumber?: string;
  receiptNumber?: string;
  reviewNote?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type DataTransferEntity =
  | 'students'
  | 'books'
  | 'memberships'
  | 'seats'
  | 'fee_balances'
  | 'attendance'
  | 'fees'
  | 'payments'
  | 'all';

export type DataTransferFormat = 'xlsx' | 'csv' | 'pdf';
export type DuplicateHandlingMode = 'skip' | 'update' | 'flag';

export interface DataTransferLog {
  id: string;
  libraryId: string;
  type: 'import' | 'export';
  entity: DataTransferEntity;
  format: DataTransferFormat;
  fileName: string;
  totalRows: number;
  successCount: number;
  skippedCount: number;
  failedCount: number;
  duplicateMode?: DuplicateHandlingMode;
  performedBy: string;
  performedByRole: string;
  notes?: string;
  createdAt: string;
}
