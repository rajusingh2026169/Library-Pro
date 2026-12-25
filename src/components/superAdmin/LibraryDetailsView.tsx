import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  User,
  Mail,
  Phone,
  MapPin,
  Users,
  BookOpen,
  Armchair,
  IndianRupee,
  CreditCard,
  Calendar,
  Clock,
  Activity,
  ExternalLink,
  Power,
  PowerOff,
  Edit,
  Download,
  Trash2,
  RefreshCw,
  FileText,
  Plus,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  LibraryTenant,
  LibrarySubscription,
  SubscriptionPayment,
  ActivityLog,
} from '../../types';
import { LibraryInspectSummary, useTenant } from '../../context/TenantContext';
import { SubscriptionInvoiceModal } from './SubscriptionInvoiceModal';

interface LibraryDetailsViewProps {
  library: LibraryTenant;
  subscription: LibrarySubscription | null;
  payments: SubscriptionPayment[];
  logs: ActivityLog[];
  onBack: () => void;
  onEdit: (lib: LibraryTenant) => void;
  onActivate: (lib: LibraryTenant) => void;
  onSuspend: (lib: LibraryTenant) => void;
  onDelete: (lib: LibraryTenant) => void;
  onOpenAssignPlan: (lib: LibraryTenant) => void;
  onOpenRecordPayment: (lib: LibraryTenant) => void;
  onRenewSubscription: (subId: string) => Promise<void>;
  onExportBackup: (lib: LibraryTenant) => Promise<void>;
}

