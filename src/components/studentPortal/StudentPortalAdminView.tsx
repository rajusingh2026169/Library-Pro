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
  provisionFirebaseAuthUser,
  sanitizeForFirestore,
} from '../../services/firebase';
import { useTenant } from '../../context/TenantContext';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import {
  RRStudent,
  StudentPortalAccount,
  StudentPortalPermissions,
  StudentPortalRequest,
  StudentPortalSettings,
} from '../../types';

type OwnerPortalTab = 'accounts' | 'requests' | 'settings';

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
  const { hasPermission, addToast, currentUser, language } = useApp();
  const { students, updateStudent } = useReadingRoom();
  const isHindi = language === 'hi';
  const isOwner = hasPermission('OWNER');

  const [activeTab, setActiveTab] = useState<OwnerPortalTab>('accounts');
  const [accounts, setAccounts] = useState<StudentPortalAccount[]>([]);
  const [requests, setRequests] = useState<StudentPortalRequest[]>([]);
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

  const handleReviewRequest = async (req: StudentPortalRequest, decision: 'approved' | 'rejected') => {
    if (!isOwner) return;
    setSaving(true);
    try {
      await updateDoc(doc(firestore, 'student_requests', req.id), {
        status: decision,
        reviewedBy: currentUser.displayName || currentUser.email,
        reviewedAt: new Date().toISOString(),
        reviewNote: decision === 'approved' ? 'Approved by Library Owner' : 'Declined by Library Owner',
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

      addToast({
        type: 'success',
        title: `Request ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
        message:
          decision === 'approved' && req.requestType === 'renewal'
            ? `Approved renewal request for ${req.studentName}. Collect payment in Reading Room to extend expiry.`
            : `${req.studentName}'s ${req.requestType.replace('_', ' ')} request was ${decision}.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Review Failed', message: err?.message });
    } finally {
      setSaving(false);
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
            Activate student logins, control portal permissions, monitor login activity, and review renewal or profile change requests.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-center shrink-0">
          <div className="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
            <p className="text-lg font-black text-emerald-700">{accounts.filter((a) => a.status === 'active').length}</p>
            <p className="text-[10px] font-bold text-emerald-700 uppercase">Active Logins</p>
          </div>
          <div className="px-4 py-2 rounded-xl bg-amber-50 border border-amber-200">
            <p className="text-lg font-black text-amber-700">{pendingRequestsCount}</p>
            <p className="text-[10px] font-bold text-amber-700 uppercase">Pending Requests</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
        {[
          { id: 'accounts' as OwnerPortalTab, label: 'Student Login Accounts', icon: ShieldCheck, badge: accounts.length },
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

      {/* TAB 2: REQUESTS */}
      {activeTab === 'requests' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-black text-slate-900">Student Renewal & Profile Update Requests</h2>
          {requests.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No student requests yet.</p>
          ) : (
            <div className="space-y-3">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="font-bold text-slate-900">
                      {r.studentName} ({r.studentCode}) —{' '}
                      <span className="capitalize text-indigo-700">{r.requestType.replace('_', ' ')}</span>
                    </p>
                    {r.requestedPlanName && <p className="text-slate-600">Requested Plan: <strong>{r.requestedPlanName}</strong></p>}
                    {r.requestedChanges && (
                      <p className="text-slate-600">
                        Mobile: {r.requestedChanges.mobile || '—'} • Email: {r.requestedChanges.email || '—'} • Address: {r.requestedChanges.address || '—'}
                      </p>
                    )}
                    {r.notes && <p className="text-slate-500 italic">“{r.notes}”</p>}
                    <p className="text-[10px] text-slate-400">{new Date(r.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {r.status === 'pending' && isOwner ? (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleReviewRequest(r, 'approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleReviewRequest(r, 'rejected')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    ) : (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                          r.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : r.status === 'rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {r.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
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
