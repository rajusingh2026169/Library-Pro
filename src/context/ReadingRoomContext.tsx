import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import {
  RRStudent,
  RRSeat,
  RRPlan,
  RROffer,
  RRPayment,
  RRAttendance,
  ReadingRoomMetrics,
  ShiftType,
  RRDiscountType,
  StudentGender,
} from '../types/readingRoom';
import { calculatePricingBreakdown } from '../lib/pricing';
import { getCanonicalPhoneKey, normalizeMobileNumber } from '../lib/phone';
import {
  auth,
  firestore,
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  runTransaction,
  sanitizeForFirestore,
  OperationType,
} from '../services/firebase';
import { useTenant } from './TenantContext';

interface FeeBreakdownInput {
  amount: number;
  baseAmount?: number;
  discount?: number;
  discountType?: RRDiscountType;
  discountValue?: number;
  offerId?: string;
  offerName?: string;
  offerCode?: string;
  gstEnabled?: boolean;
  gstRate?: number;
  gstInclusive?: boolean;
  paymentMethod: 'CASH' | 'UPI' | 'ONLINE' | 'CARD';
}

interface RegisterStudentInput {
  name: string;
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  gender?: StudentGender;
  mobile: string;
  countryCode?: string;
  email?: string;
  address: string;
  city?: string;
  state?: string;
  pinCode?: string;
  fatherOrGuardianName?: string;
  bloodGroup?: string;
  shift: ShiftType;
  registrationDate?: string;
  joiningDate: string;
  expiryDate?: string;
  monthlyFee?: number;
  planId: string;
  allottedSeatId?: string;
  photoUrl?: string;
  emergencyContact?: string;
  whatsappConsent?: boolean;
  notes?: string;
  specialDiscountType?: RRDiscountType;
  specialDiscountValue?: number;
  specialDiscountNote?: string;
  initialPayment?: FeeBreakdownInput;
}

interface AllotSeatOptions {
  shift?: ShiftType;
  allowReassign?: boolean;
}

export interface SyncMemberSeatParams {
  memberCode: string;
  fullName: string;
  phone: string;
  email: string;
  dateOfBirth?: string;
  gender?: StudentGender;
  address?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  photoUrl?: string;
  joinDate: string;
  expiryDate: string;
  planId?: string;
  planName?: string;
  monthlyFee?: number;
  status?: 'active' | 'suspended' | 'expired';
  notes?: string;
  seatId?: string | null;
  shift: ShiftType;
  previousSeatId?: string | null;
  existingRrStudentId?: string | null;
}

export interface SyncMemberSeatResult {
  success: boolean;
  error?: string;
  allottedSeatId?: string | null;
  allottedSeatNumber?: string | null;
  shift?: ShiftType | null;
  rrStudentId?: string;
}

interface ReadingRoomContextType {
  students: RRStudent[];
  seats: RRSeat[];
  plans: RRPlan[];
  offers: RROffer[];
  payments: RRPayment[];
  attendance: RRAttendance[];
  metrics: ReadingRoomMetrics;
  isLoading: boolean;

  // Student Actions
  registerStudent: (data: RegisterStudentInput) => Promise<{ success: boolean; student?: RRStudent; receipt?: RRPayment; error?: string }>;
  updateStudent: (id: string, updates: Partial<RRStudent>) => Promise<{ success: boolean; error?: string }>;
  deactivateStudent: (id: string) => Promise<{ success: boolean; error?: string }>;

  // Seat Actions
  allotSeat: (seatId: string, studentId: string, options?: AllotSeatOptions) => Promise<{ success: boolean; error?: string }>;
  syncMemberSeatAssignment: (params: SyncMemberSeatParams) => Promise<SyncMemberSeatResult>;
  vacateSeat: (seatId: string) => Promise<{ success: boolean; error?: string }>;
  setSeatStatus: (seatId: string, status: RRSeat['status']) => Promise<{ success: boolean; error?: string }>;
  addSeat: (seatData: Omit<RRSeat, 'id'>) => Promise<{ success: boolean; error?: string }>;
  deleteSeat: (seatId: string) => Promise<{ success: boolean; error?: string }>;
  adjustSeatCount: (
    targetCount: number,
    options?: { floor?: string; section?: string }
  ) => Promise<{ success: boolean; added?: number; removed?: number; error?: string }>;

  // Plan Actions
  savePlan: (plan: Omit<RRPlan, 'id'> & { id?: string }) => Promise<{ success: boolean; error?: string }>;
  togglePlanStatus: (planId: string) => Promise<{ success: boolean; error?: string }>;

