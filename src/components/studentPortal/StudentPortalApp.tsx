import React, { useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  LayoutDashboard,
  User,
  Receipt,
  Clock,
  Armchair,
  IdCard,
  CreditCard,
  Bell,
  CalendarOff,
  MessageSquarePlus,
  LogOut,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Printer,
  Download,
  UserCheck,
  Send,
  ShieldAlert,
  Loader2,
  X,
  MessageSquare,
  Smartphone,
  IndianRupee,
  ExternalLink,
  Copy,
  Check,
  Megaphone,
  Info,
  RefreshCw,
  Menu,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  firestore,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
  setDoc,
  updateDoc,
  sanitizeForFirestore,
} from '../../services/firebase';
import { useAuth } from '../../context/AuthContext';
import { QRCodeView } from '../common/QRCodeView';
import { LibraryProLogo } from '../common/LibraryProLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';
import {
  LibrarySettings,
  RRAttendance,
  RRPayment,
  RRPlan,
  RRSeat,
  RRStudent,
  StudentPortalAccount,
  StudentPortalRequest,
  StudentPortalSettings,
  StudentUpiPayment,
  UpiAppChoice,
} from '../../types';
import {
  buildUpiPaymentUri,
  calculateStudentPendingFee,
  downloadVerifiedReceiptFile,
  formatMoneyInr,
  generatePaymentReference,
  getMembershipPeriodInfo,
  isValidUpiId,
  normalizeUpiId,
} from '../../lib/upi';
import {
  drawWrappedLibraryNameOnCanvas,
  getFullLibraryName,
  getLibraryContactInfo,
  getLibraryFilenamePrefix,
  getLibrarySubtitle,
  getResponsiveTitleSizeClass,
} from '../../lib/libraryBranding';

type PortalTab =
  | 'dashboard'
  | 'profile'
  | 'fees'
  | 'attendance'
  | 'seat'
  | 'id_card'
  | 'membership'
  | 'notifications'
  | 'leave'
  | 'feedback';

interface StudentPortalAppProps {
  portalAccount: StudentPortalAccount;
}

const UPI_APP_OPTIONS: { id: UpiAppChoice; label: string; badge: string }[] = [
  { id: 'any', label: 'Choose UPI App', badge: 'All Apps' },
  { id: 'gpay', label: 'Google Pay', badge: 'GPay' },
  { id: 'phonepe', label: 'PhonePe', badge: 'PhonePe' },
  { id: 'paytm', label: 'Paytm', badge: 'Paytm' },
];

