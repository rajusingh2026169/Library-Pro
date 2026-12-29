import React, { useState } from 'react';
import {
  CreditCard,
  Plus,
  RefreshCw,
  XCircle,
  Edit,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Download,
  Shield,
  Sliders,
  History,
  BarChart3,
  Clock,
  IndianRupee,
  Calendar,
  Search,
  Tag,
  Gift,
  Percent,
  Smartphone,
  Ban,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import {
  LibraryTenant,
  LibrarySubscription,
  SubscriptionPlan,
  SubscriptionPayment,
  SubscriptionUpiPayment,
  SubscriptionStatus,
  BillingCycle,
  PaymentMethod,
  AccessRestrictions,
  PlatformSaaSConfig,
  DiscountType,
} from '../../types';
import {
  calculatePricingBreakdown,
  getPlanDisplayPrice,
  isOfferActiveForPlan,
} from '../../lib/pricing';
import { SubscriptionInvoiceModal } from './SubscriptionInvoiceModal';

interface ToastFn {
  (msg: string, type?: 'success' | 'error'): void;
}

/* =========================================================
   1. SUBSCRIPTIONS MANAGEMENT VIEW
   ========================================================= */
export const SubscriptionsView: React.FC<{
  showToast: ToastFn;
  onOpenAssignForLibrary: (lib?: LibraryTenant) => void;
}> = ({ showToast, onOpenAssignForLibrary }) => {
  const {
    libraries,
    subscriptions,
    subscriptionPlans,
    renewSubscription,
    cancelSubscription,
    updateSubscriptionRestrictions,
    assignOrChangeSubscription,
    extendLibraryTrial,
    setLibrarySpecialDiscount,
  } = useTenant();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionStatus>('all');
  const [cancellingSub, setCancellingSub] = useState<LibrarySubscription | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [restrictingSub, setRestrictingSub] = useState<LibrarySubscription | null>(null);
  const [restrictionDraft, setRestrictionDraft] = useState<AccessRestrictions | null>(null);
  const [editingSub, setEditingSub] = useState<LibrarySubscription | null>(null);
  const [editPlanId, setEditPlanId] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editExpiryDate, setEditExpiryDate] = useState('');
  const [trialSub, setTrialSub] = useState<LibrarySubscription | null>(null);
  const [extraTrialDays, setExtraTrialDays] = useState<number>(7);
  const [trialNote, setTrialNote] = useState('');
  const [discountSub, setDiscountSub] = useState<LibrarySubscription | null>(null);
  const [discType, setDiscType] = useState<DiscountType>('percentage');
  const [discValue, setDiscValue] = useState<number>(10);
  const [discNote, setDiscNote] = useState('');
  const [busy, setBusy] = useState(false);

  const todayStr = new Date().toISOString().split('T')[0];

  const filtered = subscriptions.filter((sub) => {
    const q = search.toLowerCase().trim();
    const matchesSearch =
      !q ||
      sub.libraryName.toLowerCase().includes(q) ||
      sub.libraryCode.toLowerCase().includes(q) ||
      sub.planName.toLowerCase().includes(q);
    const derivedStatus: SubscriptionStatus =
      sub.status === 'active' && sub.expiryDate < todayStr ? 'expired' : sub.status;
    const matchesStatus = statusFilter === 'all' || derivedStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleRenew = async (sub: LibrarySubscription) => {
    setBusy(true);
    try {
      const res = await renewSubscription(sub.id);
      if (res.success) showToast(`Renewed ${sub.planName} for ${sub.libraryName}.`);
      else showToast(res.error || 'Failed to renew', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancellingSub) return;
    setBusy(true);
    try {
      await cancelSubscription(cancellingSub.id, cancelReason);
      showToast(`Cancelled subscription for ${cancellingSub.libraryName}.`);
      setCancellingSub(null);
      setCancelReason('');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveChangePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSub) return;
    setBusy(true);
    try {
      const oldPlan = subscriptionPlans.find((p) => p.id === editingSub.planId);
      const nextPlan = subscriptionPlans.find((p) => p.id === editPlanId);
      const mode =
        nextPlan && oldPlan
          ? nextPlan.price >= oldPlan.price
            ? 'upgrade'
            : 'downgrade'
          : 'assign';
      const res = await assignOrChangeSubscription({
        libraryId: editingSub.libraryId,
        planId: editPlanId,
        startDate: editStartDate,
        expiryDate: editExpiryDate || undefined,
        status: 'active',
        mode,
      });
      if (res.success) {
        showToast(`Updated subscription plan for ${editingSub.libraryName}.`);
        setEditingSub(null);
      } else {
        showToast(res.error || 'Failed to update subscription', 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRestrictions = async () => {
    if (!restrictingSub || !restrictionDraft) return;
    setBusy(true);
    try {
      await updateSubscriptionRestrictions(restrictingSub.id, restrictionDraft);
      showToast(`Updated access restrictions for ${restrictingSub.libraryName}.`);
      setRestrictingSub(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-white">Library Subscriptions ({filtered.length})</h2>
            <p className="text-xs text-slate-400">
              Assign plans, manage start/expiry dates, renew, upgrade/downgrade, cancel, or configure expiry restrictions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search library or plan..."
                className="pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-300"
            >
              <option value="all">All Statuses</option>
              <option value="trial">Free Trial</option>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="expired">Expired</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <button
              type="button"
              onClick={() => onOpenAssignForLibrary(libraries[0])}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Assign Plan</span>
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No library subscriptions match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[11px] font-bold uppercase text-slate-400 border-b border-slate-800">
                  <th className="py-3 px-3">Library</th>
                  <th className="py-3 px-3">Plan & Price</th>
                  <th className="py-3 px-3">Period</th>
                  <th className="py-3 px-3">Subscription</th>
                  <th className="py-3 px-3">Billing</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {filtered.map((sub) => {
                  const effectiveStatus: SubscriptionStatus =
                    (sub.status === 'active' || sub.status === 'trial') && sub.expiryDate < todayStr
                      ? 'expired'
                      : sub.status;
                  return (
                    <tr key={sub.id} className="hover:bg-slate-850/50">
                      <td className="py-3.5 px-3">
                        <p className="font-bold text-white">{sub.libraryName}</p>
                        <p className="text-[11px] font-mono text-slate-400">{sub.libraryCode}</p>
                        {sub.specialDiscountType && sub.specialDiscountType !== 'none' && (
                          <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            <Percent className="w-2.5 h-2.5" />
                            Special:{' '}
                            {sub.specialDiscountType === 'percentage'
                              ? `${sub.specialDiscountValue}%`
                              : `₹${sub.specialDiscountValue}`}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="font-bold text-indigo-300">{sub.planName}</p>
                        <p className="text-[11px] text-slate-400">
                          ₹{Number(sub.price).toLocaleString('en-IN')} / {sub.billingCycle.replace('_', ' ')}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-[11px] text-slate-300">
                        {sub.startDate} → <span className="text-white font-bold">{sub.expiryDate}</span>
                        {sub.trialExtendedDays ? (
                          <span className="block text-[10px] text-cyan-400">
                            +{sub.trialExtendedDays}d trial extended
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                            effectiveStatus === 'active'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : effectiveStatus === 'trial'
                              ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                              : effectiveStatus === 'pending'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {effectiveStatus === 'trial' ? 'FREE TRIAL' : effectiveStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 uppercase text-[11px] font-bold text-slate-300">
                        {sub.paymentStatus}
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setTrialSub(sub);
                              setExtraTrialDays(7);
                              setTrialNote('');
                            }}
                            className="px-2 py-1 rounded-lg bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white text-[11px] font-bold transition cursor-pointer"
                            title="Grant Extra Free Trial Days"
                          >
                            +Trial
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDiscountSub(sub);
                              setDiscType(sub.specialDiscountType || 'percentage');
                              setDiscValue(sub.specialDiscountValue || 10);
                              setDiscNote(sub.specialDiscountNote || '');
                            }}
                            className="px-2 py-1 rounded-lg bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white text-[11px] font-bold transition cursor-pointer"
                            title="Set Library Special Discount"
                          >
                            Discount
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRenew(sub)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white text-[11px] font-bold transition cursor-pointer"
                            title="Renew subscription"
                          >
                            Renew
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSub(sub);
                              setEditPlanId(sub.planId);
                              setEditStartDate(sub.startDate);
                              setEditExpiryDate(sub.expiryDate);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[11px] font-bold transition cursor-pointer"
                          >
                            Change
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRestrictingSub(sub);
                              setRestrictionDraft(
                                sub.restrictions || {
                                  allowReadOnly: true,
                                  blockBookIssues: true,
                                  blockStudentAdmissions: true,
                                  blockSeatChanges: true,
                                  blockFeeCollection: true,
                                  blockStaffChanges: true,
                                }
                              );
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
                            title="Configure Expiry Restrictions"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                          </button>
                          {sub.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingSub(sub);
                                setCancelReason('');
                              }}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900 text-rose-400 cursor-pointer"
                              title="Cancel subscription"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upgrade / Downgrade Modal */}
      {editingSub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 max-w-md w-full space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white">
              Upgrade / Downgrade Subscription
            </h3>
            <p className="text-xs text-slate-400">
              Library: <strong className="text-white">{editingSub.libraryName}</strong>
            </p>
            <form onSubmit={handleSaveChangePlan} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Select Plan</label>
                <select
                  value={editPlanId}
                  onChange={(e) => setEditPlanId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                >
                  {subscriptionPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{p.price} ({p.durationDays} days)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={editStartDate}
                    onChange={(e) => setEditStartDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={editExpiryDate}
                    onChange={(e) => setEditExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingSub(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold"
                >
                  Save Subscription
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Subscription Modal */}
      {cancellingSub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-rose-900/60 rounded-3xl p-4 sm:p-6 max-w-md w-full space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white">Cancel Subscription</h3>
            <p className="text-xs text-slate-300">
              Cancel SaaS subscription for <strong>{cancellingSub.libraryName}</strong>?
            </p>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Cancellation reason..."
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancellingSub(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Keep Active
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleCancelConfirm}
                className="px-4 py-2 rounded-xl bg-rose-600 text-xs font-bold text-white"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Expiry Access Restrictions Modal */}
      {restrictingSub && restrictionDraft && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 max-w-md w-full space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white">
              Expired Subscription Restrictions
            </h3>
            <p className="text-xs text-slate-400">
              Configure operations blocked when <strong>{restrictingSub.libraryName}</strong> expires:
            </p>
            <div className="space-y-2.5 text-xs">
              {(
                [
                  ['allowReadOnly', 'Allow Owner Read-Only Login & Invoice Access'],
                  ['blockBookIssues', 'Block Book Issue / Return / Cataloging Writes'],
                  ['blockStudentAdmissions', 'Block New Student Admissions & Member Adds'],
                  ['blockSeatChanges', 'Block Reading Room Seat Changes'],
                  ['blockFeeCollection', 'Block Fee & Fine Collections'],
                  ['blockStaffChanges', 'Block Staff & Settings Modifications'],
                ] as [keyof AccessRestrictions, string][]
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(restrictionDraft[key])}
                    onChange={(e) =>
                      setRestrictionDraft({ ...restrictionDraft, [key]: e.target.checked })
                    }
                    className="rounded border-slate-700 bg-slate-950 text-indigo-600"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                onClick={() => setRestrictingSub(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveRestrictions}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-xs font-bold text-white"
              >
                Save Restrictions
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Extend Free Trial Modal */}
      {trialSub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-cyan-900/60 rounded-3xl p-4 sm:p-6 max-w-md w-full space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Gift className="w-5 h-5 text-cyan-400" />
              Grant Extra Free Trial Days
            </h3>
            <p className="text-xs text-slate-400">
              Library: <strong className="text-white">{trialSub.libraryName}</strong> (Current Expiry:{' '}
              <span className="font-mono text-cyan-300">{trialSub.expiryDate}</span>)
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Extra Trial Days</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={extraTrialDays}
                  onChange={(e) => setExtraTrialDays(Number(e.target.value) || 7)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Reason / Note (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Onboarding support extension"
                  value={trialNote}
                  onChange={(e) => setTrialNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTrialSub(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await extendLibraryTrial(trialSub.libraryId, extraTrialDays, trialNote);
                    if (res.success) {
                      showToast(`Extended trial for ${trialSub.libraryName} until ${res.newExpiry}.`);
                      setTrialSub(null);
                    } else {
                      showToast(res.error || 'Failed to extend trial', 'error');
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white"
              >
                Extend Trial (+{extraTrialDays}d)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Library Special Discount Modal */}
      {discountSub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-amber-900/60 rounded-3xl p-4 sm:p-6 max-w-md w-full space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Tag className="w-5 h-5 text-amber-400" />
              Set Special Library Discount
            </h3>
            <p className="text-xs text-slate-400">
              Library: <strong className="text-white">{discountSub.libraryName}</strong>. This discount will auto-fill when recording subscription payments.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Discount Type</label>
                <select
                  value={discType}
                  onChange={(e) => setDiscType(e.target.value as DiscountType)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                >
                  <option value="none">No Special Discount</option>
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (₹)</option>
                </select>
              </div>
              {discType !== 'none' && (
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Discount Value ({discType === 'percentage' ? '%' : '₹'})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={discType === 'percentage' ? 100 : undefined}
                    value={discValue}
                    onChange={(e) => setDiscValue(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-bold"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Note</label>
                <input
                  type="text"
                  placeholder="e.g. Partner referral discount"
                  value={discNote}
                  onChange={(e) => setDiscNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDiscountSub(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await setLibrarySpecialDiscount(
                      discountSub.libraryId,
                      discType,
                      discValue,
                      discNote
                    );
                    if (res.success) {
                      showToast(`Updated special discount for ${discountSub.libraryName}.`);
                      setDiscountSub(null);
                    } else {
                      showToast(res.error || 'Failed to save discount', 'error');
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-bold text-white"
              >
                Save Discount
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* =========================================================
   2. SUBSCRIPTION PLANS CRUD VIEW
   ========================================================= */
export const PlansView: React.FC<{ showToast: ToastFn }> = ({ showToast }) => {
  const {
    subscriptionPlans,
    platformConfig,
    saveSubscriptionPlan,
    toggleSubscriptionPlanStatus,
    resetDefaultPlansToStandardPricing,
  } = useTenant();
  const [editingPlan, setEditingPlan] = useState<Partial<SubscriptionPlan> | null>(null);
  const [featuresText, setFeaturesText] = useState('');
  const [saving, setSaving] = useState(false);

  const openNewPlan = () => {
    setEditingPlan({
      name: '',
      billingCycle: 'monthly',
      price: 499,
      durationDays: 30,
      maxStaff: 5,
      maxStudents: 500,
      maxSeats: 150,
      maxBooks: 5000,
      tierKey: 'pro',
      status: 'active',
      description: '',
    });
    setFeaturesText('100+ Reading Room Desks\nLibrary & Student Management\nINR Receipts & Attendance');
  };

  const openEditPlan = (p: SubscriptionPlan) => {
    setEditingPlan(p);
    setFeaturesText((p.features || []).join('\n'));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan?.name?.trim()) return;
    setSaving(true);
    try {
      const res = await saveSubscriptionPlan({
        id: editingPlan.id,
        name: editingPlan.name.trim(),
        billingCycle: (editingPlan.billingCycle || 'monthly') as BillingCycle,
        price: Number(editingPlan.price) || 0,
        durationDays: Number(editingPlan.durationDays) || 30,
        features: featuresText
          .split('\n')
          .map((f) => f.trim())
          .filter(Boolean),
        maxStaff: Number(editingPlan.maxStaff) || 5,
        maxStudents: Number(editingPlan.maxStudents) || 500,
        maxSeats: Number(editingPlan.maxSeats) || 150,
        maxBooks: Number(editingPlan.maxBooks) || 5000,
        tierKey: editingPlan.tierKey || 'pro',
        status: editingPlan.status || 'active',
        description: editingPlan.description || '',
      });
      if (res.success) {
        showToast(`Saved SaaS plan "${editingPlan.name}".`);
        setEditingPlan(null);
      } else {
        showToast(res.error || 'Failed to save plan', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-3xl p-6">
        <div>
          <h2 className="text-lg font-black text-white">SaaS Subscription Plans ({subscriptionPlans.length})</h2>
          <p className="text-xs text-slate-400">
            Default standard plans: Monthly ₹249 • 3 Months ₹499 • 6 Months ₹699 • Annual ₹999 ({platformConfig.defaultFreeTrialDays || 15}-day Free Trial).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              const res = await resetDefaultPlansToStandardPricing();
              if (res.success) {
                showToast('Applied standard pricing: ₹249 / ₹499 / ₹699 / ₹999.');
              } else {
                showToast(res.error || 'Failed to apply defaults', 'error');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold cursor-pointer border border-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Apply ₹249/₹499/₹699/₹999</span>
          </button>
          <button
            type="button"
            onClick={openNewPlan}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Plan</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {subscriptionPlans.map((plan) => {
          const display = getPlanDisplayPrice(plan.price, {
            gstEnabled: platformConfig.gstEnabled,
            gstRate: platformConfig.gstRate,
            gstInclusive: platformConfig.gstInclusive,
            showPriceWithGst: platformConfig.showPriceWithGst,
          });
          return (
          <div
            key={plan.id}
            className="bg-slate-900 border border-slate-800 rounded-3xl p-5 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  {plan.billingCycle.replace('_', ' ')}
                </span>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                    plan.status === 'active'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {plan.status}
                </span>
              </div>

              <div>
                <h3 className="text-base font-black text-white">{plan.name}</h3>
                <p className="text-2xl font-black text-indigo-400 mt-1">
                  ₹{Number(display.amount).toLocaleString('en-IN')}
                  <span className="text-xs font-normal text-slate-400"> / {plan.durationDays} days</span>
                </p>
                <p className="text-[10px] text-emerald-400/90 font-semibold mt-0.5">
                  {display.subtitle}
                  {display.taxNote ? ` • ${display.taxNote}` : ''}
                </p>
                {plan.description && (
                  <p className="text-[11px] text-slate-400 mt-1.5">{plan.description}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-[11px] text-slate-300">
                <div>Max Staff: <strong className="text-white">{plan.maxStaff}</strong></div>
                <div>Max Students: <strong className="text-white">{plan.maxStudents}</strong></div>
                <div>Max Seats: <strong className="text-white">{plan.maxSeats}</strong></div>
                <div>Max Books: <strong className="text-white">{plan.maxBooks}</strong></div>
              </div>

              <ul className="space-y-1 pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                {(plan.features || []).map((f, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => openEditPlan(plan)}
                className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                Edit Plan
              </button>
              <button
                type="button"
                onClick={async () => {
                  await toggleSubscriptionPlanStatus(plan.id);
                  showToast(`Updated status for "${plan.name}".`);
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-indigo-600 text-slate-300 hover:text-white text-xs font-bold transition cursor-pointer"
              >
                {plan.status === 'active' ? 'Disable' : 'Enable'}
              </button>
            </div>
          </div>
          );
        })}
      </div>

      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 max-w-lg w-full my-auto sm:my-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white mb-4">
              {editingPlan.id ? 'Edit Subscription Plan' : 'Create Subscription Plan'}
            </h3>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Plan Name *</label>
                  <input
                    type="text"
                    required
                    value={editingPlan.name || ''}
                    onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Billing Cycle</label>
                  <select
                    value={editingPlan.billingCycle || 'monthly'}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, billingCycle: e.target.value as BillingCycle })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="half_yearly">Half-Yearly</option>
                    <option value="yearly">Yearly</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Price (₹ INR) *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editingPlan.price ?? 0}
                    onChange={(e) => setEditingPlan({ ...editingPlan, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Duration (Days) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editingPlan.durationDays ?? 30}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, durationDays: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Max Staff</label>
                  <input
                    type="number"
                    min={1}
                    value={editingPlan.maxStaff ?? 5}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, maxStaff: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Max Students</label>
                  <input
                    type="number"
                    min={10}
                    value={editingPlan.maxStudents ?? 500}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, maxStudents: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Max Seats</label>
                  <input
                    type="number"
                    min={100}
                    value={editingPlan.maxSeats ?? 150}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, maxSeats: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Max Books</label>
                  <input
                    type="number"
                    min={100}
                    value={editingPlan.maxBooks ?? 5000}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, maxBooks: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Features (One per line)
                </label>
                <textarea
                  rows={4}
                  value={featuresText}
                  onChange={(e) => setFeaturesText(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPlan(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold"
                >
                  Save Plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/* =========================================================
   3. SUBSCRIPTION PAYMENTS & INVOICES VIEW
   ========================================================= */
export const PaymentsView: React.FC<{
  showToast: ToastFn;
  preselectedLibraryId?: string;
  openCreateInitially?: boolean;
  onClearInitial?: () => void;
}> = ({ showToast, preselectedLibraryId, openCreateInitially, onClearInitial }) => {
  const {
    libraries,
    subscriptions,
    subscriptionPlans,
    subscriptionOffers,
    subscriptionPayments,
    subscriptionUpiPayments,
    platformConfig,
    recordSubscriptionPayment,
    updateSubscriptionPaymentStatus,
    verifySubscriptionUpiPayment,
    rejectSubscriptionUpiPayment,
  } = useTenant();

  const [isAddOpen, setIsAddOpen] = useState(Boolean(openCreateInitially));
  const [selectedInvoice, setSelectedInvoice] = useState<SubscriptionPayment | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionPayment['paymentStatus']>('all');
  const [upiFilter, setUpiFilter] = useState<'all' | SubscriptionUpiPayment['status']>('pending_verification');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [processingUpiId, setProcessingUpiId] = useState<string | null>(null);

  const today = new Date().toISOString().split('T')[0];
  const defaultLib = libraries.find((l) => l.id === preselectedLibraryId) || libraries[0];
  const defaultPlan =
    subscriptionPlans.find((p) => p.id === defaultLib?.planId) || subscriptionPlans[0];

  const [libId, setLibId] = useState(defaultLib?.id || '');
  const [planId, setPlanId] = useState(defaultPlan?.id || '');
  const [basePrice, setBasePrice] = useState<number>(defaultPlan?.price || 249);
  const [discountType, setDiscountType] = useState<DiscountType>('none');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [couponCode, setCouponCode] = useState('');
  const [selectedOfferId, setSelectedOfferId] = useState('');
  const [applyGst, setApplyGst] = useState<boolean>(Boolean(platformConfig.gstEnabled));
  const [gstRate, setGstRate] = useState<number>(platformConfig.gstRate ?? 18);
  const [gstInclusive, setGstInclusive] = useState<boolean>(Boolean(platformConfig.gstInclusive));
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [payStatus, setPayStatus] = useState<SubscriptionPayment['paymentStatus']>('paid');
  const [paymentDate, setPaymentDate] = useState(today);
  const [periodStart, setPeriodStart] = useState(today);
  const [periodEnd, setPeriodEnd] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + (defaultPlan?.durationDays || 30));
    return d.toISOString().split('T')[0];
  });
  const [txRef, setTxRef] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    setApplyGst(Boolean(platformConfig.gstEnabled));
    setGstRate(platformConfig.gstRate ?? 18);
    setGstInclusive(Boolean(platformConfig.gstInclusive));
  }, [platformConfig.gstEnabled, platformConfig.gstRate, platformConfig.gstInclusive]);

  const liveBreakdown = calculatePricingBreakdown({
    basePrice,
    discountType,
    discountValue,
    gstEnabled: applyGst,
    gstRate,
    gstInclusive,
  });

  const applicableOffers = subscriptionOffers.filter((o) =>
    isOfferActiveForPlan(o, planId, paymentDate || today)
  );

  const filtered = subscriptionPayments.filter(
    (p) => statusFilter === 'all' || p.paymentStatus === statusFilter
  );

  const handleLibraryChange = (nextLibId: string) => {
    setLibId(nextLibId);
    const sub = subscriptions.find((s) => s.libraryId === nextLibId);
    if (sub && sub.specialDiscountType && sub.specialDiscountType !== 'none' && sub.specialDiscountValue) {
      setDiscountType(sub.specialDiscountType);
      setDiscountValue(sub.specialDiscountValue);
      setSelectedOfferId('');
      setCouponCode('');
    }
  };

  const handlePlanChange = (nextPlanId: string) => {
    setPlanId(nextPlanId);
    const p = subscriptionPlans.find((x) => x.id === nextPlanId);
    if (p) {
      setBasePrice(p.price);
      const dt = new Date(periodStart || today);
      dt.setDate(dt.getDate() + p.durationDays);
      setPeriodEnd(dt.toISOString().split('T')[0]);
    }
  };

  const handleSelectOffer = (offerId: string) => {
    setSelectedOfferId(offerId);
    if (!offerId) {
      setDiscountType('none');
      setDiscountValue(0);
      setCouponCode('');
      return;
    }
    const found = subscriptionOffers.find((o) => o.id === offerId);
    if (found) {
      setDiscountType(found.discountType);
      setDiscountValue(found.discountValue);
      setCouponCode(found.couponCode);
    }
  };

  const handleApplyCouponCode = () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    const found = subscriptionOffers.find(
      (o) =>
        o.couponCode.toUpperCase() === code &&
        isOfferActiveForPlan(o, planId, paymentDate || today)
    );
    if (!found) {
      showToast(`Coupon "${code}" is invalid, expired, or not applicable to this plan.`, 'error');
      return;
    }
    setSelectedOfferId(found.id);
    setDiscountType(found.discountType);
    setDiscountValue(found.discountValue);
    showToast(`Applied coupon "${found.couponCode}"!`);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!libId || !planId) {
      showToast('Select both a library and subscription plan.', 'error');
      return;
    }
    setSaving(true);
    try {
      const activeOffer = subscriptionOffers.find((o) => o.id === selectedOfferId);
      const res = await recordSubscriptionPayment({
        libraryId: libId,
        planId,
        amount: liveBreakdown.finalAmount,
        basePrice: liveBreakdown.basePrice,
        discountType: liveBreakdown.discountType,
        discountValue: liveBreakdown.discountValue,
        discountAmount: liveBreakdown.discountAmount,
        couponCode: couponCode.trim().toUpperCase(),
        offerId: activeOffer?.id || '',
        offerName: activeOffer?.title || '',
        taxableAmount: liveBreakdown.taxableAmount,
        gstEnabled: liveBreakdown.gstEnabled,
        gstRate: liveBreakdown.gstRate,
        gstInclusive: liveBreakdown.gstInclusive,
        gstAmount: liveBreakdown.gstAmount,
        paymentMethod: method,
        paymentStatus: payStatus,
        paymentDate,
        periodStart,
        periodEnd,
        transactionReference: txRef,
        paymentGateway: 'MANUAL',
        notes,
      });
      if (res.success && res.payment) {
        showToast(`Recorded invoice ${res.payment.invoiceNumber} (₹${res.payment.amount}).`);
        setIsAddOpen(false);
        onClearInitial?.();
        setSelectedInvoice(res.payment);
      } else {
        showToast(res.error || 'Failed to record payment', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const pendingUpiCount = subscriptionUpiPayments.filter(
    (u) => u.status === 'pending_verification'
  ).length;
  const filteredUpiRequests = subscriptionUpiPayments.filter(
    (u) => upiFilter === 'all' || u.status === upiFilter
  );

  const handleApproveUpi = async (req: SubscriptionUpiPayment) => {
    setProcessingUpiId(req.id);
    try {
      const res = await verifySubscriptionUpiPayment(req.id, reviewNotes[req.id]);
      if (res.success && res.payment) {
        showToast(
          `Approved ${req.paymentReference} — Activated ${req.planName} for ${req.libraryName} (Invoice ${res.payment.invoiceNumber}).`
        );
        setReviewNotes((prev) => {
          const next = { ...prev };
          delete next[req.id];
          return next;
        });
        setSelectedInvoice(res.payment);
      } else {
        showToast(res.error || 'Failed to verify UPI payment.', 'error');
      }
    } finally {
      setProcessingUpiId(null);
    }
  };

  const handleRejectUpi = async (req: SubscriptionUpiPayment) => {
    setProcessingUpiId(req.id);
    try {
      const res = await rejectSubscriptionUpiPayment(req.id, reviewNotes[req.id]);
      if (res.success) {
        showToast(`Rejected UPI payment request ${req.paymentReference} for ${req.libraryName}.`);
        setReviewNotes((prev) => {
          const next = { ...prev };
          delete next[req.id];
          return next;
        });
      } else {
        showToast(res.error || 'Failed to reject UPI payment.', 'error');
      }
    } finally {
      setProcessingUpiId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Subscription UPI Payment Verification Queue */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-black text-white">
                  Subscription UPI Verification
                </h2>
                {pendingUpiCount > 0 && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    {pendingUpiCount} Pending
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Verify UTR / bank credit on{' '}
                <span className="font-mono text-indigo-300">
                  {platformConfig.upiId || 'Not configured'}
                </span>{' '}
                before approving. Approving automatically activates/renews the subscription and generates the official invoice.
              </p>
            </div>
          </div>

          <select
            value={upiFilter}
            onChange={(e) => setUpiFilter(e.target.value as any)}
            className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-300 shrink-0"
          >
            <option value="pending_verification">Pending Verification ({pendingUpiCount})</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
            <option value="all">All Requests ({subscriptionUpiPayments.length})</option>
          </select>
        </div>

        {filteredUpiRequests.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 bg-slate-950/60 border border-slate-800/70 rounded-2xl">
            No {upiFilter === 'all' ? '' : upiFilter.replace('_', ' ')} subscription UPI requests.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[10px] font-bold uppercase text-slate-400 border-b border-slate-800">
                  <th className="py-3 px-3">Library</th>
                  <th className="py-3 px-3">Selected Plan &amp; Period</th>
                  <th className="py-3 px-3">Base / Discount / GST</th>
                  <th className="py-3 px-3">Final Amount</th>
                  <th className="py-3 px-3">Ref &amp; Transaction ID (UTR)</th>
                  <th className="py-3 px-3">Date &amp; Status</th>
                  <th className="py-3 px-3 text-right">Verify Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {filteredUpiRequests.map((req) => {
                  const isBusy = processingUpiId === req.id;
                  const statusStyle =
                    req.status === 'verified'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : req.status === 'rejected'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                  const linkedInv = req.linkedPaymentId
                    ? subscriptionPayments.find((sp) => sp.id === req.linkedPaymentId)
                    : undefined;

                  return (
                    <tr key={req.id} className="hover:bg-slate-850/40 align-top">
                      <td className="py-3 px-3">
                        <p className="font-bold text-white">{req.libraryName}</p>
                        <p className="text-[10px] font-mono text-slate-400">{req.libraryCode}</p>
                        <p className="text-[10px] text-slate-500">{req.ownerEmail}</p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-bold text-indigo-300">{req.planName}</p>
                        <p className="text-[10px] font-mono text-slate-400">
                          {req.periodStart} → {req.periodEnd}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] space-y-0.5">
                        <p className="text-slate-300">
                          Base: ₹{Number(req.basePrice).toLocaleString('en-IN')}
                        </p>
                        <p className="text-amber-300">
                          Disc: -₹{Number(req.discountAmount || 0).toLocaleString('en-IN')}
                          {req.couponCode ? ` (${req.couponCode})` : ''}
                        </p>
                        <p className="text-slate-400">
                          GST: ₹{Number(req.gstAmount || 0).toLocaleString('en-IN')}
                          {req.gstEnabled ? ` (${req.gstRate}%)` : ' (Off)'}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-black text-emerald-400 text-sm font-mono">
                        ₹{Number(req.finalAmount).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px]">
                        <p className="text-slate-200 font-bold">{req.paymentReference}</p>
                        <p className="text-cyan-300 mt-0.5">
                          UTR: {req.transactionId || 'Not submitted yet'}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="text-[10px] font-mono text-slate-400">
                          {new Date(req.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </p>
                        <span
                          className={`inline-block mt-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${statusStyle}`}
                        >
                          {req.status === 'pending_verification' ? 'Pending' : req.status}
                        </span>
                        {req.reviewNote && (
                          <p className="text-[10px] text-slate-400 mt-1 max-w-[180px]">
                            {req.reviewNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {req.status === 'pending_verification' ? (
                          <div className="flex flex-col items-end gap-1.5 min-w-[170px]">
                            <input
                              type="text"
                              value={reviewNotes[req.id] || ''}
                              onChange={(e) =>
                                setReviewNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                              }
                              placeholder="Optional note / reason..."
                              className="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded-lg text-[11px] text-white placeholder-slate-500"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleApproveUpi(req)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{isBusy ? '...' : 'Approve'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRejectUpi(req)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600 disabled:opacity-50 text-rose-300 hover:text-white text-[11px] font-bold cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                        ) : linkedInv ? (
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice(linkedInv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-[11px] font-bold cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Invoice</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500 font-mono">
                            {req.invoiceNumber || '—'}
                          </span>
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

      {/* Existing Official Subscription Payments & Invoices Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-white">
              Subscription Payments &amp; Invoices ({filtered.length})
            </h2>
            <p className="text-xs text-slate-400">
              Verified subscription invoices, manual entries, discounts, GST breakdown, and immutable billing records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-300"
            >
              <option value="all">All Payment Statuses</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
            <button
              type="button"
              onClick={() => setIsAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Record Manual Payment</span>
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No subscription payment records found yet. Click &ldquo;Record Manual Payment&rdquo; or approve a pending UPI request above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[11px] font-bold uppercase text-slate-400 border-b border-slate-800">
                  <th className="py-3 px-3">Invoice / Date</th>
                  <th className="py-3 px-3">Library</th>
                  <th className="py-3 px-3">Plan &amp; Period</th>
                  <th className="py-3 px-3">Discount &amp; GST</th>
                  <th className="py-3 px-3">Method &amp; UTR / Ref</th>
                  <th className="py-3 px-3">Amount</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-850/50">
                    <td className="py-3 px-3 font-mono">
                      <span className="font-bold text-white block">{p.invoiceNumber}</span>
                      <span className="text-[10px] text-slate-400">{p.paymentDate}</span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-bold text-slate-200 block">{p.libraryName}</span>
                      <span className="text-[10px] font-mono text-slate-400">{p.libraryCode}</span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-indigo-300 block">{p.planName}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {p.periodStart} → {p.periodEnd}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <span className="text-amber-300 block">
                        Disc: -₹{Number(p.discountAmount || 0).toLocaleString('en-IN')}
                        {p.couponCode ? ` (${p.couponCode})` : ''}
                      </span>
                      <span className="text-slate-400 block">
                        GST: ₹{Number(p.gstAmount || 0).toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-200 block">{p.paymentMethod}</span>
                      {p.transactionReference && (
                        <span className="text-[10px] font-mono text-cyan-300">
                          {p.transactionReference}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-black text-emerald-400 font-mono">
                      ₹{Number(p.finalAmount ?? p.amount).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-3">
                      <select
                        value={p.paymentStatus}
                        onChange={async (e) => {
                          await updateSubscriptionPaymentStatus(
                            p.id,
                            e.target.value as SubscriptionPayment['paymentStatus']
                          );
                          showToast(`Updated payment ${p.invoiceNumber} status.`);
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-bold uppercase text-slate-200"
                      >
                        <option value="paid">Paid</option>
                        <option value="pending">Pending</option>
                        <option value="failed">Failed</option>
                        <option value="refunded">Refunded</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-[11px] font-bold transition cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Manual Payment Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 max-w-lg w-full my-auto sm:my-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white mb-4">
              Record Manual Subscription Payment
            </h3>
            <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Library Tenant *</label>
                <select
                  required
                  value={libId}
                  onChange={(e) => handleLibraryChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                >
                  <option value="">Select Library...</option>
                  {libraries.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Plan *</label>
                  <select
                    required
                    value={planId}
                    onChange={(e) => handlePlanChange(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  >
                    {subscriptionPlans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (₹{p.price})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Base Price (₹ INR) *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={basePrice}
                    onChange={(e) => setBasePrice(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-bold"
                  />
                </div>
              </div>

              {/* Coupon / Offer & Discount Calculator */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-amber-300 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5" />
                    Discount, Coupon & GST Breakdown
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyGst}
                      onChange={(e) => setApplyGst(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-900 text-indigo-600"
                    />
                    Apply GST ({gstRate}%)
                  </label>
                </div>

                {applicableOffers.length > 0 && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Quick Select Active Offer</label>
                    <select
                      value={selectedOfferId}
                      onChange={(e) => handleSelectOffer(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-white text-[11px]"
                    >
                      <option value="">-- Manual / No Offer --</option>
                      {applicableOffers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title} ({o.couponCode}) — {o.discountType === 'percentage' ? `${o.discountValue}%` : `₹${o.discountValue}`} OFF
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="Coupon Code (optional)"
                    className="flex-1 px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-amber-300 font-mono uppercase text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCouponCode}
                    className="px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white font-bold text-[11px] cursor-pointer"
                  >
                    Apply
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Discount Type</label>
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-white text-[11px]"
                    >
                      <option value="none">None</option>
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed (₹)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Value ({discountType === 'percentage' ? '%' : '₹'})
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={discountType === 'none'}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-white text-[11px] disabled:opacity-40"
                    />
                  </div>
                </div>

                {applyGst && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">GST Rate (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={gstRate}
                        onChange={(e) => setGstRate(Number(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-white text-[11px]"
                      />
                    </div>
                    <div className="flex items-end pb-1.5">
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={gstInclusive}
                          onChange={(e) => setGstInclusive(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-900 text-indigo-600"
                        />
                        Price is GST Inclusive
                      </label>
                    </div>
                  </div>
                )}

                {/* Live Invoice Summary */}
                <div className="pt-2 border-t border-slate-800 space-y-1 text-[11px] font-mono">
                  <div className="flex justify-between text-slate-400">
                    <span>Base Price</span>
                    <span>₹{liveBreakdown.basePrice.toFixed(2)}</span>
                  </div>
                  {liveBreakdown.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-400">
                      <span>Discount</span>
                      <span>-₹{liveBreakdown.discountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-300">
                    <span>Taxable Amount</span>
                    <span>₹{liveBreakdown.taxableAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>GST {applyGst ? `(${gstRate}% ${gstInclusive ? 'Incl.' : 'Extra'})` : '(Off)'}</span>
                    <span>₹{liveBreakdown.gstAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black text-indigo-300 pt-1 border-t border-slate-800">
                    <span>Final Payable</span>
                    <span>₹{liveBreakdown.finalAmount.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="CARD">Card</option>
                    <option value="ONLINE">Online</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Status</label>
                  <select
                    value={payStatus}
                    onChange={(e) =>
                      setPayStatus(e.target.value as SubscriptionPayment['paymentStatus'])
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Period Start</label>
                  <input
                    type="date"
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Period End</label>
                  <input
                    type="date"
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Transaction Reference / UTR (Optional)
                </label>
                <input
                  type="text"
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="e.g. UTR412890123"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Receipt remarks"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddOpen(false);
                    onClearInitial?.();
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold"
                >
                  Save & Generate Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SubscriptionInvoiceModal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        payment={selectedInvoice}
        platformConfig={platformConfig}
      />
    </div>
  );
};

/* =========================================================
   4. REPORTS VIEW
   ========================================================= */
export const ReportsView: React.FC = () => {
  const { libraries, subscriptions, subscriptionPayments, superAdminStats, platformConfig } =
    useTenant();

  const todayStr = new Date().toISOString().split('T')[0];
  const reminderCutoff = new Date();
  reminderCutoff.setDate(reminderCutoff.getDate() + (platformConfig.expiryReminderDaysBefore || 7));
  const cutoffStr = reminderCutoff.toISOString().split('T')[0];

  const expiryAlerts = libraries.filter((lib) => {
    const sub = subscriptions.find((s) => s.libraryId === lib.id);
    const expiry = sub?.expiryDate || lib.subscriptionExpiryDate || '';
    const status = sub?.status || lib.subscriptionStatus;
    if (!expiry || status === 'cancelled') return false;
    return expiry <= cutoffStr || status === 'expired';
  });

  const exportCsv = (filename: string, rows: string[][]) => {
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportLibrariesCsv = () => {
    const rows = [
      ['Library ID', 'Code', 'Name', 'Owner', 'Email', 'Phone', 'Account Status', 'Plan', 'Sub Status', 'Expiry Date', 'Registered On'],
      ...libraries.map((l) => [
        l.id,
        l.code,
        l.name,
        l.ownerName,
        l.ownerEmail,
        l.phone,
        l.status,
        l.planName || l.plan,
        l.subscriptionStatus || 'active',
        l.subscriptionExpiryDate || '',
        l.createdAt,
      ]),
    ];
    exportCsv(`librarypro_tenants_${todayStr}.csv`, rows);
  };

  const exportPaymentsCsv = () => {
    const rows = [
      [
        'Invoice',
        'Receipt',
        'Library',
        'Code',
        'Plan',
        'Base Price INR',
        'Discount INR',
        'Coupon',
        'Taxable Amount INR',
        'GST Rate %',
        'GST Amount INR',
        'Final Amount INR',
        'Method',
        'Status',
        'Date',
        'Period Start',
        'Period End',
        'Reference',
      ],
      ...subscriptionPayments.map((p) => [
        p.invoiceNumber,
        p.receiptNumber,
        p.libraryName,
        p.libraryCode,
        p.planName,
        String(p.basePrice ?? p.amount),
        String(p.discountAmount ?? 0),
        p.couponCode || '',
        String(p.taxableAmount ?? p.amount),
        String(p.gstEnabled ? p.gstRate ?? 0 : 0),
        String(p.gstAmount ?? 0),
        String(p.finalAmount ?? p.amount),
        p.paymentMethod,
        p.paymentStatus,
        p.paymentDate,
        p.periodStart,
        p.periodEnd,
        p.transactionReference || '',
      ]),
    ];
    exportCsv(`librarypro_saas_payments_${todayStr}.csv`, rows);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold uppercase text-slate-400">Total Registered Libraries</p>
          <p className="text-2xl font-black text-white mt-2">{superAdminStats.totalLibraries}</p>
        </div>
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold uppercase text-cyan-400">Free Trial Libraries</p>
          <p className="text-2xl font-black text-cyan-400 mt-2">{superAdminStats.freeTrialLibraries}</p>
        </div>
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold uppercase text-emerald-400">Active Subscriptions</p>
          <p className="text-2xl font-black text-emerald-400 mt-2">{superAdminStats.activeSubscriptions}</p>
        </div>
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold uppercase text-rose-400">Expired Subscriptions</p>
          <p className="text-2xl font-black text-rose-400 mt-2">{superAdminStats.expiredSubscriptions}</p>
        </div>
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold uppercase text-slate-400">Total Subscription Revenue</p>
          <p className="text-2xl font-black text-emerald-400 mt-2">
            ₹{superAdminStats.totalSubscriptionRevenue.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold uppercase text-amber-400">Discount Given</p>
          <p className="text-2xl font-black text-amber-400 mt-2">
            ₹{superAdminStats.totalDiscountGiven.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold uppercase text-indigo-400">GST Collected</p>
          <p className="text-2xl font-black text-indigo-400 mt-2">
            ₹{superAdminStats.totalGstCollected.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold uppercase text-orange-400">Upcoming Renewals</p>
          <p className="text-2xl font-black text-orange-400 mt-2">
            {superAdminStats.upcomingRenewalsCount}
          </p>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-black text-white">Export Platform CSV Reports</h3>
          <p className="text-xs text-slate-400">
            Download live Firestore snapshots of all registered libraries and SaaS billing history.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={exportLibrariesCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Libraries CSV</span>
          </button>
          <button
            type="button"
            onClick={exportPaymentsCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export SaaS Payments CSV</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================================================
   5. PLATFORM ACTIVITY LOGS VIEW
   ========================================================= */
export const ActivityLogsView: React.FC = () => {
  const { platformLogs } = useTenant();
  const [search, setSearch] = useState('');

  const filtered = platformLogs.filter((log) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      log.action.toLowerCase().includes(q) ||
      log.description.toLowerCase().includes(q) ||
      log.userName.toLowerCase().includes(q) ||
      log.libraryId.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-white">Platform Audit & Activity Logs ({filtered.length})</h2>
          <p className="text-xs text-slate-400">
            Immutable audit trail across Super Admin actions and tenant operations.
          </p>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search action, user, libraryId..."
          className="px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 w-full sm:w-64"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-500">No activity logs recorded yet.</div>
      ) : (
        <div className="divide-y divide-slate-800/60 max-h-[600px] overflow-y-auto">
          {filtered.slice(0, 100).map((log) => (
            <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 sm:gap-4 text-xs">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300">
                    {log.action}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">{log.libraryId}</span>
                </div>
                <p className="text-slate-200 mt-1">{log.description}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Actor: {log.userName} ({log.userRole})
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500 shrink-0">
                {new Date(log.timestamp).toLocaleString('en-IN', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* =========================================================
   6. PLATFORM SETTINGS VIEW
   ========================================================= */
export const PlatformSettingsView: React.FC<{ showToast: ToastFn }> = ({ showToast }) => {
  const { platformConfig, updatePlatformConfig } = useTenant();
  const [form, setForm] = useState<PlatformSaaSConfig>(platformConfig);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    setForm(platformConfig);
  }, [platformConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updatePlatformConfig(form);
      showToast('Platform SaaS policies & billing details saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl animate-fade-in">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
        <h3 className="text-base font-black text-white">Company & Official Invoice Branding</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-300 mb-1">Company Legal Name</label>
            <input
              type="text"
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-300 mb-1">GST Number (Optional)</label>
            <input
              type="text"
              value={form.gstNumber || ''}
              onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-300 mb-1">Company Address</label>
            <input
              type="text"
              value={form.companyAddress}
              onChange={(e) => setForm({ ...form, companyAddress: e.target.value })}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-300 mb-1">Support Email</label>
            <input
              type="email"
              value={form.supportEmail}
              onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-300 mb-1">Support Phone</label>
            <input
              type="text"
              value={form.supportPhone}
              onChange={(e) => setForm({ ...form, supportPhone: e.target.value })}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
            />
          </div>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
        <h3 className="text-base font-black text-white">Free Trial & Global GST Configuration</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-300 mb-1">
              Default Free Trial Duration (Days)
            </label>
            <input
              type="number"
              min={1}
              max={180}
              value={form.defaultFreeTrialDays ?? 15}
              onChange={(e) =>
                setForm({ ...form, defaultFreeTrialDays: Math.max(1, Number(e.target.value) || 15) })
              }
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-bold"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Every newly registered library receives this free trial automatically.
            </p>
          </div>
          <div>
            <label className="block font-semibold text-slate-300 mb-1">
              Default GST Rate (%)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step={0.5}
              value={form.gstRate ?? 18}
              onChange={(e) => setForm({ ...form, gstRate: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-bold"
            />
          </div>
        </div>

        <div className="space-y-2.5 pt-2 text-xs">
          <label className="flex items-center gap-2.5 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.gstEnabled)}
              onChange={(e) => setForm({ ...form, gstEnabled: e.target.checked })}
              className="rounded border-slate-700 bg-slate-950 text-indigo-600"
            />
            <span>Enable GST on Subscription Invoices & Billing</span>
          </label>
          <label className="flex items-center gap-2.5 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.gstInclusive)}
              onChange={(e) => setForm({ ...form, gstInclusive: e.target.checked })}
              className="rounded border-slate-700 bg-slate-950 text-indigo-600"
            />
            <span>Plan Prices are GST Inclusive (uncheck if GST is added extra on top)</span>
          </label>
          <label className="flex items-center gap-2.5 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.showPriceWithGst !== false}
              onChange={(e) => setForm({ ...form, showPriceWithGst: e.target.checked })}
              className="rounded border-slate-700 bg-slate-950 text-indigo-600"
            />
            <span>Show Prices WITH GST on Plan Cards (uncheck to display base price without GST)</span>
          </label>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
        <h3 className="text-base font-black text-white">Default Expiry Reminders & Restrictions</h3>
        <div className="text-xs space-y-3">
          <div className="max-w-xs">
            <label className="block font-semibold text-slate-300 mb-1">
              Show Expiry Alerts (Days Before Expiry)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={form.expiryReminderDaysBefore}
              onChange={(e) =>
                setForm({ ...form, expiryReminderDaysBefore: Number(e.target.value) || 7 })
              }
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
            />
          </div>

          <div className="space-y-2 pt-2">
            {(
              [
                ['allowReadOnly', 'Allow Read-Only Login when Expired'],
                ['blockBookIssues', 'Block Book Issues & Catalog Edits on Expiry'],
                ['blockStudentAdmissions', 'Block Student Admissions on Expiry'],
                ['blockSeatChanges', 'Block Seat Changes on Expiry'],
                ['blockFeeCollection', 'Block Fee Collection on Expiry'],
                ['blockStaffChanges', 'Block Staff & Settings Edits on Expiry'],
              ] as [keyof AccessRestrictions, string][]
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.defaultExpiredRestrictions[key])}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      defaultExpiredRestrictions: {
                        ...form.defaultExpiredRestrictions,
                        [key]: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-slate-700 bg-slate-950 text-indigo-600"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Platform Settings'}
        </button>
      </div>
    </form>
  );
};
