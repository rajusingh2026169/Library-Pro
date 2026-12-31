export type Role = 'SUPER_ADMIN' | 'OWNER' | 'LIBRARIAN' | 'ASSISTANT';

export type BookCategory = 
  | 'Computer Science' 
  | 'Engineering' 
  | 'Mathematics' 
  | 'Physics' 
  | 'Literature & Fiction' 
  | 'Business & Economics' 
  | 'History & Politics' 
  | 'Medical & Health' 
  | 'Arts & Design' 
  | 'General Reference';

export type BookStatus = 'available' | 'maintenance' | 'archived';

export interface Book {
  id: string;
  libraryId: string;
  title: string;
  isbn: string;
  author: string;
  publisher: string;
  publishYear: number;
  edition?: string;
  category: BookCategory;
  shelfNumber: string; // e.g. "A3-Rack4"
  callNumber: string;  // e.g. "005.133 JAV"
  totalCopies: number;
  availableCopies: number;
  coverImage?: string;
  language: string;
  description: string;
  status: BookStatus;
  createdAt: string;
  updatedAt: string;
}

export type MemberType = 'student' | 'faculty' | 'staff' | 'general';
export type MemberStatus = 'active' | 'suspended' | 'expired';

export interface Member {
  id: string;
  libraryId: string;
  memberCode: string; // e.g. "MEM-2026-001"
  fullName: string;
  dateOfBirth?: string;
  gender?: 'male' | 'female' | 'other' | 'prefer_not_to_say';
  email: string;
  phone: string;
  address?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  memberType: MemberType;
  department: string; // e.g. "Computer Science & Eng"
  status: MemberStatus;
  joinDate: string;
  expiryDate: string;
  planId?: string;
  planName?: string;
  monthlyFee?: number;
  allottedSeatId?: string | null;
  allottedSeatNumber?: string | null;
  shift?: 'morning' | 'evening' | 'night' | 'full_day' | null;
  rrStudentId?: string;
  maxLoansAllowed: number;
  currentLoansCount: number;
  outstandingFines: number;
  photoUrl?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type LoanStatus = 'active' | 'returned' | 'overdue' | 'lost';

export interface Loan {
  id: string;
  libraryId: string;
  bookId: string;
  bookTitle: string;
  bookIsbn: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  memberEmail: string;
  issuedAt: string;
  dueDate: string;
  returnedAt?: string;
  status: LoanStatus;
  renewalCount: number;
  maxRenewals: number;
  issuedByUserId: string;
  issuedByUserName: string;
  fineAmount: number;
  finePaid: boolean;
  notes?: string;
}

export type ReservationStatus = 'pending' | 'ready_for_pickup' | 'fulfilled' | 'cancelled' | 'expired';

export interface Reservation {
  id: string;
  libraryId: string;
  bookId: string;
  bookTitle: string;
  bookIsbn: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  queuePosition: number;
  status: ReservationStatus;
  reservedAt: string;
  readyUntil?: string;
  fulfilledAt?: string;
  notes?: string;
}

export type PaymentMethod = 'CASH' | 'CARD' | 'UPI' | 'ONLINE' | 'BANK_TRANSFER';
export type FineStatus = 'pending' | 'paid' | 'waived';

export interface FineRecord {
  id: string;
  libraryId: string;
  loanId: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  bookTitle: string;
  amount: number;
  overdueDays: number;
  status: FineStatus;
  reason: string;
  createdAt: string;
  paidAt?: string;
  paymentMethod?: PaymentMethod;
  receiptNumber?: string;
  collectedByUserId?: string;
  collectedByUserName?: string;
  notes?: string;
}

export interface LibraryUser {
  id: string;
  libraryId: string;
  email: string;
  displayName: string;
  role: Role;
  status: 'active' | 'inactive';
  lastLoginAt?: string;
  avatarUrl?: string;
  createdAt: string;
}

export interface LibrarySettings {
  id: string;
  libraryId: string;
  libraryName: string;
  institutionName: string;
  branchCode: string;
  email: string;
  phone: string;
  address: string;
  website: string;
  currency: string;
  currencySymbol: string;
  defaultLoanPeriodDays: number;
  facultyLoanPeriodDays: number;
  maxBooksStudent: number;
  maxBooksFaculty: number;
  maxBooksGeneral: number;
  gracePeriodDays: number;
  finePerDay: number;
  maxFineBeforeBlock: number;
  maxRenewalsAllowed: number;
  receiptHeader: string;
  receiptFooter: string;
  autoSendEmailAlerts: boolean;
  // Per-library Student Fees GST configuration
  studentGstEnabled?: boolean;
  studentGstRate?: number;
  studentGstInclusive?: boolean;
  studentGstNumber?: string;
  // Per-library Direct UPI payment details (saved by Library Owner)
  upiId?: string;
  upiPayeeName?: string;
  upiEnabled?: boolean;
  upiVerified?: boolean;
  upiVerifiedAt?: string;
}

export type ActivityAction =
  | 'BOOK_CREATED'
  | 'BOOK_UPDATED'
  | 'BOOK_ARCHIVED'
  | 'MEMBER_REGISTERED'
  | 'MEMBER_UPDATED'
  | 'MEMBER_STATUS_CHANGED'
  | 'BOOK_ISSUED'
  | 'BOOK_RETURNED'
  | 'LOAN_RENEWED'
  | 'RESERVATION_CREATED'
  | 'RESERVATION_STATUS_CHANGED'
  | 'FINE_COLLECTED'
  | 'FINE_WAIVED'
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'SETTINGS_UPDATED'
  | 'DATA_EXPORTED'
  | 'DATA_RESTORED'
  | 'LIBRARY_REGISTERED'
  | 'LIBRARY_UPDATED'
  | 'LIBRARY_ACTIVATED'
  | 'LIBRARY_SUSPENDED'
  | 'LIBRARY_REACTIVATED'
  | 'LIBRARY_DELETED'
  | 'LIBRARY_EXPORTED'
  | 'PLAN_CREATED'
  | 'PLAN_UPDATED'
  | 'SUBSCRIPTION_ASSIGNED'
  | 'SUBSCRIPTION_RENEWED'
  | 'SUBSCRIPTION_UPGRADED'
  | 'SUBSCRIPTION_CANCELLED'
  | 'SUBSCRIPTION_PAYMENT_RECORDED'
  | 'TRIAL_EXTENDED'
  | 'SPECIAL_DISCOUNT_SET'
  | 'OFFER_CREATED'
  | 'OFFER_UPDATED'
  | 'OFFER_DELETED';

export interface ActivityLog {
  id: string;
  libraryId: string;
  scope?: 'TENANT' | 'PLATFORM';
  userId: string;
  userName: string;
  userRole: Role;
  action: ActivityAction;
  entityType:
    | 'BOOK'
    | 'MEMBER'
    | 'LOAN'
    | 'RESERVATION'
    | 'FINE'
    | 'USER'
    | 'SETTINGS'
    | 'SYSTEM'
    | 'LIBRARY'
    | 'SUBSCRIPTION'
    | 'PLAN'
    | 'PAYMENT'
    | 'OFFER';
  entityId: string;
  description: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

export interface DashboardMetrics {
  totalBooks: number;
  totalCopies: number;
  availableCopies: number;
  issuedBooks: number;
  activeMembers: number;
  overdueLoans: number;
  pendingFines: number;
  todayIssues: number;
  todayReturns: number;
  activeReservations: number;
}

export type LibraryStatus = 'active' | 'suspended' | 'pending';
export type LibraryPlan = 'starter' | 'pro' | 'enterprise';
export type SubscriptionStatus = 'trial' | 'pending' | 'active' | 'expired' | 'cancelled';
export type BillingCycle = 'monthly' | 'quarterly' | 'half_yearly' | 'yearly' | 'custom';
export type DiscountType = 'none' | 'percentage' | 'fixed';

export interface AccessRestrictions {
  allowReadOnly: boolean;
  blockBookIssues: boolean;
  blockStudentAdmissions: boolean;
  blockSeatChanges: boolean;
  blockFeeCollection: boolean;
  blockStaffChanges: boolean;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  billingCycle: BillingCycle;
  price: number;
  durationDays: number;
  features: string[];
  maxStaff: number;
  maxStudents: number;
  maxSeats: number;
  maxBooks: number;
  tierKey?: LibraryPlan;
  status: 'active' | 'inactive';
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionOffer {
  id: string;
  title: string;
  couponCode: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  applicablePlanIds: string[]; // ['all'] or specific plan IDs
  description?: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface LibrarySubscription {
  id: string;
  libraryId: string;
  libraryName: string;
  libraryCode: string;
  planId: string;
  planName: string;
  billingCycle: BillingCycle;
  price: number;
  status: SubscriptionStatus;
  paymentStatus: 'paid' | 'pending' | 'overdue' | 'cancelled';
  startDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  // Free Trial tracking
  isTrial?: boolean;
  trialDays?: number;
  trialStartDate?: string;
  trialEndDate?: string;
  trialExtendedDays?: number;
  // Library-specific special discount set by Super Admin
  specialDiscountType?: DiscountType;
  specialDiscountValue?: number;
  specialDiscountNote?: string;
  autoRenew: boolean;
  cancelledAt?: string;
  cancelReason?: string;
  restrictions?: AccessRestrictions;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPayment {
  id: string;
  invoiceNumber: string;
  receiptNumber: string;
  subscriptionId: string;
  libraryId: string;
  libraryName: string;
  libraryCode: string;
  ownerName: string;
  ownerEmail: string;
  planId: string;
  planName: string;
  amount: number; // Final payable amount (backward compatible)
  // Detailed GST & Discount invoice breakdown
  basePrice?: number;
  discountType?: DiscountType;
  discountValue?: number;
  discountAmount?: number;
  couponCode?: string;
  offerId?: string;
  offerName?: string;
  taxableAmount?: number;
  gstEnabled?: boolean;
  gstRate?: number;
  gstInclusive?: boolean;
  gstAmount?: number;
  finalAmount?: number;
  currency: string;
  currencySymbol: string;
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded';
  paymentDate: string; // YYYY-MM-DD
  periodStart: string;
  periodEnd: string;
  recordedBy: string;
  transactionReference?: string;
  paymentGateway?: 'MANUAL' | 'RAZORPAY' | 'STRIPE' | 'CASHFREE';
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  notes?: string;
  createdAt: string;
}

export interface PlatformSaaSConfig {
  id: string;
  defaultExpiredRestrictions: AccessRestrictions;
  expiryReminderDaysBefore: number;
  defaultFreeTrialDays: number;
  gstEnabled: boolean;
  gstRate: number;
  gstInclusive: boolean;
  showPriceWithGst: boolean;
  allowSelfServeActivation: boolean;
  supportEmail: string;
  supportPhone: string;
  companyName: string;
  companyAddress: string;
  gstNumber?: string;
  // Separate Super Admin UPI payment details (used ONLY for LibraryPro subscription payments)
  upiId?: string;
  upiPayeeName?: string;
  upiEnabled?: boolean;
  upiVerified?: boolean;
  upiUpdatedAt?: string;
  updatedAt: string;
}

export interface LibraryTenant {
  id: string; // unique libraryId e.g. "lib_main"
  name: string;
  code: string;
  ownerName: string;
  ownerEmail: string;
  ownerUid?: string;
  phone: string;
  address?: string;
  city?: string;
  state?: string;
  plan: LibraryPlan;
  status: LibraryStatus;
  subscriptionId?: string;
  planId?: string;
  planName?: string;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionStartDate?: string;
  subscriptionExpiryDate?: string;
  isTrial?: boolean;
  trialDays?: number;
  trialEndDate?: string;
  specialDiscountType?: DiscountType;
  specialDiscountValue?: number;
  maxSeats: number;
  maxBooks: number;
  maxStaff?: number;
  maxStudents?: number;
  seatCapacityConfigured?: boolean;
  lastActivityAt?: string;
  createdAt: string;
  updatedAt: string;
  suspendedReason?: string;
  suspendedAt?: string;
}

export interface SuperAdminStats {
  totalLibraries: number;
  activeLibraries: number;
  suspendedLibraries: number;
  pendingLibraries: number;
  freeTrialLibraries: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  upcomingRenewalsCount: number;
  totalSubscribers: number;
  monthlySubscriptionRevenue: number;
  totalSubscriptionRevenue: number;
  totalDiscountGiven: number;
  totalGstCollected: number;
  totalBooksAcrossTenants: number;
  totalStudentsAcrossTenants: number;
  totalSeatsAcrossTenants: number;
  totalRevenueAcrossTenants: number;
}

export * from './readingRoom';
export * from './features';


