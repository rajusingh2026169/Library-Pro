import React, { useState, useMemo } from 'react';
import {
  IndianRupee,
  Tag,
  Percent,
  Receipt,
  Calendar,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Users,
  Sparkles,
  FileText,
  Settings2,
  Save,
  Search,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { useApp } from '../../context/AppContext';
import {
  RRPlan,
  RROffer,
  RRPayment,
  RRStudent,
  PlanType,
  RRDiscountType,
} from '../../types/readingRoom';
import { formatInr, calculatePricingBreakdown } from '../../lib/pricing';
import { ReceiptPrintModal } from './ReceiptPrintModal';
import { FeeCollectionModal } from './FeeCollectionModal';

type FeesSubTab = 'overview' | 'plans' | 'offers' | 'student_discounts' | 'gst_settings';

const PLAN_PRESETS: Array<{
  name: string;
  planType: PlanType;
  durationDays: number;
  fee: number;
  description: string;
}> = [
  { name: 'Daily Pass', planType: 'daily', durationDays: 1, fee: 60, description: 'Single day reading room access' },
  { name: 'Monthly Plan', planType: 'monthly', durationDays: 30, fee: 900, description: '30-day fixed seat membership' },
  { name: '3 Months Plan', planType: 'quarterly', durationDays: 90, fee: 2400, description: 'Quarterly study hall membership' },
  { name: '6 Months Plan', planType: 'half_yearly', durationDays: 180, fee: 4500, description: 'Half-yearly discounted membership' },
  { name: 'Annual Plan', planType: 'yearly', durationDays: 365, fee: 8500, description: 'Full year study membership' },
];

export const StudentFeesManagementView: React.FC = () => {
  const {
    students,
    plans,
    offers,
    payments,
    metrics,
    savePlan,
    togglePlanStatus,
    saveOffer,
    toggleOfferStatus,
    deleteOffer,
    updateStudent,
  } = useReadingRoom();
  const { settings, updateSettings, addToast, language } = useApp();
  const isHindi = language === 'hi';

  const [activeTab, setActiveTab] = useState<FeesSubTab>('overview');
  const [searchTerm, setSearchTerm] = useState('');

  // Receipt & Fee Collection modals
  const [viewingReceipt, setViewingReceipt] = useState<RRPayment | null>(null);
  const [collectingStudent, setCollectingStudent] = useState<RRStudent | null>(null);
  const [isFeeModalOpen, setIsFeeModalOpen] = useState(false);

  // Plan editor state
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [planName, setPlanName] = useState('');
  const [planType, setPlanType] = useState<PlanType>('monthly');
  const [planDays, setPlanDays] = useState(30);
  const [planFee, setPlanFee] = useState(900);
  const [planDesc, setPlanDesc] = useState('');
  const [planFeatures, setPlanFeatures] = useState('Dedicated Seat, WiFi, RO Water');

  // Offer editor state
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null);
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [offerTitle, setOfferTitle] = useState('');
  const [offerCode, setOfferCode] = useState('');
  const [offerType, setOfferType] = useState<'special' | 'festival' | 'student'>('festival');
  const [offerDiscountType, setOfferDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [offerDiscountValue, setOfferDiscountValue] = useState(10);
  const [offerStartDate, setOfferStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [offerEndDate, setOfferEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  });
  const [offerTargetMode, setOfferTargetMode] = useState<'all' | 'specific'>('all');
  const [offerSelectedPlanIds, setOfferSelectedPlanIds] = useState<string[]>([]);
  const [offerDesc, setOfferDesc] = useState('');

  // Per-student discount editing state
  const [discountStudentId, setDiscountStudentId] = useState<string | null>(null);
  const [stuDiscType, setStuDiscType] = useState<RRDiscountType>('none');
  const [stuDiscValue, setStuDiscValue] = useState<number>(0);
  const [stuDiscNote, setStuDiscNote] = useState('');

  // Student GST settings form state (persisted in library settings doc)
  const [gstEnabled, setGstEnabled] = useState<boolean>(Boolean(settings.studentGstEnabled));
  const [gstRate, setGstRate] = useState<number>(Number(settings.studentGstRate ?? 18));
  const [gstInclusive, setGstInclusive] = useState<boolean>(Boolean(settings.studentGstInclusive));
  const [gstNumber, setGstNumber] = useState<string>(settings.studentGstNumber || '');

  React.useEffect(() => {
    setGstEnabled(Boolean(settings.studentGstEnabled));
    setGstRate(Number(settings.studentGstRate ?? 18));
    setGstInclusive(Boolean(settings.studentGstInclusive));
    setGstNumber(settings.studentGstNumber || '');
  }, [
    settings.studentGstEnabled,
    settings.studentGstRate,
    settings.studentGstInclusive,
    settings.studentGstNumber,
  ]);

  const todayYmd = new Date().toISOString().split('T')[0];

  const filteredPayments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        p.studentName.toLowerCase().includes(q) ||
        p.studentCode.toLowerCase().includes(q) ||
        p.receiptNumber.toLowerCase().includes(q) ||
        p.planName.toLowerCase().includes(q)
    );
  }, [payments, searchTerm]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        s.mobile.includes(q)
    );
  }, [students, searchTerm]);

  const dueStudents = useMemo(
    () => students.filter((s) => (s.dueAmount || 0) > 0),
    [students]
  );

  // Handlers: Plan
  const openNewPlan = (preset?: (typeof PLAN_PRESETS)[number]) => {
    setEditingPlanId(null);
    setShowPlanForm(true);
    setPlanName(preset?.name || '');
    setPlanType(preset?.planType || 'monthly');
    setPlanDays(preset?.durationDays || 30);
    setPlanFee(preset?.fee || 900);
    setPlanDesc(preset?.description || '');
    setPlanFeatures('Dedicated Seat, High-Speed WiFi, RO Water');
  };

  const openEditPlan = (plan: RRPlan) => {
    setEditingPlanId(plan.id);
    setShowPlanForm(true);
    setPlanName(plan.name);
    setPlanType(plan.planType);
    setPlanDays(plan.durationDays);
    setPlanFee(plan.fee);
    setPlanDesc(plan.description || '');
    setPlanFeatures((plan.features || []).join(', '));
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName.trim()) return;
    const res = await savePlan({
      id: editingPlanId || undefined,
      name: planName.trim(),
      planType,
      durationDays: Math.max(1, Number(planDays) || 30),
      fee: Math.max(0, Number(planFee) || 0),
      description: planDesc.trim(),
      features: planFeatures
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      isActive: true,
    });
    if (res.success) {
      addToast({ type: 'success', title: 'Plan Saved', message: `"${planName}" updated successfully.` });
      setShowPlanForm(false);
      setEditingPlanId(null);
    } else {
      addToast({ type: 'error', title: 'Failed', message: res.error });
    }
  };

  // Handlers: Offer
  const openNewOffer = () => {
    setEditingOfferId(null);
    setShowOfferForm(true);
    setOfferTitle('');
    setOfferCode('');
    setOfferType('festival');
    setOfferDiscountType('percentage');
    setOfferDiscountValue(10);
    setOfferStartDate(todayYmd);
    const end = new Date();
    end.setDate(end.getDate() + 30);
    setOfferEndDate(end.toISOString().split('T')[0]);
    setOfferTargetMode('all');
    setOfferSelectedPlanIds([]);
    setOfferDesc('');
  };

  const openEditOffer = (offer: RROffer) => {
    setEditingOfferId(offer.id);
    setShowOfferForm(true);
    setOfferTitle(offer.title);
    setOfferCode(offer.code || '');
    setOfferType(offer.offerType);
    setOfferDiscountType(offer.discountType);
    setOfferDiscountValue(offer.discountValue);
    setOfferStartDate(offer.startDate);
    setOfferEndDate(offer.endDate);
    const isAll = !offer.applicablePlanIds?.length || offer.applicablePlanIds.includes('all');
    setOfferTargetMode(isAll ? 'all' : 'specific');
    setOfferSelectedPlanIds(isAll ? [] : offer.applicablePlanIds);
    setOfferDesc(offer.description || '');
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerTitle.trim()) return;
    if (offerEndDate < offerStartDate) {
      addToast({ type: 'error', title: 'Invalid Dates', message: 'End date must be on or after start date.' });
      return;
    }
    const targetPlans =
      offerTargetMode === 'all' || offerSelectedPlanIds.length === 0 ? ['all'] : offerSelectedPlanIds;
    const res = await saveOffer({
      id: editingOfferId || undefined,
      title: offerTitle.trim(),
      code: offerCode.trim().toUpperCase(),
      offerType,
      discountType: offerDiscountType,
      discountValue: Math.max(0, Number(offerDiscountValue) || 0),
      startDate: offerStartDate,
      endDate: offerEndDate,
      applicablePlanIds: targetPlans,
      description: offerDesc.trim(),
      status: 'active',
    });
    if (res.success) {
      addToast({ type: 'success', title: 'Offer Saved', message: `"${offerTitle}" saved for your library.` });
      setShowOfferForm(false);
      setEditingOfferId(null);
    } else {
      addToast({ type: 'error', title: 'Failed', message: res.error });
    }
  };

  const handleDeleteOffer = async (offer: RROffer) => {
    const res = await deleteOffer(offer.id);
    if (res.success) {
      addToast({ type: 'success', title: 'Offer Deleted', message: `Removed "${offer.title}".` });
    } else {
      addToast({ type: 'error', title: 'Failed', message: res.error });
    }
  };

  // Handlers: Student Special Discount
  const openStudentDiscount = (s: RRStudent) => {
    setDiscountStudentId(s.id);
    setStuDiscType(s.specialDiscountType || 'none');
    setStuDiscValue(s.specialDiscountValue || 0);
    setStuDiscNote(s.specialDiscountNote || '');
  };

  const handleSaveStudentDiscount = async (studentId: string) => {
    const res = await updateStudent(studentId, {
      specialDiscountType: stuDiscType,
      specialDiscountValue: stuDiscType === 'none' ? 0 : Math.max(0, Number(stuDiscValue) || 0),
      specialDiscountNote: stuDiscNote.trim(),
    });
    if (res.success) {
      addToast({ type: 'success', title: 'Discount Updated', message: 'Student special discount saved.' });
      setDiscountStudentId(null);
    } else {
      addToast({ type: 'error', title: 'Failed', message: res.error });
    }
  };

  // Handlers: Per-library Student GST Settings
  const handleSaveGstSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      studentGstEnabled: gstEnabled,
      studentGstRate: Math.max(0, Math.min(100, Number(gstRate) || 0)),
      studentGstInclusive: gstInclusive,
      studentGstNumber: gstNumber.trim().toUpperCase(),
    });
  };

  const sampleBreakdown = calculatePricingBreakdown({
    basePrice: 1000,
    gstEnabled,
    gstRate,
    gstInclusive,
  });

  const tabs: Array<{ id: FeesSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: isHindi ? 'फीस रिपोर्ट व इतिहास' : 'Overview & History', icon: Receipt },
    { id: 'plans', label: isHindi ? 'मेम्बरशिप प्लान' : 'Membership Plans', icon: IndianRupee },
    { id: 'offers', label: isHindi ? 'ऑफर व डिस्काउंट' : 'Special & Festival Offers', icon: Tag },
    { id: 'student_discounts', label: isHindi ? 'छात्र विशेष छूट' : 'Student Discounts', icon: Percent },
    { id: 'gst_settings', label: isHindi ? 'GST सेटिंग्स' : 'Student Fee GST', icon: Settings2 },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-md">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/30 text-indigo-200 text-xs font-semibold mb-2 border border-indigo-400/20">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>{isHindi ? 'आपकी लाइब्रेरी का निजी प्राइसिंग कंट्रोल' : 'Private Tenant Pricing Management'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            {isHindi ? 'छात्र फीस, डिस्काउंट, ऑफर व GST प्रबंधन' : 'Student Fees, Discounts & Offers Management'}
          </h1>
          <p className="text-xs text-indigo-200 mt-1">
            {isHindi
              ? 'अपने छात्रों के प्लान रेट, फेस्टिवल ऑफर, विशेष छूट और GST केवल आपकी लाइब्रेरी के लिए अलग से मैनेज करें।'
              : 'Configure membership rates, festival offers, per-student discounts, due fees, digital receipts, and student GST — completely isolated to your library.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCollectingStudent(null);
            setIsFeeModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-md transition cursor-pointer shrink-0"
        >
          <Receipt className="w-4 h-4" />
          <span>{isHindi ? 'फीस जमा करें' : 'Collect Student Fee'}</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            {isHindi ? 'कुल फीस संग्रह' : 'Total Fee Collection'}
          </span>
          <p className="text-xl font-black text-emerald-700 font-mono mt-1">
            {formatInr(metrics.totalFeeCollection)}
          </p>
          <span className="text-[10px] text-slate-500">All-time receipts</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            {isHindi ? 'मासिक संग्रह' : 'Monthly Collection'}
          </span>
          <p className="text-xl font-black text-indigo-700 font-mono mt-1">
            {formatInr(metrics.monthlyFeeCollection)}
          </p>
          <span className="text-[10px] text-slate-500">This month</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            {isHindi ? 'कुल डिस्काउंट दिया' : 'Total Discount Given'}
          </span>
          <p className="text-xl font-black text-amber-700 font-mono mt-1">
            {formatInr(metrics.totalDiscountGiven)}
          </p>
          <span className="text-[10px] text-slate-500">Offers & concessions</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            {isHindi ? 'बाकी फीस (Due)' : 'Pending Fees'}
          </span>
          <p className="text-xl font-black text-rose-600 font-mono mt-1">
            {formatInr(metrics.pendingFees)}
          </p>
          <span className="text-[10px] text-slate-500">{dueStudents.length} students due</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            {isHindi ? 'GST संग्रह' : 'GST Collected'}
          </span>
          <p className="text-xl font-black text-slate-800 font-mono mt-1">
            {formatInr(metrics.totalGstCollected, true)}
          </p>
          <span className="text-[10px] text-slate-500">
            {settings.studentGstEnabled ? `${settings.studentGstRate || 0}% active` : 'GST disabled'}
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            {isHindi ? 'सदस्यता समाप्ति' : 'Membership Expiry'}
          </span>
          <p className="text-xl font-black text-rose-700 font-mono mt-1">
            {metrics.expiringIn3Days} / {metrics.expiredCount}
          </p>
          <span className="text-[10px] text-slate-500">In 3 days / Expired</span>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/70'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. OVERVIEW & PAYMENT HISTORY */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Due Fees Alert List */}
          {dueStudents.length > 0 && (
            <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-rose-900 font-bold text-xs">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Students with Pending Dues ({dueStudents.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {dueStudents.slice(0, 6).map((s) => (
                  <div
                    key={s.id}
                    className="bg-white rounded-xl border border-rose-200/80 p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{s.name}</p>
                      <p className="text-[10px] text-slate-500 font-mono">
                        {s.studentId} • Exp: {s.expiryDate}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-black text-rose-600 font-mono">{formatInr(s.dueAmount)}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setCollectingStudent(s);
                          setIsFeeModalOpen(true);
                        }}
                        className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        Collect Now
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Student-wise Payment History */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Student-wise Payment History & Receipts ({filteredPayments.length})
                </h3>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search student, receipt..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No student fee receipts recorded yet. Collect a fee to generate digital GST-ready receipts.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600">
                  <thead className="bg-slate-50 text-slate-400 font-bold uppercase text-[10px] border-b border-slate-100">
                    <tr>
                      <th className="py-3 px-4">Receipt & Date</th>
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Plan</th>
                      <th className="py-3 px-4 text-right">Base</th>
                      <th className="py-3 px-4 text-right">Discount</th>
                      <th className="py-3 px-4 text-right">GST</th>
                      <th className="py-3 px-4 text-right">Paid</th>
                      <th className="py-3 px-4 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPayments.map((p) => {
                      const base = p.baseAmount ?? p.amount + (p.discount || 0);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono">
                            <span className="font-bold text-slate-900 block">{p.receiptNumber}</span>
                            <span className="text-[10px] text-slate-400">{p.paymentDate}</span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-800 block">{p.studentName}</span>
                            <span className="text-[10px] text-slate-400 font-mono">{p.studentCode}</span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-medium text-slate-700">{p.planName}</span>
                            {p.offerCode && (
                              <span className="block text-[10px] font-mono text-indigo-600">
                                Offer: {p.offerCode}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono">{formatInr(base, true)}</td>
                          <td className="py-3 px-4 text-right font-mono text-amber-700">
                            {p.discount > 0 ? `-${formatInr(p.discount, true)}` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-700">
                            {p.gstAmount && p.gstAmount > 0 ? formatInr(p.gstAmount, true) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-black text-emerald-700">
                            {formatInr(p.netAmount, true)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setViewingReceipt(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] cursor-pointer"
                            >
                              <Receipt className="w-3 h-3" />
                              View
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. MEMBERSHIP PLANS */}
      {activeTab === 'plans' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Student Membership Plans ({plans.length})
              </h3>
              <p className="text-xs text-slate-500">
                Monthly, 3 Months, 6 Months, Annual, Daily or Custom fees for your students.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNewPlan()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create New Plan
            </button>
          </div>

          {/* Quick preset buttons */}
          {!showPlanForm && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500">Quick Add:</span>
              {PLAN_PRESETS.map((preset) => (
                <button
                  key={preset.planType}
                  type="button"
                  onClick={() => openNewPlan(preset)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-400 text-slate-700 text-[11px] font-semibold cursor-pointer"
                >
                  + {preset.name}
                </button>
              ))}
            </div>
          )}

          {showPlanForm && (
            <form
              onSubmit={handleSavePlan}
              className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-xs space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-black text-sm text-slate-900">
                  {editingPlanId ? 'Edit Membership Plan' : 'Create Membership Plan'}
                </h4>
                <button
                  type="button"
                  onClick={() => setShowPlanForm(false)}
                  className="text-slate-400 hover:text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Plan Name *</label>
                  <input
                    required
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    placeholder="e.g. 6 Months Saver"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Duration Type</label>
                  <select
                    value={planType}
                    onChange={(e) => {
                      const val = e.target.value as PlanType;
                      setPlanType(val);
                      if (val === 'daily') setPlanDays(1);
                      else if (val === 'monthly') setPlanDays(30);
                      else if (val === 'quarterly') setPlanDays(90);
                      else if (val === 'half_yearly') setPlanDays(180);
                      else if (val === 'yearly') setPlanDays(365);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  >
                    <option value="daily">Daily</option>
                    <option value="monthly">Monthly (1 Month)</option>
                    <option value="quarterly">3 Months (Quarterly)</option>
                    <option value="half_yearly">6 Months (Half-Yearly)</option>
                    <option value="yearly">Annual (12 Months)</option>
                    <option value="custom">Custom Duration</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Duration (Days) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={planDays}
                    onChange={(e) => setPlanDays(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fee (₹) *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={planFee}
                    onChange={(e) => setPlanFee(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-emerald-700"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Description</label>
                  <input
                    value={planDesc}
                    onChange={(e) => setPlanDesc(e.target.value)}
                    placeholder="Short plan description"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Features (comma separated)</label>
                  <input
                    value={planFeatures}
                    onChange={(e) => setPlanFeatures(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Plan
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map((plan) => (
              <div
                key={plan.id}
                className={`p-5 rounded-2xl border flex flex-col justify-between gap-3 ${
                  plan.isActive ? 'bg-white border-slate-200 shadow-xs' : 'bg-slate-100 border-slate-200 opacity-70'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                        {plan.planType.replace('_', ' ')} • {plan.durationDays}d
                      </span>
                      <h4 className="font-black text-base text-slate-900 mt-1.5">{plan.name}</h4>
                    </div>
                    <span className="text-xl font-black font-mono text-emerald-700">
                      {formatInr(plan.fee)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1.5">{plan.description}</p>
                  {plan.features && plan.features.length > 0 && (
                    <ul className="mt-3 space-y-1 text-[11px] text-slate-600">
                      {plan.features.map((f, idx) => (
                        <li key={idx} className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => void togglePlanStatus(plan.id)}
                    className={`font-bold cursor-pointer ${
                      plan.isActive ? 'text-slate-500 hover:text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {plan.isActive ? 'Disable' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditPlan(plan)}
                    className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. SPECIAL & FESTIVAL OFFERS */}
      {activeTab === 'offers' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Special & Festival Offers ({offers.length})
              </h3>
              <p className="text-xs text-slate-500">
                Private discounts and festival offers applicable only to your library&apos;s students.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewOffer}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Offer
            </button>
          </div>

          {showOfferForm && (
            <form
              onSubmit={handleSaveOffer}
              className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-xs space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-black text-sm text-slate-900">
                  {editingOfferId ? 'Edit Student Offer' : 'Create Festival / Special Offer'}
                </h4>
                <button
                  type="button"
                  onClick={() => setShowOfferForm(false)}
                  className="text-slate-400 hover:text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Offer Title *</label>
                  <input
                    required
                    value={offerTitle}
                    onChange={(e) => setOfferTitle(e.target.value)}
                    placeholder="e.g. Diwali Study Offer"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Offer Code (Optional)</label>
                  <input
                    value={offerCode}
                    onChange={(e) => setOfferCode(e.target.value.toUpperCase())}
                    placeholder="e.g. DIWALI20"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Offer Type</label>
                  <select
                    value={offerType}
                    onChange={(e) => setOfferType(e.target.value as 'special' | 'festival' | 'student')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  >
                    <option value="festival">Festival Offer</option>
                    <option value="special">Special Offer</option>
                    <option value="student">Student Scholarship Offer</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Discount Type</label>
                  <select
                    value={offerDiscountType}
                    onChange={(e) => setOfferDiscountType(e.target.value as 'percentage' | 'fixed')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Discount Value ({offerDiscountType === 'percentage' ? '%' : '₹'}) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={offerDiscountType === 'percentage' ? 100 : undefined}
                    required
                    value={offerDiscountValue}
                    onChange={(e) => setOfferDiscountValue(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-emerald-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Applies To</label>
                  <select
                    value={offerTargetMode}
                    onChange={(e) => setOfferTargetMode(e.target.value as 'all' | 'specific')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  >
                    <option value="all">All Membership Plans</option>
                    <option value="specific">Selected Plans Only</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={offerStartDate}
                    onChange={(e) => setOfferStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={offerEndDate}
                    onChange={(e) => setOfferEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Description</label>
                  <input
                    value={offerDesc}
                    onChange={(e) => setOfferDesc(e.target.value)}
                    placeholder="Optional offer details"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              {offerTargetMode === 'specific' && (
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="font-bold text-slate-700 block mb-2">Select Applicable Plans:</span>
                  <div className="flex flex-wrap gap-2">
                    {plans.map((p) => {
                      const checked = offerSelectedPlanIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cursor-pointer text-[11px] font-semibold ${
                            checked
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={checked}
                            onChange={() =>
                              setOfferSelectedPlanIds((prev) =>
                                checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                              )
                            }
                          />
                          <span>{p.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Offer
                </button>
              </div>
            </form>
          )}

          {offers.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              No offers created yet. Add a festival offer or student scholarship discount to apply during admission or fee collection.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {offers.map((offer) => {
                const isExpired = offer.endDate < todayYmd;
                const isUpcoming = offer.startDate > todayYmd;
                return (
                  <div
                    key={offer.id}
                    className={`p-5 rounded-2xl border flex flex-col justify-between gap-3 ${
                      offer.status === 'active' && !isExpired
                        ? 'bg-white border-slate-200 shadow-xs'
                        : 'bg-slate-50 border-slate-200 opacity-75'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            {offer.offerType}
                          </span>
                          <h4 className="font-black text-sm text-slate-900 mt-1.5">{offer.title}</h4>
                        </div>
                        <span className="text-sm font-black font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                          {offer.discountType === 'percentage'
                            ? `${offer.discountValue}%`
                            : formatInr(offer.discountValue)}
                        </span>
                      </div>
                      {offer.code && (
                        <p className="mt-2 font-mono text-xs font-bold text-indigo-700 bg-indigo-50 inline-block px-2 py-0.5 rounded border border-indigo-100">
                          Code: {offer.code}
                        </p>
                      )}
                      {offer.description && (
                        <p className="text-xs text-slate-500 mt-2">{offer.description}</p>
                      )}
                      <div className="mt-3 text-[11px] text-slate-500 flex items-center gap-1.5 font-mono">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          {offer.startDate} → {offer.endDate}
                        </span>
                      </div>
                      <div className="mt-1.5 text-[10px] font-bold">
                        {isExpired ? (
                          <span className="text-rose-600">Expired</span>
                        ) : isUpcoming ? (
                          <span className="text-indigo-600">Scheduled</span>
                        ) : offer.status === 'active' ? (
                          <span className="text-emerald-600">Live Now</span>
                        ) : (
                          <span className="text-slate-500">Paused</span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => void toggleOfferStatus(offer.id)}
                        className="inline-flex items-center gap-1 font-bold text-slate-600 hover:text-indigo-700 cursor-pointer"
                      >
                        {offer.status === 'active' ? (
                          <ToggleRight className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <ToggleLeft className="w-4 h-4 text-slate-400" />
                        )}
                        {offer.status === 'active' ? 'Active' : 'Inactive'}
                      </button>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openEditOffer(offer)}
                          className="text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteOffer(offer)}
                          className="text-rose-600 hover:text-rose-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. PER-STUDENT SPECIAL DISCOUNTS */}
      {activeTab === 'student_discounts' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Assign Special Discount to Specific Students
              </h3>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search student..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No reading room students found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-slate-400 font-bold uppercase text-[10px] border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Special Discount</th>
                    <th className="py-3 px-4">Note / Reason</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((s) => {
                    const isEditing = discountStudentId === s.id;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <span className="font-bold text-slate-900 block">{s.name}</span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {s.studentId} • {s.mobile}
                          </span>
                        </td>
                        <td className="py-3 px-4">{s.planName}</td>
                        <td className="py-3 px-4">
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <select
                                value={stuDiscType}
                                onChange={(e) => setStuDiscType(e.target.value as RRDiscountType)}
                                className="px-2 py-1 rounded-lg border border-slate-300 text-xs"
                              >
                                <option value="none">None</option>
                                <option value="percentage">% Percent</option>
                                <option value="fixed">₹ Fixed</option>
                              </select>
                              {stuDiscType !== 'none' && (
                                <input
                                  type="number"
                                  min={0}
                                  max={stuDiscType === 'percentage' ? 100 : undefined}
                                  value={stuDiscValue}
                                  onChange={(e) => setStuDiscValue(Number(e.target.value))}
                                  className="w-20 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold"
                                />
                              )}
                            </div>
                          ) : s.specialDiscountType && s.specialDiscountType !== 'none' && (s.specialDiscountValue || 0) > 0 ? (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {s.specialDiscountType === 'percentage'
                                ? `${s.specialDiscountValue}% OFF`
                                : `${formatInr(s.specialDiscountValue || 0)} OFF`}
                            </span>
                          ) : (
                            <span className="text-slate-400">None</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {isEditing ? (
                            <input
                              value={stuDiscNote}
                              onChange={(e) => setStuDiscNote(e.target.value)}
                              placeholder="Merit / Sibling / Scholarship"
                              className="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs"
                            />
                          ) : (
                            <span>{s.specialDiscountNote || '—'}</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleSaveStudentDiscount(s.id)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setDiscountStudentId(null)}
                                className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[11px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openStudentDiscount(s)}
                              className="text-indigo-600 hover:text-indigo-800 font-bold text-[11px] cursor-pointer"
                            >
                              Set Discount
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

      {/* 5. STUDENT FEE GST SETTINGS */}
      {activeTab === 'gst_settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleSaveGstSettings}
            className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4 text-xs"
          >
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Library Student Fee GST Settings (छात्र फीस GST सेटिंग्स)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                These settings apply only to your library&apos;s student fee receipts. Platform SaaS GST is managed separately by Super Admin.
              </p>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div>
                <span className="font-bold text-slate-900 block">Enable GST on Student Fees</span>
                <span className="text-[11px] text-slate-500">Show taxable amount and GST line separately on student receipts</span>
              </div>
              <input
                type="checkbox"
                checked={gstEnabled}
                onChange={(e) => setGstEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">GST Rate (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={gstRate}
                  onChange={(e) => setGstRate(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Library GSTIN (Optional)</label>
                <input
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. 09ABCDE1234F1Z5"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono uppercase"
                />
              </div>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div>
                <span className="font-bold text-slate-900 block">Plan Fees Are GST-Inclusive</span>
                <span className="text-[11px] text-slate-500">
                  Off = Add GST on top of plan fee. On = Extract GST from inside plan fee.
                </span>
              </div>
              <input
                type="checkbox"
                checked={gstInclusive}
                onChange={(e) => setGstInclusive(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600"
              />
            </label>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save GST Configuration
              </button>
            </div>
          </form>

          {/* Live Calculation Preview */}
          <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-3 text-xs">
            <h4 className="font-black text-sm">Receipt Preview (₹1,000 Base Plan)</h4>
            <p className="text-[11px] text-slate-400">
              How a ₹1,000 fee will break down on digital student receipts:
            </p>
            <div className="space-y-2 pt-2 border-t border-slate-800 font-mono">
              <div className="flex justify-between">
                <span className="text-slate-400">Base Fee:</span>
                <span>{formatInr(sampleBreakdown.basePrice, true)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Taxable Amount:</span>
                <span>{formatInr(sampleBreakdown.taxableAmount, true)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">
                  GST ({sampleBreakdown.gstEnabled ? `${sampleBreakdown.gstRate}%` : 'OFF'}):
                </span>
                <span>{formatInr(sampleBreakdown.gstAmount, true)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-700 font-black text-sm text-emerald-400">
                <span>Final Receipt Total:</span>
                <span>{formatInr(sampleBreakdown.finalAmount, true)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <FeeCollectionModal
        isOpen={isFeeModalOpen}
        onClose={() => {
          setIsFeeModalOpen(false);
          setCollectingStudent(null);
        }}
        preselectedStudent={collectingStudent}
        onSuccess={(receipt) => setViewingReceipt(receipt)}
      />

      <ReceiptPrintModal
        isOpen={Boolean(viewingReceipt)}
        onClose={() => setViewingReceipt(null)}
        receipt={viewingReceipt}
      />
    </div>
  );
};
