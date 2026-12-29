import React, { useState, useMemo } from 'react';
import {
  LayoutDashboard,
  Building2,
  ShieldCheck,
  Plus,
  Search,
  ExternalLink,
  PowerOff,
  Power,
  Edit,
  Trash2,
  Users,
  IndianRupee,
  MapPin,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Crown,
  LogOut,
  Clock,
  CreditCard,
  Layers,
  Receipt,
  BarChart3,
  History,
  Settings,
  Menu,
  X,
  Download,
  Eye,
  RefreshCw,
  Tag,
  Activity,
  Smartphone,
} from 'lucide-react';
import { useTenant, RegisterLibraryPayload } from '../../context/TenantContext';
import { useAuth } from '../../context/AuthContext';
import { LibraryTenant, LibraryStatus, LibraryPlan } from '../../types';
import { LibraryDetailsView } from './LibraryDetailsView';
import {
  SubscriptionsView,
  PlansView,
  PaymentsView,
  ReportsView,
  ActivityLogsView,
  PlatformSettingsView,
} from './SubscriptionManagementViews';
import { SubscriptionOffersView } from './SubscriptionOffersView';
import { FeatureMonitoringView } from './FeatureMonitoringView';
import { SuperAdminUpiSettingsView } from './SuperAdminUpiSettingsView';
import { LibraryProLogo } from '../common/LibraryProLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';

type SuperAdminTab =
  | 'overview'
  | 'libraries'
  | 'subscriptions'
  | 'plans'
  | 'offers'
  | 'payments'
  | 'upi_settings'
  | 'features'
  | 'reports'
  | 'activity'
  | 'settings';