export const LibraryDetailsView: React.FC<LibraryDetailsViewProps> = ({
  library,
  subscription,
  payments,
  logs,
  onBack,
  onEdit,
  onActivate,
  onSuspend,
  onDelete,
  onOpenAssignPlan,
  onOpenRecordPayment,
  onRenewSubscription,
  onExportBackup,
}) => {
  const { fetchLibraryAuditSummary, switchLibrary, platformConfig } = useTenant();
  const [summary, setSummary] = useState<LibraryInspectSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<SubscriptionPayment | null>(null);

  const loadSummary = async () => {
    setLoadingSummary(true);
    try {
      const data = await fetchLibraryAuditSummary(library.id);
      setSummary(data);
    } finally {
      setLoadingSummary(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, [library.id]);

  const libLogs = logs.filter((l) => l.libraryId === library.id).slice(0, 15);
  const libPayments = payments.filter((p) => p.libraryId === library.id);

  const subStatus = subscription?.status || library.subscriptionStatus || 'active';
  const startDate = subscription?.startDate || library.subscriptionStartDate || '—';
  const expiryDate = subscription?.expiryDate || library.subscriptionExpiryDate || '—';

  const accountBadge =
    library.status === 'active'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : library.status === 'pending'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-rose-500/15 text-rose-300 border-rose-500/30';

  const subBadge =
    subStatus === 'active'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : subStatus === 'pending'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-rose-500/15 text-rose-300 border-rose-500/30';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <button
            type="button"
            onClick={onBack}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
            title="Back to Libraries"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black text-white tracking-tight">{library.name}</h2>
              <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${accountBadge}`}>
                Account: {library.status}
              </span>
              <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${subBadge}`}>
                Subscription: {subStatus}
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono mt-1 break-all">
              Code: {library.code} • Unique ID: {library.id}
            </p>
          </div>
        </div>

        {/* Administrative Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => switchLibrary(library.id)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Inspect Workspace</span>
          </button>

          <button
            type="button"
            onClick={() => onEdit(library)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>

          {library.status === 'active' ? (
            <button
              type="button"
              onClick={() => onSuspend(library)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/80 border border-rose-800/60 text-rose-300 text-xs font-bold transition cursor-pointer"
            >
              <PowerOff className="w-3.5 h-3.5" />
              <span>Suspend</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onActivate(library)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/80 border border-emerald-800/60 text-emerald-300 text-xs font-bold transition cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
              <span>{library.status === 'suspended' ? 'Reactivate' : 'Activate'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onExportBackup(library)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-bold transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup JSON</span>
          </button>

          <button
            type="button"
            onClick={() => onDelete(library)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 text-xs font-bold transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Live Operational Metrics Grid */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider">
          Live Firestore Usage Snapshot
        </h3>
        <button
          type="button"
          onClick={loadSummary}
          disabled={loadingSummary}
          className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
          <span>Refresh Live Counts</span>
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold uppercase">
            <span>Staff Count</span>
            <Users className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="text-2xl font-black text-white mt-2">
            {loadingSummary ? '—' : summary?.staffCount ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Limit: {library.maxStaff || 10}</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold uppercase">
            <span>Total Students</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-white mt-2">
            {loadingSummary ? '—' : summary?.totalStudents ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Study: {summary?.rrStudentsCount ?? 0} • Book: {summary?.borrowerMembersCount ?? 0}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold uppercase">
            <span>Total Books</span>
            <BookOpen className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-black text-white mt-2">
            {loadingSummary ? '—' : summary?.totalBooks ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary?.totalBookCopies ?? 0} Copies • {summary?.activeLoansCount ?? 0} Issued
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold uppercase">
            <span>Occupied Seats</span>
            <Armchair className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-black text-white mt-2">
            {loadingSummary ? '—' : `${summary?.occupiedSeats ?? 0} / ${summary?.totalSeats ?? 0}`}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Reading room desks</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 col-span-2 md:col-span-1">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold uppercase">
            <span>Fee Records</span>
            <IndianRupee className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-xl font-black text-emerald-400 mt-2">
            ₹{loadingSummary ? '—' : (summary?.feeCollectedTotal ?? 0).toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-amber-400 mt-1">
            Due: ₹{(summary?.pendingFeesTotal ?? 0).toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Profile + Owner + Subscription Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Library Profile */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-indigo-400 font-bold text-xs uppercase tracking-wider">
            <Building2 className="w-4 h-4" />
            <span>Library Profile</span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">Institution Name</span>
              <span className="font-bold text-white">{library.name}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Address</span>
              <span className="text-slate-300 flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                <span>
                  {[library.address, library.city, library.state].filter(Boolean).join(', ') ||
                    'Not specified'}
                </span>
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
              <div>
                <span className="text-slate-500 block text-[11px]">Registration Date</span>
                <span className="font-mono text-slate-200">
                  {new Date(library.createdAt).toLocaleDateString('en-IN')}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Last Activity</span>
                <span className="font-mono text-slate-200">
                  {summary?.lastActivityAt || library.lastActivityAt
                    ? new Date(
                        summary?.lastActivityAt || library.lastActivityAt || ''
                      ).toLocaleDateString('en-IN')
                    : '—'}
                </span>
              </div>
            </div>
            {library.status === 'suspended' && library.suspendedReason && (
              <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-800/50 text-[11px] text-rose-300">
                <span className="font-bold block text-rose-400">Suspension Reason:</span>
                {library.suspendedReason}
              </div>
            )}
          </div>
        </div>

        {/* Owner Info */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider">
            <User className="w-4 h-4" />
            <span>Owner Information</span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">Director / Owner Name</span>
              <span className="font-bold text-white text-sm">{library.ownerName}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300 font-mono min-w-0">
              <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="break-all">{library.ownerEmail}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300 font-mono">
              <Phone className="w-3.5 h-3.5 text-slate-500" />
              <span>{library.phone || 'Not provided'}</span>
            </div>
            {library.ownerUid && (
              <div className="pt-2 border-t border-slate-800">
                <span className="text-slate-500 block text-[10px] uppercase">Firebase Auth UID</span>
                <span className="text-[11px] font-mono text-slate-400 break-all">
                  {library.ownerUid}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Subscription Details Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                <CreditCard className="w-4 h-4" />
                <span>Subscription Plan</span>
              </div>
              <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${subBadge}`}>
                {subStatus}
              </span>
            </div>

            <div>
              <h4 className="text-lg font-black text-white">
                {subscription?.planName || library.planName || `${library.plan.toUpperCase()} Plan`}
              </h4>
              <p className="text-xs text-slate-400">
                ₹{(subscription?.price ?? 0).toLocaleString('en-IN')} • Payment:{' '}
                <span className="font-bold text-slate-200 uppercase">
                  {subscription?.paymentStatus || 'pending'}
                </span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-xs">
              <div>
                <span className="text-slate-500 block text-[11px]">Start Date</span>
                <span className="font-mono text-slate-200">{startDate}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Expiry Date</span>
                <span className="font-mono text-slate-200 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-slate-500" />
                  {expiryDate}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => onOpenAssignPlan(library)}
              className="flex-1 py-2 px-3 rounded-xl bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-xs font-bold transition cursor-pointer"
            >
              Change Plan
            </button>
            {subscription && (
              <button
                type="button"
                onClick={() => onRenewSubscription(subscription.id)}
                className="flex-1 py-2 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white text-xs font-bold transition cursor-pointer"
              >
                Renew Term
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenRecordPayment(library)}
              className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Manual Subscription Payment</span>
            </button>
          </div>
        </div>
      </div>

      {/* Payment History & Activity Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Subscription Payment History */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>Subscription Payment History ({libPayments.length})</span>
            </h3>
            <button
              type="button"
              onClick={() => onOpenRecordPayment(library)}
              className="text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
            >
              + Add Payment
            </button>
          </div>

          {libPayments.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No subscription payments recorded for this library yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {libPayments.map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-2xl bg-slate-950 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-white">{p.invoiceNumber}</span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          p.paymentStatus === 'paid'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {p.paymentStatus}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {p.planName} • {p.paymentMethod} • {p.paymentDate}
                    </p>
                  </div>
                  <div className="text-right shrink-0 flex items-center gap-2">
                    <span className="font-black text-emerald-400">
                      ₹{Number(p.amount).toLocaleString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(p)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      Invoice
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Library Activity History */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <span>Library Activity History ({libLogs.length})</span>
          </h3>

          {libLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No activity log entries recorded for this library yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {libLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-2xl bg-slate-950 border border-slate-800/80 text-xs flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono font-bold text-indigo-400 uppercase">
                      {log.action}
                    </span>
                    <p className="text-slate-200 mt-0.5 leading-snug">{log.description}</p>
                    <p className="text-[10px] text-slate-500 mt-1">By {log.userName}</p>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono shrink-0">
                    {new Date(log.timestamp).toLocaleDateString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <SubscriptionInvoiceModal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        payment={selectedInvoice}
        platformConfig={platformConfig}
      />
    </div>
  );
};