  // Student Offers & Festival Discounts Actions (strictly tenant-isolated)
  saveOffer: (
    offer: Omit<RROffer, 'id' | 'libraryId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<{ success: boolean; error?: string }>;
  toggleOfferStatus: (offerId: string) => Promise<{ success: boolean; error?: string }>;
  deleteOffer: (offerId: string) => Promise<{ success: boolean; error?: string }>;

  // Fee & Receipt Actions
  collectFee: (params: FeeBreakdownInput & {
    studentId: string;
    planId?: string;
    notes?: string;
  }) => Promise<{ success: boolean; receipt?: RRPayment; error?: string }>;

  // Attendance Actions
  checkInStudent: (studentId: string) => Promise<{ success: boolean; error?: string }>;
  checkOutStudent: (studentId: string) => Promise<{ success: boolean; error?: string }>;
  markAttendance: (record: Omit<RRAttendance, 'id'>) => Promise<{ success: boolean; error?: string }>;

  // Helpers
  generateNextReceiptNumber: () => string;
  generateNextStudentCode: () => string;
}

const ReadingRoomContext = createContext<ReadingRoomContextType | undefined>(undefined);

// Initial default membership plans
const DEFAULT_PLANS: RRPlan[] = [
  {
    id: 'plan_daily',
    name: 'Daily Pass',
    planType: 'daily',
    durationDays: 1,
    fee: 60,
    description: 'Single day access to desk, high-speed WiFi and silent study hall.',
    features: ['High-speed WiFi', 'Reserved Desk for 1 Day', 'Power Socket & Lamp', 'RO Water'],
    isActive: true,
  },
  {
    id: 'plan_monthly',
    name: 'Monthly Regular',
    planType: 'monthly',
    durationDays: 30,
    fee: 900,
    description: 'Most popular! 30-day fixed seat allocation with locker access.',
    features: ['Fixed Dedicated Seat', 'Daily Locker Access', 'High-Speed WiFi', 'AC Hall', 'RO Water & Tea/Coffee'],
    isActive: true,
  },
  {
    id: 'plan_quarterly',
    name: 'Quarterly Scholar',
    planType: 'quarterly',
    durationDays: 90,
    fee: 2400,
    description: 'Quarterly package with discounted monthly fee and priority locker.',
    features: ['Dedicated Fixed Seat', 'Personal Locker Included', 'Priority Booking', '24/7 Power Backup', 'Tea & Coffee'],
    isActive: true,
  },
  {
    id: 'plan_yearly',
    name: 'Yearly Champion',
    planType: 'yearly',
    durationDays: 365,
    fee: 8500,
    description: 'Full year study membership with all amenities & maximum savings.',
    features: ['Fixed Seat Guaranteed', 'Premium Locker', 'Free Printing (50 pages/mo)', 'Complimentary Beverages', 'Career Mentorship'],
    isActive: true,
  },
];

// Initial clean available seats (120 seats — 100+ study desks by default)
const DEFAULT_SEAT_COUNT = 120;
const buildDefaultSeats = (libraryId: string, count: number = DEFAULT_SEAT_COUNT): RRSeat[] =>
  Array.from({ length: count }, (_, i) => {
    const idx = i + 1;
    const num = idx.toString().padStart(2, '0');
    const floor = idx <= 60 ? 'Ground Floor' : idx <= 110 ? '1st Floor' : '2nd Floor';
    const section =
      idx <= 60 ? 'AC Main Hall' : idx <= 110 ? 'Silent Reading Zone' : 'Exam Prep Wing';
    return {
      id: `seat_${libraryId}_${idx}`,
      libraryId,
      seatNumber: `S-${num}`,
      floor,
      section,
      status: 'available',
      currentStudentId: undefined,
      currentStudentName: undefined,
      allottedAt: undefined,
      hasSocket: true,
      hasLight: true,
    };
  });

export const ReadingRoomProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentLibraryId, currentLibrary, updateLibraryDetails, isSuperAdmin, tenantAccess } = useTenant();

  const [students, setStudents] = useState<RRStudent[]>([]);
  const [seats, setSeats] = useState<RRSeat[]>([]);
  const [plans, setPlans] = useState<RRPlan[]>(DEFAULT_PLANS);
  const [offers, setOffers] = useState<RROffer[]>([]);
  const [payments, setPayments] = useState<RRPayment[]>([]);
  const [attendance, setAttendance] = useState<RRAttendance[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const checkWriteAllowed = (restrictionKey: keyof typeof tenantAccess.restrictions): string | null => {
    if (isSuperAdmin) return null;
    if (!tenantAccess.isRestricted) return null;
    if (tenantAccess.isSuspended || tenantAccess.isPending || tenantAccess.isCancelled || tenantAccess.restrictions[restrictionKey]) {
      return tenantAccess.restrictionMessage || 'This operation is blocked by your current account or subscription status.';
    }
    return null;
  };

  // Initialize plans and 100+ seats if empty in Firestore for this library tenant
  useEffect(() => {
    const libId = currentLibraryId;
    if (!libId || !auth.currentUser) {
      setIsLoading(false);
      return;
    }
    const initAndSyncFirestore = async () => {
      try {
        const plansSnap = await getDocs(
          query(collection(firestore, 'rr_plans'), where('libraryId', '==', libId))
        );
        if (plansSnap.empty) {
          const planBatch = writeBatch(firestore);
          for (const plan of DEFAULT_PLANS) {
            const tenantPlanId = libId === 'lib_main' ? plan.id : `${plan.id}_${libId}`;
            planBatch.set(
              doc(firestore, 'rr_plans', tenantPlanId),
              sanitizeForFirestore({ ...plan, id: tenantPlanId, libraryId: libId })
            );
          }
          await planBatch.commit();
        }

        const seatsSnap = await getDocs(
          query(collection(firestore, 'rr_seats'), where('libraryId', '==', libId))
        );
        const alreadyConfigured =
          Boolean(currentLibrary?.seatCapacityConfigured) ||
          localStorage.getItem(`librarypro_seats_configured_${libId}`) === '1';

        if (seatsSnap.empty) {
          const defaultSeats = buildDefaultSeats(libId, DEFAULT_SEAT_COUNT);
          const seatBatch = writeBatch(firestore);
          for (const seat of defaultSeats) {
            seatBatch.set(doc(firestore, 'rr_seats', seat.id), sanitizeForFirestore(seat));
          }
          await seatBatch.commit();
          localStorage.setItem(`librarypro_seats_configured_${libId}`, '1');
        } else if (seatsSnap.docs.length <= 30 && !alreadyConfigured) {
          const existingNums = new Set<number>();
          seatsSnap.docs.forEach((d) => {
            const match = String(d.data().seatNumber || '').match(/\d+/);
            if (match) existingNums.add(parseInt(match[0], 10));
          });
          let maxNum = existingNums.size > 0 ? Math.max(...Array.from(existingNums)) : seatsSnap.docs.length;
          const needed = DEFAULT_SEAT_COUNT - seatsSnap.docs.length;
          if (needed > 0) {
            const expandBatch = writeBatch(firestore);
            for (let i = 1; i <= needed; i++) {
              const numVal = maxNum + i;
              const seatNo = `S-${numVal.toString().padStart(2, '0')}`;
              const floor = numVal <= 60 ? 'Ground Floor' : numVal <= 110 ? '1st Floor' : '2nd Floor';
              const section =
                numVal <= 60 ? 'AC Main Hall' : numVal <= 110 ? 'Silent Reading Zone' : 'Exam Prep Wing';
              const newSeat: RRSeat = {
                id: `seat_${libId}_${numVal}_${Date.now().toString(36).slice(-3)}`,
                libraryId: libId,
                seatNumber: seatNo,
                floor,
                section,
                status: 'available',
                hasSocket: true,
                hasLight: true,
              };
              expandBatch.set(doc(firestore, 'rr_seats', newSeat.id), sanitizeForFirestore(newSeat));
            }
            await expandBatch.commit();
          }
          localStorage.setItem(`librarypro_seats_configured_${libId}`, '1');
          if (currentLibrary) {
            updateLibraryDetails(currentLibrary.id, {
              seatCapacityConfigured: true,
            }).catch(() => {});
          }
        }
      } catch (err) {
        console.warn('Reading room Firestore initial setup warning:', err);
      } finally {
        setIsLoading(false);
      }
    };

    void initAndSyncFirestore();
  }, [currentLibraryId]);

  // Real-time synchronization listeners scoped strictly to currentLibraryId
  useEffect(() => {
    if (!currentLibraryId || !auth.currentUser) {
      setStudents([]);
      setSeats([]);
      setPayments([]);
      setAttendance([]);
      return;
    }

    const qStudents = query(collection(firestore, 'rr_students'), where('libraryId', '==', currentLibraryId));
    const qSeats = query(collection(firestore, 'rr_seats'), where('libraryId', '==', currentLibraryId));
    const qPlans = query(collection(firestore, 'rr_plans'), where('libraryId', '==', currentLibraryId));
    const qOffers = query(collection(firestore, 'rr_offers'), where('libraryId', '==', currentLibraryId));
    const qPayments = query(collection(firestore, 'rr_payments'), where('libraryId', '==', currentLibraryId));
    const qAttendance = query(collection(firestore, 'rr_attendance'), where('libraryId', '==', currentLibraryId));

    const unsubStudents = onSnapshot(
      qStudents,
      (snap) => {
        const loaded: RRStudent[] = snap.docs.map((d) => ({ ...(d.data() as RRStudent), id: d.id }));
        const today = new Date().toISOString().split('T')[0];
        const evaluated = loaded.map((s) => {
          if (s.status === 'active' && s.expiryDate < today) {
            return { ...s, status: 'expired' as const };
          }
          return s;
        });
        setStudents(evaluated);
      },
      (err) => console.warn('rr_students onSnapshot warning:', err?.code || err?.message)
    );

    const unsubSeats = onSnapshot(
      qSeats,
      (snap) => {
        const loaded: RRSeat[] = snap.docs.map((d) => ({ ...(d.data() as RRSeat), id: d.id }));
        loaded.sort((a, b) => a.seatNumber.localeCompare(b.seatNumber, undefined, { numeric: true }));
        setSeats(loaded);
      },
      (err) => console.warn('rr_seats onSnapshot warning:', err?.code || err?.message)
    );

    const unsubPlans = onSnapshot(
      qPlans,
      (snap) => {
        const loaded: RRPlan[] = snap.docs.map((d) => ({ ...(d.data() as RRPlan), id: d.id }));
        setPlans(loaded);
      },
      (err) => console.warn('rr_plans onSnapshot warning:', err?.code || err?.message)
    );

    const unsubOffers = onSnapshot(
      qOffers,
      (snap) => {
        const loaded: RROffer[] = snap.docs.map((d) => ({ ...(d.data() as RROffer), id: d.id }));
        loaded.sort(
          (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
        setOffers(loaded);
      },
      (err) => console.warn('rr_offers onSnapshot warning:', err?.code || err?.message)
    );

    const unsubPayments = onSnapshot(
      qPayments,
      (snap) => {
        const loaded: RRPayment[] = snap.docs.map((d) => ({ ...(d.data() as RRPayment), id: d.id }));
        loaded.sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
        setPayments(loaded);
      },
      (err) => console.warn('rr_payments onSnapshot warning:', err?.code || err?.message)
    );

    const unsubAttendance = onSnapshot(
      qAttendance,
      (snap) => {
        const loaded: RRAttendance[] = snap.docs.map((d) => ({ ...(d.data() as RRAttendance), id: d.id }));
        loaded.sort((a, b) => b.date.localeCompare(a.date));
        setAttendance(loaded);
      },
      (err) => console.warn('rr_attendance onSnapshot warning:', err?.code || err?.message)
    );

    return () => {
      unsubStudents();
      unsubSeats();
      unsubPlans();
      unsubOffers();
      unsubPayments();
      unsubAttendance();
    };
  }, [currentLibraryId]);

  // Receipt Number Generator: RCP-RR-YYYY-XXXX
  const generateNextReceiptNumber = (): string => {
    const year = new Date().getFullYear();
    const count = payments.length + 1001;
    return `RCP-RR-${year}-${count}`;
  };

  // Collision-free Student ID Generator: RR-YYYY-NNN
  const generateNextStudentCode = (): string => {
    const year = new Date().getFullYear();
    const prefix = `RR-${year}-`;
    let maxSeq = 0;
    students.forEach((s) => {
      const code = String(s.studentId || '');
      if (code.startsWith(prefix)) {
        const num = parseInt(code.slice(prefix.length), 10);
        if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
      } else {
        const m = code.match(/(\d+)$/);
        if (m && students.length < 1) {
          const num = parseInt(m[1], 10);
          if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
        }
      }
    });
    const nextSeq = Math.max(maxSeq + 1, students.length + 1);
    return `${prefix}${nextSeq.toString().padStart(3, '0')}`;
  };

  // Metrics computation
  const metrics = useMemo<ReadingRoomMetrics>(() => {
    const totalStudents = students.length;
    const activeStudents = students.filter((s) => s.status === 'active').length;
    const occupiedSeats = seats.filter((s) => s.status === 'occupied').length;
    const availableSeats = seats.filter((s) => s.status === 'available').length;
    const reservedSeats = seats.filter((s) => s.status === 'reserved').length;
    const totalSeats = seats.length;

    const today = new Date().toISOString().split('T')[0];
    const todayLogs = attendance.filter((a) => a.date === today && a.status === 'present');
    const todayAttendance = todayLogs.length;
    const currentlyPresent = todayLogs.filter((a) => !a.checkOutTime).length;

    // Monthly & total fee collection, discounts given, and GST collected
    const currentMonthPrefix = today.slice(0, 7); // e.g. "2026-02"
    const monthlyFeeCollection = payments
      .filter((p) => p.paymentDate.startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + (Number(p.netAmount) || 0), 0);

    const totalFeeCollection = payments.reduce((sum, p) => sum + (Number(p.netAmount) || 0), 0);
    const totalDiscountGiven = payments.reduce((sum, p) => sum + (Number(p.discount) || 0), 0);
    const totalGstCollected = payments.reduce((sum, p) => sum + (Number(p.gstAmount) || 0), 0);

    const pendingFees = students.reduce((sum, s) => sum + (s.dueAmount || 0), 0);

    // Expiry alerts
    const threeDaysLater = new Date();
    threeDaysLater.setDate(threeDaysLater.getDate() + 3);
    const threeDaysStr = threeDaysLater.toISOString().split('T')[0];

    const expiringIn3Days = students.filter(
      (s) => s.status === 'active' && s.expiryDate >= today && s.expiryDate <= threeDaysStr
    ).length;

    const expiredCount = students.filter((s) => s.status === 'expired' || s.expiryDate < today).length;

    return {
      totalStudents,
      activeStudents,
      occupiedSeats,
      availableSeats,
      reservedSeats,
      totalSeats,
      todayAttendance,
      currentlyPresent,
      monthlyFeeCollection,
      totalFeeCollection,
      totalDiscountGiven,
      totalGstCollected,
      pendingFees,
      expiringIn3Days,
      expiredCount,
    };
  }, [students, seats, payments, attendance]);

  // Actions

  // 1. Register Student
  const registerStudent = async (data: RegisterStudentInput) => {
    const blocked = checkWriteAllowed('blockStudentAdmissions');
    if (blocked) return { success: false, error: blocked };
    if (currentLibrary?.maxStudents && students.length >= currentLibrary.maxStudents) {
      return {
        success: false,
        error: `Maximum student limit (${currentLibrary.maxStudents}) reached for your current SaaS plan.`,
      };
    }
    try {
      const libId = currentLibraryId;
      const cc = data.countryCode || '+91';
      const phoneCheck = normalizeMobileNumber(data.mobile, cc);
      if (!phoneCheck.valid) {
        return { success: false, error: phoneCheck.error || 'Please enter a valid mobile number.' };
      }
      const dupStudent = students.find(
        (s) => getCanonicalPhoneKey(s.mobile, s.countryCode || '+91') === phoneCheck.e164Digits
      );
      if (dupStudent) {
        return {
          success: false,
          error: `Duplicate student: ${phoneCheck.display} is already registered to ${dupStudent.name} (${dupStudent.studentId}).`,
        };
      }

      const selectedPlan = plans.find((p) => p.id === data.planId) || plans[0];
      const duration = selectedPlan ? selectedPlan.durationDays : 30;
      const todayIso = new Date().toISOString().split('T')[0];

      const joiningDateStr = data.joiningDate || todayIso;
      const registrationDateStr = data.registrationDate || todayIso;
      const computedExpiry = (() => {
        if (data.expiryDate) return data.expiryDate;
        const startDate = new Date(joiningDateStr);
        if (Number.isNaN(startDate.getTime())) {
          const fallback = new Date();
          fallback.setDate(fallback.getDate() + duration);
          return fallback.toISOString().split('T')[0];
        }
        startDate.setDate(startDate.getDate() + duration);
        return startDate.toISOString().split('T')[0];
      })();

      const firstName = (data.firstName || '').trim();
      const lastName = (data.lastName || '').trim();
      const fullName = (data.name || `${firstName} ${lastName}`).replace(/\s+/g, ' ').trim();
      if (!fullName) {
        return { success: false, error: 'Please enter the student name.' };
      }

      const studentCode = generateNextStudentCode();
      const newStudentId = `stu_rr_${Date.now()}`;

      let allottedSeat: RRSeat | undefined;
      if (data.allottedSeatId) {
        allottedSeat = seats.find((s) => s.id === data.allottedSeatId);
        if (!allottedSeat) {
          return { success: false, error: 'Selected seat was not found in this library.' };
        }
        if (allottedSeat.status !== 'available' || Boolean(allottedSeat.currentStudentId)) {
          const reason =
            allottedSeat.status === 'occupied'
              ? `occupied by ${allottedSeat.currentStudentName || 'another student'}`
              : allottedSeat.status === 'reserved'
              ? 'reserved / on hold'
              : 'blocked / under maintenance';
          return {
            success: false,
            error: `Seat ${allottedSeat.seatNumber} is currently ${reason} and cannot be assigned.`,
          };
        }
      }

      const initPay = data.initialPayment;
      const basePlanFee = selectedPlan?.fee ?? 0;
      const calcInit = initPay
        ? calculatePricingBreakdown({
            basePrice: initPay.baseAmount ?? basePlanFee,
            discountType:
              initPay.discountType ||
              (initPay.discount && initPay.discount > 0 ? 'fixed' : 'none'),
            discountValue: initPay.discountValue ?? (initPay.discount || 0),
            gstEnabled: initPay.gstEnabled,
            gstRate: initPay.gstRate,
            gstInclusive: initPay.gstInclusive,
          })
        : null;

      const initialPaid = initPay ? initPay.amount : 0;
      const discount = calcInit ? calcInit.discountAmount : 0;
      const netPayable = calcInit ? calcInit.finalAmount : basePlanFee;
      const due = Math.max(0, netPayable - initialPaid);
      const computedMonthlyFee =
        data.monthlyFee !== undefined && Number.isFinite(Number(data.monthlyFee))
          ? Math.max(0, Number(data.monthlyFee))
          : duration > 0
          ? Math.round((basePlanFee / duration) * 30)
          : basePlanFee;

      const nowIso = new Date().toISOString();
      const consentGranted = data.whatsappConsent === true;
      const newStudent: RRStudent = {
        id: newStudentId,
        libraryId: libId,
        studentId: studentCode,
        name: fullName,
        firstName: firstName || fullName.split(' ')[0] || '',
        lastName: lastName || fullName.split(' ').slice(1).join(' ') || '',
        dateOfBirth: data.dateOfBirth?.trim() || '',
        gender: data.gender || undefined,
        photoUrl: data.photoUrl?.trim() || '',
        mobile: phoneCheck.nationalDigits,
        countryCode: phoneCheck.countryCode,
        email: data.email?.trim() || '',
        address: data.address.trim(),
        city: data.city?.trim() || '',
        state: data.state?.trim() || '',
        pinCode: data.pinCode?.trim() || '',
        fatherOrGuardianName: data.fatherOrGuardianName?.trim() || '',
        bloodGroup: data.bloodGroup || '',
        shift: data.shift || 'full_day',
        registrationDate: registrationDateStr,
        joiningDate: joiningDateStr,
        expiryDate: computedExpiry,
        planId: selectedPlan.id,
        planName: selectedPlan.name,
        planType: selectedPlan.planType,
        monthlyFee: computedMonthlyFee,
        allottedSeatId: allottedSeat ? allottedSeat.id : undefined,
        allottedSeatNumber: allottedSeat ? allottedSeat.seatNumber : undefined,
        feeAmount: basePlanFee,
        paidAmount: initialPaid,
        dueAmount: due,
        specialDiscountType: data.specialDiscountType || 'none',
        specialDiscountValue: data.specialDiscountValue || 0,
        specialDiscountNote: data.specialDiscountNote || '',
        status: 'active',
        emergencyContact: data.emergencyContact || '',
        whatsappConsent: consentGranted,
        whatsappConsentStatus: consentGranted ? 'granted' : 'not_asked',
        whatsappConsentAt: consentGranted ? nowIso : undefined,
        whatsappConsentSource: 'registration',
        notes: data.notes || '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const studentRef = doc(firestore, 'rr_students', newStudentId);
      if (allottedSeat) {
        const seatRef = doc(firestore, 'rr_seats', allottedSeat.id);
        const seatUpdate = {
          status: 'occupied' as const,
          currentStudentId: newStudentId,
          currentStudentCode: studentCode,
          currentStudentName: newStudent.name,
          assignedShift: newStudent.shift,
          allottedAt: newStudent.joiningDate,
        };
        await runTransaction(firestore, async (tx) => {
          const freshSeat = await tx.get(seatRef);
          if (!freshSeat.exists()) {
            throw new Error('Selected seat no longer exists.');
          }
          const seatData = freshSeat.data() as RRSeat;
          if (seatData.libraryId && seatData.libraryId !== libId) {
            throw new Error('Selected seat does not belong to this library.');
          }
          if (seatData.status !== 'available' || Boolean(seatData.currentStudentId)) {
            throw new Error(
              `Seat ${seatData.seatNumber} is no longer available. Please choose another vacant seat.`
            );
          }
          tx.set(studentRef, sanitizeForFirestore(newStudent));
          tx.update(seatRef, sanitizeForFirestore(seatUpdate));
        });
      } else {
        await setDoc(studentRef, sanitizeForFirestore(newStudent));
      }

      let generatedReceipt: RRPayment | undefined;
      if (initPay && initialPaid > 0 && calcInit) {
        const receiptNo = generateNextReceiptNumber();
        const payId = `pay_rr_${Date.now()}`;
        generatedReceipt = {
          id: payId,
          libraryId: libId,
          receiptNumber: receiptNo,
          studentId: newStudentId,
          studentCode: studentCode,
          studentName: newStudent.name,
          mobile: newStudent.mobile,
          planId: selectedPlan.id,
          planName: selectedPlan.name,
          seatNumber: allottedSeat ? allottedSeat.seatNumber : undefined,
          amount: initialPaid,
          discount,
          netAmount: initialPaid,
          baseAmount: calcInit.basePrice,
          discountType: calcInit.discountType,
          discountValue: calcInit.discountValue,
          offerId: initPay.offerId || '',
          offerName: initPay.offerName || '',
          offerCode: initPay.offerCode || '',
          taxableAmount: calcInit.taxableAmount,
          gstEnabled: calcInit.gstEnabled,
          gstRate: calcInit.gstRate,
          gstInclusive: calcInit.gstInclusive,
          gstAmount: calcInit.gstAmount,
          paymentMethod: initPay.paymentMethod,
          paymentDate: todayIso,
          periodStart: newStudent.joiningDate,
          periodEnd: computedExpiry,
          collectedBy: 'Library Desk',
          notes: 'Admission initial fee payment',
        };
        await setDoc(doc(firestore, 'rr_payments', payId), sanitizeForFirestore(generatedReceipt));
      }

      // Local optimistic update
      setStudents((prev) => [newStudent, ...prev]);
      if (allottedSeat) {
        setSeats((prev) =>
          prev.map((s) =>
            s.id === allottedSeat!.id
              ? {
                  ...s,
                  status: 'occupied',
                  currentStudentId: newStudentId,
                  currentStudentCode: studentCode,
                  currentStudentName: newStudent.name,
                  assignedShift: newStudent.shift,
                  allottedAt: newStudent.joiningDate,
                }
              : s
          )
        );
      }
      if (generatedReceipt) {
        setPayments((prev) => [generatedReceipt!, ...prev]);
      }

      return { success: true, student: newStudent, receipt: generatedReceipt };
    } catch (err: any) {
      console.error('Error registering reading room student:', err);
      return { success: false, error: err?.message || 'Failed to register student.' };
    }
  };

  // 2. Update Student
  const updateStudent = async (id: string, updates: Partial<RRStudent>) => {
    const blocked = checkWriteAllowed('blockStudentAdmissions');
    if (blocked) return { success: false, error: blocked };
    try {
      const existing = students.find((s) => s.id === id);
      const nextUpdates: Partial<RRStudent> = { ...updates };

      if (updates.mobile !== undefined || updates.countryCode !== undefined) {
        const cc = updates.countryCode || existing?.countryCode || '+91';
        const rawMob = updates.mobile ?? existing?.mobile ?? '';
        const phoneCheck = normalizeMobileNumber(rawMob, cc);
        if (!phoneCheck.valid) {
          return { success: false, error: phoneCheck.error || 'Please enter a valid mobile number.' };
        }
        const dup = students.find(
          (s) =>
            s.id !== id &&
            getCanonicalPhoneKey(s.mobile, s.countryCode || '+91') === phoneCheck.e164Digits
        );
        if (dup) {
          return {
            success: false,
            error: `Duplicate mobile: ${phoneCheck.display} is already used by ${dup.name} (${dup.studentId}).`,
          };
        }
        nextUpdates.mobile = phoneCheck.nationalDigits;
        nextUpdates.countryCode = phoneCheck.countryCode;
      }

      const payload = sanitizeForFirestore({ ...nextUpdates, updatedAt: new Date().toISOString() });
      await updateDoc(doc(firestore, 'rr_students', id), payload);

      setStudents((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...payload } : s))
      );

      // If name updated, also update occupied seat occupant name
      if (updates.name) {
        const student = students.find((s) => s.id === id);
        if (student && student.allottedSeatId) {
          await updateDoc(doc(firestore, 'rr_seats', student.allottedSeatId), {
            currentStudentName: updates.name,
          });
        }
      }

      return { success: true };
    } catch (err: any) {
      console.error('Error updating student:', err);
      return { success: false, error: err?.message || 'Failed to update student.' };
    }
  };

  // 3. Deactivate Student & Vacate Seat
  const deactivateStudent = async (id: string) => {
    const blocked = checkWriteAllowed('blockStudentAdmissions');
    if (blocked) return { success: false, error: blocked };
    try {
      const student = students.find((s) => s.id === id);
      if (!student) return { success: false, error: 'Student not found.' };

      if (student.allottedSeatId) {
        await vacateSeat(student.allottedSeatId);
      }

      await updateDoc(doc(firestore, 'rr_students', id), {
        status: 'inactive',
        allottedSeatId: null,
        allottedSeatNumber: null,
        updatedAt: new Date().toISOString(),
      });

      setStudents((prev) =>
        prev.map((s) =>
          s.id === id
            ? { ...s, status: 'inactive', allottedSeatId: undefined, allottedSeatNumber: undefined }
            : s
        )
      );

      return { success: true };
    } catch (err: any) {
      console.error('Error deactivating student:', err);
      return { success: false, error: err?.message || 'Failed to deactivate student.' };
    }
  };

  // 4. Allot Seat (Atomic transaction: strictly single student per seat & single active seat per student)
  const allotSeat = async (seatId: string, studentId: string, options?: AllotSeatOptions) => {
    const blocked = checkWriteAllowed('blockSeatChanges');
    if (blocked) return { success: false, error: blocked };
    if (!currentLibraryId) return { success: false, error: 'No active library selected.' };
    try {
      const libId = currentLibraryId;
      const targetSeat = seats.find((s) => s.id === seatId);
      if (!targetSeat) return { success: false, error: 'Seat does not exist.' };

      if (targetSeat.libraryId && targetSeat.libraryId !== libId) {
        return { success: false, error: 'Selected seat does not belong to the active library.' };
      }

      if (targetSeat.status !== 'available' || (targetSeat.currentStudentId && targetSeat.currentStudentId !== studentId)) {
        const reason =
          targetSeat.status === 'occupied'
            ? `already occupied by ${targetSeat.currentStudentName || 'another student'}`
            : targetSeat.status === 'reserved'
            ? 'currently reserved / on hold'
            : 'blocked / under maintenance';
        return {
          success: false,
          error: `Seat ${targetSeat.seatNumber} is ${reason}. Choose an available seat.`,
        };
      }

      const targetStudent = students.find((s) => s.id === studentId);
      if (!targetStudent) return { success: false, error: 'Student does not exist.' };
      if (targetStudent.libraryId && targetStudent.libraryId !== libId) {
        return { success: false, error: 'Selected student does not belong to the active library.' };
      }

      // Guard against duplicate active seat allocations
      const otherHeldSeat = seats.find(
        (s) => s.id !== seatId && s.currentStudentId === targetStudent.id
      );
      const existingSeatId =
        targetStudent.allottedSeatId && targetStudent.allottedSeatId !== seatId
          ? targetStudent.allottedSeatId
          : otherHeldSeat?.id;

      if (existingSeatId && !options?.allowReassign) {
        const existingSeatNum =
          seats.find((s) => s.id === existingSeatId)?.seatNumber ||
          targetStudent.allottedSeatNumber ||
          existingSeatId;
        return {
          success: false,
          error: `${targetStudent.name} (${targetStudent.studentId}) is already assigned to Seat ${existingSeatNum}. Vacate that seat first before assigning a new one.`,
        };
      }

      const todayStr = new Date().toISOString().split('T')[0];
      const nowIso = new Date().toISOString();
      const effectiveShift: ShiftType = options?.shift || targetStudent.shift || 'full_day';

      const seatRef = doc(firestore, 'rr_seats', seatId);
      const studentRef = doc(firestore, 'rr_students', studentId);

      const seatUpdate = {
        status: 'occupied' as const,
        currentStudentId: targetStudent.id,
        currentStudentCode: targetStudent.studentId,
        currentStudentName: targetStudent.name,
        assignedShift: effectiveShift,
        allottedAt: todayStr,
      };
      const studentUpdate = {
        allottedSeatId: targetSeat.id,
        allottedSeatNumber: targetSeat.seatNumber,
        shift: effectiveShift,
        updatedAt: nowIso,
      };

      await runTransaction(firestore, async (tx) => {
        const freshSeatSnap = await tx.get(seatRef);
        const freshStudentSnap = await tx.get(studentRef);
        if (!freshSeatSnap.exists()) throw new Error('Seat does not exist.');
        if (!freshStudentSnap.exists()) throw new Error('Student does not exist.');

        const freshSeat = freshSeatSnap.data() as RRSeat;
        const freshStudent = freshStudentSnap.data() as RRStudent;

        if (freshSeat.libraryId && freshSeat.libraryId !== libId) {
          throw new Error('Cross-library seat assignment is not allowed.');
        }
        if (freshStudent.libraryId && freshStudent.libraryId !== libId) {
          throw new Error('Cross-library student assignment is not allowed.');
        }
        if (
          freshSeat.status !== 'available' ||
          (freshSeat.currentStudentId && freshSeat.currentStudentId !== studentId)
        ) {
          throw new Error(
            `Seat ${freshSeat.seatNumber} is no longer available (${freshSeat.status}).`
          );
        }

        const freshPrevSeatId =
          freshStudent.allottedSeatId && freshStudent.allottedSeatId !== seatId
            ? freshStudent.allottedSeatId
            : existingSeatId;

        if (freshPrevSeatId && !options?.allowReassign) {
          throw new Error(
            `${freshStudent.name} already holds Seat ${freshStudent.allottedSeatNumber || freshPrevSeatId}. Vacate it first.`
          );
        }

        if (freshPrevSeatId && options?.allowReassign) {
          const prevSeatRef = doc(firestore, 'rr_seats', freshPrevSeatId);
          tx.update(prevSeatRef, {
            status: 'available',
            currentStudentId: null,
            currentStudentCode: null,
            currentStudentName: null,
            assignedShift: null,
            allottedAt: null,
          });
        }

        tx.update(seatRef, seatUpdate);
        tx.update(studentRef, studentUpdate);
      });

      // Local optimistic update
      setSeats((prev) =>
        prev.map((s) => {
          if (s.id === seatId) return { ...s, ...seatUpdate };
          if (existingSeatId && options?.allowReassign && s.id === existingSeatId) {
            return {
              ...s,
              status: 'available',
              currentStudentId: undefined,
              currentStudentCode: undefined,
              currentStudentName: undefined,
              assignedShift: undefined,
              allottedAt: undefined,
            };
          }
          return s;
        })
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, ...studentUpdate } : s))
      );

      return { success: true };
    } catch (err: any) {
      console.error('Error allotting seat:', err);
      return { success: false, error: err?.message || 'Failed to allot seat.' };
    }
  };

  // 4b. Sync seat allocation from Student Registration Form (creates/links rr_students without duplicates & atomically updates rr_seats)
  const syncMemberSeatAssignment = async (params: SyncMemberSeatParams): Promise<SyncMemberSeatResult> => {
    const requestedSeatId = params.seatId || null;
    const prevSeatId = params.previousSeatId || null;

    if (!currentLibraryId) {
      if (requestedSeatId) {
        return { success: false, error: 'No active library selected for seat assignment.' };
      }
      return { success: true };
    }

    const libId = currentLibraryId;
    const codeKey = params.memberCode.trim().toLowerCase();
    const emailKey = params.email.trim().toLowerCase();
    const phoneCheck = normalizeMobileNumber(params.phone || '', '+91');
    const phoneKey = phoneCheck.valid ? phoneCheck.e164Digits : '';

    // Find existing linked rr_students record to prevent duplicates
    const matchedStudent =
      (params.existingRrStudentId ? students.find((s) => s.id === params.existingRrStudentId) : undefined) ||
      students.find((s) => s.studentId.trim().toLowerCase() === codeKey) ||
      (phoneKey
        ? students.find((s) => getCanonicalPhoneKey(s.mobile, s.countryCode || '+91') === phoneKey)
        : undefined) ||
      (emailKey ? students.find((s) => (s.email || '').trim().toLowerCase() === emailKey) : undefined);

    const effectivePrevSeatId = prevSeatId || matchedStudent?.allottedSeatId || null;

    // Nothing to change on reading room seats if neither requesting a seat nor vacating one
    if (!requestedSeatId && !effectivePrevSeatId && !matchedStudent) {
      return { success: true, allottedSeatId: null, allottedSeatNumber: null, shift: null };
    }

    const blocked = checkWriteAllowed(requestedSeatId || effectivePrevSeatId ? 'blockSeatChanges' : 'blockStudentAdmissions');
    if (blocked) {
      return { success: false, error: blocked };
    }

    const nowIso = new Date().toISOString();
    const todayStr = nowIso.split('T')[0];

    const mappedStatus: RRStudent['status'] =
      params.status === 'expired'
        ? 'expired'
        : params.status === 'suspended'
        ? 'inactive'
        : 'active';

    const profileUpdates: Partial<RRStudent> = {
      name: params.fullName.trim(),
      dateOfBirth: params.dateOfBirth || undefined,
      gender: params.gender || undefined,
      email: params.email.trim().toLowerCase(),
      mobile: phoneCheck.valid ? phoneCheck.nationalDigits : params.phone.trim(),
      countryCode: phoneCheck.valid ? phoneCheck.countryCode : '+91',
      address: params.address?.trim() || '',
      city: params.city?.trim() || undefined,
      state: params.state?.trim() || undefined,
      pinCode: params.pinCode?.trim() || undefined,
      photoUrl: params.photoUrl || '',
      joiningDate: params.joinDate || todayStr,
      expiryDate: params.expiryDate || todayStr,
      planId: params.planId || matchedStudent?.planId || 'custom',
      planName: params.planName || matchedStudent?.planName || 'Standard Plan',
      monthlyFee: params.monthlyFee ?? matchedStudent?.monthlyFee,
      shift: params.shift || matchedStudent?.shift || 'full_day',
      status: mappedStatus,
      notes: params.notes?.trim() || matchedStudent?.notes || '',
      updatedAt: nowIso,
    };

    try {
      // Case A: Clear seat assignment (vacate previous seat)
      if (!requestedSeatId) {
        if (effectivePrevSeatId || matchedStudent) {
          await runTransaction(firestore, async (tx) => {
            if (effectivePrevSeatId) {
              const oldSeatRef = doc(firestore, 'rr_seats', effectivePrevSeatId);
              const oldSeatSnap = await tx.get(oldSeatRef);
              if (oldSeatSnap.exists()) {
                const oldSeatData = oldSeatSnap.data() as RRSeat;
                if (
                  (!oldSeatData.libraryId || oldSeatData.libraryId === libId) &&
                  (!matchedStudent || !oldSeatData.currentStudentId || oldSeatData.currentStudentId === matchedStudent.id)
                ) {
                  tx.update(oldSeatRef, {
                    status: 'available',
                    currentStudentId: null,
                    currentStudentCode: null,
                    currentStudentName: null,
                    assignedShift: null,
                    allottedAt: null,
                  });
                }
              }
            }
            if (matchedStudent) {
              const stuRef = doc(firestore, 'rr_students', matchedStudent.id);
              tx.update(
                stuRef,
                sanitizeForFirestore({
                  ...profileUpdates,
                  allottedSeatId: null,
                  allottedSeatNumber: null,
                })
              );
            }
          });

          if (effectivePrevSeatId) {
            setSeats((prev) =>
              prev.map((s) =>
                s.id === effectivePrevSeatId
                  ? {
                      ...s,
                      status: 'available',
                      currentStudentId: undefined,
                      currentStudentCode: undefined,
                      currentStudentName: undefined,
                      assignedShift: undefined,
                      allottedAt: undefined,
                    }
                  : s
              )
            );
          }
          if (matchedStudent) {
            setStudents((prev) =>
              prev.map((s) =>
                s.id === matchedStudent.id
                  ? { ...s, ...profileUpdates, allottedSeatId: undefined, allottedSeatNumber: undefined }
                  : s
              )
            );
          }
        }
        return {
          success: true,
          allottedSeatId: null,
          allottedSeatNumber: null,
          shift: null,
          rrStudentId: matchedStudent?.id,
        };
      }

      // Case B: Assign or reassign to a selected available seat
      const targetSeat = seats.find((s) => s.id === requestedSeatId);
      if (!targetSeat) {
        return { success: false, error: 'Selected seat was not found in this library.' };
      }
      if (targetSeat.libraryId && targetSeat.libraryId !== libId) {
        return { success: false, error: 'Selected seat does not belong to this library.' };
      }

      const rrStudentId = matchedStudent?.id || `stu_rr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const isAlreadySameHolder =
        targetSeat.currentStudentId === rrStudentId ||
        (Boolean(params.memberCode) &&
          (targetSeat.currentStudentCode || '').trim().toLowerCase() === codeKey);

      if (!isAlreadySameHolder && (targetSeat.status !== 'available' || Boolean(targetSeat.currentStudentId))) {
        return {
          success: false,
          error: `Seat ${targetSeat.seatNumber} is no longer available. Please choose another vacant seat.`,
        };
      }

      const seatRef = doc(firestore, 'rr_seats', requestedSeatId);
      const studentRef = doc(firestore, 'rr_students', rrStudentId);

      const seatUpdate = {
        status: 'occupied' as const,
        currentStudentId: rrStudentId,
        currentStudentCode: params.memberCode.trim().toUpperCase(),
        currentStudentName: params.fullName.trim(),
        assignedShift: params.shift,
        allottedAt: todayStr,
      };

      const selectedPlan = params.planId ? plans.find((p) => p.id === params.planId) : undefined;
      const feeNum = params.monthlyFee ?? selectedPlan?.fee ?? matchedStudent?.feeAmount ?? 0;

      const newStudentDoc: RRStudent = matchedStudent
        ? {
            ...matchedStudent,
            ...profileUpdates,
            allottedSeatId: targetSeat.id,
            allottedSeatNumber: targetSeat.seatNumber,
            shift: params.shift,
          }
        : {
            id: rrStudentId,
            libraryId: libId,
            studentId: params.memberCode.trim().toUpperCase(),
            name: params.fullName.trim(),
            dateOfBirth: params.dateOfBirth || undefined,
            gender: params.gender || undefined,
            mobile: phoneCheck.valid ? phoneCheck.nationalDigits : params.phone.trim(),
            countryCode: phoneCheck.valid ? phoneCheck.countryCode : '+91',
            email: params.email.trim().toLowerCase(),
            address: params.address?.trim() || '',
            city: params.city?.trim() || undefined,
            state: params.state?.trim() || undefined,
            pinCode: params.pinCode?.trim() || undefined,
            photoUrl: params.photoUrl || '',
            shift: params.shift,
            registrationDate: params.joinDate || todayStr,
            joiningDate: params.joinDate || todayStr,
            expiryDate: params.expiryDate || todayStr,
            planId: params.planId || 'custom',
            planName: params.planName || selectedPlan?.name || 'Standard Plan',
            planType: selectedPlan?.planType || 'monthly',
            monthlyFee: feeNum,
            allottedSeatId: targetSeat.id,
            allottedSeatNumber: targetSeat.seatNumber,
            feeAmount: feeNum,
            paidAmount: 0,
            dueAmount: feeNum,
            status: mappedStatus,
            notes: params.notes?.trim() || '',
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      await runTransaction(firestore, async (tx) => {
        const freshSeatSnap = await tx.get(seatRef);
        if (!freshSeatSnap.exists()) {
          throw new Error('Selected seat no longer exists.');
        }
        const freshSeat = freshSeatSnap.data() as RRSeat;
        if (freshSeat.libraryId && freshSeat.libraryId !== libId) {
          throw new Error('Cross-library seat assignment is not allowed.');
        }
        const freshIsSameHolder =
          freshSeat.currentStudentId === rrStudentId ||
          (Boolean(codeKey) && (freshSeat.currentStudentCode || '').trim().toLowerCase() === codeKey);

        if (!freshIsSameHolder && (freshSeat.status !== 'available' || Boolean(freshSeat.currentStudentId))) {
          throw new Error(`Seat ${freshSeat.seatNumber} is no longer available (${freshSeat.status}).`);
        }

        // Release student's previously held seat if changing to a different seat
        if (effectivePrevSeatId && effectivePrevSeatId !== requestedSeatId) {
          const prevSeatRef = doc(firestore, 'rr_seats', effectivePrevSeatId);
          const prevSeatSnap = await tx.get(prevSeatRef);
          if (prevSeatSnap.exists()) {
            const prevSeatData = prevSeatSnap.data() as RRSeat;
            if (!prevSeatData.libraryId || prevSeatData.libraryId === libId) {
              tx.update(prevSeatRef, {
                status: 'available',
                currentStudentId: null,
                currentStudentCode: null,
                currentStudentName: null,
                assignedShift: null,
                allottedAt: null,
              });
            }
          }
        }

        if (matchedStudent) {
          tx.update(
            studentRef,
            sanitizeForFirestore({
              ...profileUpdates,
              allottedSeatId: targetSeat.id,
              allottedSeatNumber: targetSeat.seatNumber,
              shift: params.shift,
            })
          );
        } else {
          tx.set(studentRef, sanitizeForFirestore(newStudentDoc));
        }

        tx.update(seatRef, seatUpdate);
      });

      // Local optimistic update
      setSeats((prev) =>
        prev.map((s) => {
          if (s.id === requestedSeatId) return { ...s, ...seatUpdate };
          if (effectivePrevSeatId && effectivePrevSeatId !== requestedSeatId && s.id === effectivePrevSeatId) {
            return {
              ...s,
              status: 'available',
              currentStudentId: undefined,
              currentStudentCode: undefined,
              currentStudentName: undefined,
              assignedShift: undefined,
              allottedAt: undefined,
            };
          }
          return s;
        })
      );

      setStudents((prev) => {
        if (matchedStudent) {
          return prev.map((s) => (s.id === rrStudentId ? newStudentDoc : s));
        }
        return [newStudentDoc, ...prev];
      });

      return {
        success: true,
        allottedSeatId: targetSeat.id,
        allottedSeatNumber: targetSeat.seatNumber,
        shift: params.shift,
        rrStudentId,
      };
    } catch (err: any) {
      console.error('Error syncing student seat assignment:', err);
      return { success: false, error: err?.message || 'Failed to assign seat.' };
    }
  };

  // 5. Vacate Seat
  const vacateSeat = async (seatId: string) => {
    const blocked = checkWriteAllowed('blockSeatChanges');
    if (blocked) return { success: false, error: blocked };
    try {
      const targetSeat = seats.find((s) => s.id === seatId);
      if (!targetSeat) return { success: false, error: 'Seat not found.' };

      const studentId = targetSeat.currentStudentId;

      const seatUpdate = {
        status: 'available' as const,
        currentStudentId: null,
        currentStudentCode: null,
        currentStudentName: null,
        assignedShift: null,
        allottedAt: null,
      };
      await updateDoc(doc(firestore, 'rr_seats', seatId), seatUpdate);

      if (studentId) {
        await updateDoc(doc(firestore, 'rr_students', studentId), {
          allottedSeatId: null,
          allottedSeatNumber: null,
          updatedAt: new Date().toISOString(),
        });
        setStudents((prev) =>
          prev.map((s) =>
            s.id === studentId
              ? { ...s, allottedSeatId: undefined, allottedSeatNumber: undefined }
              : s
          )
        );
      }

      setSeats((prev) =>
        prev.map((s) =>
          s.id === seatId
            ? {
                ...s,
                status: 'available',
                currentStudentId: undefined,
                currentStudentCode: undefined,
                currentStudentName: undefined,
                assignedShift: undefined,
                allottedAt: undefined,
              }
            : s
        )
      );

      return { success: true };
    } catch (err: any) {
      console.error('Error vacating seat:', err);
      return { success: false, error: err?.message || 'Failed to vacate seat.' };
    }
  };

  // 6. Set Seat Status (Available, Reserved, Maintenance)
  const setSeatStatus = async (seatId: string, status: RRSeat['status']) => {
    const blocked = checkWriteAllowed('blockSeatChanges');
    if (blocked) return { success: false, error: blocked };
    try {
      const targetSeat = seats.find((s) => s.id === seatId);
      if (!targetSeat) return { success: false, error: 'Seat not found.' };

      if (status === 'available' || status === 'reserved' || status === 'maintenance') {
        if (targetSeat.currentStudentId) {
          await vacateSeat(seatId);
        }
      }

      await updateDoc(doc(firestore, 'rr_seats', seatId), { status });
      setSeats((prev) => prev.map((s) => (s.id === seatId ? { ...s, status } : s)));
      return { success: true };
    } catch (err: any) {
      console.error('Error updating seat status:', err);
      return { success: false, error: err?.message || 'Failed to update seat status.' };
    }
  };

  // 7. Add New Seat
  const addSeat = async (seatData: Omit<RRSeat, 'id'>) => {
    const blocked = checkWriteAllowed('blockSeatChanges');
    if (blocked) return { success: false, error: blocked };
    if (!currentLibraryId) {
      return { success: false, error: 'No active library found. Please register or select a library first.' };
    }
    const libId = currentLibraryId;
    const newId = `seat_${libId}_${Date.now()}`;
    try {
      if (seats.some((s) => s.seatNumber.toLowerCase() === seatData.seatNumber.toLowerCase())) {
        return { success: false, error: `Seat "${seatData.seatNumber}" already exists.` };
      }
      const newSeat: RRSeat = { ...seatData, id: newId, libraryId: libId };
      await setDoc(doc(firestore, 'rr_seats', newId), sanitizeForFirestore(newSeat));
      setSeats((prev) =>
        [...prev, newSeat].sort((a, b) =>
          a.seatNumber.localeCompare(b.seatNumber, undefined, { numeric: true })
        )
      );
      localStorage.setItem(`librarypro_seats_configured_${libId}`, '1');
      if (currentLibrary && !currentLibrary.seatCapacityConfigured) {
        updateLibraryDetails(currentLibrary.id, { seatCapacityConfigured: true }).catch(() => {});
      }
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || 'Failed to add seat.';
      if (err?.code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
        console.error(
          'Firestore Error:',
          JSON.stringify({
            error: msg,
            operationType: OperationType.CREATE,
            path: `rr_seats/${newId}`,
            libraryId: libId,
            userId: auth.currentUser?.uid,
            email: auth.currentUser?.email,
          })
        );
      } else {
        console.error('Error adding seat:', err);
      }
      return { success: false, error: msg };
    }
  };

  // 7b. Delete Single Unoccupied Seat
  const deleteSeat = async (seatId: string) => {
    const blocked = checkWriteAllowed('blockSeatChanges');
    if (blocked) return { success: false, error: blocked };
    if (!currentLibraryId) {
      return { success: false, error: 'No active library found.' };
    }
    try {
      const libId = currentLibraryId;
      const targetSeat = seats.find((s) => s.id === seatId);
      if (!targetSeat) return { success: false, error: 'Seat not found.' };
      if (targetSeat.status === 'occupied' || targetSeat.currentStudentId) {
        return {
          success: false,
          error: `Seat ${targetSeat.seatNumber} is currently occupied by ${targetSeat.currentStudentName || 'a student'}. Vacate it first.`,
        };
      }
      await deleteDoc(doc(firestore, 'rr_seats', seatId));
      setSeats((prev) => prev.filter((s) => s.id !== seatId));
      localStorage.setItem(`librarypro_seats_configured_${libId}`, '1');
      if (currentLibrary && !currentLibrary.seatCapacityConfigured) {
        updateLibraryDetails(currentLibrary.id, { seatCapacityConfigured: true }).catch(() => {});
      }
      return { success: true };
    } catch (err: any) {
      console.error('Error deleting seat:', err);
      return { success: false, error: err?.message || 'Failed to delete seat.' };
    }
  };

  // 7c. Adjust Total Reading Room Seats (Increase or Decrease freely by Library)
  const adjustSeatCount = async (
    targetCount: number,
    options?: { floor?: string; section?: string }
  ) => {
    const blocked = checkWriteAllowed('blockSeatChanges');
    if (blocked) return { success: false, error: blocked };
    if (!currentLibraryId) {
      return { success: false, error: 'No active library found.' };
    }
    try {
      const libId = currentLibraryId;
      const cleanTarget = Math.floor(Number(targetCount));
      if (!Number.isFinite(cleanTarget) || cleanTarget < 1 || cleanTarget > 2000) {
        return { success: false, error: 'Seat count must be between 1 and 2,000.' };
      }

      const currentCount = seats.length;
      if (cleanTarget === currentCount) {
        return { success: true, added: 0, removed: 0 };
      }

      if (cleanTarget > currentCount) {
        const diff = cleanTarget - currentCount;
        let maxNum = 0;
        seats.forEach((s) => {
          const match = String(s.seatNumber || '').match(/\d+/);
          if (match) {
            const n = parseInt(match[0], 10);
            if (n > maxNum) maxNum = n;
          }
        });
        if (maxNum < currentCount) maxNum = currentCount;

        const newSeats: RRSeat[] = [];
        for (let i = 1; i <= diff; i++) {
          const numVal = maxNum + i;
          const seatNo = `S-${numVal.toString().padStart(2, '0')}`;
          const defaultFloor =
            options?.floor || (numVal <= 60 ? 'Ground Floor' : numVal <= 110 ? '1st Floor' : '2nd Floor');
          const defaultSection =
            options?.section ||
            (numVal <= 60 ? 'AC Main Hall' : numVal <= 110 ? 'Silent Reading Zone' : 'Exam Prep Wing');

          newSeats.push({
            id: `seat_${libId}_${Date.now()}_${i}`,
            libraryId: libId,
            seatNumber: seatNo,
            floor: defaultFloor,
            section: defaultSection,
            status: 'available',
            hasSocket: true,
            hasLight: true,
          });
        }

        // Write in chunks of 400 (Firestore batch limit is 500)
        for (let idx = 0; idx < newSeats.length; idx += 400) {
          const chunk = newSeats.slice(idx, idx + 400);
          const batch = writeBatch(firestore);
          for (const seat of chunk) {
            batch.set(doc(firestore, 'rr_seats', seat.id), sanitizeForFirestore(seat));
          }
          await batch.commit();
        }

        setSeats((prev) =>
          [...prev, ...newSeats].sort((a, b) =>
            a.seatNumber.localeCompare(b.seatNumber, undefined, { numeric: true })
          )
        );
        localStorage.setItem(`librarypro_seats_configured_${libId}`, '1');
        if (currentLibrary) {
          updateLibraryDetails(currentLibrary.id, {
            seatCapacityConfigured: true,
          }).catch(() => {});
        }
        return { success: true, added: diff, removed: 0 };
      } else {
        // Decrease seats: remove unoccupied seats from highest number downward
        const toRemoveCount = currentCount - cleanTarget;
        const unoccupiedDesc = [...seats]
          .filter((s) => s.status !== 'occupied' && !s.currentStudentId)
          .sort((a, b) => b.seatNumber.localeCompare(a.seatNumber, undefined, { numeric: true }));

        if (unoccupiedDesc.length < toRemoveCount) {
          const occupiedCount = currentCount - unoccupiedDesc.length;
          return {
            success: false,
            error: `Cannot reduce to ${cleanTarget} seats because ${occupiedCount} seats are currently occupied by students. Vacate seats first.`,
          };
        }

        const targetsToDelete = unoccupiedDesc.slice(0, toRemoveCount);
        const deleteIds = new Set(targetsToDelete.map((s) => s.id));

        for (let idx = 0; idx < targetsToDelete.length; idx += 400) {
          const chunk = targetsToDelete.slice(idx, idx + 400);
          const batch = writeBatch(firestore);
          for (const seat of chunk) {
            batch.delete(doc(firestore, 'rr_seats', seat.id));
          }
          await batch.commit();
        }

        setSeats((prev) => prev.filter((s) => !deleteIds.has(s.id)));
        localStorage.setItem(`librarypro_seats_configured_${libId}`, '1');
        if (currentLibrary) {
          updateLibraryDetails(currentLibrary.id, {
            seatCapacityConfigured: true,
          }).catch(() => {});
        }
        return { success: true, added: 0, removed: targetsToDelete.length };
      }
    } catch (err: any) {
      console.error('Error adjusting seat count:', err);
      return { success: false, error: err?.message || 'Failed to update seat count.' };
    }
  };

  // 8. Save Plan
  const savePlan = async (plan: Omit<RRPlan, 'id'> & { id?: string }) => {
    const blocked = checkWriteAllowed('blockSeatChanges');
    if (blocked) return { success: false, error: blocked };
    if (!currentLibraryId) return { success: false, error: 'No active library found.' };
    try {
      const libId = currentLibraryId;
      const planId = plan.id || `plan_${libId}_${Date.now()}`;
      const fullPlan: RRPlan = { ...plan, id: planId, libraryId: libId };
      await setDoc(doc(firestore, 'rr_plans', planId), sanitizeForFirestore(fullPlan));
      setPlans((prev) => {
        const idx = prev.findIndex((p) => p.id === planId);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = fullPlan;
          return updated;
        }
        return [...prev, fullPlan];
      });
      return { success: true };
    } catch (err: any) {
      console.error('Error saving plan:', err);
      return { success: false, error: err?.message || 'Failed to save membership plan.' };
    }
  };

  // 9. Toggle Plan Status
  const togglePlanStatus = async (planId: string) => {
    const blocked = checkWriteAllowed('blockSeatChanges');
    if (blocked) return { success: false, error: blocked };
    try {
      const plan = plans.find((p) => p.id === planId);
      if (!plan) return { success: false, error: 'Plan not found.' };
      const newStatus = !plan.isActive;
      await updateDoc(doc(firestore, 'rr_plans', planId), { isActive: newStatus });
      setPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, isActive: newStatus } : p)));
      return { success: true };
    } catch (err: any) {
      console.error('Error toggling plan:', err);
      return { success: false, error: err?.message || 'Failed to toggle plan.' };
    }
  };

  // 9b. Student Offers & Festival Discounts CRUD (Tenant Isolated)
  const saveOffer = async (
    offerInput: Omit<RROffer, 'id' | 'libraryId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    const blocked = checkWriteAllowed('blockFeeCollection');
    if (blocked) return { success: false, error: blocked };
    if (!currentLibraryId) return { success: false, error: 'No active library found.' };
    try {
      const libId = currentLibraryId;
      const offerId = offerInput.id || `offer_${libId}_${Date.now()}`;
      const existing = offers.find((o) => o.id === offerId);
      const nowIso = new Date().toISOString();
      const fullOffer: RROffer = {
        ...offerInput,
        id: offerId,
        libraryId: libId,
        title: offerInput.title.trim(),
        code: (offerInput.code || '').trim().toUpperCase(),
        discountValue: Math.max(0, Number(offerInput.discountValue) || 0),
        applicablePlanIds:
          offerInput.applicablePlanIds && offerInput.applicablePlanIds.length > 0
            ? offerInput.applicablePlanIds
            : ['all'],
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestore, 'rr_offers', offerId), sanitizeForFirestore(fullOffer));
      setOffers((prev) => {
        const idx = prev.findIndex((o) => o.id === offerId);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = fullOffer;
          return updated;
        }
        return [fullOffer, ...prev];
      });
      return { success: true };
    } catch (err: any) {
      console.error('Error saving offer:', err);
      return { success: false, error: err?.message || 'Failed to save offer.' };
    }
  };

  const toggleOfferStatus = async (offerId: string) => {
    const blocked = checkWriteAllowed('blockFeeCollection');
    if (blocked) return { success: false, error: blocked };
    try {
      const offer = offers.find((o) => o.id === offerId);
      if (!offer) return { success: false, error: 'Offer not found.' };
      const nextStatus = offer.status === 'active' ? 'inactive' : 'active';
      await updateDoc(doc(firestore, 'rr_offers', offerId), {
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      });
      setOffers((prev) =>
        prev.map((o) => (o.id === offerId ? { ...o, status: nextStatus } : o))
      );
      return { success: true };
    } catch (err: any) {
      console.error('Error toggling offer:', err);
      return { success: false, error: err?.message || 'Failed to toggle offer.' };
    }
  };

  const deleteOffer = async (offerId: string) => {
    const blocked = checkWriteAllowed('blockFeeCollection');
    if (blocked) return { success: false, error: blocked };
    try {
      await deleteDoc(doc(firestore, 'rr_offers', offerId));
      setOffers((prev) => prev.filter((o) => o.id !== offerId));
      return { success: true };
    } catch (err: any) {
      console.error('Error deleting offer:', err);
      return { success: false, error: err?.message || 'Failed to delete offer.' };
    }
  };

  // 10. Collect Fee & Generate Receipt (supports Offer, %/Fixed Discount & GST breakdown)
  const collectFee = async (params: FeeBreakdownInput & {
    studentId: string;
    planId?: string;
    notes?: string;
  }) => {
    const blocked = checkWriteAllowed('blockFeeCollection');
    if (blocked) return { success: false, error: blocked };
    try {
      const libId = currentLibraryId;
      const student = students.find((s) => s.id === params.studentId);
      if (!student) return { success: false, error: 'Student not found.' };

      const plan = params.planId
        ? plans.find((p) => p.id === params.planId) || plans[0]
        : plans.find((p) => p.id === student.planId) || plans[0];
      const receiptNo = generateNextReceiptNumber();
      const payId = `pay_rr_${Date.now()}`;
      const today = new Date().toISOString().split('T')[0];

      // Calculate extended expiry date
      const baseDate = new Date(student.expiryDate > today ? student.expiryDate : today);
      baseDate.setDate(baseDate.getDate() + (plan ? plan.durationDays : 30));
      const newExpiry = baseDate.toISOString().split('T')[0];

      const calc = calculatePricingBreakdown({
        basePrice: params.baseAmount ?? params.amount,
        discountType:
          params.discountType ||
          (params.discount && params.discount > 0 ? 'fixed' : 'none'),
        discountValue: params.discountValue ?? (params.discount || 0),
        gstEnabled: params.gstEnabled,
        gstRate: params.gstRate,
        gstInclusive: params.gstInclusive,
      });

      const paidNow = params.amount;
      const discountAmt = calc.discountAmount;
      const newPaid = (student.paidAmount || 0) + paidNow;
      const newDue = Math.max(0, (student.dueAmount || 0) - paidNow - discountAmt);

      const receipt: RRPayment = {
        id: payId,
        libraryId: libId,
        receiptNumber: receiptNo,
        studentId: student.id,
        studentCode: student.studentId,
        studentName: student.name,
        mobile: student.mobile,
        planId: plan.id,
        planName: plan.name,
        seatNumber: student.allottedSeatNumber,
        amount: paidNow,
        discount: discountAmt,
        netAmount: paidNow,
        baseAmount: calc.basePrice,
        discountType: calc.discountType,
        discountValue: calc.discountValue,
        offerId: params.offerId || '',
        offerName: params.offerName || '',
        offerCode: params.offerCode || '',
        taxableAmount: calc.taxableAmount,
        gstEnabled: calc.gstEnabled,
        gstRate: calc.gstRate,
        gstInclusive: calc.gstInclusive,
        gstAmount: calc.gstAmount,
        paymentMethod: params.paymentMethod,
        paymentDate: today,
        periodStart: today,
        periodEnd: newExpiry,
        collectedBy: 'Library Desk',
        notes: params.notes || `Fee renewal for ${plan.name}`,
      };

      await setDoc(doc(firestore, 'rr_payments', payId), sanitizeForFirestore(receipt));

      // Update student record
      const studentUpdate = {
        paidAmount: newPaid,
        dueAmount: newDue,
        expiryDate: newExpiry,
        status: 'active' as const,
        planId: plan.id,
        planName: plan.name,
        planType: plan.planType,
        updatedAt: new Date().toISOString(),
      };
      await updateDoc(doc(firestore, 'rr_students', student.id), sanitizeForFirestore(studentUpdate));

      const updatedStudentObj: RRStudent = { ...student, ...studentUpdate };
      setPayments((prev) => [receipt, ...prev]);
      setStudents((prev) =>
        prev.map((s) => (s.id === student.id ? updatedStudentObj : s))
      );

      return { success: true, receipt };
    } catch (err: any) {
      console.error('Error collecting fee:', err);
      return { success: false, error: err?.message || 'Failed to record fee payment.' };
    }
  };

  // 11. Attendance: Check In
  const checkInStudent = async (studentId: string) => {
    const blocked = checkWriteAllowed('blockStudentAdmissions');
    if (blocked) return { success: false, error: blocked };
    try {
      const libId = currentLibraryId;
      const student = students.find((s) => s.id === studentId);
      if (!student) return { success: false, error: 'Student not found.' };

      const today = new Date().toISOString().split('T')[0];
      const existing = attendance.find((a) => a.studentId === studentId && a.date === today);

      const nowTimeStr = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

      if (existing) {
        if (!existing.checkOutTime) {
          return { success: false, error: `${student.name} is already checked in at ${existing.checkInTime}!` };
        }
        const updated = { ...existing, checkOutTime: null, checkInTime: nowTimeStr };
        await updateDoc(doc(firestore, 'rr_attendance', existing.id), updated);
        setAttendance((prev) => prev.map((a) => (a.id === existing.id ? { ...a, checkOutTime: undefined, checkInTime: nowTimeStr } : a)));
        return { success: true };
      }

      const attId = `att_rr_${Date.now()}`;
      const record: RRAttendance = {
        id: attId,
        libraryId: libId,
        studentId: student.id,
        studentCode: student.studentId,
        studentName: student.name,
        seatNumber: student.allottedSeatNumber,
        date: today,
        checkInTime: nowTimeStr,
        status: 'present',
        shift: student.shift,
      };

      await setDoc(doc(firestore, 'rr_attendance', attId), sanitizeForFirestore(record));
      setAttendance((prev) => [record, ...prev]);
      return { success: true };
    } catch (err: any) {
      console.error('Error during check in:', err);
      return { success: false, error: err?.message || 'Failed to check in.' };
    }
  };

  // 12. Attendance: Check Out
  const checkOutStudent = async (studentId: string) => {
    const blocked = checkWriteAllowed('blockStudentAdmissions');
    if (blocked) return { success: false, error: blocked };
    try {
      const today = new Date().toISOString().split('T')[0];
      const existing = attendance.find((a) => a.studentId === studentId && a.date === today && !a.checkOutTime);
      if (!existing) {
        return { success: false, error: 'No active check-in found for this student today.' };
      }

      const nowTimeStr = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

      await updateDoc(doc(firestore, 'rr_attendance', existing.id), { checkOutTime: nowTimeStr });
      setAttendance((prev) =>
        prev.map((a) => (a.id === existing.id ? { ...a, checkOutTime: nowTimeStr } : a))
      );
      return { success: true };
    } catch (err: any) {
      console.error('Error during check out:', err);
      return { success: false, error: err?.message || 'Failed to check out.' };
    }
  };

  // 13. Manual Attendance Record
  const markAttendance = async (record: Omit<RRAttendance, 'id'>) => {
    const blocked = checkWriteAllowed('blockStudentAdmissions');
    if (blocked) return { success: false, error: blocked };
    if (!currentLibraryId) return { success: false, error: 'No active library found.' };
    try {
      const libId = currentLibraryId;
      const attId = `att_rr_${Date.now()}`;
      const fullRecord: RRAttendance = { ...record, id: attId, libraryId: libId };
      await setDoc(doc(firestore, 'rr_attendance', attId), sanitizeForFirestore(fullRecord));
      setAttendance((prev) => [fullRecord, ...prev]);
      return { success: true };
    } catch (err: any) {
      console.error('Error marking attendance:', err);
      return { success: false, error: err?.message || 'Failed to record attendance.' };
    }
  };

  return (
    <ReadingRoomContext.Provider
      value={{
        students,
        seats,
        plans,
        offers,
        payments,
        attendance,
        metrics,
        isLoading,
        registerStudent,
        updateStudent,
        deactivateStudent,
        allotSeat,
        syncMemberSeatAssignment,
        vacateSeat,
        setSeatStatus,
        addSeat,
        deleteSeat,
        adjustSeatCount,
        savePlan,
        togglePlanStatus,
        saveOffer,
        toggleOfferStatus,
        deleteOffer,
        collectFee,
        checkInStudent,
        checkOutStudent,
        markAttendance,
        generateNextReceiptNumber,
        generateNextStudentCode,
      }}
    >
      {children}
    </ReadingRoomContext.Provider>
  );
};

export const useReadingRoom = () => {
  const context = useContext(ReadingRoomContext);
  if (!context) {
    throw new Error('useReadingRoom must be used within a ReadingRoomProvider');
  }
  return context;
};
