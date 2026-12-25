import React, { useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  LayoutDashboard,
  Clock,
  Receipt,
  CreditCard,
  IdCard,
  RefreshCw,
  LogOut,
  Armchair,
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
import {
  RRAttendance,
  RRPayment,
  RRPlan,
  RRSeat,
  RRStudent,
  StudentPortalAccount,
  StudentPortalRequest,
  StudentPortalSettings,
} from '../../types';

type PortalTab = 'dashboard' | 'attendance' | 'fees' | 'id_card' | 'requests';

interface StudentPortalAppProps {
  portalAccount: StudentPortalAccount;
}

export const StudentPortalApp: React.FC<StudentPortalAppProps> = ({ portalAccount }) => {
  const { logout } = useAuth();
  const [activeTab, setActiveTab] = useState<PortalTab>('dashboard');

  const [libraryName, setLibraryName] = useState(portalAccount.libraryName || 'LibraryPro');
  const [libraryCode, setLibraryCode] = useState(portalAccount.libraryCode || '');
  const [student, setStudent] = useState<RRStudent | null>(null);
  const [seat, setSeat] = useState<RRSeat | null>(null);
  const [payments, setPayments] = useState<RRPayment[]>([]);
  const [attendance, setAttendance] = useState<RRAttendance[]>([]);
  const [plans, setPlans] = useState<RRPlan[]>([]);
  const [requests, setRequests] = useState<StudentPortalRequest[]>([]);
  const [portalSettings, setPortalSettings] = useState<StudentPortalSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [receiptModal, setReceiptModal] = useState<RRPayment | null>(null);

  // Request forms
  const [renewalPlanId, setRenewalPlanId] = useState('');
  const [renewalNote, setRenewalNote] = useState('');
  const [contactMobile, setContactMobile] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactAddress, setContactAddress] = useState('');
  const [contactEmergency, setContactEmergency] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const handleToggleWhatsAppConsent = async (grant: boolean) => {
    if (!student) return;
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      await updateDoc(doc(firestore, 'rr_students', student.id), {
        whatsappConsent: grant,
        whatsappConsentStatus: grant ? 'granted' : 'withdrawn',
        whatsappConsentSource: 'student_portal',
        ...(grant
          ? { whatsappConsentAt: nowIso }
          : { whatsappConsentWithdrawnAt: nowIso }),
        updatedAt: nowIso,
      });
      showNotice(
        grant
          ? 'WhatsApp notifications enabled for your registered mobile number.'
          : 'WhatsApp notification consent withdrawn. You will no longer receive WhatsApp reminders.'
      );
    } catch (err: any) {
      showNotice(err?.message || 'Unable to update WhatsApp preference.', 'error');
    } finally {
      setSubmitting(false);
    }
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

  // Subscribe strictly to THIS student's own records
  useEffect(() => {
    const libId = portalAccount.libraryId;
    const stuDocId = portalAccount.studentDocId;

    const loadStatic = async () => {
      try {
        const libSnap = await getDoc(doc(firestore, 'libraries', libId));
        if (libSnap.exists()) {
          const data = libSnap.data() as any;
          setLibraryName(data.name || libraryName);
          setLibraryCode(data.code || libraryCode);
        }
      } catch {
        // ignore
      }
    };
    void loadStatic();

    const unsubSettings = onSnapshot(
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
        const list = snap.docs.map((d) => ({ ...(d.data() as StudentPortalRequest), id: d.id }));
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setRequests(list);
      },
      () => {}
    );

    return () => {
      unsubSettings();
      unsubStudent();
      unsubPayments();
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

  const handleDownloadIdCardQr = async () => {
    if (!student || !qrPayload) return;
    try {
      const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 320, margin: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 440;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // White card background + border
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#4f46e5';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

      // Header band
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(8, 8, canvas.width - 16, 100);
      ctx.fillStyle = '#a5b4fc';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(libraryName.toUpperCase(), 32, 46);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('STUDENT IDENTITY CARD', 32, 84);

      // Details
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(student.name, 32, 165);
      ctx.fillStyle = '#4338ca';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`ID: ${student.studentId}`, 32, 200);

      ctx.fillStyle = '#334155';
      ctx.font = '16px sans-serif';
      ctx.fillText(`Plan: ${student.planName}`, 32, 245);
      ctx.fillText(`Seat: ${student.allottedSeatNumber || 'Unassigned'}`, 32, 278);
      ctx.fillText(`Mobile: ${student.mobile}`, 32, 311);
      ctx.fillText(`Valid Upto: ${student.expiryDate}`, 32, 344);
      ctx.fillText(`Status: ${student.status.toUpperCase()}`, 32, 377);

      // QR Code on right
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 490, 145, 195, 195);
        ctx.fillStyle = '#64748b';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(student.studentId, 520, 365);

        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `ID-${student.studentId}.png`;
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
      showNotice('Membership renewal request submitted to Library Owner for approval.');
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 px-3 sm:px-6 h-16 flex items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-black truncate">{libraryName}</p>
            <p className="text-[10px] text-indigo-300 font-semibold truncate">
              Student Self-Service Portal {libraryCode ? `• ${libraryCode}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-300 font-mono">
            {portalAccount.studentCode}
          </span>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-200 hover:text-white text-xs font-bold transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-3 sm:p-6 space-y-5">
        {notice && (
          <div
            className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between border print:hidden ${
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

        {/* Portal Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 print:hidden">
          {[
            { id: 'dashboard' as PortalTab, label: 'Dashboard', icon: LayoutDashboard },
            ...(perms.canViewAttendance
              ? [{ id: 'attendance' as PortalTab, label: 'Attendance', icon: Clock }]
              : []),
            ...(perms.canViewFees
              ? [{ id: 'fees' as PortalTab, label: 'Fees & Receipts', icon: Receipt }]
              : []),
            { id: 'id_card' as PortalTab, label: 'Student ID Card', icon: IdCard },
            ...(allowRenewal || allowContactEdit
              ? [{ id: 'requests' as PortalTab, label: 'Renewal & Profile', icon: RefreshCw }]
              : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Expiry Notification Banner */}
        {(expiryInfo.isExpired || expiryInfo.isExpiringSoon) && (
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
                Valid until <strong>{student?.expiryDate}</strong>. Visit the library desk or submit a renewal request to continue uninterrupted access.
              </p>
            </div>
          </div>
        )}

        {/* Library Announcement */}
        {portalSettings?.announcementMessage && (
          <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4 text-xs text-indigo-900 print:hidden">
            <p className="font-bold text-indigo-700 mb-0.5">Notice from {libraryName}</p>
            <p>{portalSettings.announcementMessage}</p>
          </div>
        )}

        {/* TAB: DASHBOARD */}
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
              <div className="text-xs text-slate-600 space-y-1 shrink-0">
                <p className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" /> Start: <strong>{student.joiningDate}</strong>
                </p>
                <p className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-500" /> Expiry: <strong className="text-indigo-700">{student.expiryDate}</strong>
                </p>
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-500">Total Fees</p>
                <p className="text-2xl font-black text-slate-900 mt-1">₹{(student.feeAmount || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-emerald-600">Paid Amount</p>
                <p className="text-2xl font-black text-emerald-600 mt-1">₹{(student.paidAmount || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-rose-600">Pending Dues</p>
                <p className="text-2xl font-black text-rose-600 mt-1">₹{(student.dueAmount || 0).toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-indigo-600">Days Present (Month)</p>
                <p className="text-2xl font-black text-indigo-600 mt-1">{attendanceSummary.thisMonthPresent}</p>
              </div>
            </div>

            {/* Seat & Recent Payments */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-sm font-black text-slate-900">Seat & Membership Details</h2>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Allocated Seat</span>
                    <span className="font-bold">{student.allottedSeatNumber || 'Not Assigned'}</span>
                  </div>
                  {seat && (
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-500">Location</span>
                      <span className="font-semibold">{seat.floor} • {seat.section}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Shift</span>
                    <span className="font-semibold capitalize">{student.shift.replace('_', ' ')}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Mobile</span>
                    <span className="font-mono font-semibold">{student.mobile}</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-slate-500">Email</span>
                    <span className="font-semibold">{student.email || '—'}</span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-sm font-black text-slate-900">Recent Payment History</h2>
                {payments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No payments recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {payments.slice(0, 4).map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900">{p.receiptNumber}</p>
                          <p className="text-[11px] text-slate-500">
                            {p.paymentDate} • {p.paymentMethod}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-black text-emerald-700">₹{p.netAmount}</span>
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

        {/* TAB: ATTENDANCE */}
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

        {/* TAB: FEES & RECEIPTS */}
        {activeTab === 'fees' && perms.canViewFees && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-black text-slate-900">Payment History & Receipts</h2>
              <p className="text-xs text-slate-500">Read-only ledger synced directly from {libraryName}.</p>
            </div>
            {payments.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No fee payments recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[600px]">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Receipt #</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Plan</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono font-bold text-indigo-700">{p.receiptNumber}</td>
                        <td className="py-3 px-4">{p.paymentDate}</td>
                        <td className="py-3 px-4">{p.planName}</td>
                        <td className="py-3 px-4">{p.paymentMethod}</td>
                        <td className="py-3 px-4 font-black text-emerald-700">₹{p.netAmount}</td>
                        <td className="py-3 px-4 text-right">
                          {allowReceipts && (
                            <button
                              type="button"
                              onClick={() => setReceiptModal(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[11px] cursor-pointer"
                            >
                              <Printer className="w-3 h-3" /> View / Print
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB: DIGITAL STUDENT ID CARD */}
        {activeTab === 'id_card' && student && (
          <div className="flex flex-col items-center gap-4">
            <div className="w-full max-w-[400px] bg-white rounded-2xl border-2 border-indigo-600 shadow-lg overflow-hidden">
              <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 text-white px-5 py-4 text-center">
                <span className="text-[10px] tracking-widest uppercase font-bold text-indigo-300">
                  {libraryName}
                </span>
                <h3 className="text-base font-black mt-0.5">DIGITAL STUDENT ID CARD</h3>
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

        {/* TAB: RENEWAL & PROFILE REQUESTS */}
        {activeTab === 'requests' && student && (
          <div className="space-y-5">
            {/* WhatsApp Notification Consent Preference */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  WhatsApp Notification Consent
                </h2>
                <p className="text-xs text-slate-500">
                  Registered Mobile: <span className="font-mono font-bold text-slate-700">{student.countryCode || '+91'} {student.mobile}</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  {student.whatsappConsent && student.whatsappConsentStatus !== 'withdrawn'
                    ? `Consent active${student.whatsappConsentAt ? ` since ${new Date(student.whatsappConsentAt).toLocaleString('en-IN')}` : ''}.`
                    : student.whatsappConsentStatus === 'withdrawn'
                    ? `Consent withdrawn${student.whatsappConsentWithdrawnAt ? ` on ${new Date(student.whatsappConsentWithdrawnAt).toLocaleString('en-IN')}` : ''}. No automated WhatsApp messages will be sent.`
                    : 'Consent has not been granted yet.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {student.whatsappConsent && student.whatsappConsentStatus !== 'withdrawn' ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleToggleWhatsAppConsent(false)}
                    className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Withdraw Consent
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleToggleWhatsAppConsent(true)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Enable WhatsApp Alerts
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {allowRenewal && (
                <form
                  onSubmit={handleSubmitRenewalRequest}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
                >
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-indigo-600" /> Request Membership Renewal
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
                      rows={2}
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

              {allowContactEdit && (
                <form
                  onSubmit={handleSubmitContactRequest}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
                >
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-600" /> Request Contact Detail Update
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Changes require approval from the Library Owner before updating your official record.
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
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Submit Update Request
                  </button>
                </form>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-black text-slate-900 mb-3">My Submitted Requests</h3>
              {requests.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No requests submitted yet.</p>
              ) : (
                <div className="space-y-2">
                  {requests.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900 capitalize">
                          {r.requestType.replace('_', ' ')}{' '}
                          {r.requestedPlanName ? `— ${r.requestedPlanName}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {new Date(r.createdAt).toLocaleString('en-IN')}
                          {r.reviewNote ? ` • Note: ${r.reviewNote}` : ''}
                        </p>
                      </div>
                      <span
                        className={`self-start sm:self-auto px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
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
      </main>

      {/* Printable Receipt Modal */}
      {receiptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-900">{libraryName}</h3>
                <p className="text-[11px] text-slate-500 font-mono">Receipt #{receiptModal.receiptNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer print:hidden"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Student</span>
                <span className="font-bold">{receiptModal.studentName} ({receiptModal.studentCode})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Plan</span>
                <span className="font-semibold">{receiptModal.planName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Period</span>
                <span className="font-mono">{receiptModal.periodStart} → {receiptModal.periodEnd}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method</span>
                <span className="font-semibold">{receiptModal.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Date</span>
                <span>{receiptModal.paymentDate}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-black">
                <span>Amount Paid</span>
                <span className="text-emerald-700">₹{receiptModal.netAmount}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
