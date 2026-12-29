import React, { useState } from 'react';
import {
  CreditCard,
  ShieldAlert,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Calendar,
  Building2,
  Users,
  BookOpen,
  Armchair,
  Mail,
  Sparkles,
  Tag,
  Percent,
  Smartphone,
  QrCode,
  Copy,
  Check,
  X,
  Lock,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { SubscriptionPayment, SubscriptionPlan, SubscriptionUpiPayment, UpiAppChoice } from '../../types';
import {
  calculatePricingBreakdown,
  getPlanDisplayPrice,
  isOfferActiveForPlan,
  formatInr,
} from '../../lib/pricing';
import {
  isValidUpiId,
  normalizeUpiId,
  buildUpiPaymentUri,
  generateSubscriptionPaymentReference,
  getSubscriptionPeriodDates,
} from '../../lib/upi';
import { QRCodeView } from '../common/QRCodeView';
import { SubscriptionInvoiceModal } from '../superAdmin/SubscriptionInvoiceModal';

export const OwnerSubscriptionView: React.FC = () => {
  const {
    currentLibrary,
    currentSubscription,
    subscriptionPlans,
    subscriptionOffers,
    subscriptionPayments,
    subscriptionUpiPayments,
    platformConfig,
    tenantAccess,
    exportLibraryBundle,
    submitSubscriptionUpiPayment,
    updateSubscriptionUpiTxnId,
  } = useTenant();

  const [selectedInvoice, setSelectedInvoice] = useState<SubscriptionPayment | null>(null);
  const [exporting, setExporting] = useState(false);

  // Subscription UPI Checkout Modal State
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlan | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [appChoice, setAppChoice] = useState<UpiAppChoice>('any');
  const [selectedOfferId, setSelectedOfferId] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [useSpecialDiscount, setUseSpecialDiscount] = useState(true);
  const [txnIdInput, setTxnIdInput] = useState('');
  const [submittingUpi, setSubmittingUpi] = useState(false);
  const [checkoutFeedback, setCheckoutFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [showQrPanel, setShowQrPanel] = useState(true);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Inline UTR editing for existing pending requests
  const [pendingUtrDrafts, setPendingUtrDrafts] = useState<Record<string, string>>({});
  const [savingUtrId, setSavingUtrId] = useState<string | null>(null);
  const [inlineNotice, setInlineNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  if (!currentLibrary) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
        No library tenant record loaded for this account.
      </div>
    );
  }

  const activePlan =
    subscriptionPlans.find(
      (p) => p.id === (currentSubscription?.planId || currentLibrary.planId)
    ) || null;

  const myPayments = subscriptionPayments.filter((p) => p.libraryId === currentLibrary.id);
  const myUpiRequests = subscriptionUpiPayments.filter((p) => p.libraryId === currentLibrary.id);
  const pendingUpiCount = myUpiRequests.filter((p) => p.status === 'pending_verification').length;

  const superAdminUpiId = normalizeUpiId(platformConfig.upiId);
  const superAdminPayeeName = (platformConfig.upiPayeeName || 'LibraryPro').trim() || 'LibraryPro';
  const superAdminUpiEnabled = platformConfig.upiEnabled !== false;
  const isSuperAdminUpiReady = superAdminUpiEnabled && Boolean(superAdminUpiId) && isValidUpiId(superAdminUpiId);

  const handleExportBackup = async () => {
    setExporting(true);
    try {
      const jsonStr = await exportLibraryBundle(currentLibrary.id);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${currentLibrary.code}_full_backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const activeOffers = subscriptionOffers.filter((offer) => isOfferActiveForPlan(offer));
  const activePlans = subscriptionPlans
    .filter((p) => p.status === 'active')
    .sort((a, b) => a.durationDays - b.durationDays);

  const specialDiscountType =
    currentSubscription?.specialDiscountType || currentLibrary.specialDiscountType || 'none';
  const specialDiscountValue =
    currentSubscription?.specialDiscountValue ?? currentLibrary.specialDiscountValue ?? 0;
  const hasSpecialDiscount = specialDiscountType !== 'none' && specialDiscountValue > 0;

  const openCheckoutForPlan = (plan: SubscriptionPlan, prefillCoupon?: string) => {
    setCheckoutPlan(plan);
    setPaymentRef(generateSubscriptionPaymentReference(currentLibrary.code, plan.name));
    setAppChoice('any');
    setTxnIdInput('');
    setCheckoutFeedback(null);
    setShowQrPanel(true);

    if (prefillCoupon) {
      const matching = subscriptionOffers.find(
        (o) =>
          o.couponCode.toUpperCase() === prefillCoupon.toUpperCase() &&
          isOfferActiveForPlan(o, plan.id)
      );
      if (matching) {
        setSelectedOfferId(matching.id);
        setCouponInput(matching.couponCode);
        setAppliedCoupon(matching.couponCode);
        setUseSpecialDiscount(false);
        return;
      }
    }

    setSelectedOfferId('');
    setCouponInput('');
    setAppliedCoupon('');
    setUseSpecialDiscount(hasSpecialDiscount);
  };

  const closeCheckout = () => {
    setCheckoutPlan(null);
    setCheckoutFeedback(null);
    setTxnIdInput('');
  };

  // Live checkout calculation using ONLY Super Admin platform pricing, offers & GST config
  const applicableOffersForCheckout = checkoutPlan
    ? subscriptionOffers.filter((o) => isOfferActiveForPlan(o, checkoutPlan.id))
    : [];
  const selectedOfferObj = applicableOffersForCheckout.find((o) => o.id === selectedOfferId) || null;

  const effectiveDiscountType: 'none' | 'percentage' | 'fixed' = selectedOfferObj
    ? selectedOfferObj.discountType
    : useSpecialDiscount && hasSpecialDiscount
    ? specialDiscountType
    : 'none';
  const effectiveDiscountValue = selectedOfferObj
    ? selectedOfferObj.discountValue
    : useSpecialDiscount && hasSpecialDiscount
    ? specialDiscountValue
    : 0;

  const checkoutBreakdown = calculatePricingBreakdown({
    basePrice: checkoutPlan?.price ?? 0,
    discountType: effectiveDiscountType,
    discountValue: effectiveDiscountValue,
    gstEnabled: Boolean(platformConfig.gstEnabled),
    gstRate: Number(platformConfig.gstRate ?? 18),
    gstInclusive: Boolean(platformConfig.gstInclusive),
  });

  const checkoutPeriod = checkoutPlan
    ? getSubscriptionPeriodDates(
        currentSubscription?.expiryDate || currentLibrary.subscriptionExpiryDate,
        checkoutPlan.durationDays,
        tenantAccess.isTrial
      )
    : { periodStart: '', periodEnd: '' };

  const checkoutUpiUri =
    checkoutPlan && isSuperAdminUpiReady && checkoutBreakdown.finalAmount > 0
      ? buildUpiPaymentUri({
          upiId: superAdminUpiId,
          payeeName: superAdminPayeeName,
          amount: checkoutBreakdown.finalAmount,
          note: `${currentLibrary.code} ${checkoutPlan.name} (${checkoutPeriod.periodStart} to ${checkoutPeriod.periodEnd})`,
          transactionRef: paymentRef || `LPSUB-${currentLibrary.code}`,
          appChoice,
        })
      : '';

  const checkoutQrUri =
    checkoutPlan && isSuperAdminUpiReady && checkoutBreakdown.finalAmount > 0
      ? buildUpiPaymentUri({
          upiId: superAdminUpiId,
          payeeName: superAdminPayeeName,
          amount: checkoutBreakdown.finalAmount,
          note: `${currentLibrary.code} ${checkoutPlan.name} (${checkoutPeriod.periodStart} to ${checkoutPeriod.periodEnd})`,
          transactionRef: paymentRef || `LPSUB-${currentLibrary.code}`,
          appChoice: 'any',
        })
      : '';

  const handleApplyCouponInModal = () => {
    if (!checkoutPlan) return;
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setSelectedOfferId('');
      setAppliedCoupon('');
      setCheckoutFeedback(null);
      return;
    }
    const found = subscriptionOffers.find(
      (o) => o.couponCode.toUpperCase() === code && isOfferActiveForPlan(o, checkoutPlan.id)
    );
    if (!found) {
      setCheckoutFeedback({
        type: 'error',
        message: `Coupon "${code}" is invalid, expired, or not valid for ${checkoutPlan.name}.`,
      });
      return;
    }
    setSelectedOfferId(found.id);
    setAppliedCoupon(found.couponCode);
    setUseSpecialDiscount(false);
    setCheckoutFeedback({
      type: 'success',
      message: `Applied coupon "${found.couponCode}" — ${
        found.discountType === 'percentage' ? `${found.discountValue}%` : formatInr(found.discountValue)
      } OFF!`,
    });
  };

  const handleCopySuperAdminUpi = () => {
    if (!superAdminUpiId) return;
    navigator.clipboard.writeText(superAdminUpiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  };

  const handleLaunchUpiAndSubmit = async (launchApp: boolean) => {
    if (!checkoutPlan) return;
    if (!isSuperAdminUpiReady) {
      setCheckoutFeedback({
        type: 'error',
        message: !superAdminUpiEnabled
          ? 'LibraryPro subscription UPI payments are currently paused.'
          : 'Super Admin UPI ID is not configured yet. Please contact support.',
      });
      return;
    }
    if (checkoutBreakdown.finalAmount <= 0) {
      setCheckoutFeedback({
        type: 'error',
        message: 'Final payable amount must be greater than ₹0 for a UPI payment.',
      });
      return;
    }

    setSubmittingUpi(true);
    setCheckoutFeedback(null);
    try {
      const refToUse = paymentRef || generateSubscriptionPaymentReference(currentLibrary.code, checkoutPlan.name);
      const docId = `subupi_${currentLibrary.id}_${Date.now()}`;
      const res = await submitSubscriptionUpiPayment({
        id: docId,
        libraryId: currentLibrary.id,
        libraryName: currentLibrary.name,
        libraryCode: currentLibrary.code,
        ownerName: currentLibrary.ownerName,
        ownerEmail: currentLibrary.ownerEmail,
        subscriptionId: currentSubscription?.id || currentLibrary.subscriptionId || `sub_${currentLibrary.id}`,
        planId: checkoutPlan.id,
        planName: checkoutPlan.name,
        billingCycle: checkoutPlan.billingCycle,
        durationDays: checkoutPlan.durationDays,
        basePrice: checkoutBreakdown.basePrice,
        discountType: checkoutBreakdown.discountType,
        discountValue: checkoutBreakdown.discountValue,
        discountAmount: checkoutBreakdown.discountAmount,
        ...(appliedCoupon ? { couponCode: appliedCoupon } : {}),
        ...(selectedOfferObj ? { offerId: selectedOfferObj.id, offerName: selectedOfferObj.title } : {}),
        taxableAmount: checkoutBreakdown.taxableAmount,
        gstEnabled: checkoutBreakdown.gstEnabled,
        gstRate: checkoutBreakdown.gstRate,
        gstInclusive: checkoutBreakdown.gstInclusive,
        gstAmount: checkoutBreakdown.gstAmount,
        finalAmount: checkoutBreakdown.finalAmount,
        periodStart: checkoutPeriod.periodStart,
        periodEnd: checkoutPeriod.periodEnd,
        superAdminUpiId,
        superAdminPayeeName,
        paymentReference: refToUse,
        ...(txnIdInput.trim() ? { transactionId: txnIdInput.trim() } : {}),
        appChoice,
      });

      if (!res.success) {
        setCheckoutFeedback({
          type: 'error',
          message: res.error || 'Could not record pending subscription payment.',
        });
        return;
      }

      if (launchApp && checkoutUpiUri) {
        const anchor = document.createElement('a');
        anchor.href = checkoutUpiUri;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      }

      setInlineNotice({
        type: 'success',
        message: `Saved ${refToUse} as Pending Verification. After paying, add your 12-digit UTR/Transaction ID below so Super Admin can verify & activate ${checkoutPlan.name}.`,
      });
      closeCheckout();
    } finally {
      setSubmittingUpi(false);
    }
  };

  const handleSaveInlineUtr = async (req: SubscriptionUpiPayment) => {
    const val = (pendingUtrDrafts[req.id] ?? '').trim();
    if (!val) {
      setInlineNotice({ type: 'error', message: 'Please enter a valid Transaction ID / UTR.' });
      return;
    }
    setSavingUtrId(req.id);
    try {
      const res = await updateSubscriptionUpiTxnId(req.id, val);
      if (res.success) {
        setInlineNotice({
          type: 'success',
          message: `Transaction ID saved for ${req.paymentReference}. Super Admin will verify and activate your plan shortly.`,
        });
        setPendingUtrDrafts((prev) => {
          const next = { ...prev };
          delete next[req.id];
          return next;
        });
      } else {
        setInlineNotice({ type: 'error', message: res.error || 'Failed to save UTR.' });
      }
    } finally {
      setSavingUtrId(null);
    }
  };

  const statusBadge = (status: string) => {
    if (status === 'active' || status === 'paid' || status === 'verified') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status === 'trial') {
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    }
    if (status === 'pending' || status === 'pending_verification') {
      return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    return 'bg-rose-50 text-rose-700 border-rose-200';
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-6xl">
      {inlineNotice && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-start justify-between gap-3 ${
            inlineNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {inlineNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <span>{inlineNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setInlineNotice(null)}
            className="text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Account Status & SaaS Subscription
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            View your library account standing, active plan limits, renewal schedule, and official billing invoices.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportBackup}
          disabled={exporting}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          <span>{exporting ? 'Exporting Backup...' : 'Export Library JSON Backup'}</span>
        </button>
      </div>

      {/* Restriction Alert Box if Restricted */}
      {tenantAccess.isRestricted && (
        <div className="p-5 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-black text-rose-900">{tenantAccess.restrictionTitle}</h3>
              <p className="text-xs text-rose-800 mt-1 leading-relaxed">
                {tenantAccess.restrictionMessage}
              </p>
              <div className="flex flex-wrap gap-2 mt-2.5">
                {tenantAccess.restrictions.blockBookIssues && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                    Book Issues Paused
                  </span>
                )}
                {tenantAccess.restrictions.blockStudentAdmissions && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                    New Admissions Paused
                  </span>
                )}
                {tenantAccess.restrictions.blockSeatChanges && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                    Seat Changes Paused
                  </span>
                )}
                {tenantAccess.restrictions.blockFeeCollection && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                    Fee Collection Paused
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const target = activePlan || activePlans[0];
              if (target) openCheckoutForPlan(target);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 transition cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            <span>Renew via UPI</span>
          </button>
        </div>
      )}

      {/* Account + Plan Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Account & Tenant Identity */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Account Status
            </span>
            <span
              className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${statusBadge(
                tenantAccess.accountStatus
              )}`}
            >
              {tenantAccess.accountStatus}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-slate-900 truncate">{currentLibrary.name}</h3>
              <p className="text-xs font-mono text-slate-500 break-all">
                {currentLibrary.code} • {currentLibrary.id}
              </p>
              <p className="text-xs text-slate-600 mt-1">Owner: {currentLibrary.ownerName}</p>
              <p className="text-xs text-slate-500 font-mono break-all">{currentLibrary.ownerEmail}</p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>Registered On</span>
            <span className="font-semibold text-slate-800">
              {new Date(currentLibrary.createdAt).toLocaleDateString('en-IN')}
            </span>
          </div>
        </div>

        {/* Active Subscription Card */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Subscription Status
            </span>
            <span
              className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${statusBadge(
                tenantAccess.isTrial && !tenantAccess.isTrialExpired
                  ? 'trial'
                  : tenantAccess.subscriptionStatus
              )}`}
            >
              {tenantAccess.isTrial && !tenantAccess.isTrialExpired
                ? 'FREE TRIAL'
                : tenantAccess.isTrialExpired
                ? 'TRIAL EXPIRED'
                : tenantAccess.subscriptionStatus}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              tenantAccess.isTrial ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'
            }`}>
              {tenantAccess.isTrial ? <Sparkles className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">
                {tenantAccess.isTrial && !tenantAccess.isTrialExpired
                  ? `${currentSubscription?.trialDays || currentLibrary.trialDays || platformConfig.defaultFreeTrialDays || 15}-Day Free Trial`
                  : currentSubscription?.planName || currentLibrary.planName || `${currentLibrary.plan.toUpperCase()} Plan`}
              </h3>
              <p className="text-xs text-slate-600 font-semibold mt-0.5">
                {tenantAccess.isTrial && !tenantAccess.isTrialExpired
                  ? 'Complimentary access to all LibraryPro modules'
                  : `${formatInr(currentSubscription?.price ?? activePlan?.price ?? 0)} / ${
                      currentSubscription?.billingCycle?.replace('_', ' ') || 'term'
                    }`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="min-w-0">
              <span className="text-slate-400 block text-[11px]">Start Date</span>
              <span className="font-bold text-slate-800 font-mono">
                {currentSubscription?.trialStartDate ||
                  currentSubscription?.startDate ||
                  currentLibrary.subscriptionStartDate ||
                  '—'}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-slate-400 block text-[11px]">
                {tenantAccess.isTrial ? 'Trial Expiry' : 'Expiry Date'}
              </span>
              <span className="font-bold text-slate-800 font-mono flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                {currentSubscription?.trialEndDate ||
                  currentLibrary.trialEndDate ||
                  currentSubscription?.expiryDate ||
                  currentLibrary.subscriptionExpiryDate ||
                  '—'}
              </span>
            </div>
          </div>

          {hasSpecialDiscount && (
            <div className="text-[11px] font-bold flex items-center gap-1.5 text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
              <Percent className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                Special Discount:{' '}
                {specialDiscountType === 'percentage'
                  ? `${specialDiscountValue}% OFF`
                  : `${formatInr(specialDiscountValue)} OFF`}
                {currentSubscription?.specialDiscountNote
                  ? ` • ${currentSubscription.specialDiscountNote}`
                  : ''}
              </span>
            </div>
          )}

          {tenantAccess.daysRemaining !== null && (
            <div className="text-[11px] font-semibold flex items-center gap-1.5 text-slate-600 bg-slate-50 px-3 py-1.5 rounded-xl">
              {tenantAccess.daysRemaining >= 0 ? (
                <>
                  <Clock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>
                    {tenantAccess.daysRemaining} day(s) remaining
                    {tenantAccess.isTrial ? ' in Free Trial' : ' in current cycle'}
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                  <span className="text-rose-700">
                    {tenantAccess.isTrial ? 'Trial expired' : 'Expired'}{' '}
                    {Math.abs(tenantAccess.daysRemaining)} day(s) ago
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Plan Quotas */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Plan Entitlements & Quotas
          </span>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                <Users className="w-3.5 h-3.5 text-indigo-500" /> Max Staff
              </div>
              <p className="font-black text-slate-900 mt-0.5 text-sm">
                {currentLibrary.maxStaff || activePlan?.maxStaff || 10}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                <Users className="w-3.5 h-3.5 text-emerald-500" /> Max Students
              </div>
              <p className="font-black text-slate-900 mt-0.5 text-sm">
                {(currentLibrary.maxStudents || activePlan?.maxStudents || 1500).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                <Armchair className="w-3.5 h-3.5 text-amber-500" /> Seat Capacity
              </div>
              <p className="font-black text-slate-900 mt-0.5 text-sm">
                {currentLibrary.maxSeats || activePlan?.maxSeats || 1000}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                <BookOpen className="w-3.5 h-3.5 text-cyan-500" /> Book Catalog
              </div>
              <p className="font-black text-slate-900 mt-0.5 text-sm">
                {(currentLibrary.maxBooks || activePlan?.maxBooks || 20000).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {activePlan?.features && activePlan.features.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1">
              {activePlan.features.slice(0, 3).map((feat, i) => (
                <p key={i} className="text-[11px] text-slate-600 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>{feat}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Active Offers & Coupons from Platform */}
      {activeOffers.length > 0 && (
        <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 rounded-2xl p-5 text-white shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Tag className="w-4 h-4 text-amber-300" />
            <h3 className="text-sm font-black tracking-tight">
              Available Subscription Offers & Coupons (उपलब्ध ऑफर)
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeOffers.map((offer) => (
              <div
                key={offer.id}
                className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-xl p-3.5 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-black text-xs px-2 py-0.5 rounded bg-amber-400 text-slate-950">
                      {offer.couponCode}
                    </span>
                    <span className="text-xs font-extrabold text-emerald-300">
                      {offer.discountType === 'percentage'
                        ? `${offer.discountValue}% OFF`
                        : `${formatInr(offer.discountValue)} OFF`}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-white mt-2">{offer.title}</p>
                  {offer.description && (
                    <p className="text-[11px] text-indigo-200 mt-0.5">{offer.description}</p>
                  )}
                </div>
                <p className="text-[10px] text-indigo-300 font-mono">
                  Valid: {offer.startDate} to {offer.endDate}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Available Subscription Plans — Complete Purchase via Super Admin UPI */}
      {activePlans.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">
                LibraryPro Subscription Plans (सब्सक्रिप्शन प्लान)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {platformConfig.gstEnabled
                  ? platformConfig.showPriceWithGst
                    ? `Prices shown include ${platformConfig.gstRate}% GST`
                    : `Prices shown are before ${platformConfig.gstRate}% GST`
                  : 'All prices shown in Indian Rupees (INR)'}
                {' • '}
                {platformConfig.defaultFreeTrialDays || 15}-day Free Trial for eligible new libraries
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isSuperAdminUpiReady ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Direct UPI Pay Active</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    {!superAdminUpiEnabled ? 'UPI Paused by Admin' : 'UPI Setup Pending'}
                  </span>
                </span>
              )}
              <a
                href={`mailto:${platformConfig.supportEmail}?subject=Plan%20Support%20-%20${encodeURIComponent(currentLibrary.code)}`}
                className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Support</span>
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {activePlans.map((plan) => {
              const display = getPlanDisplayPrice(plan.price, {
                gstEnabled: platformConfig.gstEnabled,
                gstRate: platformConfig.gstRate,
                gstInclusive: platformConfig.gstInclusive,
                showPriceWithGst: platformConfig.showPriceWithGst,
              });
              const isCurrent =
                !tenantAccess.isTrial &&
                (currentSubscription?.planId === plan.id || currentLibrary.planId === plan.id);
              const projected = getSubscriptionPeriodDates(
                currentSubscription?.expiryDate || currentLibrary.subscriptionExpiryDate,
                plan.durationDays,
                tenantAccess.isTrial
              );

              return (
                <div
                  key={plan.id}
                  className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition ${
                    isCurrent
                      ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500/30'
                      : 'border-slate-200 bg-slate-50/40 hover:border-indigo-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-900">{plan.name}</span>
                      {isCurrent && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                          Current
                        </span>
                      )}
                    </div>
                    <div className="mt-2">
                      <span className="text-2xl font-black text-slate-900 font-mono">
                        {formatInr(display.amount, display.amount % 1 !== 0)}
                      </span>
                      <span className="text-[11px] text-slate-500 ml-1">
                        / {plan.durationDays} days
                      </span>
                    </div>
                    <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                      {display.subtitle}
                    </p>
                    {display.taxNote && (
                      <p className="text-[10px] text-slate-400">{display.taxNote}</p>
                    )}
                    <p className="text-[10px] font-mono text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg px-2 py-1 mt-2">
                      {projected.periodStart} → {projected.periodEnd}
                    </p>
                    <ul className="mt-3 space-y-1 text-[11px] text-slate-600">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span>Up to {plan.maxStaff} staff</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span>Up to {plan.maxStudents.toLocaleString('en-IN')} students</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span>Up to {plan.maxSeats} reading room seats</span>
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCheckoutForPlan(plan)}
                    className="w-full py-2.5 rounded-xl text-center text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{isCurrent ? 'Renew Plan (Pay Now)' : 'Pay Now via UPI'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pending / Verified / Rejected Subscription UPI Submissions */}
      {myUpiRequests.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-amber-50/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900">
                My UPI Subscription Requests ({myUpiRequests.length})
              </h3>
              {pendingUpiCount > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  {pendingUpiCount} Pending Verification
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-500">
              Verified by LibraryPro Super Admin before activation
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Plan &amp; Period</th>
                  <th className="py-3 px-4">Breakdown</th>
                  <th className="py-3 px-4">Final Amount</th>
                  <th className="py-3 px-4">Transaction ID / UTR</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myUpiRequests.map((req) => {
                  const linkedInv = req.linkedPaymentId
                    ? myPayments.find((p) => p.id === req.linkedPaymentId)
                    : undefined;
                  return (
                    <tr key={req.id} className="hover:bg-slate-50/60 align-top">
                      <td className="py-3 px-4 font-mono">
                        <span className="font-bold text-slate-900 block">{req.paymentReference}</span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(req.createdAt).toLocaleDateString('en-IN')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-800 block">{req.planName}</span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {req.periodStart} → {req.periodEnd}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[10px] text-slate-500">
                        <span className="block">Base: {formatInr(req.basePrice)}</span>
                        {req.discountAmount > 0 && (
                          <span className="text-emerald-700 block">
                            Disc: -{formatInr(req.discountAmount)}
                            {req.couponCode ? ` (${req.couponCode})` : ''}
                          </span>
                        )}
                        {req.gstAmount > 0 && (
                          <span className="block">GST: {formatInr(req.gstAmount)}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-black text-slate-900 font-mono">
                        {formatInr(req.finalAmount, req.finalAmount % 1 !== 0)}
                      </td>
                      <td className="py-3 px-4">
                        {req.status === 'pending_verification' && !req.transactionId ? (
                          <div className="flex items-center gap-1.5 min-w-[180px]">
                            <input
                              type="text"
                              value={pendingUtrDrafts[req.id] || ''}
                              onChange={(e) =>
                                setPendingUtrDrafts((prev) => ({
                                  ...prev,
                                  [req.id]: e.target.value,
                                }))
                              }
                              placeholder="Enter 12-digit UTR..."
                              className="flex-1 px-2 py-1 border border-slate-300 rounded-lg text-[11px] font-mono text-slate-900"
                            />
                            <button
                              type="button"
                              disabled={savingUtrId === req.id}
                              onClick={() => void handleSaveInlineUtr(req)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {savingUtrId === req.id ? '...' : 'Save'}
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-[11px] text-slate-800 font-semibold">
                            {req.transactionId || '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${statusBadge(
                            req.status
                          )}`}
                        >
                          {req.status === 'pending_verification' ? 'Pending Verification' : req.status}
                        </span>
                        {req.reviewNote && (
                          <p className="text-[10px] text-slate-500 mt-1 max-w-[180px]">
                            {req.reviewNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {linkedInv ? (
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice(linkedInv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Receipt</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {req.invoiceNumber || 'Awaiting'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Subscription Payment History & Invoices */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Subscription Billing & Payment History ({myPayments.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">INR (₹) Official SaaS Invoices</span>
        </div>

        {myPayments.length === 0 ? (
          <div className="py-12 px-4 text-center text-xs text-slate-500">
            No subscription payment records recorded yet. Once Super Admin records your payment, official invoices & receipts will appear here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">Invoice / Receipt</th>
                  <th className="py-3 px-4">Plan & Period</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-mono">
                      <span className="font-bold text-slate-900 block">{p.invoiceNumber}</span>
                      <span className="text-[10px] text-slate-400">{p.receiptNumber}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-800 block">{p.planName}</span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {p.periodStart} → {p.periodEnd}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold">{p.paymentMethod}</td>
                    <td className="py-3 px-4 font-mono">{p.paymentDate}</td>
                    <td className="py-3 px-4 font-black text-slate-900">
                      ₹{Number(p.amount).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${statusBadge(
                          p.paymentStatus
                        )}`}
                      >
                        {p.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] transition cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>View / Print</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Subscription UPI Checkout Modal (Strictly uses Super Admin UPI ID) */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full my-auto max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 z-10 bg-white px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 rounded-t-3xl">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                    Pay for {checkoutPlan.name} via UPI
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {currentLibrary.name} ({currentLibrary.code}) • {checkoutPeriod.periodStart} →{' '}
                    {checkoutPeriod.periodEnd}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCheckout}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Strict Isolation Info */}
              <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-start gap-2.5 text-indigo-900">
                <Lock className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <div className="leading-relaxed text-[11px]">
                  Payment goes directly to <strong>{superAdminPayeeName}</strong> (Platform Super Admin
                  UPI — separate from your library&apos;s student fee UPI ID). Your subscription
                  activates only after Super Admin verifies the payment.
                </div>
              </div>

              {!isSuperAdminUpiReady && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-amber-900">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    <p className="font-black">
                      {!superAdminUpiEnabled
                        ? 'Subscription UPI Payments Paused'
                        : 'Super Admin UPI ID Not Configured'}
                    </p>
                    <p className="mt-0.5 text-[11px]">
                      Please contact LibraryPro billing at{' '}
                      <a href={`mailto:${platformConfig.supportEmail}`} className="underline font-semibold">
                        {platformConfig.supportEmail}
                      </a>{' '}
                      to complete your subscription payment.
                    </p>
                  </div>
                </div>
              )}

              {/* Offer / Coupon / Special Discount Selector */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Discount, Offer &amp; Coupon Code</span>
                  </span>
                  {hasSpecialDiscount && (
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useSpecialDiscount && !selectedOfferObj}
                        onChange={(e) => {
                          setUseSpecialDiscount(e.target.checked);
                          if (e.target.checked) {
                            setSelectedOfferId('');
                            setAppliedCoupon('');
                            setCouponInput('');
                          }
                        }}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>
                        Apply Library Discount (
                        {specialDiscountType === 'percentage'
                          ? `${specialDiscountValue}%`
                          : formatInr(specialDiscountValue)}
                        )
                      </span>
                    </label>
                  )}
                </div>

                {applicableOffersForCheckout.length > 0 && (
                  <select
                    value={selectedOfferId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedOfferId(id);
                      const found = applicableOffersForCheckout.find((o) => o.id === id);
                      if (found) {
                        setCouponInput(found.couponCode);
                        setAppliedCoupon(found.couponCode);
                        setUseSpecialDiscount(false);
                      } else {
                        setCouponInput('');
                        setAppliedCoupon('');
                      }
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-800"
                  >
                    <option value="">-- Select Available Offer (Optional) --</option>
                    {applicableOffersForCheckout.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.title} ({o.couponCode}) —{' '}
                        {o.discountType === 'percentage'
                          ? `${o.discountValue}% OFF`
                          : `${formatInr(o.discountValue)} OFF`}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter coupon code (e.g. SAVE10)"
                    className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono uppercase text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCouponInModal}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>

              {/* Price Breakdown */}
              <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-2 font-mono text-[11px]">
                <div className="flex justify-between text-slate-300">
                  <span>{checkoutPlan.name} ({checkoutPlan.durationDays} days)</span>
                  <span>{formatInr(checkoutBreakdown.basePrice, true)}</span>
                </div>
                {checkoutBreakdown.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>
                      Discount
                      {appliedCoupon
                        ? ` (${appliedCoupon})`
                        : useSpecialDiscount && hasSpecialDiscount
                        ? ' (Special)'
                        : ''}
                    </span>
                    <span>-{formatInr(checkoutBreakdown.discountAmount, true)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-300">
                  <span>Taxable Amount</span>
                  <span>{formatInr(checkoutBreakdown.taxableAmount, true)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>
                    GST{' '}
                    {checkoutBreakdown.gstEnabled
                      ? `(${checkoutBreakdown.gstRate}% ${
                          checkoutBreakdown.gstInclusive ? 'Incl.' : 'Extra'
                        })`
                      : '(Not Applicable)'}
                  </span>
                  <span>{formatInr(checkoutBreakdown.gstAmount, true)}</span>
                </div>
                <div className="flex justify-between items-baseline text-base font-black text-amber-300 pt-2 border-t border-slate-700">
                  <span>Final Payable Amount</span>
                  <span>{formatInr(checkoutBreakdown.finalAmount, checkoutBreakdown.finalAmount % 1 !== 0)}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[10px] text-slate-400 border-t border-slate-800">
                  <span>Ref: <strong className="text-white">{paymentRef}</strong></span>
                  <span>Valid: {checkoutPeriod.periodStart} → {checkoutPeriod.periodEnd}</span>
                </div>
              </div>

              {isSuperAdminUpiReady && (
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 items-start">
                  <div className="sm:col-span-3 space-y-3">
                    {/* Payee UPI Display */}
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Super Admin UPI ID
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-900 break-all">
                          {superAdminUpiId}
                        </span>
                        <span className="text-[10px] text-slate-500 block">
                          Payee: {superAdminPayeeName}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopySuperAdminUpi}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedUpi ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    {/* Choose UPI App */}
                    <div className="space-y-1.5">
                      <span className="font-bold text-slate-700 text-[11px] block">
                        Select UPI App
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            ['any', 'Any UPI App'],
                            ['gpay', 'Google Pay'],
                            ['phonepe', 'PhonePe'],
                            ['paytm', 'Paytm'],
                          ] as [UpiAppChoice, string][]
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setAppChoice(id)}
                            className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                              appChoice === id
                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-300'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Optional UTR / Transaction ID */}
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 text-[11px] block">
                        UPI Transaction ID / UTR (Optional now — can add after paying)
                      </label>
                      <input
                        type="text"
                        value={txnIdInput}
                        onChange={(e) => setTxnIdInput(e.target.value)}
                        maxLength={64}
                        placeholder="e.g. 436189012345"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  {/* QR Code Fallback */}
                  <div className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-3 flex flex-col items-center text-center">
                    <button
                      type="button"
                      onClick={() => setShowQrPanel((p) => !p)}
                      className="text-[10px] font-bold uppercase text-indigo-600 flex items-center gap-1 mb-2 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>{showQrPanel ? 'Hide QR' : 'Show QR'}</span>
                    </button>
                    {showQrPanel && checkoutQrUri && (
                      <QRCodeView
                        value={checkoutQrUri}
                        size={136}
                        label={formatInr(checkoutBreakdown.finalAmount, checkoutBreakdown.finalAmount % 1 !== 0)}
                        subLabel="Scan with any UPI app"
                        showActions={false}
                      />
                    )}
                  </div>
                </div>
              )}

              {checkoutFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-semibold ${
                    checkoutFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {checkoutFeedback.message}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeCheckout}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                {isSuperAdminUpiReady && (
                  <>
                    <button
                      type="button"
                      disabled={submittingUpi}
                      onClick={() => void handleLaunchUpiAndSubmit(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {submittingUpi ? 'Saving...' : 'I Already Paid — Submit Pending'}
                    </button>
                    <button
                      type="button"
                      disabled={submittingUpi}
                      onClick={() => void handleLaunchUpiAndSubmit(true)}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{submittingUpi ? 'Saving...' : 'Open UPI App & Save Pending'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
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
