import React, { useState } from 'react';
import {
  X,
  UserPlus,
  Armchair,
  CreditCard,
  Calendar,
  Phone,
  Mail,
  MapPin,
  Clock,
  Sparkles,
  Camera,
  Check,
  MessageSquare,
  AlertTriangle,
} from 'lucide-react';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { useApp } from '../../context/AppContext';
import { ShiftType, RRDiscountType } from '../../types/readingRoom';
import { calculatePricingBreakdown, isOfferActiveForPlan, formatInr } from '../../lib/pricing';
import { COUNTRY_CODES, getCanonicalPhoneKey, normalizeMobileNumber } from '../../lib/phone';

interface AdmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedSeatId?: string;
  onSuccess: (student: any, receipt?: any) => void;
}

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=200&auto=format&fit=crop&q=80',
];

export const AdmissionModal: React.FC<AdmissionModalProps> = ({
  isOpen,
  onClose,
  preselectedSeatId,
  onSuccess,
}) => {
  const { plans, seats, offers, students, registerStudent } = useReadingRoom();
  const { settings, addToast } = useApp();

  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [mobile, setMobile] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [fatherOrGuardianName, setFatherOrGuardianName] = useState('');
  const [bloodGroup, setBloodGroup] = useState('B+');
  const [shift, setShift] = useState<ShiftType>('full_day');
  const [joiningDate, setJoiningDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [planId, setPlanId] = useState(() => (plans.length > 0 ? plans[0].id : ''));
  const [allottedSeatId, setAllottedSeatId] = useState(preselectedSeatId || '');
  const [photoUrl, setPhotoUrl] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [notes, setNotes] = useState('');

  // Initial payment with offer, discount type & GST breakdown
  const [collectPaymentNow, setCollectPaymentNow] = useState(true);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [selectedOfferId, setSelectedOfferId] = useState<string>('');
  const [discountType, setDiscountType] = useState<RRDiscountType>('none');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'ONLINE' | 'CARD'>('UPI');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Available seats filter
  const availableSeats = seats.filter((s) => s.status === 'available' || s.id === preselectedSeatId);
  const selectedPlan = plans.find((p) => p.id === planId) || plans[0];
  const applicableOffers = offers.filter((o) => isOfferActiveForPlan(o, selectedPlan?.id));
  const selectedOffer = offers.find((o) => o.id === selectedOfferId) || null;

  const gstEnabled = Boolean(settings.studentGstEnabled);
  const gstRate = Number(settings.studentGstRate ?? 18);
  const gstInclusive = Boolean(settings.studentGstInclusive);

  const feeBreakdown = React.useMemo(
    () =>
      calculatePricingBreakdown({
        basePrice: selectedPlan?.fee || 0,
        discountType,
        discountValue,
        gstEnabled,
        gstRate,
        gstInclusive,
      }),
    [selectedPlan?.fee, discountType, discountValue, gstEnabled, gstRate, gstInclusive]
  );

  // Sync initial payment when plan, discount, or GST changes
  React.useEffect(() => {
    if (selectedPlan && collectPaymentNow) {
      setPaymentAmount(feeBreakdown.finalAmount);
    }
  }, [feeBreakdown.finalAmount, collectPaymentNow, selectedPlan]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      addToast({ type: 'error', title: 'Name Required', message: 'Please enter student full name.' });
      return;
    }
    const phoneCheck = normalizeMobileNumber(mobile, countryCode);
    if (!phoneCheck.valid) {
      addToast({ type: 'error', title: 'Invalid Mobile', message: phoneCheck.error || 'Please enter a valid mobile number.' });
      return;
    }
    const existingDup = students.find(
      (s) => getCanonicalPhoneKey(s.mobile, s.countryCode || '+91') === phoneCheck.e164Digits
    );
    if (existingDup) {
      addToast({
        type: 'error',
        title: 'Duplicate Student',
        message: `${phoneCheck.display} is already registered to ${existingDup.name} (${existingDup.studentId}).`,
      });
      return;
    }
    if (!address.trim()) {
      addToast({ type: 'error', title: 'Address Required', message: 'Please enter residential address.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await registerStudent({
        name,
        mobile: phoneCheck.nationalDigits,
        countryCode: phoneCheck.countryCode,
        whatsappConsent,
        email,
        address,
        fatherOrGuardianName,
        bloodGroup,
        shift,
        joiningDate,
        planId: selectedPlan?.id || plans[0].id,
        allottedSeatId: allottedSeatId || undefined,
        photoUrl,
        emergencyContact,
        notes,
        initialPayment:
          collectPaymentNow && paymentAmount > 0
            ? {
                amount: paymentAmount,
                baseAmount: feeBreakdown.basePrice,
                discount: feeBreakdown.discountAmount,
                discountType: feeBreakdown.discountType,
                discountValue: feeBreakdown.discountValue,
                offerId: selectedOffer?.id || '',
                offerName: selectedOffer?.title || '',
                offerCode: selectedOffer?.code || '',
                gstEnabled: feeBreakdown.gstEnabled,
                gstRate: feeBreakdown.gstRate,
                gstInclusive: feeBreakdown.gstInclusive,
                paymentMethod,
              }
            : undefined,
      });

      if (!res.success) {
        addToast({ type: 'error', title: 'Admission Failed', message: res.error });
      } else {
        addToast({
          type: 'success',
          title: 'Student Admitted',
          message: `${res.student?.name} registered with ID ${res.student?.studentId}.`,
        });
        onSuccess(res.student, res.receipt);
        onClose();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message || 'Failed to submit admission.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 animate-scale-in">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-600 rounded-xl">
              <UserPlus className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-base tracking-tight">New Student Admission</h3>
              <p className="text-xs text-indigo-200">Reading Room / Study Hall Registration Form</p>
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
        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6 flex-1">
          {/* Avatar / Photo Selection */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Student Photo (छात्र फोटो)
            </label>
            <div className="flex items-center gap-4">
              <img
                src={photoUrl}
                alt="Selected"
                className="w-16 h-16 rounded-full object-cover border-2 border-indigo-600 shadow-md bg-slate-100 shrink-0"
              />
              <div className="flex-1">
                <span className="text-xs text-slate-500 block mb-1.5 font-medium">
                  Select a preset profile or enter custom image URL:
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  {PRESET_AVATARS.map((url, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setPhotoUrl(url)}
                      className={`relative w-8 h-8 rounded-full overflow-hidden border-2 cursor-pointer transition ${
                        photoUrl === url ? 'border-indigo-600 ring-2 ring-indigo-300' : 'border-slate-300 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={url} alt="preset" className="w-full h-full object-cover" />
                      {photoUrl === url && (
                        <div className="absolute inset-0 bg-indigo-600/40 flex items-center justify-center text-white">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                <input
                  type="url"
                  placeholder="Or paste external photo URL..."
                  value={photoUrl.startsWith('http') && !PRESET_AVATARS.includes(photoUrl) ? photoUrl : ''}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  className="mt-2 w-full text-xs px-3 py-1.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Section 1: Personal Details */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700 border-b border-indigo-100 pb-1 flex items-center gap-1.5">
              <span>1. Student Profile (छात्र विवरण)</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name (पूरा नाम) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahul Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number (WhatsApp / SMS) *
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    aria-label="Country code"
                    className="w-24 px-2 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 shrink-0"
                  >
                    {COUNTRY_CODES.map((cc) => (
                      <option key={cc.code} value={cc.code}>
                        {cc.iso} {cc.code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    required
                    maxLength={12}
                    placeholder={countryCode === '+91' ? '9876543210' : 'Mobile number'}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>
                {(() => {
                  if (!mobile) return null;
                  const chk = normalizeMobileNumber(mobile, countryCode);
                  if (!chk.valid) {
                    return <p className="text-[11px] text-rose-600 mt-1 font-medium">{chk.error}</p>;
                  }
                  const dup = students.find(
                    (s) => getCanonicalPhoneKey(s.mobile, s.countryCode || '+91') === chk.e164Digits
                  );
                  if (dup) {
                    return (
                      <p className="text-[11px] text-amber-700 mt-1 font-semibold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        Already registered: {dup.name} ({dup.studentId})
                      </p>
                    );
                  }
                  return null;
                })()}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address (ईमेल)
                </label>
                <input
                  type="email"
                  placeholder="student@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Father / Guardian Name (अभिभावक का नाम)
                </label>
                <input
                  type="text"
                  placeholder="Guardian's Name"
                  value={fatherOrGuardianName}
                  onChange={(e) => setFatherOrGuardianName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Residential Address (स्थाई पता) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="House/Room No, Street, Colony, City"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Blood Group (रक्त समूह)
                </label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Emergency Phone (आपातकालीन नंबर)
                </label>
                <input
                  type="tel"
                  placeholder="Guardian contact number"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Membership & Seat Allocation */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700 border-b border-indigo-100 pb-1">
              2. Membership Plan & Seat Allocation (प्लान व सीट आवंटन)
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Membership Plan (प्लान चुनें) *
                </label>
                <select
                  value={planId}
                  onChange={(e) => setPlanId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {settings.currencySymbol || '₹'}
                      {p.fee} ({p.durationDays} Days)
                    </option>
                  ))}
                </select>
                {selectedPlan && (
                  <p className="text-[11px] text-slate-500 mt-1 italic">{selectedPlan.description}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Shift Timing (समय स्लॉट) *
                </label>
                <select
                  value={shift}
                  onChange={(e) => setShift(e.target.value as ShiftType)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="full_day">Full Day (24/7 Unlimited)</option>
                  <option value="morning">Morning Shift (6:00 AM - 2:00 PM)</option>
                  <option value="evening">Evening Shift (2:00 PM - 10:00 PM)</option>
                  <option value="night">Night Shift (10:00 PM - 6:00 AM)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Joining Date (शुरुआत तारीख) *
                </label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Allot Study Seat (सीट संख्या)
                </label>
                <select
                  value={allottedSeatId}
                  onChange={(e) => setAllottedSeatId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                >
                  <option value="">-- No Seat Now (Allot Later) --</option>
                  {availableSeats.map((s) => (
                    <option key={s.id} value={s.id}>
                      Seat {s.seatNumber} ({s.floor} - {s.section})
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-emerald-600 block mt-1 font-semibold">
                  {availableSeats.length} seats currently available for booking
                </span>
              </div>
            </div>
          </div>

          {/* Section 3: Fee Payment & Receipt */}
          <div className="space-y-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>3. Fee Collection (फीस जमा)</span>
              </h4>
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={collectPaymentNow}
                  onChange={(e) => setCollectPaymentNow(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                Collect Fee Now (रसीद बनाएं)
              </label>
            </div>

            {collectPaymentNow && (
              <div className="space-y-3 pt-2">
                {applicableOffers.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Apply Festival / Special Offer (ऑफर)
                    </label>
                    <select
                      value={selectedOfferId}
                      onChange={(e) => {
                        const oId = e.target.value;
                        setSelectedOfferId(oId);
                        const offer = offers.find((o) => o.id === oId);
                        if (offer) {
                          setDiscountType(offer.discountType);
                          setDiscountValue(offer.discountValue);
                        } else {
                          setDiscountType('none');
                          setDiscountValue(0);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-amber-50/40 text-xs font-semibold"
                    >
                      <option value="">-- No Offer --</option>
                      {applicableOffers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title} {o.code ? `(${o.code})` : ''} —{' '}
                          {o.discountType === 'percentage' ? `${o.discountValue}% OFF` : `₹${o.discountValue} OFF`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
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
                      <option value="none">None</option>
                      <option value="percentage">% Percent</option>
                      <option value="fixed">₹ Fixed</option>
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
                      Paying Amount ({settings.currencySymbol || '₹'})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Payment Mode
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="UPI">UPI</option>
                      <option value="CASH">Cash</option>
                      <option value="CARD">Card</option>
                      <option value="ONLINE">Online</option>
                    </select>
                  </div>
                </div>

                {selectedPlan && (
                  <div className="bg-white rounded-xl border border-slate-200 p-3 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2 text-slate-700">
                    <span>Base: {formatInr(feeBreakdown.basePrice, true)}</span>
                    {feeBreakdown.discountAmount > 0 && (
                      <span className="text-amber-700">
                        Disc: -{formatInr(feeBreakdown.discountAmount, true)}
                      </span>
                    )}
                    <span>Taxable: {formatInr(feeBreakdown.taxableAmount, true)}</span>
                    {feeBreakdown.gstEnabled && (
                      <span className="text-indigo-700">
                        GST ({feeBreakdown.gstRate}%): {formatInr(feeBreakdown.gstAmount, true)}
                      </span>
                    )}
                    <span className="font-black text-emerald-700">
                      Total: {formatInr(feeBreakdown.finalAmount, true)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* WhatsApp Notification Consent */}
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={whatsappConsent}
                onChange={(e) => setWhatsappConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
              />
              <div className="text-xs leading-relaxed">
                <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  WhatsApp Notification Consent (व्हाट्सएप सूचना सहमति)
                </span>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  I agree to receive automated WhatsApp updates on the registered mobile number above for <strong>fee reminders</strong>, <strong>payment confirmations</strong>, <strong>membership expiry alerts</strong>, and <strong>important library announcements</strong>. Consent is optional and can be withdrawn anytime from the Student Portal or library desk.
                </p>
              </div>
            </label>
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Remarks / Notes (टिप्पणी)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. UPSC preparation student, requested window corner seat..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Footer Submit */}
          <div className="pt-2 flex items-center justify-end gap-3">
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
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer transition shadow-md shadow-indigo-600/20 active:scale-98"
            >
              <UserPlus className="w-4 h-4" />
              {isSubmitting ? 'Registering...' : 'Complete Admission & Generate ID'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
