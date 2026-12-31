export type PlanType = 'daily' | 'monthly' | 'quarterly' | 'half_yearly' | 'yearly' | 'custom';
export type SeatStatus = 'available' | 'occupied' | 'reserved' | 'maintenance';
export type ShiftType = 'full_day' | 'morning' | 'evening' | 'night';
export type AttendanceStatus = 'present' | 'absent' | 'half_day';
export type RRRole = 'SUPER_ADMIN' | 'LIBRARIAN' | 'ASSISTANT';
export type RRDiscountType = 'none' | 'percentage' | 'fixed';

export interface RRPlan {
  id: string;
  libraryId?: string;
  name: string;
  planType: PlanType;
  durationDays: number;
  fee: number;
  description: string;
  features?: string[];
  isActive: boolean;
}

export interface RROffer {
  id: string;
  libraryId: string;
  title: string;
  code?: string;
  offerType: 'special' | 'festival' | 'student';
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

export type StudentGender = 'male' | 'female' | 'other' | 'prefer_not_to_say';

export interface RRStudent {
  id: string;
  libraryId?: string;
  studentId: string; // e.g. RR-2026-001
  name: string;
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string; // YYYY-MM-DD
  gender?: StudentGender;
  photoUrl: string;
  mobile: string;
  email?: string;
  address: string;
  city?: string;
  state?: string;
  pinCode?: string;
  fatherOrGuardianName?: string;
  bloodGroup?: string;
  shift: ShiftType;
  registrationDate?: string; // YYYY-MM-DD
  joiningDate: string; // YYYY-MM-DD (Membership Start Date)
  expiryDate: string; // YYYY-MM-DD
  planId: string;
  planName: string;
  planType: PlanType;
  monthlyFee?: number;
  allottedSeatId?: string;
  allottedSeatNumber?: string;
  feeAmount: number;
  paidAmount: number;
  dueAmount: number;
  // Per-student special discount (configured by Library Owner)
  specialDiscountType?: RRDiscountType;
  specialDiscountValue?: number;
  specialDiscountNote?: string;
  status: 'active' | 'expired' | 'inactive';
  emergencyContact?: string;
  countryCode?: string; // e.g. "+91"
  whatsappConsent?: boolean;
  whatsappConsentStatus?: 'granted' | 'withdrawn' | 'not_asked';
  whatsappConsentAt?: string;
  whatsappConsentWithdrawnAt?: string;
  whatsappConsentSource?: 'registration' | 'owner_update' | 'student_portal';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RRSeat {
  id: string;
  libraryId?: string;
  seatNumber: string; // e.g. "S-01", "S-02"
  floor: string; // e.g. "Ground Floor"
  section: string; // e.g. "Silent Zone", "AC Hall"
  status: SeatStatus;
  currentStudentId?: string;
  currentStudentCode?: string;
  currentStudentName?: string;
  assignedShift?: ShiftType;
  allottedAt?: string;
  hasSocket: boolean;
  hasLight: boolean;
}

export interface RRPayment {
  id: string;
  libraryId?: string;
  receiptNumber: string; // e.g. RCP-RR-2026-1001
  studentId: string;
  studentCode: string;
  studentName: string;
  mobile?: string;
  planId: string;
  planName: string;
  seatNumber?: string;
  amount: number;
  discount: number;
  netAmount: number;
  // Detailed pricing / offer / GST breakdown (backward-compatible)
  baseAmount?: number;
  discountType?: RRDiscountType;
  discountValue?: number;
  offerId?: string;
  offerName?: string;
  offerCode?: string;
  taxableAmount?: number;
  gstEnabled?: boolean;
  gstRate?: number;
  gstInclusive?: boolean;
  gstAmount?: number;
  paymentMethod: 'CASH' | 'UPI' | 'ONLINE' | 'CARD';
  paymentDate: string; // YYYY-MM-DD or ISO
  periodStart: string;
  periodEnd: string;
  collectedBy: string;
  notes?: string;
}

export interface RRAttendance {
  id: string;
  libraryId?: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  seatNumber?: string;
  date: string; // YYYY-MM-DD
  checkInTime: string; // e.g. "08:30 AM" or ISO
  checkOutTime?: string; // e.g. "01:30 PM"
  status: AttendanceStatus;
  shift?: ShiftType;
}

export interface ReadingRoomMetrics {
  totalStudents: number;
  activeStudents: number;
  occupiedSeats: number;
  availableSeats: number;
  reservedSeats: number;
  totalSeats: number;
  todayAttendance: number;
  currentlyPresent: number;
  monthlyFeeCollection: number;
  totalFeeCollection: number;
  totalDiscountGiven: number;
  totalGstCollected: number;
  pendingFees: number;
  expiringIn3Days: number;
  expiredCount: number;
}

export type SeatSwapType = 'vacant' | 'direct';
export type SeatSwapStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type PeerConsentStatus = 'not_required' | 'pending' | 'accepted' | 'declined';

export interface SeatSwapRequest {
  id: string;
  libraryId: string;
  swapType: SeatSwapType;
  requesterAuthUid: string;
  requesterStudentDocId: string;
  requesterStudentCode: string;
  requesterStudentName: string;
  currentSeatId?: string;
  currentSeatNumber?: string;
  requestedSeatId: string;
  requestedSeatNumber: string;
  targetStudentDocId?: string;
  targetStudentCode?: string;
  targetStudentName?: string;
  peerConsentStatus: PeerConsentStatus;
  peerConsentAt?: string;
  peerConsentByUid?: string;
  peerConsentNote?: string;
  reason?: string;
  status: SeatSwapStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedByUid?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