export const SuperAdminHQView: React.FC = () => {
  const {
    libraries,
    subscriptionPlans,
    subscriptionOffers,
    subscriptions,
    subscriptionPayments,
    subscriptionUpiPayments,
    platformLogs,
    platformConfig,
    superAdminStats,
    switchLibrary,
    registerLibrary,
    updateLibraryStatus,
    updateLibraryDetails,
    exportLibraryBundle,
    deleteLibrary,
    assignOrChangeSubscription,
    renewSubscription,
  } = useTenant();

  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<SuperAdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LibraryStatus>('all');
  const [planFilter, setPlanFilter] = useState<'all' | LibraryPlan>('all');

  // Modals
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [editingLibrary, setEditingLibrary] = useState<LibraryTenant | null>(null);
  const [suspendingLibrary, setSuspendingLibrary] = useState<LibraryTenant | null>(null);
  const [deletingLibrary, setDeletingLibrary] = useState<LibraryTenant | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [backupDownloadedForDelete, setBackupDownloadedForDelete] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [assignModalLib, setAssignModalLib] = useState<LibraryTenant | null>(null);
  const [assignPlanId, setAssignPlanId] = useState('');
  const [assignStartDate, setAssignStartDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [paymentTargetLibId, setPaymentTargetLibId] = useState<string | undefined>(undefined);
  const [openPaymentCreate, setOpenPaymentCreate] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [toastNotice, setToastNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const activePlans = subscriptionPlans.filter((p) => p.status === 'active');

  // New Library Form State
  const [newLibForm, setNewLibForm] = useState<RegisterLibraryPayload>({
    name: '',
    code: '',
    ownerName: '',
    ownerEmail: '',
    phone: '',
    password: '',
    plan: 'pro',
    subscriptionPlanId: '',
    status: 'active',
    address: '',
    city: '',
    state: '',
  });

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToastNotice({ type, message });
    setTimeout(() => setToastNotice(null), 4000);
  };

  const selectedLibrary = useMemo(
    () => libraries.find((l) => l.id === selectedLibraryId) || null,
    [libraries, selectedLibraryId]
  );

  // Filtered libraries
  const filteredLibraries = libraries.filter((lib) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      lib.name.toLowerCase().includes(q) ||
      lib.code.toLowerCase().includes(q) ||
      lib.ownerName.toLowerCase().includes(q) ||
      lib.ownerEmail.toLowerCase().includes(q) ||
      (lib.city && lib.city.toLowerCase().includes(q));

    const matchesStatus = statusFilter === 'all' || lib.status === statusFilter;
    const matchesPlan = planFilter === 'all' || lib.plan === planFilter;

    return matchesSearch && matchesStatus && matchesPlan;
  });

  // Expiry alerts for Overview
  const expiryAlerts = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + (platformConfig.expiryReminderDaysBefore || 7));
    const cutoffStr = cutoff.toISOString().split('T')[0];

    return libraries
      .map((lib) => {
        const sub = subscriptions.find((s) => s.libraryId === lib.id);
        const expiry = sub?.expiryDate || lib.subscriptionExpiryDate || '';
        const subStatus = sub?.status || lib.subscriptionStatus || 'active';
        const isExpired = subStatus === 'expired' || (expiry ? expiry < todayStr : false);
        const isExpiringSoon = !isExpired && Boolean(expiry && expiry <= cutoffStr);
        return { lib, sub, expiry, subStatus, isExpired, isExpiringSoon };
      })
      .filter((x) => x.subStatus !== 'cancelled' && (x.isExpired || x.isExpiringSoon));
  }, [libraries, subscriptions, platformConfig.expiryReminderDaysBefore]);

  const recentRegistrations = useMemo(() => libraries.slice(0, 6), [libraries]);

  const handleCreateLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !newLibForm.name.trim() ||
      !newLibForm.code.trim() ||
      !newLibForm.ownerEmail.trim() ||
      !newLibForm.address?.trim()
    ) {
      showToast('Please fill in all required library fields including address.', 'error');
      return;
    }

    const chosenPlan =
      subscriptionPlans.find((p) => p.id === newLibForm.subscriptionPlanId) ||
      activePlans[0] ||
      subscriptionPlans[0];

    setActionLoading(true);
    try {
      const res = await registerLibrary({
        ...newLibForm,
        plan: chosenPlan?.tierKey || newLibForm.plan,
        subscriptionPlanId: chosenPlan?.id,
      });
      if (res.success) {
        showToast(`Library "${newLibForm.name}" registered (ID: ${res.libraryId})`);
        setIsRegisterModalOpen(false);
        setNewLibForm({
          name: '',
          code: '',
          ownerName: '',
          ownerEmail: '',
          phone: '',
          password: '',
          plan: 'pro',
          subscriptionPlanId: '',
          status: 'active',
          address: '',
          city: '',
          state: '',
        });
      } else {
        showToast(res.error || 'Failed to register library', 'error');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleActivateLibrary = async (lib: LibraryTenant) => {
    setActionLoading(true);
    try {
      await updateLibraryStatus(lib.id, 'active');
      showToast(`Library "${lib.name}" is now Active.`);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmSuspension = async () => {
    if (!suspendingLibrary) return;
    setActionLoading(true);
    try {
      await updateLibraryStatus(suspendingLibrary.id, 'suspended', suspendReason);
      showToast(`Library "${suspendingLibrary.name}" has been suspended.`);
      setSuspendingLibrary(null);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDownloadLibraryBackup = async (lib: LibraryTenant) => {
    setActionLoading(true);
    try {
      const jsonStr = await exportLibraryBundle(lib.id);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${lib.code}_backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupDownloadedForDelete(true);
      showToast(`Exported JSON backup for "${lib.name}".`);
    } catch (err: any) {
      showToast(err.message || 'Export failed', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmDeleteLibrary = async () => {
    if (!deletingLibrary) return;
    if (deleteConfirmText.trim().toUpperCase() !== deletingLibrary.code.toUpperCase()) {
      showToast(`Please type "${deletingLibrary.code}" to confirm permanent deletion.`, 'error');
      return;
    }
    setActionLoading(true);
    try {
      await deleteLibrary(deletingLibrary.id);
      showToast(`Library "${deletingLibrary.name}" permanently deleted.`);
      if (selectedLibraryId === deletingLibrary.id) {
        setSelectedLibraryId(null);
      }
      setDeletingLibrary(null);
      setDeleteConfirmText('');
      setBackupDownloadedForDelete(false);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLibrary) return;
    setActionLoading(true);
    try {
      await updateLibraryDetails(editingLibrary.id, {
        name: editingLibrary.name,
        code: editingLibrary.code,
        ownerName: editingLibrary.ownerName,
        phone: editingLibrary.phone,
        address: editingLibrary.address,
        city: editingLibrary.city,
        plan: editingLibrary.plan,
        maxSeats: editingLibrary.maxSeats,
        maxBooks: editingLibrary.maxBooks,
        maxStaff: editingLibrary.maxStaff,
        maxStudents: editingLibrary.maxStudents,
      });
      showToast(`Updated library "${editingLibrary.name}".`);
      setEditingLibrary(null);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAssignPlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalLib || !assignPlanId) return;
    setActionLoading(true);
    try {
      const res = await assignOrChangeSubscription({
        libraryId: assignModalLib.id,
        planId: assignPlanId,
        startDate: assignStartDate,
        status: 'active',
        mode: 'assign',
      });
      if (res.success) {
        showToast(`Assigned subscription plan to "${assignModalLib.name}".`);
        setAssignModalLib(null);
      } else {
        showToast(res.error || 'Failed to assign plan', 'error');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const pendingUpiPaymentsCount = subscriptionUpiPayments.filter(
    (p) => p.status === 'pending_verification'
  ).length;

  const navItems: { id: SuperAdminTab; label: string; icon: any; badge?: string | number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'libraries', label: 'Libraries', icon: Building2, badge: libraries.length },
    { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard, badge: subscriptions.length },
    { id: 'plans', label: 'Plans', icon: Layers, badge: subscriptionPlans.length },
    { id: 'offers', label: 'Offers & Coupons', icon: Tag, badge: subscriptionOffers.length },
    {
      id: 'payments',
      label: 'Payments',
      icon: Receipt,
      badge:
        pendingUpiPaymentsCount > 0
          ? `${pendingUpiPaymentsCount}!`
          : subscriptionPayments.length,
    },
    { id: 'upi_settings', label: 'UPI Settings', icon: Smartphone },
    { id: 'features', label: 'Feature Usage', icon: Activity },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'activity', label: 'Activity Logs', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderStatusPill = (status: LibraryStatus) => {
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          Active
        </span>
      );
    }
    if (status === 'pending') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] font-bold">
          <Clock className="w-3 h-3" />
          Pending
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 text-[11px] font-bold">
        <PowerOff className="w-3 h-3" />
        Suspended
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex font-sans selection:bg-indigo-500 selection:text-white">
      {/* Toast Notice */}
      {toastNotice && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-2xl shadow-2xl border text-xs font-semibold ${
            toastNotice.type === 'success'
              ? 'bg-emerald-950/95 border-emerald-700 text-emerald-200'
              : 'bg-rose-950/95 border-rose-700 text-rose-200'
          }`}
        >
          {toastNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{toastNotice.message}</span>
        </div>
      )}

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Super Admin Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 lg:z-40 w-[min(17.5rem,85vw)] lg:w-64 bg-slate-900 border-r border-slate-800 flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <LibraryProLogo size="md" />
            <div>
              <span className="text-sm font-black text-white block leading-tight">
                LibraryPro HQ
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Super Admin SaaS
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id && !selectedLibrary;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedLibraryId(null);
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${
                      isActive ? 'bg-indigo-700 text-white' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="lg:hidden">
            <PWAInstallButton
              variant="menu-item"
              label="Install App"
              sublabel="Add LibraryPro to home screen"
              onAfterClick={() => setMobileMenuOpen(false)}
            />
          </div>
          <div className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px]">
            <p className="text-slate-500">Signed in as</p>
            <p className="font-mono text-slate-200 truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-rose-400 hover:text-white hover:bg-rose-950/50 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden w-10 h-10 flex items-center justify-center rounded-xl bg-slate-800 text-slate-200 hover:text-white shrink-0 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="lg:hidden shrink-0">
              <LibraryProLogo size="sm" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black text-white capitalize truncate">
                {selectedLibrary ? `Library Details — ${selectedLibrary.name}` : activeTab.replace('_', ' ')}
              </h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Multi-Tenant SaaS Control Plane • Real-Time Cloud Firestore
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header-compact" className="lg:hidden" />
            <button
              type="button"
              onClick={() => setIsRegisterModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md shadow-indigo-600/25 transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Add Library</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 pb-24 sm:p-8 sm:pb-24 lg:pb-8 max-w-7xl w-full mx-auto space-y-6 min-w-0">
          {/* Library Details Drill-Down Page */}
          {selectedLibrary ? (
            <LibraryDetailsView
              library={selectedLibrary}
              subscription={
                subscriptions.find(
                  (s) =>
                    s.id === selectedLibrary.subscriptionId ||
                    s.libraryId === selectedLibrary.id
                ) || null
              }
              payments={subscriptionPayments}
              logs={platformLogs}
              onBack={() => setSelectedLibraryId(null)}
              onEdit={(lib) => setEditingLibrary(lib)}
              onActivate={(lib) => void handleActivateLibrary(lib)}
              onSuspend={(lib) => {
                setSuspendingLibrary(lib);
                setSuspendReason('Administrative suspension or overdue subscription.');
              }}
              onDelete={(lib) => {
                setDeletingLibrary(lib);
                setDeleteConfirmText('');
                setBackupDownloadedForDelete(false);
              }}
              onOpenAssignPlan={(lib) => {
                setAssignModalLib(lib);
                setAssignPlanId(lib.planId || activePlans[0]?.id || '');
              }}
              onOpenRecordPayment={(lib) => {
                setSelectedLibraryId(null);
                setPaymentTargetLibId(lib.id);
                setOpenPaymentCreate(true);
                setActiveTab('payments');
              }}
              onRenewSubscription={async (subId) => {
                const res = await renewSubscription(subId);
                if (res.success) showToast('Subscription renewed successfully.');
                else showToast(res.error || 'Renew failed', 'error');
              }}
              onExportBackup={handleDownloadLibraryBackup}
            />
          ) : activeTab === 'overview' ? (
            /* ================= OVERVIEW TAB ================= */
            <div className="space-y-6 animate-fade-in">
              {/* Requested SaaS Overview KPIs */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    Total Registered Libraries
                  </span>
                  <p className="text-2xl font-black text-white mt-1.5">
                    {superAdminStats.totalLibraries}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-cyan-400">
                    Free Trial Libraries
                  </span>
                  <p className="text-2xl font-black text-cyan-400 mt-1.5">
                    {superAdminStats.freeTrialLibraries}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-emerald-400">
                    Active Subscriptions
                  </span>
                  <p className="text-2xl font-black text-emerald-400 mt-1.5">
                    {superAdminStats.activeSubscriptions}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-rose-400">
                    Expired Subscriptions
                  </span>
                  <p className="text-2xl font-black text-rose-400 mt-1.5">
                    {superAdminStats.expiredSubscriptions}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-emerald-300">
                    Total Subscription Revenue
                  </span>
                  <p className="text-2xl font-black text-white mt-1.5">
                    ₹{superAdminStats.totalSubscriptionRevenue.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-amber-400">
                    Discount Given
                  </span>
                  <p className="text-2xl font-black text-amber-300 mt-1.5">
                    ₹{superAdminStats.totalDiscountGiven.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-indigo-400">
                    GST Collected
                  </span>
                  <p className="text-2xl font-black text-indigo-300 mt-1.5">
                    ₹{superAdminStats.totalGstCollected.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-orange-400">
                    Upcoming Renewals
                  </span>
                  <p className="text-2xl font-black text-orange-400 mt-1.5">
                    {superAdminStats.upcomingRenewalsCount}
                  </p>
                </div>
              </div>

              {/* Recent Registrations & Expiry Alerts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Recent Registrations */}
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-white">Recent Library Registrations</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('libraries')}
                      className="text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
                    >
                      View All →
                    </button>
                  </div>

                  {recentRegistrations.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      No libraries registered yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {recentRegistrations.map((lib) => (
                        <div
                          key={lib.id}
                          onClick={() => setSelectedLibraryId(lib.id)}
                          className="p-3 rounded-2xl bg-slate-950 hover:bg-slate-850 border border-slate-800/80 flex items-center justify-between gap-3 cursor-pointer transition"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{lib.name}</p>
                            <p className="text-[11px] text-slate-400 font-mono">
                              {lib.code} • {lib.ownerName}
                            </p>
                          </div>
                          <div className="text-right shrink-0 space-y-1">
                            {renderStatusPill(lib.status)}
                            <p className="text-[10px] text-slate-500 font-mono">
                              {new Date(lib.createdAt).toLocaleDateString('en-IN')}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Subscription Expiry Alerts */}
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                      <span>Subscription Expiry Alerts ({expiryAlerts.length})</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('subscriptions')}
                      className="text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
                    >
                      Manage Plans →
                    </button>
                  </div>

                  {expiryAlerts.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      All active subscriptions are healthy with no upcoming expirations.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {expiryAlerts.slice(0, 6).map(({ lib, sub, expiry, isExpired }) => (
                        <div
                          key={lib.id}
                          className="p-3 rounded-2xl bg-slate-950 border border-slate-800/80 flex items-center justify-between gap-3 text-xs"
                        >
                          <div
                            onClick={() => setSelectedLibraryId(lib.id)}
                            className="min-w-0 cursor-pointer"
                          >
                            <p className="font-bold text-white hover:text-indigo-300 truncate">
                              {lib.name}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {sub?.planName || lib.planName || lib.plan} •{' '}
                              <span
                                className={
                                  isExpired ? 'text-rose-400 font-bold' : 'text-amber-300 font-bold'
                                }
                              >
                                {isExpired ? `Expired ${expiry}` : `Expires ${expiry}`}
                              </span>
                            </p>
                          </div>
                          {sub && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await renewSubscription(sub.id);
                                if (res.success) showToast(`Renewed subscription for ${lib.name}.`);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white font-bold text-[11px] transition shrink-0 cursor-pointer"
                            >
                              Renew
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Platform Usage Footer Summary */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-400">
                      Students Across Tenants
                    </p>
                    <p className="text-xl font-black text-white mt-1">
                      {superAdminStats.totalStudentsAcrossTenants}
                    </p>
                  </div>
                  <Users className="w-6 h-6 text-emerald-400" />
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-400">
                      Total Books Cataloged
                    </p>
                    <p className="text-xl font-black text-white mt-1">
                      {superAdminStats.totalBooksAcrossTenants}
                    </p>
                  </div>
                  <Building2 className="w-6 h-6 text-indigo-400" />
                </div>
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-400">
                      Total SaaS Revenue (All-Time)
                    </p>
                    <p className="text-xl font-black text-emerald-400 mt-1">
                      ₹{superAdminStats.totalSubscriptionRevenue.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <IndianRupee className="w-6 h-6 text-emerald-400" />
                </div>
              </div>
            </div>
          ) : activeTab === 'libraries' ? (
            /* ================= LIBRARIES DIRECTORY TAB ================= */
            <div className="space-y-5 animate-fade-in">
              <section className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-800">
                  <div>
                    <h2 className="text-lg font-black text-white flex items-center gap-2">
                      <span>Registered Libraries Directory</span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">
                        {filteredLibraries.length} / {libraries.length}
                      </span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Click any library row to open its complete Library Details Page, metrics, and billing controls.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                    <div className="relative flex-1 sm:flex-none min-w-[180px]">
                      <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search name, code, owner, city..."
                        className="pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder-slate-500 w-full sm:w-56"
                      />
                    </div>

                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as any)}
                      className="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-300"
                    >
                      <option value="all">All Statuses</option>
                      <option value="active">Active</option>
                      <option value="pending">Pending</option>
                      <option value="suspended">Suspended</option>
                    </select>

                    <select
                      value={planFilter}
                      onChange={(e) => setPlanFilter(e.target.value as any)}
                      className="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-300"
                    >
                      <option value="all">All Tiers</option>
                      <option value="starter">Starter</option>
                      <option value="pro">Pro</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </div>
                </div>

                {filteredLibraries.length === 0 ? (
                  <div className="py-12 text-center text-slate-500 text-xs">
                    No registered libraries match your current filters.
                  </div>
                ) : (
                  <div className="overflow-x-auto mt-2">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                          <th className="py-3 px-3">Library / Institution</th>
                          <th className="py-3 px-3">Owner / Contact</th>
                          <th className="py-3 px-3">Subscription Plan</th>
                          <th className="py-3 px-3">Account Status</th>
                          <th className="py-3 px-3">Registered</th>
                          <th className="py-3 px-3 text-right">Controls</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/40">
                        {filteredLibraries.map((lib) => {
                          const sub = subscriptions.find(
                            (s) => s.id === lib.subscriptionId || s.libraryId === lib.id
                          );
                          return (
                            <tr
                              key={lib.id}
                              onClick={() => setSelectedLibraryId(lib.id)}
                              className="hover:bg-slate-850/60 transition cursor-pointer group"
                            >
                              <td className="py-3.5 px-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center font-bold shrink-0">
                                    {lib.code.substring(0, 2)}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-bold text-white group-hover:text-indigo-300 truncate max-w-xs">
                                      {lib.name}
                                    </p>
                                    <p className="text-[11px] text-slate-400 font-mono">
                                      {lib.code} • {lib.id}
                                    </p>
                                    {(lib.address || lib.city) && (
                                      <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5 truncate max-w-xs">
                                        <MapPin className="w-3 h-3 shrink-0" />
                                        {[lib.address, lib.city].filter(Boolean).join(', ')}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-3">
                                <p className="font-semibold text-slate-200">{lib.ownerName}</p>
                                <p className="text-[11px] text-slate-400 font-mono">
                                  {lib.ownerEmail}
                                </p>
                                {lib.phone && (
                                  <p className="text-[10px] text-slate-500">{lib.phone}</p>
                                )}
                              </td>
                              <td className="py-3.5 px-3">
                                <p className="font-bold text-indigo-300">
                                  {sub?.planName || lib.planName || `${lib.plan.toUpperCase()} Plan`}
                                </p>
                                <p className="text-[10px] text-slate-400 font-mono">
                                  Exp: {sub?.expiryDate || lib.subscriptionExpiryDate || '—'} (
                                  {sub?.status || lib.subscriptionStatus || 'active'})
                                </p>
                              </td>
                              <td className="py-3.5 px-3">{renderStatusPill(lib.status)}</td>
                              <td className="py-3.5 px-3 text-slate-400 text-[11px] font-mono">
                                {new Date(lib.createdAt).toLocaleDateString('en-IN')}
                              </td>
                              <td
                                className="py-3.5 px-3 text-right"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedLibraryId(lib.id)}
                                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                                    title="Library Details"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>Details</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => switchLibrary(lib.id)}
                                    className="px-2.5 py-1.5 rounded-xl bg-indigo-600/30 hover:bg-indigo-600 text-indigo-300 hover:text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                                    title="Inspect Workspace"
                                  >
                                    <span>Open</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingLibrary(lib)}
                                    className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                                    title="Edit"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>
                                  {lib.status === 'active' ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSuspendingLibrary(lib);
                                        setSuspendReason('Administrative suspension or overdue fee.');
                                      }}
                                      className="p-1.5 rounded-xl bg-rose-950/40 hover:bg-rose-900 text-rose-400 cursor-pointer"
                                      title="Suspend"
                                    >
                                      <PowerOff className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => void handleActivateLibrary(lib)}
                                      className="p-1.5 rounded-xl bg-emerald-950/40 hover:bg-emerald-900 text-emerald-400 cursor-pointer"
                                      title="Activate / Reactivate"
                                    >
                                      <Power className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeletingLibrary(lib);
                                      setDeleteConfirmText('');
                                      setBackupDownloadedForDelete(false);
                                    }}
                                    className="p-1.5 rounded-xl bg-slate-800 hover:bg-rose-900 text-slate-400 hover:text-rose-200 cursor-pointer"
                                    title="Delete"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="p-4 rounded-3xl bg-slate-900/60 border border-slate-800 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-400 leading-relaxed">
                  <p className="font-bold text-white mb-0.5">Strict Library-Wise Data Isolation</p>
                  <p>
                    All operational collections are partitioned by <code className="text-indigo-300 font-mono">libraryId</code> and protected by Firestore Security Rules.
                  </p>
                </div>
              </section>
            </div>
          ) : activeTab === 'subscriptions' ? (
            <SubscriptionsView
              showToast={showToast}
              onOpenAssignForLibrary={(lib) => {
                if (!lib) return;
                setAssignModalLib(lib);
                setAssignPlanId(lib.planId || activePlans[0]?.id || '');
              }}
            />
          ) : activeTab === 'plans' ? (
            <PlansView showToast={showToast} />
          ) : activeTab === 'offers' ? (
            <SubscriptionOffersView showToast={showToast} />
          ) : activeTab === 'payments' ? (
            <PaymentsView
              showToast={showToast}
              preselectedLibraryId={paymentTargetLibId}
              openCreateInitially={openPaymentCreate}
              onClearInitial={() => {
                setOpenPaymentCreate(false);
                setPaymentTargetLibId(undefined);
              }}
            />
          ) : activeTab === 'upi_settings' ? (
            <SuperAdminUpiSettingsView showToast={showToast} />
          ) : activeTab === 'features' ? (
            <FeatureMonitoringView />
          ) : activeTab === 'reports' ? (
            <ReportsView />
          ) : activeTab === 'activity' ? (
            <ActivityLogsView />
          ) : (
            <PlatformSettingsView showToast={showToast} />
          )}
        </main>
      </div>

      {/* Super Admin Mobile Bottom Navigation Dock (hidden on desktop) */}
      <nav
        aria-label="Super admin mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 mobile-safe-bottom"
      >
        <div className="grid grid-cols-5 items-center px-1 pt-1 pb-0.5">
          {[
            { id: 'overview', label: 'Home', icon: LayoutDashboard, active: activeTab === 'overview' && !selectedLibrary && !mobileMenuOpen, onClick: () => { setSelectedLibraryId(null); setActiveTab('overview'); } },
            { id: 'libraries', label: 'Libraries', icon: Building2, active: activeTab === 'libraries' && !selectedLibrary && !mobileMenuOpen, onClick: () => { setSelectedLibraryId(null); setActiveTab('libraries'); } },
            { id: 'payments', label: 'Payments', icon: Receipt, active: activeTab === 'payments' && !selectedLibrary && !mobileMenuOpen, badge: pendingUpiPaymentsCount > 0, onClick: () => { setSelectedLibraryId(null); setActiveTab('payments'); } },
            { id: 'upi_settings', label: 'UPI', icon: Smartphone, active: activeTab === 'upi_settings' && !selectedLibrary && !mobileMenuOpen, onClick: () => { setSelectedLibraryId(null); setActiveTab('upi_settings'); } },
            { id: 'menu', label: 'Menu', icon: Menu, active: mobileMenuOpen, onClick: () => setMobileMenuOpen((v) => !v) },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl transition cursor-pointer min-h-[48px] ${
                  item.active ? 'text-indigo-400' : 'text-slate-400 active:bg-slate-800'
                }`}
              >
                <span className={`relative flex items-center justify-center w-8 h-6 rounded-full ${item.active ? 'bg-indigo-500/20' : ''}`}>
                  <Icon className="w-4.5 h-4.5" />
                  {item.badge && (
                    <span className="w-2 h-2 rounded-full bg-amber-400 absolute -top-0.5 right-0.5 ring-2 ring-slate-900" />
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

      {/* MODAL 1: Add New Library Tenant */}
      {isRegisterModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-8 max-w-lg w-full shadow-2xl my-auto sm:my-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-400" />
                <h3 className="text-base font-black text-white">Add New Library Tenant</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsRegisterModalOpen(false)}
                className="text-slate-400 hover:text-white text-lg font-bold"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCreateLibrary} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Library / Institute Name *
                </label>
                <input
                  type="text"
                  required
                  value={newLibForm.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    const autoCode = name
                      .replace(/[^a-zA-Z0-9]/g, '')
                      .substring(0, 8)
                      .toUpperCase();
                    setNewLibForm({
                      ...newLibForm,
                      name,
                      code: newLibForm.code || autoCode,
                    });
                  }}
                  placeholder="e.g. Saraswati Study Hall & Library"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Branch Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={newLibForm.code}
                    onChange={(e) =>
                      setNewLibForm({ ...newLibForm, code: e.target.value.toUpperCase() })
                    }
                    placeholder="SARAS01"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Subscription Plan *
                  </label>
                  <select
                    value={newLibForm.subscriptionPlanId || activePlans[0]?.id || ''}
                    onChange={(e) =>
                      setNewLibForm({ ...newLibForm, subscriptionPlanId: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  >
                    {(activePlans.length > 0 ? activePlans : subscriptionPlans).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (₹{p.price} / {p.durationDays}d)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Owner Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newLibForm.ownerName}
                    onChange={(e) =>
                      setNewLibForm({ ...newLibForm, ownerName: e.target.value })
                    }
                    placeholder="e.g. Anand Verma"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Owner Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={newLibForm.ownerEmail}
                    onChange={(e) =>
                      setNewLibForm({ ...newLibForm, ownerEmail: e.target.value })
                    }
                    placeholder="owner@library.com"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Mobile *</label>
                  <input
                    type="tel"
                    required
                    value={newLibForm.phone}
                    onChange={(e) => setNewLibForm({ ...newLibForm, phone: e.target.value })}
                    placeholder="+91 98765 00000"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">City</label>
                  <input
                    type="text"
                    value={newLibForm.city || ''}
                    onChange={(e) => setNewLibForm({ ...newLibForm, city: e.target.value })}
                    placeholder="e.g. Jaipur"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Full Address *</label>
                <input
                  type="text"
                  required
                  value={newLibForm.address || ''}
                  onChange={(e) => setNewLibForm({ ...newLibForm, address: e.target.value })}
                  placeholder="Street, Building, Landmark"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Owner Password *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={newLibForm.password || ''}
                    onChange={(e) =>
                      setNewLibForm({ ...newLibForm, password: e.target.value })
                    }
                    placeholder="Min 6 characters"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Initial Status
                  </label>
                  <select
                    value={newLibForm.status || 'active'}
                    onChange={(e) =>
                      setNewLibForm({
                        ...newLibForm,
                        status: e.target.value as LibraryStatus,
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  >
                    <option value="active">Active</option>
                    <option value="pending">Pending Approval</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-400 hover:text-white bg-slate-800 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-xl flex items-center gap-1.5"
                >
                  <span>Provision Library</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Suspend Library */}
      {suspendingLibrary && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-rose-900/60 rounded-3xl p-4 sm:p-6 max-w-md w-full shadow-2xl space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-white">Suspend Library Tenant</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Suspending <strong className="text-white">{suspendingLibrary.name}</strong> allows the owner to still sign in and inspect their account status & billing, while restricting management write actions.
            </p>
            <textarea
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
              placeholder="Reason for suspension..."
            />
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSuspendingLibrary(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-400 bg-slate-800 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmSuspension}
                disabled={actionLoading}
                className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl flex items-center gap-1.5"
              >
                <PowerOff className="w-3.5 h-3.5" />
                <span>Confirm Suspend</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Safe Delete Library with Pre-Delete JSON Export Backup */}
      {deletingLibrary && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-rose-900/60 rounded-3xl p-4 sm:p-6 max-w-md w-full shadow-2xl space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-3 text-rose-400">
              <Trash2 className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-white">Delete Library Permanently</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Download a full JSON backup before deleting{' '}
              <strong className="text-white">{deletingLibrary.name}</strong> (
              <span className="font-mono">{deletingLibrary.code}</span>). Financial payment history is preserved for SaaS auditing.
            </p>

            <button
              type="button"
              onClick={() => void handleDownloadLibraryBackup(deletingLibrary)}
              disabled={actionLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {backupDownloadedForDelete
                  ? 'Backup Downloaded ✓ (Download Again)'
                  : '1. Export JSON Backup Before Deleting'}
              </span>
            </button>

            <div className="text-xs">
              <label className="block font-semibold text-slate-300 mb-1">
                2. Type <span className="font-mono text-rose-400">{deletingLibrary.code}</span> to confirm deletion:
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={deletingLibrary.code}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingLibrary(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-400 bg-slate-800 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteLibrary}
                disabled={
                  actionLoading ||
                  deleteConfirmText.trim().toUpperCase() !== deletingLibrary.code.toUpperCase()
                }
                className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 rounded-xl flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Permanently Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Edit Library Details */}
      {editingLibrary && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 max-w-lg w-full my-auto sm:my-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
              <h3 className="text-base font-black text-white">Edit Library Details</h3>
              <button
                type="button"
                onClick={() => setEditingLibrary(null)}
                className="text-slate-400 hover:text-white text-lg font-bold"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Library Name</label>
                <input
                  type="text"
                  required
                  value={editingLibrary.name}
                  onChange={(e) =>
                    setEditingLibrary({ ...editingLibrary, name: e.target.value })
                  }
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Branch Code</label>
                  <input
                    type="text"
                    required
                    value={editingLibrary.code}
                    onChange={(e) =>
                      setEditingLibrary({
                        ...editingLibrary,
                        code: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Owner Name</label>
                  <input
                    type="text"
                    required
                    value={editingLibrary.ownerName}
                    onChange={(e) =>
                      setEditingLibrary({ ...editingLibrary, ownerName: e.target.value })
                    }
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Phone</label>
                  <input
                    type="tel"
                    value={editingLibrary.phone || ''}
                    onChange={(e) =>
                      setEditingLibrary({ ...editingLibrary, phone: e.target.value })
                    }
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">City</label>
                  <input
                    type="text"
                    value={editingLibrary.city || ''}
                    onChange={(e) =>
                      setEditingLibrary({ ...editingLibrary, city: e.target.value })
                    }
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Address</label>
                <input
                  type="text"
                  value={editingLibrary.address || ''}
                  onChange={(e) =>
                    setEditingLibrary({ ...editingLibrary, address: e.target.value })
                  }
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Max Seats</label>
                  <input
                    type="number"
                    min={100}
                    value={editingLibrary.maxSeats || 120}
                    onChange={(e) =>
                      setEditingLibrary({
                        ...editingLibrary,
                        maxSeats: Number(e.target.value),
                      })
                    }
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Max Books</label>
                  <input
                    type="number"
                    min={100}
                    value={editingLibrary.maxBooks || 15000}
                    onChange={(e) =>
                      setEditingLibrary({
                        ...editingLibrary,
                        maxBooks: Number(e.target.value),
                      })
                    }
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingLibrary(null)}
                  className="px-4 py-2 font-semibold text-slate-400 bg-slate-800 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 font-bold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: Assign / Change Subscription Plan */}
      {assignModalLib && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 max-w-md w-full space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white">Assign Subscription Plan</h3>
            <p className="text-xs text-slate-400">
              Library: <strong className="text-white">{assignModalLib.name}</strong>
            </p>
            <form onSubmit={handleAssignPlanSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Select SaaS Plan</label>
                <select
                  required
                  value={assignPlanId}
                  onChange={(e) => setAssignPlanId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                >
                  {subscriptionPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{p.price} ({p.durationDays} days)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={assignStartDate}
                  onChange={(e) => setAssignStartDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignModalLib(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold"
                >
                  Assign Plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
