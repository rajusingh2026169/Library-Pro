import React, { useState } from 'react';
import {
  Tag,
  Plus,
  Edit,
  Trash2,
  Percent,
  IndianRupee,
  Calendar,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { SubscriptionOffer } from '../../types';

interface ToastFn {
  (msg: string, type?: 'success' | 'error'): void;
}

export const SubscriptionOffersView: React.FC<{ showToast: ToastFn }> = ({ showToast }) => {
  const {
    subscriptionOffers,
    subscriptionPlans,
    saveSubscriptionOffer,
    toggleSubscriptionOfferStatus,
    deleteSubscriptionOffer,
  } = useTenant();

  const today = new Date().toISOString().split('T')[0];
  const nextMonth = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  })();

  const [editing, setEditing] = useState<Partial<SubscriptionOffer> | null>(null);
  const [applyAll, setApplyAll] = useState(true);
  const [saving, setSaving] = useState(false);

  const openNew = () => {
    setEditing({
      title: '',
      couponCode: '',
      discountType: 'percentage',
      discountValue: 10,
      startDate: today,
      endDate: nextMonth,
      applicablePlanIds: ['all'],
      description: '',
      status: 'active',
    });
    setApplyAll(true);
  };

  const openEdit = (offer: SubscriptionOffer) => {
    setEditing(offer);
    setApplyAll(!offer.applicablePlanIds?.length || offer.applicablePlanIds.includes('all'));
  };

  const toggleTargetPlan = (planId: string) => {
    if (!editing) return;
    const current = (editing.applicablePlanIds || []).filter((id) => id !== 'all');
    const next = current.includes(planId)
      ? current.filter((id) => id !== planId)
      : [...current, planId];
    setEditing({ ...editing, applicablePlanIds: next });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.title?.trim()) return;
    if (!editing.couponCode?.trim()) {
      showToast('Please enter a coupon code (e.g. WELCOME20).', 'error');
      return;
    }
    if (!applyAll && (!editing.applicablePlanIds || editing.applicablePlanIds.length === 0)) {
      showToast('Select at least one plan or choose "All Plans".', 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await saveSubscriptionOffer({
        id: editing.id,
        title: editing.title.trim(),
        couponCode: editing.couponCode.trim().toUpperCase(),
        discountType: editing.discountType || 'percentage',
        discountValue: Number(editing.discountValue) || 0,
        startDate: editing.startDate || today,
        endDate: editing.endDate || nextMonth,
        applicablePlanIds: applyAll ? ['all'] : editing.applicablePlanIds || ['all'],
        description: editing.description?.trim() || '',
        status: editing.status || 'active',
      });
      if (res.success) {
        showToast(`Saved offer "${editing.title}" (${editing.couponCode.toUpperCase()}).`);
        setEditing(null);
      } else {
        showToast(res.error || 'Failed to save offer', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const getPlanLabel = (ids?: string[]) => {
    if (!ids || ids.length === 0 || ids.includes('all')) return 'All Plans';
    return ids
      .map((id) => subscriptionPlans.find((p) => p.id === id)?.name || id)
      .join(', ');
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6">
        <div>
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <Tag className="w-5 h-5 text-amber-400" />
            <span>Discounts, Offers & Coupon Codes ({subscriptionOffers.length})</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Create percentage or fixed-amount coupon codes with start/end validity dates for specific plans or all plans.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Create Offer / Coupon</span>
        </button>
      </div>

      {subscriptionOffers.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-12 text-center space-y-3">
          <Tag className="w-10 h-10 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-slate-300">No subscription offers created yet</p>
          <p className="text-xs text-slate-500">
            Create coupon codes like <span className="font-mono text-amber-400">LAUNCH20</span> or festival offers to apply during billing.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {subscriptionOffers.map((offer) => {
            const isExpired = offer.endDate < today;
            const isUpcoming = offer.startDate > today;
            return (
              <div
                key={offer.id}
                className="bg-slate-900 border border-slate-800 rounded-3xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-black px-3 py-1 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      <Tag className="w-3.5 h-3.5" />
                      {offer.couponCode}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                        offer.status !== 'active'
                          ? 'bg-slate-800 text-slate-400'
                          : isExpired
                          ? 'bg-rose-500/20 text-rose-300'
                          : isUpcoming
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {offer.status !== 'active'
                        ? 'Disabled'
                        : isExpired
                        ? 'Expired'
                        : isUpcoming
                        ? 'Scheduled'
                        : 'Active'}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-black text-white">{offer.title}</h3>
                    <p className="text-2xl font-black text-emerald-400 mt-1 flex items-center gap-1">
                      {offer.discountType === 'percentage' ? (
                        <>
                          {offer.discountValue}% <span className="text-xs font-semibold text-slate-400">OFF</span>
                        </>
                      ) : (
                        <>
                          ₹{offer.discountValue} <span className="text-xs font-semibold text-slate-400">OFF</span>
                        </>
                      )}
                    </p>
                    {offer.description && (
                      <p className="text-[11px] text-slate-400 mt-1">{offer.description}</p>
                    )}
                  </div>

                  <div className="space-y-1.5 text-[11px] text-slate-300 pt-2 border-t border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span className="font-mono">
                        {offer.startDate} → {offer.endDate}
                      </span>
                    </div>
                    <div>
                      Applies to: <strong className="text-indigo-300">{getPlanLabel(offer.applicablePlanIds)}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => openEdit(offer)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleSubscriptionOfferStatus(offer.id);
                      showToast(`Updated status for "${offer.title}".`);
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-indigo-600 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                  >
                    {offer.status === 'active' ? (
                      <span className="inline-flex items-center gap-1">
                        <XCircle className="w-3.5 h-3.5" /> Off
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> On
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteSubscriptionOffer(offer.id);
                      showToast(`Deleted offer "${offer.title}".`);
                    }}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-rose-900 text-rose-400 cursor-pointer"
                    title="Delete Offer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Offer Create/Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 max-w-lg w-full my-auto sm:my-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-black text-white mb-4">
              {editing.id ? 'Edit Offer / Coupon' : 'Create Offer / Coupon'}
            </h3>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Offer Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Festival Launch Offer"
                    value={editing.title || ''}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Coupon Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. FEST20"
                    value={editing.couponCode || ''}
                    onChange={(e) =>
                      setEditing({ ...editing, couponCode: e.target.value.toUpperCase() })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-amber-300 font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Discount Type</label>
                  <select
                    value={editing.discountType || 'percentage'}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        discountType: e.target.value as 'percentage' | 'fixed',
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Discount Value ({editing.discountType === 'fixed' ? '₹' : '%'}) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
                      {editing.discountType === 'fixed' ? (
                        <IndianRupee className="w-3.5 h-3.5" />
                      ) : (
                        <Percent className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={editing.discountType === 'percentage' ? 100 : undefined}
                      required
                      value={editing.discountValue ?? 0}
                      onChange={(e) =>
                        setEditing({ ...editing, discountValue: Number(e.target.value) })
                      }
                      className="w-full pl-8 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={editing.startDate || today}
                    onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={editing.endDate || nextMonth}
                    onChange={(e) => setEditing({ ...editing, endDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                <label className="flex items-center gap-2 font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyAll}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setApplyAll(next);
                      setEditing({
                        ...editing,
                        applicablePlanIds: next ? ['all'] : [],
                      });
                    }}
                    className="rounded border-slate-700 bg-slate-900 text-indigo-600"
                  />
                  <span>Apply to All Subscription Plans</span>
                </label>

                {!applyAll && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {subscriptionPlans.map((p) => {
                      const selected = (editing.applicablePlanIds || []).includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggleTargetPlan(p.id)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition ${
                            selected
                              ? 'bg-indigo-600 text-white border-indigo-500'
                              : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                          }`}
                        >
                          {p.name} (₹{p.price})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Optional details shown to library owners"
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