export const StudentPortalApp: React.FC<StudentPortalAppProps> = ({ portalAccount }) => {
  const { logout } = useAuth();
  const [activeTab, setActiveTab] = useState<PortalTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [libraryName, setLibraryName] = useState(portalAccount.libraryName || '');
  const [libraryCode, setLibraryCode] = useState(portalAccount.libraryCode || '');
  const [librarySettings, setLibrarySettings] = useState<LibrarySettings | null>(null);
  const [student, setStudent] = useState<RRStudent | null>(null);
  const [seat, setSeat] = useState<RRSeat | null>(null);
  const [payments, setPayments] = useState<RRPayment[]>([]);
  const [upiSubmissions, setUpiSubmissions] = useState<StudentUpiPayment[]>([]);
  const [attendance, setAttendance] = useState<RRAttendance[]>([]);
  const [plans, setPlans] = useState<RRPlan[]>([]);
  const [requests, setRequests] = useState<StudentPortalRequest[]>([]);
  const [portalSettings, setPortalSettings] = useState<StudentPortalSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [receiptModal, setReceiptModal] = useState<RRPayment | null>(null);

  // Direct UPI Payment Modal state
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [upiAppChoice, setUpiAppChoice] = useState<UpiAppChoice>('any');
  const [activePayRef, setActivePayRef] = useState('');
  const [activePayId, setActivePayId] = useState('');
  const [payTxnInput, setPayTxnInput] = useState('');
  const [payStep, setPayStep] = useState<'ready' | 'submitted'>('ready');
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [txnDrafts, setTxnDrafts] = useState<Record<string, string>>({});

  // Request forms
  const [renewalPlanId, setRenewalPlanId] = useState('');
  const [renewalNote, setRenewalNote] = useState('');
  const [contactMobile, setContactMobile] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactAddress, setContactAddress] = useState('');
  const [contactEmergency, setContactEmergency] = useState('');
  const [leaveFrom, setLeaveFrom] = useState('');
  const [leaveTo, setLeaveTo] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [feedbackCategory, setFeedbackCategory] = useState<'complaint' | 'suggestion'>('complaint');
  const [feedbackSubject, setFeedbackSubject] = useState('');
  const [feedbackDetails, setFeedbackDetails] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  // Update login activity on mount (only allowed fields per firestore.rules)
  useEffect(() => {
    const recordLogin = async () => {
      try {
        await updateDoc(doc(firestore, 'student_portal_accounts', portalAccount.authUid), {
          lastLoginAt: new Date().toISOString(),
          loginCount: (portalAccount.loginCount || 0) + 1,
        });
      } catch {
        // non-blocking
      }
    };
    void recordLogin();
  }, [portalAccount.authUid]);

  // Subscribe strictly to THIS student's own records & their own library settings
  useEffect(() => {
    const libId = portalAccount.libraryId;
    const stuDocId = portalAccount.studentDocId;

    const loadStatic = async () => {
      try {
        const libSnap = await getDoc(doc(firestore, 'libraries', libId));
        if (libSnap.exists()) {
          const data = libSnap.data() as any;
          if (data.name) setLibraryName(String(data.name));
          if (data.code) setLibraryCode(String(data.code));
        }
      } catch {
        // ignore
      }
    };
    void loadStatic();

    // Strictly read THIS student's own library settings (contains library UPI ID)
    const unsubLibrarySettings = onSnapshot(
      doc(firestore, 'settings', `settings_${libId}`),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as LibrarySettings;
          if (data.libraryId === libId) {
            setLibrarySettings(data);
          } else {
            setLibrarySettings(null);
          }
        } else {
          setLibrarySettings(null);
        }
      },
      () => setLibrarySettings(null)
    );

    const unsubPortalSettings = onSnapshot(
      doc(firestore, 'student_portal_settings', libId),
      (snap) => {
        if (snap.exists()) setPortalSettings(snap.data() as StudentPortalSettings);
      },
      () => {}
    );

    const unsubStudent = onSnapshot(
      doc(firestore, 'rr_students', stuDocId),
      (snap) => {
        if (snap.exists()) {
          const data = { ...(snap.data() as RRStudent), id: snap.id };
          setStudent(data);
          setContactMobile(data.mobile || '');
          setContactEmail(data.email || '');
          setContactAddress(data.address || '');
          setContactEmergency(data.emergencyContact || '');
        }
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsubPayments = onSnapshot(
      query(
        collection(firestore, 'rr_payments'),
        where('libraryId', '==', libId),
        where('studentId', '==', stuDocId)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as RRPayment), id: d.id }));
        list.sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
        setPayments(list);
      },
      () => {}
    );

    const unsubUpi = onSnapshot(
      query(
        collection(firestore, 'student_upi_payments'),
        where('authUid', '==', portalAccount.authUid)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as StudentUpiPayment), id: d.id }))
          .filter((p) => p.libraryId === libId && p.studentDocId === stuDocId);
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setUpiSubmissions(list);
      },
      () => {}
    );

    const unsubAttendance = onSnapshot(
      query(
        collection(firestore, 'rr_attendance'),
        where('libraryId', '==', libId),
        where('studentId', '==', stuDocId)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as RRAttendance), id: d.id }));
        list.sort((a, b) => b.date.localeCompare(a.date));
        setAttendance(list);
      },
      () => {}
    );

    const unsubPlans = onSnapshot(
      query(collection(firestore, 'rr_plans'), where('libraryId', '==', libId)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as RRPlan), id: d.id }))
          .filter((p) => p.isActive);
        setPlans(list);
        if (list.length > 0) setRenewalPlanId((prev) => prev || list[0].id);
      },
      () => {}
    );

    const unsubRequests = onSnapshot(
      query(collection(firestore, 'student_requests'), where('authUid', '==', portalAccount.authUid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as StudentPortalRequest), id: d.id }))
          .filter((r) => r.libraryId === libId);
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setRequests(list);
      },
      () => {}
    );

    return () => {
      unsubLibrarySettings();
      unsubPortalSettings();
      unsubStudent();
      unsubPayments();
      unsubUpi();
      unsubAttendance();
      unsubPlans();
      unsubRequests();
    };
  }, [portalAccount.libraryId, portalAccount.studentDocId, portalAccount.authUid]);

  // Fetch student's own allocated seat (if any)
  useEffect(() => {
    if (!student?.allottedSeatId) {
      setSeat(null);
      return;
    }
    const unsubSeat = onSnapshot(
      doc(firestore, 'rr_seats', student.allottedSeatId),
      (snap) => {
        if (snap.exists()) setSeat({ ...(snap.data() as RRSeat), id: snap.id });
      },
      () => {}
    );
    return () => unsubSeat();
  }, [student?.allottedSeatId]);

  const assignedPlan = useMemo(
    () => plans.find((p) => p.id === student?.planId) || null,
    [plans, student?.planId]
  );

  // Accurate monthly fee calculation subtracting verified payments & discounts
  const feeSummary = useMemo(
    () =>
      calculateStudentPendingFee({
        student,
        assignedPlan,
        verifiedPayments: payments,
      }),
    [student, assignedPlan, payments]
  );

  const libraryUpiEnabled = librarySettings?.upiEnabled !== false;

  const libraryUpiId = useMemo(() => {
    if (!librarySettings || librarySettings.libraryId !== portalAccount.libraryId) return '';
    if (librarySettings.upiEnabled === false) return '';
    const cleaned = normalizeUpiId(librarySettings.upiId);
    return isValidUpiId(cleaned) ? cleaned : '';
  }, [librarySettings, portalAccount.libraryId]);

  const membershipPeriod = useMemo(
    () => getMembershipPeriodInfo(student),
    [student?.joiningDate, student?.expiryDate]
  );

  const fullLibraryName = useMemo(
    () =>
      getFullLibraryName(
        { id: portalAccount.libraryId, name: libraryName },
        librarySettings
      ),
    [portalAccount.libraryId, libraryName, librarySettings]
  );

  const librarySubtitle = useMemo(
    () =>
      getLibrarySubtitle(
        fullLibraryName,
        librarySettings,
        { id: portalAccount.libraryId, name: libraryName }
      ),
    [fullLibraryName, librarySettings, portalAccount.libraryId, libraryName]
  );

  const libraryContact = useMemo(
    () =>
      getLibraryContactInfo(librarySettings, {
        id: portalAccount.libraryId,
        code: libraryCode,
      }),
    [librarySettings, portalAccount.libraryId, libraryCode]
  );

  const libraryPayeeName = useMemo(() => {
    const custom = librarySettings?.upiPayeeName?.trim();
    return (custom || fullLibraryName || 'Library').slice(0, 100);
  }, [librarySettings?.upiPayeeName, fullLibraryName]);

  const pendingUpiSubmissions = useMemo(
    () => upiSubmissions.filter((u) => u.status === 'pending_verification'),
    [upiSubmissions]
  );

  const expiryInfo = useMemo(() => {
    if (!student?.expiryDate) return { daysLeft: null, isExpired: false, isExpiringSoon: false };
    const todayStr = new Date().toISOString().split('T')[0];
    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
    const expMs = new Date(`${student.expiryDate.slice(0, 10)}T00:00:00Z`).getTime();
    if (Number.isNaN(expMs)) return { daysLeft: null, isExpired: false, isExpiringSoon: false };
    const daysLeft = Math.ceil((expMs - todayMs) / (1000 * 60 * 60 * 24));
    return {
      daysLeft,
      isExpired: daysLeft < 0 || student.status === 'expired',
      isExpiringSoon: daysLeft >= 0 && daysLeft <= 7,
    };
  }, [student?.expiryDate, student?.status]);

  const attendanceSummary = useMemo(() => {
    const present = attendance.filter((a) => a.status === 'present').length;
    const halfDay = attendance.filter((a) => a.status === 'half_day').length;
    const absent = attendance.filter((a) => a.status === 'absent').length;
    const thisMonth = new Date().toISOString().slice(0, 7);
    const thisMonthPresent = attendance.filter(
      (a) => a.date.startsWith(thisMonth) && a.status === 'present'
    ).length;
    return { total: attendance.length, present, halfDay, absent, thisMonthPresent };
  }, [attendance]);

  const renewalRequests = useMemo(
    () => requests.filter((r) => r.requestType === 'renewal'),
    [requests]
  );
  const contactRequests = useMemo(
    () => requests.filter((r) => r.requestType === 'contact_update'),
    [requests]
  );
  const leaveRequests = useMemo(
    () => requests.filter((r) => r.requestType === 'leave_request'),
    [requests]
  );
  const feedbackRequests = useMemo(
    () => requests.filter((r) => r.requestType === 'complaint'),
    [requests]
  );

  const notificationsCount =
    (expiryInfo.isExpired || expiryInfo.isExpiringSoon ? 1 : 0) +
    (feeSummary.canPay ? 1 : 0) +
    pendingUpiSubmissions.length +
    (portalSettings?.announcementMessage ? 1 : 0);

  const qrPayload = useMemo(() => {
    if (!student) return '';
    return JSON.stringify({
      type: 'LIBRARYPRO_STUDENT',
      lib: portalAccount.libraryId,
      code: student.studentId,
      uid: student.id,
      name: student.name,
    });
  }, [student, portalAccount.libraryId]);

  const activeUpiUri = useMemo(() => {
    if (!libraryUpiId || !feeSummary.canPay || !activePayRef) return '';
    return buildUpiPaymentUri({
      upiId: libraryUpiId,
      payeeName: libraryPayeeName,
      amount: feeSummary.outstandingAmount,
      note: `${libraryName} Fee ${membershipPeriod.code} ${student?.studentId || ''} ${activePayRef}`,
      transactionRef: activePayRef,
      appChoice: upiAppChoice,
    });
  }, [
    libraryUpiId,
    libraryPayeeName,
    libraryName,
    membershipPeriod.code,
    student?.studentId,
    feeSummary.canPay,
    feeSummary.outstandingAmount,
    activePayRef,
    upiAppChoice,
  ]);

  const universalUpiQrUri = useMemo(() => {
    if (!libraryUpiId || !feeSummary.canPay || !activePayRef) return '';
    return buildUpiPaymentUri({
      upiId: libraryUpiId,
      payeeName: libraryPayeeName,
      amount: feeSummary.outstandingAmount,
      note: `${libraryName} Fee ${membershipPeriod.code} ${student?.studentId || ''} ${activePayRef}`,
      transactionRef: activePayRef,
      appChoice: 'any',
    });
  }, [
    libraryUpiId,
    libraryPayeeName,
    libraryName,
    membershipPeriod.code,
    student?.studentId,
    feeSummary.canPay,
    feeSummary.outstandingAmount,
    activePayRef,
  ]);

  const handleOpenPayNow = () => {
    if (!student) return;
    if (!feeSummary.canPay || feeSummary.outstandingAmount <= 0) {
      showNotice(feeSummary.reason || 'No pending fee due right now.', 'error');
      return;
    }
    if (!libraryUpiEnabled) {
      showNotice(
        `Online UPI payments are currently disabled by ${libraryName}. Please pay at the library desk.`,
        'error'
      );
      return;
    }
    if (!libraryUpiId) {
      showNotice(
        `UPI ID is not configured by ${libraryName} yet. Please ask the library desk to add their UPI ID in Library Settings.`,
        'error'
      );
      return;
    }

    // Reuse an existing pending submission if amount matches to avoid accidental duplicate entries
    const existingPending = pendingUpiSubmissions.find(
      (p) =>
        Math.abs(Number(p.amount) - feeSummary.outstandingAmount) < 0.01 &&
        p.libraryUpiId.toLowerCase() === libraryUpiId.toLowerCase()
    );
    if (existingPending) {
      setActivePayRef(existingPending.paymentReference);
      setActivePayId(existingPending.id);
      setPayTxnInput(existingPending.transactionId || '');
      setUpiAppChoice(existingPending.appChoice || 'any');
      setPayStep('submitted');
    } else {
      const ref = generatePaymentReference(libraryCode, student.studentId, membershipPeriod.code);
      setActivePayRef(ref);
      setActivePayId(`supi_${portalAccount.libraryId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      setPayTxnInput('');
      setUpiAppChoice('any');
      setPayStep('ready');
    }
    setPayModalOpen(true);
  };

  // Creates a Pending Verification record ONLY when student initiates/logs UPI payment.
  // Never marks payment as paid/successful automatically!
  const handleInitiateUpiPayment = async (launchApp: boolean) => {
    if (!student || !libraryUpiId || !feeSummary.canPay || feeSummary.outstandingAmount <= 0) return;

    const cleanTxn = payTxnInput.trim();
    if (cleanTxn) {
      const dupTxn = upiSubmissions.find(
        (u) =>
          u.id !== activePayId &&
          u.transactionId &&
          u.transactionId.toLowerCase() === cleanTxn.toLowerCase() &&
          u.status !== 'rejected'
      );
      if (dupTxn) {
        showNotice('This Transaction ID / UTR has already been submitted.', 'error');
        return;
      }
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const existsDoc = upiSubmissions.find((u) => u.id === activePayId);

      if (existsDoc) {
        // Update transaction ID only on existing pending submission
        await updateDoc(doc(firestore, 'student_upi_payments', activePayId), {
          transactionId: cleanTxn,
          updatedAt: nowIso,
        });
      } else {
        const payload: StudentUpiPayment = {
          id: activePayId,
          libraryId: portalAccount.libraryId,
          studentDocId: student.id,
          studentCode: student.studentId,
          studentName: student.name,
          authUid: portalAccount.authUid,
          planId: student.planId || '',
          planName: student.planName || assignedPlan?.name || 'Monthly Plan',
          amount: feeSummary.outstandingAmount,
          libraryUpiId,
          libraryPayeeName,
          paymentReference: activePayRef,
          membershipPeriod: membershipPeriod.label.slice(0, 64),
          ...(cleanTxn ? { transactionId: cleanTxn } : {}),
          appChoice: upiAppChoice,
          status: 'pending_verification',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await setDoc(doc(firestore, 'student_upi_payments', activePayId), sanitizeForFirestore(payload));
      }

      setPayStep('submitted');

      if (launchApp && activeUpiUri) {
        // Open installed UPI app via standard deep link
        window.location.href = activeUpiUri;
        showNotice(
          'UPI app requested. Your payment is recorded as Pending Verification until the library confirms receipt.'
        );
      } else {
        showNotice(
          'Payment saved as Pending Verification. The Library Owner will verify it and issue your receipt.'
        );
      }
    } catch (err: any) {
      showNotice(err?.message || 'Could not record pending UPI payment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePendingTxnId = async (sub: StudentUpiPayment) => {
    const cleanTxn = (txnDrafts[sub.id] ?? sub.transactionId ?? '').trim();
    if (!cleanTxn) {
      showNotice('Enter your 12-digit UPI Transaction ID / UTR first.', 'error');
      return;
    }
    const dupTxn = upiSubmissions.find(
      (u) =>
        u.id !== sub.id &&
        u.transactionId &&
        u.transactionId.toLowerCase() === cleanTxn.toLowerCase() &&
        u.status !== 'rejected'
    );
    if (dupTxn) {
      showNotice('This Transaction ID / UTR is already linked to another payment.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await updateDoc(doc(firestore, 'student_upi_payments', sub.id), {
        transactionId: cleanTxn,
        updatedAt: new Date().toISOString(),
      });
      showNotice('Transaction ID submitted. Status remains Pending Verification until approved by the library.');
    } catch (err: any) {
      showNotice(err?.message || 'Could not save Transaction ID.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (value: string, type: 'ref' | 'upi') => {
    try {
      await navigator.clipboard.writeText(value);
      if (type === 'ref') {
        setCopiedRef(true);
        setTimeout(() => setCopiedRef(false), 1800);
      } else {
        setCopiedUpi(true);
        setTimeout(() => setCopiedUpi(false), 1800);
      }
    } catch {
      showNotice('Unable to copy automatically.', 'error');
    }
  };

  const handleToggleNotificationPreference = async (grant: boolean) => {
    if (!student) return;
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      await updateDoc(doc(firestore, 'rr_students', student.id), {
        whatsappConsent: grant,
        whatsappConsentStatus: grant ? 'granted' : 'withdrawn',
        whatsappConsentSource: 'student_portal',
        ...(grant ? { whatsappConsentAt: nowIso } : { whatsappConsentWithdrawnAt: nowIso }),
        updatedAt: nowIso,
      });
      showNotice(
        grant
          ? 'Library alert preference enabled for your registered mobile number.'
          : 'Library alert preference turned off.'
      );
    } catch (err: any) {
      showNotice(err?.message || 'Unable to update notification preference.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadIdCardQr = async () => {
    if (!student || !qrPayload) return;
    try {
      const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 320, margin: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 440;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#4f46e5';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(8, 8, canvas.width - 16, 128);
      const headerResult = drawWrappedLibraryNameOnCanvas(ctx, fullLibraryName || '', {
        x: 32,
        y: 36,
        maxWidth: canvas.width - 64,
        maxLines: 3,
        initialFontSize: 18,
        minFontSize: 11,
        color: '#c7d2fe',
        weight: 'bold',
      });
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px sans-serif';
      const subtitleY = Math.min(118, Math.max(88, headerResult.bottomY + 34));
      ctx.fillText('STUDENT IDENTITY CARD', 32, subtitleY);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(student.name, 32, 182);
      ctx.fillStyle = '#4338ca';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`ID: ${student.studentId}`, 32, 214);

      ctx.fillStyle = '#334155';
      ctx.font = '16px sans-serif';
      ctx.fillText(`Plan: ${student.planName}`, 32, 256);
      ctx.fillText(`Seat: ${student.allottedSeatNumber || 'Unassigned'}`, 32, 288);
      ctx.fillText(`Mobile: ${student.mobile}`, 32, 320);
      ctx.fillText(`Valid Upto: ${student.expiryDate}`, 32, 352);
      ctx.fillText(`Status: ${student.status.toUpperCase()}`, 32, 384);

      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 490, 160, 195, 195);
        ctx.fillStyle = '#64748b';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(student.studentId, 520, 378);

        const safePrefix = getLibraryFilenamePrefix(fullLibraryName, libraryCode);
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${safePrefix}_ID-${student.studentId}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      };
      img.src = qrDataUrl;
    } catch {
      showNotice('Could not generate ID card PNG. Use Print ID Card instead.', 'error');
    }
  };

  const handleSubmitRenewalRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !renewalPlanId) return;
    const plan = plans.find((p) => p.id === renewalPlanId);
    if (!plan) return;
    setSubmitting(true);
    try {
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const payload: StudentPortalRequest = {
        id: reqId,
        libraryId: portalAccount.libraryId,
        studentDocId: student.id,
        studentCode: student.studentId,
        studentName: student.name,
        authUid: portalAccount.authUid,
        requestType: 'renewal',
        requestedPlanId: plan.id,
        requestedPlanName: plan.name,
        notes: renewalNote.trim(),
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestore, 'student_requests', reqId), sanitizeForFirestore(payload));
      setRenewalNote('');
      showNotice('Membership renewal request submitted for Library Owner approval.');
    } catch (err: any) {
      showNotice(err?.message || 'Could not submit renewal request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitContactRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setSubmitting(true);
    try {
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const payload: StudentPortalRequest = {
        id: reqId,
        libraryId: portalAccount.libraryId,
        studentDocId: student.id,
        studentCode: student.studentId,
        studentName: student.name,
        authUid: portalAccount.authUid,
        requestType: 'contact_update',
        requestedChanges: {
          mobile: contactMobile.trim(),
          email: contactEmail.trim(),
          address: contactAddress.trim(),
          emergencyContact: contactEmergency.trim(),
        },
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestore, 'student_requests', reqId), sanitizeForFirestore(payload));
      showNotice('Profile update request submitted. Library Owner will review and apply changes.');
    } catch (err: any) {
      showNotice(err?.message || 'Could not submit profile update request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitLeaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    if (!leaveFrom || !leaveTo || !leaveReason.trim()) {
      showNotice('Please enter leave dates and reason.', 'error');
      return;
    }
    if (leaveTo < leaveFrom) {
      showNotice('End date cannot be before start date.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const payload: StudentPortalRequest = {
        id: reqId,
        libraryId: portalAccount.libraryId,
        studentDocId: student.id,
        studentCode: student.studentId,
        studentName: student.name,
        authUid: portalAccount.authUid,
        requestType: 'leave_request',
        leaveFrom,
        leaveTo,
        notes: leaveReason.trim(),
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestore, 'student_requests', reqId), sanitizeForFirestore(payload));
      setLeaveFrom('');
      setLeaveTo('');
      setLeaveReason('');
      showNotice('Leave request submitted to Library Owner.');
    } catch (err: any) {
      showNotice(err?.message || 'Could not submit leave request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    if (!feedbackSubject.trim() || !feedbackDetails.trim()) {
      showNotice('Please enter a subject and message.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const payload: StudentPortalRequest = {
        id: reqId,
        libraryId: portalAccount.libraryId,
        studentDocId: student.id,
        studentCode: student.studentId,
        studentName: student.name,
        authUid: portalAccount.authUid,
        requestType: 'complaint',
        feedbackCategory,
        subject: feedbackSubject.trim().slice(0, 160),
        notes: feedbackDetails.trim(),
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestore, 'student_requests', reqId), sanitizeForFirestore(payload));
      setFeedbackSubject('');
      setFeedbackDetails('');
      showNotice(
        feedbackCategory === 'complaint'
          ? 'Complaint submitted to library management.'
          : 'Suggestion submitted. Thank you for your feedback!'
      );
    } catch (err: any) {
      showNotice(err?.message || 'Could not submit feedback.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Block suspended or library-disabled portal access
  const portalBlocked =
    !portalAccount.portalEnabled ||
    portalAccount.status !== 'active' ||
    (portalSettings && !portalSettings.portalEnabled);

  if (portalBlocked) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-black text-white">Student Portal Access Suspended</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Your student portal access for <strong>{libraryName}</strong> is currently disabled or suspended. Please contact your library desk to reactivate access.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-2">
        <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
        <p className="text-xs font-semibold text-slate-500">Loading your Student Portal...</p>
      </div>
    );
  }

  const perms = portalAccount.permissions;
  const allowIdCard = perms.canDownloadIdCard && (portalSettings?.allowIdCardDownload ?? true);
  const allowReceipts = perms.canViewReceipts && (portalSettings?.allowReceiptPrint ?? true);
  const allowRenewal = perms.canRequestRenewal && (portalSettings?.allowRenewalRequests ?? true);
  const allowContactEdit = perms.canUpdateContact && (portalSettings?.allowContactEditRequests ?? true);

  const navTabs: { id: PortalTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }[] = [
    { id: 'dashboard', label: 'My Dashboard', icon: LayoutDashboard },
    { id: 'profile', label: 'My Profile', icon: User },
    ...(perms.canViewFees
      ? [
          {
            id: 'fees' as PortalTab,
            label: 'My Fees',
            icon: Receipt,
            badge: pendingUpiSubmissions.length || undefined,
          },
        ]
      : []),
    ...(perms.canViewAttendance
      ? [{ id: 'attendance' as PortalTab, label: 'My Attendance', icon: Clock }]
      : []),
    { id: 'seat', label: 'My Seat', icon: Armchair },
    { id: 'id_card', label: 'My Digital ID Card', icon: IdCard },
    { id: 'membership', label: 'Membership & Renewal', icon: CreditCard },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: notificationsCount || undefined,
    },
    { id: 'leave', label: 'Leave Request', icon: CalendarOff },
    { id: 'feedback', label: 'Complaint & Suggestion', icon: MessageSquarePlus },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 px-3 sm:px-6 h-16 flex items-center justify-between gap-2.5 sm:gap-3 print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileNavOpen}
            className="md:hidden w-10 h-10 flex items-center justify-center rounded-xl bg-slate-800/80 text-slate-200 hover:bg-slate-800 transition cursor-pointer shrink-0"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <LibraryProLogo size="md" />
          <div className="min-w-0">
            <p className="text-sm font-black truncate">{libraryName}</p>
            <p className="text-[10px] text-indigo-300 font-semibold truncate">
              Student Self-Service Portal {libraryCode ? `• ${libraryCode}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="header-compact" className="md:hidden" />
          <span className="hidden sm:inline text-xs text-slate-300 font-mono">
            {portalAccount.studentCode}
          </span>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-200 hover:text-white text-xs font-bold transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Mobile Slide-Out Navigation Drawer (hidden on md/desktop) */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs md:hidden print:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-[min(17.5rem,84vw)] bg-slate-900 text-slate-200 border-r border-slate-800 flex flex-col transition-transform duration-200 md:hidden print:hidden ${
          mobileNavOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <LibraryProLogo size="md" />
            <div className="min-w-0">
              <p className="text-sm font-black text-white truncate">{libraryName}</p>
              <p className="text-[10px] font-mono text-indigo-300 truncate">{portalAccount.studentCode}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close menu"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navTabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </span>
                {t.badge !== undefined && t.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      active ? 'bg-white/25 text-white' : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="p-3 mobile-safe-bottom border-t border-slate-800 space-y-2">
          <PWAInstallButton
            variant="menu-item"
            label="Install App"
            sublabel="Add LibraryPro to home screen"
            onAfterClick={() => setMobileNavOpen(false)}
          />
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white text-xs font-bold transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 max-w-6xl w-full mx-auto p-3 pb-24 sm:p-6 sm:pb-24 md:pb-6 space-y-5">
        {notice && (
          <div
            className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-3 border print:hidden ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer font-bold">
              ×
            </button>
          </div>
        )}

        {/* Responsive Navigation Tabs (visible on md/desktop — replaced by bottom dock + drawer on phones) */}
        <div className="hidden md:flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar print:hidden">
          {navTabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.badge !== undefined && t.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                      active ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Expiry Alert Banner */}
        {(expiryInfo.isExpired || expiryInfo.isExpiringSoon) && activeTab !== 'notifications' && (
          <div
            className={`rounded-2xl p-4 border flex items-start gap-3 print:hidden ${
              expiryInfo.isExpired
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-bold">
                {expiryInfo.isExpired
                  ? 'Your library membership has expired'
                  : `Membership expiring in ${expiryInfo.daysLeft} day(s)`}
              </p>
              <p className="mt-0.5">
                Valid until <strong>{student?.expiryDate}</strong>. Renew from Membership &amp; Renewal or visit the library desk.
              </p>
            </div>
          </div>
        )}

        {/* Library Announcement Banner */}
        {portalSettings?.announcementMessage && activeTab === 'dashboard' && (
          <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4 text-xs text-indigo-900 flex items-start gap-2.5 print:hidden">
            <Megaphone className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-indigo-700 mb-0.5">Notice from {libraryName}</p>
              <p className="whitespace-pre-wrap">{portalSettings.announcementMessage}</p>
            </div>
          </div>
        )}

        {/* 1. MY DASHBOARD */}
        {activeTab === 'dashboard' && student && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                {student.photoUrl ? (
                  <img
                    src={student.photoUrl}
                    alt={student.name}
                    className="w-16 h-16 rounded-2xl object-cover border-2 border-indigo-200 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-indigo-100 text-indigo-700 font-black text-2xl flex items-center justify-center shrink-0">
                    {student.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-xl font-black text-slate-900 truncate">{student.name}</h1>
                  <p className="text-xs text-slate-500 font-mono">
                    ID: {student.studentId} • {libraryName}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        student.status === 'active'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {student.status}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                      {student.planName}
                    </span>
                    {student.allottedSeatNumber && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 flex items-center gap-1">
                        <Armchair className="w-3 h-3" /> Seat {student.allottedSeatNumber}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                <div className="text-xs text-slate-600 space-y-0.5 sm:text-right">
                  <p>
                    Start: <strong>{student.joiningDate}</strong>
                  </p>
                  <p>
                    Expiry: <strong className="text-indigo-700">{student.expiryDate}</strong>
                  </p>
                </div>
                {perms.canViewFees && feeSummary.canPay && (
                  <button
                    type="button"
                    onClick={handleOpenPayNow}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm cursor-pointer"
                  >
                    <IndianRupee className="w-3.5 h-3.5" />
                    Pay ₹{formatMoneyInr(feeSummary.outstandingAmount)} Now
                  </button>
                )}
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-500">Assigned Fee</p>
                <p className="text-2xl font-black text-slate-900 mt-1">
                  ₹{formatMoneyInr(feeSummary.netPayable)}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-emerald-600">Verified Paid</p>
                <p className="text-2xl font-black text-emerald-600 mt-1">
                  ₹{formatMoneyInr(feeSummary.verifiedPaid)}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-rose-600">Pending Dues</p>
                <p className="text-2xl font-black text-rose-600 mt-1">
                  ₹{formatMoneyInr(feeSummary.outstandingAmount)}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-indigo-600">Present (This Month)</p>
                <p className="text-2xl font-black text-indigo-600 mt-1">{attendanceSummary.thisMonthPresent}</p>
              </div>
            </div>

            {pendingUpiSubmissions.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 text-amber-900">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {pendingUpiSubmissions.length} UPI payment(s) Pending Verification
                    </p>
                    <p className="text-[11px] text-amber-800">
                      Your balance updates and receipt generates only after library verification.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('fees')}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer self-start sm:self-auto"
                >
                  View in My Fees
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-sm font-black text-slate-900">Quick Seat &amp; Membership Summary</h2>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Allocated Seat</span>
                    <span className="font-bold">{student.allottedSeatNumber || 'Not Assigned'}</span>
                  </div>
                  {seat && (
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-500">Floor / Section</span>
                      <span className="font-semibold">
                        {seat.floor} • {seat.section}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Shift</span>
                    <span className="font-semibold capitalize">{student.shift.replace('_', ' ')}</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-slate-500">Plan</span>
                    <span className="font-semibold">{student.planName}</span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-sm font-black text-slate-900">Recent Verified Payments</h2>
                {payments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No verified payments recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {payments.slice(0, 4).map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 font-mono">{p.receiptNumber}</p>
                          <p className="text-[11px] text-slate-500">
                            {p.paymentDate} • {p.paymentMethod}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-black text-emerald-700">₹{formatMoneyInr(p.netAmount ?? p.amount)}</span>
                          {allowReceipts && (
                            <button
                              type="button"
                              onClick={() => setReceiptModal(p)}
                              className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[10px] cursor-pointer"
                            >
                              Receipt
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. MY PROFILE */}
        {activeTab === 'profile' && student && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {student.photoUrl ? (
                  <img
                    src={student.photoUrl}
                    alt={student.name}
                    className="w-16 h-16 rounded-2xl object-cover border-2 border-indigo-200"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-indigo-100 text-indigo-700 font-black text-2xl flex items-center justify-center">
                    {student.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-black text-slate-900">{student.name}</h2>
                  <p className="text-xs text-slate-500 font-mono">
                    {student.studentId} • {libraryName}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
                <div className="p-3 rounded-xl bg-slate-50">
                  <span className="text-slate-500 block">Registered Mobile</span>
                  <span className="font-mono font-bold text-slate-900">
                    {student.countryCode || '+91'} {student.mobile}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <span className="text-slate-500 block">Email Address</span>
                  <span className="font-semibold text-slate-900">{student.email || '—'}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 sm:col-span-2">
                  <span className="text-slate-500 block">Residential Address</span>
                  <span className="font-semibold text-slate-900">{student.address || '—'}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <span className="text-slate-500 block">Emergency Contact</span>
                  <span className="font-mono font-semibold text-slate-900">{student.emergencyContact || '—'}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <span className="text-slate-500 block">Joining Date</span>
                  <span className="font-semibold text-slate-900">{student.joiningDate}</span>
                </div>
              </div>
            </div>

            {/* Notification Preference */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  Library Notification Preferences
                </h3>
                <p className="text-[11px] text-slate-500">
                  {student.whatsappConsent && student.whatsappConsentStatus !== 'withdrawn'
                    ? `Alerts enabled${student.whatsappConsentAt ? ` since ${new Date(student.whatsappConsentAt).toLocaleString('en-IN')}` : ''}.`
                    : student.whatsappConsentStatus === 'withdrawn'
                    ? `Alerts turned off${student.whatsappConsentWithdrawnAt ? ` on ${new Date(student.whatsappConsentWithdrawnAt).toLocaleString('en-IN')}` : ''}.`
                    : 'Notification preference has not been set yet.'}
                </p>
              </div>
              {student.whatsappConsent && student.whatsappConsentStatus !== 'withdrawn' ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleToggleNotificationPreference(false)}
                  className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Turn Off Alerts
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleToggleNotificationPreference(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Enable Library Alerts
                </button>
              )}
            </div>

            {allowContactEdit && (
              <form
                onSubmit={handleSubmitContactRequest}
                className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
              >
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-600" /> Request Contact Detail Update
                </h3>
                <p className="text-[11px] text-slate-500">
                  Updates require approval from the Library Owner before changing your official profile.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    value={contactMobile}
                    onChange={(e) => setContactMobile(e.target.value)}
                    placeholder="Mobile Number"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <input
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="Email Address"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <input
                  value={contactAddress}
                  onChange={(e) => setContactAddress(e.target.value)}
                  placeholder="Residential Address"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <input
                  value={contactEmergency}
                  onChange={(e) => setContactEmergency(e.target.value)}
                  placeholder="Emergency Contact Phone"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Submit Update Request
                </button>
              </form>
            )}

            {contactRequests.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
                <h3 className="text-sm font-black text-slate-900">Contact Update History</h3>
                {contactRequests.map((r) => (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs gap-2"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">
                        Mobile: {r.requestedChanges?.mobile || '—'} • Email: {r.requestedChanges?.email || '—'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {new Date(r.createdAt).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        r.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-700'
                          : r.status === 'rejected'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. MY FEES & DIRECT UPI PAYMENT */}
        {activeTab === 'fees' && perms.canViewFees && student && (
          <div className="space-y-5">
            {/* Monthly Fee Breakdown + Prominent Pay Now Card */}
            <div className="bg-white rounded-2xl border-2 border-indigo-100 p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <IndianRupee className="w-5 h-5 text-indigo-600" />
                    My Fee Summary &amp; Direct UPI Payment
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Assigned Plan: <strong>{student.planName}</strong> • Library: <strong>{libraryName}</strong>
                  </p>
                </div>

                <div className="flex flex-col sm:items-end gap-1.5">
                  <button
                    type="button"
                    disabled={!feeSummary.canPay || !libraryUpiEnabled || !libraryUpiId}
                    onClick={handleOpenPayNow}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-black shadow-md transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Smartphone className="w-4 h-4" />
                    {!feeSummary.canPay
                      ? 'All Fees Paid'
                      : !libraryUpiEnabled
                      ? 'UPI Payments Paused'
                      : !libraryUpiId
                      ? 'UPI Not Configured'
                      : `Pay Now — ₹${formatMoneyInr(feeSummary.outstandingAmount)}`}
                  </button>
                  {!libraryUpiEnabled ? (
                    <p className="text-[11px] text-amber-700 font-medium">
                      UPI fee payments are currently disabled by {libraryName}.
                    </p>
                  ) : libraryUpiId ? (
                    <p className="text-[11px] text-slate-500 font-mono">
                      Direct to: {libraryUpiId} • Period: {membershipPeriod.code}
                    </p>
                  ) : (
                    <p className="text-[11px] text-amber-700 font-medium">
                      UPI ID not set by library owner yet.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-500 block">Plan Fee</span>
                  <span className="text-lg font-black text-slate-900">
                    ₹{formatMoneyInr(feeSummary.planFee)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-500 block">Discounts Applied</span>
                  <span className="text-lg font-black text-indigo-600">
                    −₹{formatMoneyInr(feeSummary.specialDiscount)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                  <span className="text-emerald-700 block">Verified Paid</span>
                  <span className="text-lg font-black text-emerald-700">
                    ₹{formatMoneyInr(feeSummary.verifiedPaid)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-100">
                  <span className="text-rose-700 block">Actual Outstanding</span>
                  <span className="text-lg font-black text-rose-700">
                    ₹{formatMoneyInr(feeSummary.outstandingAmount)}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 flex items-start gap-2">
                <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <p>
                  Direct UPI payments open your installed UPI app (Google Pay, PhonePe, Paytm, etc.) using{' '}
                  <strong>{libraryName}’s</strong> registered UPI ID only. Payments start as{' '}
                  <strong>Pending Verification</strong> and update your balance &amp; receipt only after the Library Owner verifies them.
                </p>
              </div>
            </div>

            {/* UPI Submissions (Pending Verification / Verified / Rejected) */}
            {upiSubmissions.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="p-4 border-b border-slate-200">
                  <h3 className="text-sm font-black text-slate-900">UPI Payment Verification Status</h3>
                  <p className="text-xs text-slate-500">
                    Submit your UPI Transaction ID / UTR if you completed payment. Entering a UTR alone does not mark payment as paid.
                  </p>
                </div>
                <div className="divide-y divide-slate-100">
                  {upiSubmissions.map((sub) => (
                    <div key={sub.id} className="p-4 space-y-3 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black text-slate-900 text-sm">
                              ₹{formatMoneyInr(sub.amount)}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              Ref: {sub.paymentReference}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                sub.status === 'verified'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : sub.status === 'rejected'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {sub.status === 'pending_verification' ? 'Pending Verification' : sub.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Paid to: <span className="font-mono">{sub.libraryUpiId}</span> •{' '}
                            {sub.membershipPeriod ? `Period: ${sub.membershipPeriod} • ` : ''}
                            {new Date(sub.createdAt).toLocaleString('en-IN')}
                            {sub.transactionId ? ` • UTR: ${sub.transactionId}` : ''}
                            {sub.receiptNumber ? ` • Receipt: ${sub.receiptNumber}` : ''}
                          </p>
                          {sub.reviewNote && (
                            <p className="text-[11px] text-slate-600 mt-0.5 italic">
                              Library Note: {sub.reviewNote}
                            </p>
                          )}
                        </div>
                        {sub.status === 'verified' && sub.linkedPaymentId && (
                          <button
                            type="button"
                            onClick={() => {
                              const linked = payments.find((p) => p.id === sub.linkedPaymentId);
                              if (linked) setReceiptModal(linked);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer self-start sm:self-auto"
                          >
                            <Receipt className="w-3.5 h-3.5" /> View Receipt
                          </button>
                        )}
                      </div>

                      {sub.status === 'pending_verification' && (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={txnDrafts[sub.id] ?? sub.transactionId ?? ''}
                            onChange={(e) =>
                              setTxnDrafts((prev) => ({ ...prev, [sub.id]: e.target.value }))
                            }
                            placeholder="Enter 12-digit UPI Transaction ID / UTR"
                            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                          />
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleUpdatePendingTxnId(sub)}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
                          >
                            Save Transaction ID
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Verified Payment History & Receipts */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h3 className="text-sm font-black text-slate-900">Verified Payment History &amp; Receipts</h3>
                <p className="text-xs text-slate-500">
                  Only verified payments appear here and reduce your outstanding balance.
                </p>
              </div>
              {payments.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">No verified fee payments recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[620px]">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Receipt #</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Plan</th>
                        <th className="py-3 px-4">Method</th>
                        <th className="py-3 px-4">Amount</th>
                        <th className="py-3 px-4 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 px-4 font-mono font-bold text-indigo-700">{p.receiptNumber}</td>
                          <td className="py-3 px-4">{p.paymentDate}</td>
                          <td className="py-3 px-4">{p.planName}</td>
                          <td className="py-3 px-4">{p.paymentMethod}</td>
                          <td className="py-3 px-4 font-black text-emerald-700">
                            ₹{formatMoneyInr(p.netAmount ?? p.amount)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {allowReceipts && (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setReceiptModal(p)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[11px] cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" /> Print
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadVerifiedReceiptFile({
                                      libraryName: fullLibraryName,
                                      libraryCode: libraryContact.branchCode || libraryCode,
                                      payment: p,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-bold text-[11px] cursor-pointer"
                                >
                                  <Download className="w-3 h-3" /> Download
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. MY ATTENDANCE */}
        {activeTab === 'attendance' && perms.canViewAttendance && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-slate-900">My Attendance History</h2>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                  Present: {attendanceSummary.present}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-bold">
                  Half Day: {attendanceSummary.halfDay}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-bold">
                  Absent: {attendanceSummary.absent}
                </span>
              </div>
            </div>
            {attendance.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No attendance records found yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[480px]">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Check-In</th>
                      <th className="py-3 px-4">Check-Out</th>
                      <th className="py-3 px-4">Seat</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendance.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 px-4 font-mono font-semibold">{a.date}</td>
                        <td className="py-3 px-4">{a.checkInTime || '—'}</td>
                        <td className="py-3 px-4">{a.checkOutTime || '—'}</td>
                        <td className="py-3 px-4">{a.seatNumber || '—'}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
                            {a.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 5. MY SEAT */}
        {activeTab === 'seat' && student && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Armchair className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-black text-slate-900">
                  {student.allottedSeatNumber ? `Seat #${student.allottedSeatNumber}` : 'No Seat Assigned Yet'}
                </h2>
                <p className="text-xs text-slate-500">
                  {libraryName} • Shift: <span className="capitalize">{student.shift.replace('_', ' ')}</span>
                </p>
              </div>
            </div>

            {student.allottedSeatNumber ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
                <div className="p-3.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 block">Seat Number</span>
                  <span className="text-base font-black text-slate-900">{student.allottedSeatNumber}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50">
                  <span className="text-emerald-700 block">Allocation Status</span>
                  <span className="text-base font-black text-emerald-700 uppercase">
                    {seat?.status || 'Occupied'}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 block">Floor</span>
                  <span className="font-bold text-slate-900">{seat?.floor || 'Main Floor'}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50">
                  <span className="text-slate-500 block">Section / Wing</span>
                  <span className="font-bold text-slate-900">{seat?.section || 'Reading Hall'}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 sm:col-span-2">
                  <span className="text-slate-500 block">Seat Valid Until</span>
                  <span className="font-bold text-indigo-700">{student.expiryDate}</span>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                You do not have a reserved reading room seat assigned right now. Please contact the library desk for seat allocation.
              </div>
            )}
          </div>
        )}

        {/* 6. MY DIGITAL ID CARD */}
        {activeTab === 'id_card' && student && (
          <div className="flex flex-col items-center gap-4">
            <div className="w-full max-w-[400px] bg-white rounded-2xl border-2 border-indigo-600 shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 text-white px-5 py-4 text-center">
                {fullLibraryName && (
                  <span
                    className={`tracking-wider uppercase font-extrabold text-indigo-200 block ${getResponsiveTitleSizeClass(
                      fullLibraryName,
                      'card'
                    )}`}
                  >
                    {fullLibraryName}
                  </span>
                )}
                {librarySubtitle && (
                  <span className="text-[9px] font-semibold text-indigo-300/90 block mt-0.5 break-words whitespace-normal">
                    {librarySubtitle}
                  </span>
                )}
                <h3 className="text-base font-black mt-1">DIGITAL STUDENT ID CARD</h3>
              </div>
              <div className="p-5 flex flex-col items-center text-center gap-3">
                {student.photoUrl ? (
                  <img
                    src={student.photoUrl}
                    alt={student.name}
                    className="w-24 h-24 rounded-full object-cover border-4 border-indigo-600 shadow-md"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full border-4 border-indigo-600 bg-indigo-100 text-indigo-700 font-black text-3xl flex items-center justify-center">
                    {student.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h4 className="text-lg font-black text-slate-900">{student.name}</h4>
                  <p className="font-mono text-xs font-bold text-indigo-700">{student.studentId}</p>
                </div>
                <div className="w-full bg-slate-50 rounded-xl border border-slate-200 p-3 text-xs space-y-1.5 text-left">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Plan</span>
                    <span className="font-bold">{student.planName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Seat</span>
                    <span className="font-bold">{student.allottedSeatNumber || 'Unassigned'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Valid Upto</span>
                    <span className="font-bold text-indigo-700">{student.expiryDate}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Mobile</span>
                    <span className="font-mono font-bold">{student.mobile}</span>
                  </div>
                </div>
                <QRCodeView value={qrPayload} size={110} label={student.studentId} />
              </div>
            </div>

            {allowIdCard && (
              <div className="flex flex-wrap items-center justify-center gap-3 print:hidden">
                <button
                  type="button"
                  onClick={() => void handleDownloadIdCardQr()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Download PNG
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Print ID Card
                </button>
              </div>
            )}
          </div>
        )}

        {/* 7. MEMBERSHIP DETAILS & RENEWAL REQUEST */}
        {activeTab === 'membership' && student && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-600" /> Current Membership Details
              </h2>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Plan Name</span>
                  <span className="font-bold">{student.planName}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Plan Fee</span>
                  <span className="font-bold">₹{formatMoneyInr(feeSummary.planFee)}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Shift</span>
                  <span className="font-semibold capitalize">{student.shift.replace('_', ' ')}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Joined On</span>
                  <span className="font-mono">{student.joiningDate}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Expiry Date</span>
                  <span className="font-mono font-bold text-indigo-700">{student.expiryDate}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-500">Membership Status</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      expiryInfo.isExpired
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {expiryInfo.isExpired
                      ? 'Expired'
                      : expiryInfo.daysLeft !== null
                      ? `Active (${expiryInfo.daysLeft}d left)`
                      : student.status}
                  </span>
                </div>
              </div>
            </div>

            {allowRenewal && (
              <form
                onSubmit={handleSubmitRenewalRequest}
                className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
              >
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-indigo-600" /> Request Membership Renewal
                </h2>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Select Plan</label>
                  <select
                    value={renewalPlanId}
                    onChange={(e) => setRenewalPlanId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — ₹{p.fee} ({p.durationDays} days)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Notes (optional)</label>
                  <textarea
                    rows={3}
                    value={renewalNote}
                    onChange={(e) => setRenewalNote(e.target.value)}
                    placeholder="Preferred shift or renewal note..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Submit Renewal Request
                </button>
              </form>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 p-5 lg:col-span-2">
              <h3 className="text-sm font-black text-slate-900 mb-3">Renewal Request History</h3>
              {renewalRequests.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No renewal requests submitted yet.</p>
              ) : (
                <div className="space-y-2">
                  {renewalRequests.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900">{r.requestedPlanName || 'Renewal Request'}</p>
                        <p className="text-[11px] text-slate-500">
                          {new Date(r.createdAt).toLocaleString('en-IN')}
                          {r.reviewNote ? ` • Note: ${r.reviewNote}` : ''}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          r.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : r.status === 'rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 8. NOTIFICATIONS & ANNOUNCEMENTS */}
        {activeTab === 'notifications' && student && (
          <div className="space-y-4">
            {portalSettings?.announcementMessage && (
              <div className="p-5 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex items-start gap-3">
                <Megaphone className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-black text-indigo-800 text-sm mb-1">Library Announcement</p>
                  <p className="whitespace-pre-wrap leading-relaxed">{portalSettings.announcementMessage}</p>
                </div>
              </div>
            )}

            {feeSummary.canPay && (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-900">
                <div className="flex items-start gap-2.5">
                  <IndianRupee className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Pending Fee Due: ₹{formatMoneyInr(feeSummary.outstandingAmount)}</p>
                    <p className="text-[11px] text-rose-700">Pay directly via UPI from the My Fees section.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOpenPayNow}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer self-start sm:self-auto"
                >
                  Pay Now
                </button>
              </div>
            )}

            {(expiryInfo.isExpired || expiryInfo.isExpiringSoon) && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {expiryInfo.isExpired
                      ? 'Membership Expired'
                      : `Membership Expiring in ${expiryInfo.daysLeft} day(s)`}
                  </p>
                  <p className="text-[11px]">Valid until {student.expiryDate}.</p>
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="text-sm font-black text-slate-900">Recent Payment &amp; Request Updates</h2>
              {upiSubmissions.length === 0 && requests.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No notifications right now.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {upiSubmissions.slice(0, 5).map((u) => (
                    <div
                      key={u.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          UPI Payment ₹{formatMoneyInr(u.amount)} —{' '}
                          {u.status === 'pending_verification'
                            ? 'Pending Verification'
                            : u.status === 'verified'
                            ? 'Verified & Receipt Issued'
                            : 'Rejected'}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          Ref: {u.paymentReference} • {new Date(u.updatedAt).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          u.status === 'verified'
                            ? 'text-emerald-600'
                            : u.status === 'rejected'
                            ? 'text-rose-500'
                            : 'text-amber-500'
                        }`}
                      />
                    </div>
                  ))}
                  {requests.slice(0, 5).map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-slate-900 capitalize">
                          {r.requestType.replace('_', ' ')} — {r.status}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {new Date(r.updatedAt).toLocaleString('en-IN')}
                          {r.reviewNote ? ` • ${r.reviewNote}` : ''}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 9. LEAVE REQUEST */}
        {activeTab === 'leave' && student && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form
              onSubmit={handleSubmitLeaveRequest}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
            >
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <CalendarOff className="w-4 h-4 text-indigo-600" /> Submit Leave Request
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">From Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveFrom}
                    onChange={(e) => setLeaveFrom(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">To Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveTo}
                    onChange={(e) => setLeaveTo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Reason for Leave *</label>
                <textarea
                  rows={3}
                  required
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Exams, travel, personal reason..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Submit Leave Request
              </button>
            </form>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-black text-slate-900">My Leave Requests</h3>
              {leaveRequests.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No leave requests submitted yet.</p>
              ) : (
                <div className="space-y-2">
                  {leaveRequests.map((r) => (
                    <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold font-mono text-slate-900">
                          {r.leaveFrom} → {r.leaveTo}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            r.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : r.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                      <p className="text-slate-600">{r.notes}</p>
                      {r.reviewNote && <p className="text-[11px] text-slate-500 italic">Reply: {r.reviewNote}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 10. COMPLAINT & SUGGESTION */}
        {activeTab === 'feedback' && student && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form
              onSubmit={handleSubmitFeedback}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
            >
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <MessageSquarePlus className="w-4 h-4 text-indigo-600" /> Complaint &amp; Suggestion Box
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFeedbackCategory('complaint')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    feedbackCategory === 'complaint'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  Complaint
                </button>
                <button
                  type="button"
                  onClick={() => setFeedbackCategory('suggestion')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    feedbackCategory === 'suggestion'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  Suggestion
                </button>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Subject *</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={feedbackSubject}
                  onChange={(e) => setFeedbackSubject(e.target.value)}
                  placeholder="e.g. AC temperature, Wi-Fi speed, lighting..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Details *</label>
                <textarea
                  rows={4}
                  required
                  value={feedbackDetails}
                  onChange={(e) => setFeedbackDetails(e.target.value)}
                  placeholder="Describe your issue or suggestion clearly..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Submit {feedbackCategory === 'complaint' ? 'Complaint' : 'Suggestion'}
              </button>
            </form>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-black text-slate-900">Submitted Complaints &amp; Suggestions</h3>
              {feedbackRequests.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No submissions yet.</p>
              ) : (
                <div className="space-y-2">
                  {feedbackRequests.map((r) => (
                    <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          [{r.feedbackCategory === 'suggestion' ? 'Suggestion' : 'Complaint'}] {r.subject}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            r.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : r.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {r.status === 'approved' ? 'Resolved' : r.status}
                        </span>
                      </div>
                      <p className="text-slate-600">{r.notes}</p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(r.createdAt).toLocaleString('en-IN')}
                        {r.reviewNote ? ` • Reply: ${r.reviewNote}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* DIRECT UPI PAYMENT MODAL */}
      {payModalOpen && student && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-200 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase text-emerald-600 tracking-wider">
                  Direct UPI Fee Payment
                </p>
                <h3 className="text-lg font-black text-slate-900">{libraryName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Verified Amount Display */}
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-1">
              <p className="text-[11px] font-bold uppercase text-emerald-700">Exact Pending Amount</p>
              <p className="text-3xl font-black text-emerald-800">
                ₹{formatMoneyInr(feeSummary.outstandingAmount)}
              </p>
              <p className="text-[11px] text-emerald-700">
                Plan: {student.planName} • After verified payments &amp; discounts
              </p>
            </div>

            {/* Saved Library UPI ID & Unique Reference */}
            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">
                    Library UPI ID ({libraryPayeeName})
                  </span>
                  <span className="font-mono font-bold text-slate-900 break-all">{libraryUpiId}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyText(libraryUpiId, 'upi')}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 cursor-pointer shrink-0"
                >
                  {copiedUpi ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">
                    Unique Payment Reference
                  </span>
                  <span className="font-mono font-bold text-indigo-700 break-all">{activePayRef}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyText(activePayRef, 'ref')}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 cursor-pointer shrink-0"
                >
                  {copiedRef ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* App Chooser */}
            <div>
              <p className="text-xs font-bold text-slate-700 mb-2">Select UPI App</p>
              <div className="grid grid-cols-2 gap-2">
                {UPI_APP_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setUpiAppChoice(opt.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      upiAppChoice === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* QR Fallback for Desktop */}
            {universalUpiQrUri && (
              <div className="flex flex-col items-center p-3 rounded-2xl bg-slate-50 border border-slate-200">
                <QRCodeView value={universalUpiQrUri} size={132} label="Scan with any UPI app" />
              </div>
            )}

            {/* Optional Transaction ID / UTR */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                UPI Transaction ID / UTR (enter after paying)
              </label>
              <input
                type="text"
                value={payTxnInput}
                onChange={(e) => setPayTxnInput(e.target.value)}
                placeholder="e.g. 412345678901"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              <strong>Important:</strong> Opening the UPI app or entering a Transaction ID does <strong>not</strong> mark your fee as paid. It is recorded as <strong>Pending Verification</strong> until the Library Owner confirms receipt.
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={submitting || !activeUpiUri}
                onClick={() => void handleInitiateUpiPayment(true)}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                Open UPI App &amp; Save as Pending
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleInitiateUpiPayment(false)}
                className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-bold cursor-pointer"
              >
                {payStep === 'submitted' ? 'Update Pending Verification Record' : 'I Already Paid — Submit for Verification'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable & Downloadable Verified Receipt Modal */}
      {receiptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="min-w-0 flex-1">
                {fullLibraryName && (
                  <h3 className={`font-black text-slate-900 ${getResponsiveTitleSizeClass(fullLibraryName, 'receipt')}`}>
                    {fullLibraryName}
                  </h3>
                )}
                {librarySubtitle && (
                  <p className="text-[11px] font-semibold text-indigo-700 mt-0.5 break-words whitespace-normal">
                    {librarySubtitle}
                  </p>
                )}
                {(libraryContact.address || libraryContact.phone) && (
                  <p className="text-[10px] text-slate-500 mt-0.5 break-words whitespace-normal">
                    {[libraryContact.address, libraryContact.phone].filter(Boolean).join(' • ')}
                  </p>
                )}
                <p className="text-[11px] text-slate-500 font-mono mt-1">
                  Receipt #{receiptModal.receiptNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer print:hidden shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Student</span>
                <span className="font-bold">
                  {receiptModal.studentName} ({receiptModal.studentCode})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Plan</span>
                <span className="font-semibold">{receiptModal.planName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Period</span>
                <span className="font-mono">
                  {receiptModal.periodStart} → {receiptModal.periodEnd}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method</span>
                <span className="font-semibold">{receiptModal.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Date</span>
                <span>{receiptModal.paymentDate}</span>
              </div>
              {receiptModal.notes && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Reference</span>
                  <span className="text-right font-mono text-[11px]">{receiptModal.notes}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-black">
                <span>Verified Amount Paid</span>
                <span className="text-emerald-700">₹{formatMoneyInr(receiptModal.netAmount ?? receiptModal.amount)}</span>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadVerifiedReceiptFile({
                    libraryName: fullLibraryName,
                    libraryCode: libraryContact.branchCode || libraryCode,
                    payment: receiptModal,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile App Bottom Navigation Dock (hidden on md/desktop) */}
      <nav
        aria-label="Student portal mobile navigation"
        className="md:hidden print:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] mobile-safe-bottom"
      >
        <div className="grid grid-cols-5 items-center px-1 pt-1 pb-0.5">
          {[
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard, active: activeTab === 'dashboard' && !mobileNavOpen, onClick: () => setActiveTab('dashboard') },
            ...(perms.canViewFees
              ? [{ id: 'fees', label: 'Fees', icon: Receipt, active: activeTab === 'fees' && !mobileNavOpen, badge: pendingUpiSubmissions.length > 0, onClick: () => setActiveTab('fees') }]
              : [{ id: 'profile', label: 'Profile', icon: User, active: activeTab === 'profile' && !mobileNavOpen, onClick: () => setActiveTab('profile') }]),
            ...(perms.canViewAttendance
              ? [{ id: 'attendance', label: 'Attend', icon: Clock, active: activeTab === 'attendance' && !mobileNavOpen, onClick: () => setActiveTab('attendance') }]
              : [{ id: 'seat', label: 'My Seat', icon: Armchair, active: activeTab === 'seat' && !mobileNavOpen, onClick: () => setActiveTab('seat') }]),
            { id: 'id_card', label: 'ID Card', icon: IdCard, active: activeTab === 'id_card' && !mobileNavOpen, onClick: () => setActiveTab('id_card') },
            { id: 'menu', label: 'More', icon: Menu, active: mobileNavOpen, badge: notificationsCount > 0, onClick: () => setMobileNavOpen((v) => !v) },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl transition cursor-pointer min-h-[48px] ${
                  item.active ? 'text-indigo-600' : 'text-slate-500 active:bg-slate-100'
                }`}
              >
                <span className={`relative flex items-center justify-center w-8 h-6 rounded-full ${item.active ? 'bg-indigo-50' : ''}`}>
                  <Icon className="w-4.5 h-4.5" />
                  {item.badge && (
                    <span className="w-2 h-2 rounded-full bg-amber-500 absolute -top-0.5 right-0.5 ring-2 ring-white" />
                  )}
                </span>
                <span className="text-[10px] font-bold leading-none truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
