import React, { useState, useMemo } from 'react';
import { X, CreditCard, Receipt, Tag } from 'lucide-react';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { useApp } from '../../context/AppContext';
import { RRStudent, RRDiscountType } from '../../types/readingRoom';
import { calculatePricingBreakdown, isOfferActiveForPlan, formatInr } from '../../lib/pricing';

interface FeeCollectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedStudent?: RRStudent | null;
  onSuccess: (receipt: any) => void;
}

export const FeeCollectionModal: React.FC<FeeCollectionModalProps> = ({
  isOpen,
  onClose,
  preselectedStudent,
  onSuccess,
}) => {
  const { students, plans, offers, collectFee } = useReadingRoom();
  const { settings, addToast } = useApp();

  const [selectedStudentId, setSelectedStudentId] = useState<string>(preselectedStudent?.id || '');
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [baseAmount, setBaseAmount] = useState<number>(0);
  const [selectedOfferId, setSelectedOfferId] = useState<string>('');
  const [discountType, setDiscountType] = useState<RRDiscountType>('none');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [amount, setAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'ONLINE' | 'CARD'>('UPI');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const gstEnabled = Boolean(settings.studentGstEnabled);
  const gstRate = Number(settings.studentGstRate ?? 18);
  const gstInclusive = Boolean(settings.studentGstInclusive);

  const applyStudentDefaults = (stu: RRStudent) => {
    setSelectedStudentId(stu.id);
    setSelectedPlanId(stu.planId);
    const defaultBase = stu.dueAmount > 0 ? stu.dueAmount : stu.feeAmount;
    setBaseAmount(defaultBase);
    setSelectedOfferId('');
    if (stu.specialDiscountType && stu.specialDiscountType !== 'none' && (stu.specialDiscountValue || 0) > 0) {
      setDiscountType(stu.specialDiscountType);
      setDiscountValue(stu.specialDiscountValue || 0);
    } else {
      setDiscountType('none');
      setDiscountValue(0);
    }
  };

  // Sync state when preselectedStudent changes or modal opens
  React.useEffect(() => {
    if (!isOpen) return;
    if (preselectedStudent) {
      applyStudentDefaults(preselectedStudent);
    } else if (students.length > 0 && !selectedStudentId) {
      applyStudentDefaults(students[0]);
    }
  }, [preselectedStudent, isOpen, students]);

  const currentStudent = students.find((s) => s.id === selectedStudentId);
  const applicableOffers = useMemo(
    () => offers.filter((o) => isOfferActiveForPlan(o, selectedPlanId)),
    [offers, selectedPlanId]
  );
  const selectedOffer = offers.find((o) => o.id === selectedOfferId) || null;

  const breakdown = useMemo(
    () =>
      calculatePricingBreakdown({
        basePrice: baseAmount,
        discountType,
        discountValue,
        gstEnabled,
        gstRate,
        gstInclusive,
      }),
    [baseAmount, discountType, discountValue, gstEnabled, gstRate, gstInclusive]
  );

  // Keep Paying Amount synced with calculated final amount whenever base/discount/GST changes
  React.useEffect(() => {
    setAmount(breakdown.finalAmount);
  }, [breakdown.finalAmount]);

  const handleStudentChange = (sId: string) => {
    const stu = students.find((s) => s.id === sId);
    if (stu) {
      applyStudentDefaults(stu);
    } else {
      setSelectedStudentId(sId);
    }
  };

  const handlePlanChange = (pId: string) => {
    setSelectedPlanId(pId);
    setSelectedOfferId('');
    const pl = plans.find((p) => p.id === pId);
    if (pl) {
      setBaseAmount(pl.fee);
    }
  };

  const handleOfferChange = (oId: string) => {
    setSelectedOfferId(oId);
    const offer = offers.find((o) => o.id === oId);
    if (offer) {
      setDiscountType(offer.discountType);
      setDiscountValue(offer.discountValue);
    } else if (
      currentStudent?.specialDiscountType &&
      currentStudent.specialDiscountType !== 'none'
    ) {
      setDiscountType(currentStudent.specialDiscountType);
      setDiscountValue(currentStudent.specialDiscountValue || 0);
    } else {
      setDiscountType('none');
      setDiscountValue(0);
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStudent) {
      addToast({ type: 'error', title: 'Select Student', message: 'Please select a student to collect fee.' });
      return;
    }
    if (amount <= 0) {
      addToast({ type: 'error', title: 'Invalid Amount', message: 'Payment amount must be greater than zero.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await collectFee({
        studentId: currentStudent.id,
        amount,
        baseAmount: breakdown.basePrice,
        discount: breakdown.discountAmount,
        discountType: breakdown.discountType,
        discountValue: breakdown.discountValue,
        offerId: selectedOffer?.id || '',
        offerName: selectedOffer?.title || (discountType !== 'none' && currentStudent.specialDiscountNote ? currentStudent.specialDiscountNote : ''),
        offerCode: selectedOffer?.code || '',
        gstEnabled: breakdown.gstEnabled,
        gstRate: breakdown.gstRate,
        gstInclusive: breakdown.gstInclusive,
        paymentMethod,
        planId: selectedPlanId,
        notes,
      });

      if (!res.success) {
        addToast({ type: 'error', title: 'Payment Failed', message: res.error });
      } else {
        addToast({
          type: 'success',
          title: 'Fee Collected',
          message: `Recorded payment of ${formatInr(amount, true)} for ${currentStudent.name}.`,
        });
        onSuccess(res.receipt);
        onClose();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message || 'Failed to collect fee.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[92dvh] my-auto flex flex-col overflow-hidden border border-slate-200 animate-scale-in">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 rounded-xl">
              <Receipt className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-base tracking-tight">Collect Fee & Issue Receipt</h3>
              <p className="text-xs text-slate-300">फीस जमा करें व रसीद बनाएं</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {/* Select Student */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Select Student (छात्र चुनें) *
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => handleStudentChange(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.studentId}) — Seat: {s.allottedSeatNumber || 'None'} | Due: {settings.currencySymbol || '₹'}{s.dueAmount}
                </option>
              ))}
            </select>
          </div>

          {/* Student Status Summary Card */}
          {currentStudent && (
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Current Plan:</span>
                <span className="font-bold text-slate-900">{currentStudent.planName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Current Expiry:</span>
                <span
                  className={`font-mono font-bold ${
                    currentStudent.status === 'expired' ? 'text-rose-600' : 'text-indigo-700'
                  }`}
                >
                  {new Date(currentStudent.expiryDate).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}{' '}
                  ({currentStudent.status})
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Pending Due Amount:</span>
                <span className="font-bold text-rose-600 font-mono text-sm">
                  {settings.currencySymbol || '₹'}
                  {currentStudent.dueAmount.toFixed(2)}
                </span>
              </div>
              {currentStudent.specialDiscountType &&
                currentStudent.specialDiscountType !== 'none' &&
                (currentStudent.specialDiscountValue || 0) > 0 && (
                  <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                    <span className="text-emerald-700 font-bold">Student Special Discount:</span>
                    <span className="font-bold text-emerald-700">
                      {currentStudent.specialDiscountType === 'percentage'
                        ? `${currentStudent.specialDiscountValue}%`
                        : formatInr(currentStudent.specialDiscountValue || 0)}
                      {currentStudent.specialDiscountNote ? ` (${currentStudent.specialDiscountNote})` : ''}
                    </span>
                  </div>
                )}
            </div>
          )}

          {/* Membership Plan renewal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Plan To Renew / Pay For (प्लान)
              </label>
              <select
                value={selectedPlanId}
                onChange={(e) => handlePlanChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — ₹{p.fee} ({p.durationDays}d)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Base Fee ({settings.currencySymbol || '₹'}) *
              </label>
              <input
                type="number"
                min={0}
                required
                value={baseAmount}
                onChange={(e) => setBaseAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Active Offer Selection */}
          {applicableOffers.length > 0 && (
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 mb-1">
                <Tag className="w-3.5 h-3.5 text-amber-600" />
                Apply Festival / Special Offer
              </label>
              <select
                value={selectedOfferId}
                onChange={(e) => handleOfferChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-amber-50/40 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="">-- No Offer Selected --</option>
                {applicableOffers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title} {o.code ? `(${o.code})` : ''} —{' '}
                    {o.discountType === 'percentage' ? `${o.discountValue}% OFF` : `₹${o.discountValue} OFF`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Discount Type & Value */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Discount Type
              </label>
              <select
                value={discountType}
                onChange={(e) => {
                  const val = e.target.value as RRDiscountType;
                  setDiscountType(val);
                  if (val === 'none') setDiscountValue(0);
                  setSelectedOfferId('');
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                <option value="none">No Discount</option>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Amount (₹)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Discount ({discountType === 'percentage' ? '%' : '₹'})
              </label>
              <input
                type="number"
                min={0}
                max={discountType === 'percentage' ? 100 : undefined}
                disabled={discountType === 'none'}
                value={discountValue}
                onChange={(e) => {
                  setDiscountValue(Number(e.target.value));
                  setSelectedOfferId('');
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Paying Amount ({settings.currencySymbol || '₹'}) *
              </label>
              <input
                type="number"
                min={1}
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-emerald-400 bg-emerald-50/40 text-xs font-black text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Live GST & Discount Breakdown Box */}
          <div className="bg-slate-900 text-white rounded-xl p-3.5 text-xs space-y-1 font-mono">
            <div className="flex justify-between">
              <span className="text-slate-400">Base Fee:</span>
              <span>{formatInr(breakdown.basePrice, true)}</span>
            </div>
            {breakdown.discountAmount > 0 && (
              <div className="flex justify-between text-amber-300">
                <span>
                  Discount{selectedOffer?.code ? ` (${selectedOffer.code})` : ''}:
                </span>
                <span>-{formatInr(breakdown.discountAmount, true)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-400">Taxable Amount:</span>
              <span>{formatInr(breakdown.taxableAmount, true)}</span>
            </div>
            {breakdown.gstEnabled && breakdown.gstRate > 0 && (
              <div className="flex justify-between text-indigo-300">
                <span>
                  GST ({breakdown.gstRate}% {breakdown.gstInclusive ? 'Incl.' : 'Extra'}):
                </span>
                <span>{formatInr(breakdown.gstAmount, true)}</span>
              </div>
            )}
            <div className="flex justify-between pt-1.5 border-t border-slate-700 font-black text-emerald-400 text-sm">
              <span>Net Payable:</span>
              <span>{formatInr(breakdown.finalAmount, true)}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Payment Mode (माध्यम) *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['UPI', 'CASH', 'CARD', 'ONLINE'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentMethod(mode)}
                  className={`py-2 text-xs font-bold rounded-xl border cursor-pointer transition text-center ${
                    paymentMethod === mode
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Payment Remarks (टिप्पणी / रसीद विवरण)
            </label>
            <input
              type="text"
              placeholder="e.g. Monthly fee paid via GPay, UTR #483920..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Footer Submit */}
          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer transition shadow-md active:scale-98"
            >
              <CreditCard className="w-4 h-4" />
              {isSubmitting ? 'Recording...' : 'Collect & Generate Receipt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
