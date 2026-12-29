import React, { useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  UserPlus,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Power,
  PowerOff,
  Loader2,
  Settings,
  ClipboardList,
  Search,
  KeyRound,
  X,
  IndianRupee,
  AlertCircle,
  CalendarOff,
  MessageSquarePlus,
  Clock,
} from 'lucide-react';
import {
  firestore,
  collection,
  doc,
  onSnapshot,
  query,
  where,
  setDoc,
  updateDoc,
  runTransaction,
  provisionFirebaseAuthUser,
  sanitizeForFirestore,
} from '../../services/firebase';
import { useTenant } from '../../context/TenantContext';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import {
  RRPayment,
  RRStudent,
  StudentPortalAccount,
  StudentPortalPermissions,
  StudentPortalRequest,
  StudentPortalSettings,
  StudentUpiPayment,
} from '../../types';
import { formatMoneyInr, isValidUpiId } from '../../lib/upi';

type OwnerPortalTab = 'accounts' | 'upi_verification' | 'requests' | 'settings';
type UpiFilterStatus = 'all' | 'pending_verification' | 'verified' | 'rejected';

export function buildMobileLoginEmail(mobile: string, libraryCode: string): string {
  const digits = mobile.replace(/\D/g, '').slice(-10);
  const safeCode = (libraryCode || 'lib').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${digits}@students.${safeCode}.librarypro.app`;
}

const DEFAULT_PERMS: StudentPortalPermissions = {
  canViewAttendance: true,
  canViewFees: true,
  canViewReceipts: true,
  canDownloadIdCard: true,
  canRequestRenewal: true,
  canUpdateContact: true,
};

export const StudentPortalAdminView: React.FC = () => {
  const { currentLibraryId, currentLibrary } = useTenant();
  const { hasPermission, addToast, currentUser, language, settings } = useApp();
  const { students, payments, updateStudent } = useReadingRoom();
  const isHindi = language === 'hi';
  const isOwner = hasPermission('OWNER');
  const canReview = hasPermission('OWNER') || hasPermission('LIBRARIAN');

  const [activeTab, setActiveTab] = useState<OwnerPortalTab>('accounts');
  const [accounts, setAccounts] = useState<StudentPortalAccount[]>([]);
  const [requests, setRequests] = useState<StudentPortalRequest[]>([]);
  const [upiPayments, setUpiPayments] = useState<StudentUpiPayment[]>([]);
  const [upiFilter, setUpiFilter] = useState<UpiFilterStatus>('pending_verification');
  const [upiNotes, setUpiNotes] = useState<Record<string, string>>({});
  const [requestNotes, setRequestNotes] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [portalSettings, setPortalSettings] = useState<StudentPortalSettings>({
    id: currentLibraryId,
    libraryId: currentLibraryId,
    portalEnabled: true,
    allowContactEditRequests: true,
    allowRenewalRequests: true,
    allowIdCardDownload: true,
    allowReceiptPrint: true,
    announcementMessage: '',
    updatedAt: new Date().toISOString(),
  });
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  // Provision account modal
  const [provisioningStudent, setProvisioningStudent] = useState<RRStudent | null>(null);
  const [loginType, setLoginType] = useState<'email' | 'mobile'>('email');
  const [loginEmail, setLoginEmail] = useState('');
  const [tempPassword, setTempPassword] = useState('');

  useEffect(() => {
    if (!currentLibraryId) return;

    const unsubAccounts = onSnapshot(
      query(collection(firestore, 'student_portal_accounts'), where('libraryId', '==', currentLibraryId)),
      (snap) => {
        setAccounts(snap.docs.map((d) => ({ ...(d.data() as StudentPortalAccount), id: d.id })));
      },
      (err) => console.warn('student_portal_accounts warning:', err?.code || err?.message)
    );

    const unsubRequests = onSnapshot(
      query(collection(firestore, 'student_requests'), where('libraryId', '==', currentLibraryId)),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as StudentPortalRequest), id: d.id }));
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setRequests(list);
      },
      (err) => console.warn('student_requests warning:', err?.code || err?.message)
    );

    const unsubUpi = onSnapshot(
      query(collection(firestore, 'student_upi_payments'), where('libraryId', '==', currentLibraryId)),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as StudentUpiPayment), id: d.id }));
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setUpiPayments(list);
      },
      (err) => console.warn('student_upi_payments warning:', err?.code || err?.message)
    );

    const unsubSettings = onSnapshot(
      doc(firestore, 'student_portal_settings', currentLibraryId),
      (snap) => {
        if (snap.exists()) {
          setPortalSettings(snap.data() as StudentPortalSettings);
        }
      },
      () => {}
    );

    return () => {
      unsubAccounts();
      unsubRequests();
      unsubUpi();
      unsubSettings();
    };
  }, [currentLibraryId]);

  const accountsByStudentId = useMemo(() => {
    const map = new Map<string, StudentPortalAccount>();
    accounts.forEach((a) => map.set(a.studentDocId, a));
    return map;
  }, [accounts]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        (s.mobile || '').includes(q) ||
        (s.email || '').toLowerCase().includes(q)
      );
    });
  }, [students, search]);

  const pendingRequestsCount = requests.filter((r) => r.status === 'pending').length;
  const pendingUpiList = useMemo(
    () => upiPayments.filter((p) => p.status === 'pending_verification'),
    [upiPayments]
  );
  const pendingUpiCount = pendingUpiList.length;
  const pendingUpiTotal = useMemo(
    () => pendingUpiList.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    [pendingUpiList]
  );
  const filteredUpiPayments = useMemo(() => {
    if (upiFilter === 'all') return upiPayments;
    return upiPayments.filter((p) => p.status === upiFilter);
  }, [upiPayments, upiFilter]);
  const savedUpiId = (settings?.upiId || '').trim();
  const hasValidSavedUpi = isValidUpiId(savedUpiId);
  const libraryUpiEnabled = settings?.upiEnabled !== false;

  const openProvisionModal = (stu: RRStudent) => {
    setProvisioningStudent(stu);
    if (stu.email && stu.email.includes('@')) {
      setLoginType('email');
      setLoginEmail(stu.email);
    } else {
      setLoginType('mobile');
      setLoginEmail(buildMobileLoginEmail(stu.mobile, currentLibrary?.code || 'lib'));
    }
    setTempPassword('');
  };

  const handleProvisionAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provisioningStudent || !currentLibraryId || !isOwner) return;
    if (tempPassword.length < 6) {
      addToast({ type: 'error', title: 'Weak Password', message: 'Password must be at least 6 characters.' });
      return;
    }

    const finalEmail =
      loginType === 'mobile'
        ? buildMobileLoginEmail(provisioningStudent.mobile, currentLibrary?.code || 'lib')
        : loginEmail.trim().toLowerCase();

    if (!finalEmail || !finalEmail.includes('@')) {
      addToast({ type: 'error', title: 'Invalid Email', message: 'Please provide a valid login email.' });
      return;
    }

    const existingForStudent = accounts.find((a) => a.studentDocId === provisioningStudent.id);
    if (existingForStudent) {
      addToast({
        type: 'warning',
        title: 'Account Already Exists',
        message: `${provisioningStudent.name} already has a Student Portal login (${existingForStudent.email}). Manage or reactivate it from the list instead.`,
      });
      return;
    }

    const existingForEmail = accounts.find((a) => (a.email || '').trim().toLowerCase() === finalEmail);
    if (existingForEmail) {
      addToast({
        type: 'error',
        title: 'Duplicate Email',
        message: `Another student portal account (${existingForEmail.studentName}) is already using ${finalEmail}.`,
      });
      return;
    }

    setSaving(true);
    try {
      const authRes = await provisionFirebaseAuthUser(finalEmail, tempPassword, provisioningStudent.name);
      if (authRes.error || authRes.alreadyExists || !authRes.uid) {
        addToast({
          type: 'error',
          title: 'Account Creation Failed',
          message:
            authRes.error ||
            (authRes.alreadyExists
              ? 'A Firebase Auth account already exists for this email/mobile login.'
              : 'Could not create student auth account.'),
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const accountDoc: StudentPortalAccount = {
        id: authRes.uid,
        authUid: authRes.uid,
        libraryId: currentLibraryId,
        libraryCode: currentLibrary?.code || '',
        libraryName: currentLibrary?.name || '',
        studentDocId: provisioningStudent.id,
        studentCode: provisioningStudent.studentId,
        studentName: provisioningStudent.name,
        email: finalEmail,
        loginType,
        mobile: provisioningStudent.mobile,
        portalEnabled: true,
        status: 'active',
        permissions: { ...DEFAULT_PERMS },
        loginCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestore, 'student_portal_accounts', authRes.uid), sanitizeForFirestore(accountDoc));
      addToast({
        type: 'success',
        title: 'Student Login Activated',
        message: `Portal login created for ${provisioningStudent.name} (${loginType === 'mobile' ? `${provisioningStudent.mobile} + Code ${currentLibrary?.code}` : finalEmail}).`,
      });
      setProvisioningStudent(null);
      setTempPassword('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAccountStatus = async (acc: StudentPortalAccount) => {
    if (!isOwner) return;
    const nextStatus = acc.status === 'active' ? 'suspended' : 'active';
    await updateDoc(doc(firestore, 'student_portal_accounts', acc.id), {
      status: nextStatus,
      portalEnabled: nextStatus === 'active',
      updatedAt: new Date().toISOString(),
    });
    addToast({
      type: 'info',
      title: `Portal ${nextStatus === 'active' ? 'Activated' : 'Suspended'}`,
      message: `${acc.studentName}'s portal access is now ${nextStatus}.`,
    });
  };

  const handleTogglePermission = async (acc: StudentPortalAccount, key: keyof StudentPortalPermissions) => {
    if (!isOwner) return;
    const nextPerms = { ...acc.permissions, [key]: !acc.permissions[key] };
    await updateDoc(doc(firestore, 'student_portal_accounts', acc.id), {
      permissions: nextPerms,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSavePortalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentLibraryId || !isOwner) return;
    setSaving(true);
    try {
      const payload: StudentPortalSettings = {
        ...portalSettings,
        id: currentLibraryId,
        libraryId: currentLibraryId,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(firestore, 'student_portal_settings', currentLibraryId), sanitizeForFirestore(payload));
      addToast({ type: 'success', title: 'Portal Settings Saved', message: 'Library Student Portal settings updated.' });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message });
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyUpiPayment = async (sub: StudentUpiPayment, decision: 'verified' | 'rejected') => {
    if (!canReview || !currentLibraryId) return;
    if (sub.status !== 'pending_verification') {
      addToast({ type: 'info', title: 'Already Processed', message: 'This UPI submission has already been reviewed.' });
      return;
    }

    const note = (upiNotes[sub.id] || '').trim();
    const reviewer = currentUser.displayName || currentUser.email;
    const nowIso = new Date().toISOString();

    if (decision === 'rejected') {
      setProcessingId(sub.id);
      try {
        await updateDoc(doc(firestore, 'student_upi_payments', sub.id), {
          status: 'rejected',
          reviewNote: note || 'Could not confirm payment in bank/UPI statement.',
          verifiedBy: reviewer,
          verifiedAt: nowIso,
          updatedAt: nowIso,
        });
        setUpiNotes((prev) => {
          const next = { ...prev };
          delete next[sub.id];
          return next;
        });
        addToast({
          type: 'info',
          title: 'Payment Rejected',
          message: `${sub.studentName}'s UPI submission (${sub.paymentReference}) was rejected. Student fee balance was unchanged.`,
        });
      } catch (err: any) {
        addToast({ type: 'error', title: 'Action Failed', message: err?.message || 'Could not reject submission.' });
      } finally {
        setProcessingId(null);
      }
      return;
    }

    // Duplicate UTR / Reference safeguard before running atomic transaction
    const normalizedTxn = (sub.transactionId || '').trim().toUpperCase();
    if (normalizedTxn) {
      const dupVerifiedSub = upiPayments.find(
        (p) =>
          p.id !== sub.id &&
          p.status === 'verified' &&
          (p.transactionId || '').trim().toUpperCase() === normalizedTxn
      );
      if (dupVerifiedSub) {
        addToast({
          type: 'error',
          title: 'Duplicate Transaction ID',
          message: `UTR ${normalizedTxn} was already verified on ${dupVerifiedSub.paymentReference} (${dupVerifiedSub.studentName}).`,
        });
        return;
      }
      const dupLedgerPayment = payments.find(
        (p) => p.notes && p.notes.toUpperCase().includes(normalizedTxn)
      );
      if (dupLedgerPayment) {
        addToast({
          type: 'error',
          title: 'Duplicate Receipt Prevented',
          message: `UTR ${normalizedTxn} already exists on receipt ${dupLedgerPayment.receiptNumber}.`,
        });
        return;
      }
    }

    const dupRefPayment = payments.find(
      (p) => p.notes && p.notes.includes(sub.paymentReference)
    );
    if (dupRefPayment) {
      addToast({
        type: 'error',
        title: 'Duplicate Payment Reference',
        message: `Reference ${sub.paymentReference} is already linked to receipt ${dupRefPayment.receiptNumber}.`,
      });
      return;
    }

    setProcessingId(sub.id);
    try {
      const linkedPaymentId = `pay_upi_${sub.id}`;
      const cleanRefTail = sub.paymentReference.replace(/[^A-Z0-9]/g, '').slice(-8) || sub.id.slice(-8).toUpperCase();
      const receiptNumber = `RCP-UPI-${cleanRefTail}`;
      const paymentDate = nowIso.slice(0, 10);

      await runTransaction(firestore, async (tx) => {
        const upiRef = doc(firestore, 'student_upi_payments', sub.id);
        const payRef = doc(firestore, 'rr_payments', linkedPaymentId);
        const stuRef = doc(firestore, 'rr_students', sub.studentDocId);

        const [upiSnap, paySnap, stuSnap] = await Promise.all([
          tx.get(upiRef),
          tx.get(payRef),
          tx.get(stuRef),
        ]);

        if (!upiSnap.exists()) {
          throw new Error('UPI submission record not found.');
        }
        const latestSub = upiSnap.data() as StudentUpiPayment;
        if (latestSub.status !== 'pending_verification') {
          throw new Error('This UPI payment has already been reviewed.');
        }
        if (paySnap.exists()) {
          throw new Error('A verified payment receipt already exists for this submission.');
        }
        if (!stuSnap.exists()) {
          throw new Error('Linked student record could not be found.');
        }
        const latestStu = stuSnap.data() as RRStudent;
        if (latestStu.libraryId !== currentLibraryId) {
          throw new Error('Student record belongs to a different library.');
        }

        const verifiedAmount = Math.max(0, Number(latestSub.amount) || 0);
        if (verifiedAmount <= 0) {
          throw new Error('Invalid payment amount.');
        }

        const paymentNotes = [
          `UPI Ref: ${latestSub.paymentReference}`,
          latestSub.membershipPeriod ? `Period: ${latestSub.membershipPeriod}` : '',
          latestSub.transactionId ? `UTR: ${latestSub.transactionId}` : '',
          `To: ${latestSub.libraryUpiId}`,
          note ? `Note: ${note}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        const newPayment: RRPayment = {
          id: linkedPaymentId,
          libraryId: currentLibraryId,
          receiptNumber,
          studentId: latestSub.studentDocId,
          studentCode: latestSub.studentCode || latestStu.studentId,
          studentName: latestSub.studentName || latestStu.name,
          mobile: latestStu.mobile || '',
          planId: latestSub.planId || latestStu.planId,
          planName: latestSub.planName || latestStu.planName,
          seatNumber: latestStu.allottedSeatNumber,
          amount: verifiedAmount,
          discount: 0,
          netAmount: verifiedAmount,
          paymentMethod: 'UPI',
          paymentDate,
          periodStart: latestStu.joiningDate || paymentDate,
          periodEnd: latestStu.expiryDate || paymentDate,
          collectedBy: reviewer,
          notes: paymentNotes,
        };

        const nextPaid = Math.round(((Number(latestStu.paidAmount) || 0) + verifiedAmount) * 100) / 100;
        const nextDue = Math.max(0, Math.round(((Number(latestStu.dueAmount) || 0) - verifiedAmount) * 100) / 100);

        tx.set(payRef, sanitizeForFirestore(newPayment));
        tx.update(stuRef, {
          paidAmount: nextPaid,
          dueAmount: nextDue,
          status: latestStu.status === 'inactive' ? 'inactive' : 'active',
          updatedAt: nowIso,
        });
        tx.update(upiRef, {
          status: 'verified',
          receiptNumber,
          linkedPaymentId,
          reviewNote: note || 'Verified & approved',
          verifiedBy: reviewer,
          verifiedAt: nowIso,
          updatedAt: nowIso,
        });
      });

      setUpiNotes((prev) => {
        const next = { ...prev };
        delete next[sub.id];
        return next;
      });
      addToast({
        type: 'success',
        title: 'UPI Payment Verified',
        message: `Receipt ${receiptNumber} issued for ${sub.studentName} (₹${formatMoneyInr(sub.amount)}) and fee balance updated.`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Verification Failed',
        message: err?.message || 'Could not verify UPI payment.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReviewRequest = async (req: StudentPortalRequest, decision: 'approved' | 'rejected') => {
    if (!canReview) return;
    setSaving(true);
    setProcessingId(req.id);
    const customNote = (requestNotes[req.id] || '').trim();
    const defaultNote =
      req.requestType === 'complaint'
        ? decision === 'approved'
          ? 'Marked resolved by library desk'
          : 'Closed / declined by library desk'
        : decision === 'approved'
        ? 'Approved by library desk'
        : 'Declined by library desk';
    try {
      await updateDoc(doc(firestore, 'student_requests', req.id), {
        status: decision,
        reviewedBy: currentUser.displayName || currentUser.email,
        reviewedAt: new Date().toISOString(),
        reviewNote: customNote || defaultNote,
        updatedAt: new Date().toISOString(),
      });

      if (decision === 'approved' && req.requestType === 'contact_update' && req.requestedChanges) {
        const cleanUpdates: Partial<RRStudent> = {};
        if (req.requestedChanges.mobile) cleanUpdates.mobile = req.requestedChanges.mobile;
        if (req.requestedChanges.email !== undefined) cleanUpdates.email = req.requestedChanges.email;
        if (req.requestedChanges.address) cleanUpdates.address = req.requestedChanges.address;
        if (req.requestedChanges.emergencyContact !== undefined) {
          cleanUpdates.emergencyContact = req.requestedChanges.emergencyContact;
        }
        await updateStudent(req.studentDocId, cleanUpdates);
      }

      setRequestNotes((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });

      addToast({
        type: 'success',
        title:
          req.requestType === 'complaint'
            ? decision === 'approved'
              ? 'Feedback Marked Resolved'
              : 'Feedback Closed'
            : `Request ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
        message:
          decision === 'approved' && req.requestType === 'renewal'
            ? `Approved renewal request for ${req.studentName}. Collect payment in Reading Room to extend expiry.`
            : `${req.studentName}'s ${req.requestType.replace('_', ' ')} was ${decision}.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Review Failed', message: err?.message });
    } finally {
      setSaving(false);
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in min-w-0">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold mb-2">
            <GraduationCap className="w-3.5 h-3.5" />
            <span>{isHindi ? 'स्टूडेंट सेल्फ-सर्विस पोर्टल प्रबंधन' : 'Student Self-Service Portal Control'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900">
            {isHindi ? 'स्टूडेंट पोर्टल (Student Portal)' : 'Student Portal Management'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Activate student logins, verify direct UPI payments, and review renewal, leave, profile, or feedback requests.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center shrink-0">
          <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
            <p className="text-lg font-black text-emerald-700">{accounts.filter((a) => a.status === 'active').length}</p>
            <p className="text-[10px] font-bold text-emerald-700 uppercase">Active Logins</p>
          </div>
          <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200">
            <p className="text-lg font-black text-indigo-700">{pendingUpiCount}</p>
            <p className="text-[10px] font-bold text-indigo-700 uppercase">Pending UPI</p>
          </div>
          <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200">
            <p className="text-lg font-black text-amber-700">{pendingRequestsCount}</p>
            <p className="text-[10px] font-bold text-amber-700 uppercase">Requests</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
        {[
          { id: 'accounts' as OwnerPortalTab, label: 'Student Login Accounts', icon: ShieldCheck, badge: accounts.length },
          { id: 'upi_verification' as OwnerPortalTab, label: 'UPI Verification', icon: IndianRupee, badge: pendingUpiCount },
          { id: 'requests' as OwnerPortalTab, label: 'Approval Requests', icon: ClipboardList, badge: pendingRequestsCount },
          { id: 'settings' as OwnerPortalTab, label: 'Portal Settings', icon: Settings },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                active ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${active ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ACCOUNTS */}
      {activeTab === 'accounts' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student name, ID, mobile..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Library Code for mobile login: <strong className="font-mono text-indigo-700">{currentLibrary?.code || '—'}</strong>
            </p>
          </div>
          {filteredStudents.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No reading room students found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[780px]">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Portal Login</th>
                    <th className="py-3 px-4">Status & Last Login</th>
                    <th className="py-3 px-4">Permissions</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((stu) => {
                    const acc = accountsByStudentId.get(stu.id);
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900">{stu.name}</p>
                          <p className="text-[11px] font-mono text-slate-500">{stu.studentId} • {stu.mobile}</p>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                          {acc ? (acc.loginType === 'mobile' ? `Mobile + ${currentLibrary?.code}` : acc.email) : 'Not created'}
                        </td>
                        <td className="py-3 px-4">
                          {acc ? (
                            <div>
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  acc.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {acc.status}
                              </span>
                              <p className="text-[10px] text-slate-400 mt-0.5">
                                {acc.lastLoginAt
                                  ? `Last: ${new Date(acc.lastLoginAt).toLocaleDateString('en-IN')} (${acc.loginCount || 0}x)`
                                  : 'Never logged in'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {acc && isOwner ? (
                            <div className="flex flex-wrap gap-1.5">
                              {(
                                [
                                  ['canViewAttendance', 'Att'],
                                  ['canViewFees', 'Fees'],
                                  ['canViewReceipts', 'Rcpt'],
                                  ['canDownloadIdCard', 'ID'],
                                  ['canRequestRenewal', 'Renew'],
                                  ['canUpdateContact', 'Edit'],
                                ] as Array<[keyof StudentPortalPermissions, string]>
                              ).map(([k, lbl]) => (
                                <button
                                  key={k}
                                  type="button"
                                  onClick={() => void handleTogglePermission(acc, k)}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer border ${
                                    acc.permissions[k]
                                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                      : 'bg-slate-50 text-slate-400 border-slate-200'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {!isOwner ? (
                            <span className="text-[10px] text-slate-400">Owner only</span>
                          ) : !acc ? (
                            <button
                              type="button"
                              onClick={() => openProvisionModal(stu)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5" /> Create Login
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleToggleAccountStatus(acc)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                                acc.status === 'active'
                                  ? 'bg-rose-50 hover:bg-rose-100 text-rose-700'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {acc.status === 'active' ? (
                                <><PowerOff className="w-3.5 h-3.5" /> Suspend</>
                              ) : (
                                <><Power className="w-3.5 h-3.5" /> Activate</>
                              )}
                            </button>
                          )}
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

      {/* TAB 2: DIRECT UPI PAYMENT VERIFICATION */}
      {activeTab === 'upi_verification' && (
        <div className="space-y-4">
          {/* Configured UPI ID status banner */}
          <div
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
              hasValidSavedUpi && libraryUpiEnabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {hasValidSavedUpi && libraryUpiEnabled ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-bold">
                  {!hasValidSavedUpi
                    ? 'No Library UPI ID configured yet'
                    : !libraryUpiEnabled
                    ? `Student UPI payments paused (${savedUpiId})`
                    : `Library UPI ID active: ${savedUpiId}`}
                </p>
                <p className="text-[11px] opacity-90 mt-0.5">
                  {!hasValidSavedUpi
                    ? 'Save & verify your UPI ID under Settings → UPI Payment Settings to enable Student Portal "Pay Now" payments.'
                    : !libraryUpiEnabled
                    ? 'Re-enable Student UPI Payments under Settings → UPI Payment Settings when ready.'
                    : `Student "Pay Now" payments are sent directly to ${settings?.upiPayeeName || currentLibrary?.name || 'your library'} (${savedUpiId}) and stay Pending Verification until approved here.`}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-bold uppercase opacity-75">Awaiting Verification</p>
              <p className="text-base font-black">
                ₹{formatMoneyInr(pendingUpiTotal)}{' '}
                <span className="text-xs font-bold opacity-75">({pendingUpiCount})</span>
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-900">Student Direct UPI Payment Verification</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Verify the UTR/Transaction ID in your bank or UPI app before approving. Approval creates one official receipt and reduces the student&apos;s balance.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['pending_verification', `Pending (${pendingUpiCount})`],
                    ['verified', `Verified (${upiPayments.filter((p) => p.status === 'verified').length})`],
                    ['rejected', `Rejected (${upiPayments.filter((p) => p.status === 'rejected').length})`],
                    ['all', `All (${upiPayments.length})`],
                  ] as Array<[UpiFilterStatus, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setUpiFilter(id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                      upiFilter === id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredUpiPayments.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No {upiFilter === 'all' ? '' : upiFilter.replace('_', ' ')} UPI payment submissions found.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredUpiPayments.map((sub) => {
                  const isBusy = processingId === sub.id;
                  return (
                    <div
                      key={sub.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3 text-xs"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-black text-slate-900">
                              {sub.studentName}{' '}
                              <span className="font-mono text-slate-500 font-semibold">({sub.studentCode})</span>
                            </p>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                sub.status === 'verified'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : sub.status === 'rejected'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {sub.status.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-slate-600">
                            Plan: <strong>{sub.planName}</strong> • Amount:{' '}
                            <strong className="text-indigo-700 text-sm">₹{formatMoneyInr(sub.amount)}</strong> • App:{' '}
                            <span className="uppercase font-semibold">{sub.appChoice}</span>
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-slate-600">
                            <span>Ref: {sub.paymentReference}</span>
                            <span>
                              UTR/Txn:{' '}
                              <strong className={sub.transactionId ? 'text-slate-900' : 'text-amber-700'}>
                                {sub.transactionId || 'Not submitted yet'}
                              </strong>
                            </span>
                            <span>UPI: {sub.libraryUpiId}</span>
                          </div>
                          <p className="text-[10px] text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Submitted: {new Date(sub.createdAt).toLocaleString('en-IN')}
                            {sub.verifiedAt && (
                              <> • Reviewed: {new Date(sub.verifiedAt).toLocaleString('en-IN')} by {sub.verifiedBy || 'Desk'}</>
                            )}
                          </p>
                          {sub.receiptNumber && (
                            <p className="text-[11px] font-mono font-bold text-emerald-700">
                              Official Receipt Issued: {sub.receiptNumber}
                            </p>
                          )}
                          {sub.reviewNote && sub.status !== 'pending_verification' && (
                            <p className="text-[11px] text-slate-600 italic">Note: “{sub.reviewNote}”</p>
                          )}
                        </div>

                        {sub.status === 'pending_verification' && (
                          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch gap-2 shrink-0 lg:w-64">
                            {canReview ? (
                              <>
                                <input
                                  type="text"
                                  value={upiNotes[sub.id] || ''}
                                  onChange={(e) => setUpiNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                                  placeholder="Optional verification note..."
                                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px]"
                                />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleVerifyUpiPayment(sub, 'verified')}
                                    className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold cursor-pointer"
                                  >
                                    {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                    Verify &amp; Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleVerifyUpiPayment(sub, 'rejected')}
                                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold cursor-pointer"
                                  >
                                    <XCircle className="w-3.5 h-3.5" /> Reject
                                  </button>
                                </div>
                              </>
                            ) : (
                              <span className="text-[11px] text-slate-400 text-right">Owner / Librarian approval required</span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REQUESTS */}
      {activeTab === 'requests' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm font-black text-slate-900">Student Requests &amp; Feedback</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Review renewal requests, profile updates, leave requests, and complaints or suggestions submitted through the Student Portal.
            </p>
          </div>
          {requests.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No student requests yet.</p>
          ) : (
            <div className="space-y-3">
              {requests.map((r) => {
                const isBusy = processingId === r.id;
                const badgeClass =
                  r.requestType === 'leave_request'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : r.requestType === 'complaint'
                    ? r.feedbackCategory === 'suggestion'
                      ? 'bg-teal-50 text-teal-700 border-teal-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                    : r.requestType === 'renewal'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200';
                const typeLabel =
                  r.requestType === 'complaint'
                    ? r.feedbackCategory === 'suggestion'
                      ? 'Suggestion'
                      : 'Complaint'
                    : r.requestType === 'leave_request'
                    ? 'Leave Request'
                    : r.requestType === 'renewal'
                    ? 'Renewal Request'
                    : 'Contact Update';
                return (
                  <div
                    key={r.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-slate-900">
                          {r.studentName} <span className="font-mono text-slate-500">({r.studentCode})</span>
                        </p>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                          {r.requestType === 'leave_request' && <CalendarOff className="w-3 h-3" />}
                          {r.requestType === 'complaint' && <MessageSquarePlus className="w-3 h-3" />}
                          {typeLabel}
                        </span>
                      </div>
                      {r.requestedPlanName && (
                        <p className="text-slate-600">
                          Requested Plan: <strong>{r.requestedPlanName}</strong>
                        </p>
                      )}
                      {r.requestType === 'leave_request' && (r.leaveFrom || r.leaveTo) && (
                        <p className="text-slate-700 font-semibold">
                          Leave Dates: <span className="font-mono">{r.leaveFrom || '—'}</span> to{' '}
                          <span className="font-mono">{r.leaveTo || '—'}</span>
                        </p>
                      )}
                      {r.subject && (
                        <p className="font-bold text-slate-800">{r.subject}</p>
                      )}
                      {r.requestedChanges && (
                        <p className="text-slate-600">
                          Mobile: {r.requestedChanges.mobile || '—'} • Email: {r.requestedChanges.email || '—'} • Address:{' '}
                          {r.requestedChanges.address || '—'}
                          {r.requestedChanges.emergencyContact ? ` • Emergency: ${r.requestedChanges.emergencyContact}` : ''}
                        </p>
                      )}
                      {r.notes && <p className="text-slate-600 italic">“{r.notes}”</p>}
                      {r.reviewNote && r.status !== 'pending' && (
                        <p className="text-[11px] text-indigo-700 font-medium">Reply: “{r.reviewNote}”</p>
                      )}
                      <p className="text-[10px] text-slate-400">
                        {new Date(r.createdAt).toLocaleString('en-IN')}
                        {r.reviewedBy ? ` • Reviewed by ${r.reviewedBy}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-col gap-2 shrink-0 lg:w-64">
                      {r.status === 'pending' && canReview ? (
                        <>
                          <input
                            type="text"
                            value={requestNotes[r.id] || ''}
                            onChange={(e) => setRequestNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                            placeholder={r.requestType === 'complaint' ? 'Reply / resolution note...' : 'Optional reply note...'}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px]"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={saving || isBusy}
                              onClick={() => void handleReviewRequest(r, 'approved')}
                              className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold cursor-pointer"
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                              {r.requestType === 'complaint' ? 'Mark Resolved' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={saving || isBusy}
                              onClick={() => void handleReviewRequest(r, 'rejected')}
                              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> {r.requestType === 'complaint' ? 'Close' : 'Reject'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <span
                          className={`self-start lg:self-end px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                            r.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : r.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {r.requestType === 'complaint' && r.status === 'approved' ? 'Resolved' : r.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SETTINGS */}
      {activeTab === 'settings' && (
        <form onSubmit={handleSavePortalSettings} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 max-w-2xl">
          <h2 className="text-sm font-black text-slate-900">Global Library Student Portal Controls</h2>
          <div className="space-y-2.5">
            {[
              { key: 'portalEnabled' as const, label: 'Enable Student Self-Service Portal for this library' },
              { key: 'allowRenewalRequests' as const, label: 'Allow students to submit membership renewal requests' },
              { key: 'allowContactEditRequests' as const, label: 'Allow students to request contact detail updates' },
              { key: 'allowIdCardDownload' as const, label: 'Allow digital ID Card download & print' },
              { key: 'allowReceiptPrint' as const, label: 'Allow viewing & printing payment receipts' },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <span className="text-xs font-semibold text-slate-700">{item.label}</span>
                <input
                  type="checkbox"
                  disabled={!isOwner}
                  checked={portalSettings[item.key]}
                  onChange={(e) => setPortalSettings({ ...portalSettings, [item.key]: e.target.checked })}
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>
            ))}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Student Portal Notice / Announcement</label>
            <textarea
              rows={3}
              disabled={!isOwner}
              value={portalSettings.announcementMessage || ''}
              onChange={(e) => setPortalSettings({ ...portalSettings, announcementMessage: e.target.value })}
              placeholder="Displayed at the top of every student's dashboard..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
          {isOwner && (
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Portal Settings'}
            </button>
          )}
        </form>
      )}

      {/* Provision Student Account Modal */}
      {provisioningStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleProvisionAccount} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-600" />
                Create Student Portal Login
              </h3>
              <button type="button" onClick={() => setProvisioningStudent(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <p className="font-bold text-slate-900">{provisioningStudent.name}</p>
              <p className="text-slate-500 font-mono">{provisioningStudent.studentId} • {provisioningStudent.mobile}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setLoginType('email');
                  setLoginEmail(provisioningStudent.email || '');
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  loginType === 'email' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Email Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginType('mobile');
                  setLoginEmail(buildMobileLoginEmail(provisioningStudent.mobile, currentLibrary?.code || 'lib'));
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  loginType === 'mobile' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Mobile + Code Login
              </button>
            </div>
            {loginType === 'email' ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Student Email Address</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-800">
                Student signs in using <strong>Mobile: {provisioningStudent.mobile}</strong> and <strong>Library Code: {currentLibrary?.code}</strong>. (Note: Password reset email works only with real email logins.)
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Temporary Password (min 6 chars)</label>
              <input
                type="password"
                required
                minLength={6}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="Create secure password"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setProvisioningStudent(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Activate Account
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
