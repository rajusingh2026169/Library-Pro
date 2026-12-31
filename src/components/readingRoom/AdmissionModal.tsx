import React, { useState, useEffect, useMemo } from 'react';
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
  Check,
  MessageSquare,
  AlertTriangle,
  User,
  BookOpen,
  IdCard,
} from 'lucide-react';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { useApp } from '../../context/AppContext';
import { ShiftType, RRDiscountType, StudentGender } from '../../types/readingRoom';
import { calculatePricingBreakdown, isOfferActiveForPlan, formatInr } from '../../lib/pricing';
import { COUNTRY_CODES, getCanonicalPhoneKey, normalizeMobileNumber } from '../../lib/phone';
import { StudentPhotoUpload } from '../common/StudentPhotoUpload';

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

function computeExpiryDate(startDateStr: string, durationDays: number): string {
  const base = startDateStr ? new Date(startDateStr) : new Date();
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + (durationDays || 30));
    return fallback.toISOString().split('T')[0];
  }
  base.setDate(base.getDate() + (durationDays || 30));
  return base.toISOString().split('T')[0];
}

function computeMonthlyFeeFromPlan(fee: number, durationDays: number): number {
  if (!Number.isFinite(fee) || fee <= 0) return 0;
  if (!Number.isFinite(durationDays) || durationDays <= 0) return Math.round(fee);
  return Math.round((fee / durationDays) * 30);
}

export const AdmissionModal: React.FC<AdmissionModalProps> = ({
  isOpen,
  onClose,
  preselectedSeatId,
  onSuccess,
}) => {
  const { plans, seats, offers, students, registerStudent, generateNextStudentCode } = useReadingRoom();
  const { settings, addToast } = useApp();

  const today = new Date().toISOString().split('T')[0];
  const activePlans = useMemo(() => {
    const list = plans.filter((p) => p.isActive !== false);
    return list.length > 0 ? list : plans;
  }, [plans]);

  // 1. Personal Details
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<StudentGender | ''>('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [fatherOrGuardianName, setFatherOrGuardianName] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');

  // 2. Contact Details
  const [countryCode, setCountryCode] = useState('+91');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState(false);

  // 3. Library Details
  const [registrationDate, setRegistrationDate] = useState(today);
  const [planId, setPlanId] = useState(() => (activePlans.length > 0 ? activePlans[0].id : ''));
  const [joiningDate, setJoiningDate] = useState(today);
  const [expiryDate, setExpiryDate] = useState(() =>
    computeExpiryDate(today, activePlans[0]?.durationDays || 30)
  );
  const [expiryManuallyEdited, setExpiryManuallyEdited] = useState(false);
  const [monthlyFee, setMonthlyFee] = useState<number>(() =>
    computeMonthlyFeeFromPlan(activePlans[0]?.fee || 0, activePlans[0]?.durationDays || 30)
  );

  // 4. Seat Details
  const [assignSeatNow, setAssignSeatNow] = useState<boolean>(Boolean(preselectedSeatId));
  const [shift, setShift] = useState<ShiftType>('full_day');
  const [allottedSeatId, setAllottedSeatId] = useState(preselectedSeatId || '');
  const [notes, setNotes] = useState('');

  // Initial Fee Payment (existing workflow preserved)
  const [collectPaymentNow, setCollectPaymentNow] = useState(true);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [selectedOfferId, setSelectedOfferId] = useState<string>('');
  const [discountType, setDiscountType] = useState<RRDiscountType>('none');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'ONLINE' | 'CARD'>('UPI');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync seat and plan defaults cleanly whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    const initialPlan = activePlans[0];
    setPlanId((prev) => (prev && activePlans.some((p) => p.id === prev) ? prev : initialPlan?.id || ''));
    if (preselectedSeatId) {
      setAssignSeatNow(true);
      setAllottedSeatId(preselectedSeatId);
    } else {
      setAssignSeatNow(false);
      setAllottedSeatId('');
    }
    setRegistrationDate(new Date().toISOString().split('T')[0]);
    setJoiningDate(new Date().toISOString().split('T')[0]);
    setExpiryManuallyEdited(false);
  }, [isOpen, preselectedSeatId, activePlans]);

  // Strictly available seats only (exclude occupied, reserved, and maintenance/blocked)
  const availableSeats = useMemo(
    () => seats.filter((s) => s.status === 'available' && !s.currentStudentId),
    [seats]
  );

  const selectedPlan = activePlans.find((p) => p.id === planId) || activePlans[0];
  const applicableOffers = offers.filter((o) => isOfferActiveForPlan(o, selectedPlan?.id));
  const selectedOffer = offers.find((o) => o.id === selectedOfferId) || null;
  const generatedStudentId = useMemo(
    () => (isOpen ? generateNextStudentCode() : ''),
    [isOpen, students.length]
  );

  // Auto-calculate expiry date & monthly fees when plan or start date changes
  useEffect(() => {
    if (!selectedPlan) return;
    if (!expiryManuallyEdited) {
      setExpiryDate(computeExpiryDate(joiningDate, selectedPlan.durationDays));
    }
    setMonthlyFee(computeMonthlyFeeFromPlan(selectedPlan.fee, selectedPlan.durationDays));
  }, [selectedPlan?.id, selectedPlan?.fee, selectedPlan?.durationDays, joiningDate, expiryManuallyEdited]);

  const gstEnabled = Boolean(settings.studentGstEnabled);
  const gstRate = Number(settings.studentGstRate ?? 18);
  const gstInclusive = Boolean(settings.studentGstInclusive);

  const feeBreakdown = useMemo(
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

  useEffect(() => {
    if (selectedPlan && collectPaymentNow) {
      setPaymentAmount(feeBreakdown.finalAmount);
    }
  }, [feeBreakdown.finalAmount, collectPaymentNow, selectedPlan]);

  if (!isOpen) return null;

  const fullNamePreview = `${firstName} ${lastName}`.replace(/\s+/g, ' ').trim();
  const initials = fullNamePreview
    ? fullNamePreview
        .split(' ')
        .map((part) => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'ST';

  const resetForm = () => {
    setFirstName('');
    setLastName('');
    setDateOfBirth('');
    setGender('');
    setPhotoUrl('');
    setFatherOrGuardianName('');
    setBloodGroup('');
    setMobile('');
    setEmail('');
    setAddress('');
    setCity('');
    setStateName('');
    setPinCode('');
    setEmergencyContact('');
    setWhatsappConsent(false);
    setAssignSeatNow(false);
    setAllottedSeatId('');
    setShift('full_day');
    setNotes('');
    setSelectedOfferId('');
    setDiscountType('none');
    setDiscountValue(0);
    setExpiryManuallyEdited(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!firstName.trim()) {
      addToast({ type: 'error', title: 'First Name Required', message: 'Please enter the student first name.' });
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
      addToast({ type: 'error', title: 'Address Required', message: 'Please enter the complete residential address.' });
      return;
    }

    if (pinCode.trim() && !/^\d{4,10}$/.test(pinCode.trim())) {
      addToast({ type: 'error', title: 'Invalid PIN Code', message: 'Please enter a valid numeric PIN code.' });
      return;
    }

    if (assignSeatNow && allottedSeatId) {
      const seatCheck = availableSeats.find((s) => s.id === allottedSeatId);
      if (!seatCheck) {
        addToast({
          type: 'error',
          title: 'Seat Unavailable',
          message: 'Please select an available seat (occupied, reserved, or blocked seats cannot be assigned).',
        });
        return;
      }
    }

    if (!selectedPlan) {
      addToast({ type: 'error', title: 'Plan Required', message: 'Please configure and select a membership plan.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await registerStudent({
        name: fullNamePreview,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        dateOfBirth: dateOfBirth || undefined,
        gender: gender || undefined,
        photoUrl: photoUrl.trim(),
        mobile: phoneCheck.nationalDigits,
        countryCode: phoneCheck.countryCode,
        whatsappConsent,
        email: email.trim(),
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pinCode: pinCode.trim(),
        fatherOrGuardianName: fatherOrGuardianName.trim(),
        bloodGroup,
        emergencyContact: emergencyContact.trim(),
        shift,
        registrationDate,
        joiningDate,
        expiryDate,
        monthlyFee,
        planId: selectedPlan.id,
        allottedSeatId: assignSeatNow && allottedSeatId ? allottedSeatId : undefined,
        notes: notes.trim(),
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
        addToast({ type: 'error', title: 'Registration Failed', message: res.error });
      } else {
        addToast({
          type: 'success',
          title: 'Student Registered',
          message: `${res.student?.name} registered with ID ${res.student?.studentId}${
            res.student?.allottedSeatNumber ? ` • Seat ${res.student.allottedSeatNumber}` : ''
          }.`,
        });
        resetForm();
        onSuccess(res.student, res.receipt);
        onClose();
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message || 'Failed to submit registration.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92dvh] my-auto flex flex-col overflow-hidden border border-slate-200 animate-scale-in">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-indigo-600 rounded-xl shrink-0">
              <UserPlus className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base tracking-tight truncate">
                Student Registration Form
              </h3>
              <p className="text-[11px] sm:text-xs text-indigo-200 truncate">
                Reading Room / Study Hall Admission &amp; Seat Setup
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {generatedStudentId && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/20 font-mono text-[11px] font-bold text-amber-300">
                <IdCard className="w-3.5 h-3.5" />
                {generatedStudentId}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close registration form"
              className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6 flex-1">
          {/* SECTION 1: PERSONAL DETAILS */}
          <section className="space-y-4">
            <div className="flex items-center justify-between border-b border-indigo-100 pb-1.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" />
                <span>Personal Details</span>
              </h4>
              {generatedStudentId && (
                <span className="sm:hidden font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                  ID: {generatedStudentId}
                </span>
              )}
            </div>

            {/* Student Photo */}
            <div className="space-y-2">
              <StudentPhotoUpload
                value={photoUrl}
                onChange={setPhotoUrl}
                fullName={fullNamePreview}
                libraryId={settings.libraryId}
                studentCode={generatedStudentId}
              />
              <div className="flex items-center gap-1.5 flex-wrap px-1">
                <span className="text-[10px] font-semibold text-slate-500 mr-1">Or quick avatar:</span>
                {PRESET_AVATARS.map((url, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setPhotoUrl(url)}
                    className={`relative w-7 h-7 rounded-full overflow-hidden border-2 cursor-pointer transition ${
                      photoUrl === url
                        ? 'border-indigo-600 ring-2 ring-indigo-300'
                        : 'border-slate-300 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt={`Preset avatar ${i + 1}`} className="w-full h-full object-cover" />
                    {photoUrl === url && (
                      <div className="absolute inset-0 bg-indigo-600/40 flex items-center justify-center text-white">
                        <Check className="w-3 h-3" />
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="sm:col-span-1 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  First Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahul"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="sm:col-span-1 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Last Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Sharma"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="sm:col-span-1 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date of Birth
                </label>
                <input
                  type="date"
                  max={today}
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="sm:col-span-1 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Gender
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as StudentGender | '')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Select Gender --</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </div>

              <div className="sm:col-span-1 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Father / Guardian Name
                </label>
                <input
                  type="text"
                  placeholder="Optional"
                  value={fatherOrGuardianName}
                  onChange={(e) => setFatherOrGuardianName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="sm:col-span-1 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Blood Group
                </label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Optional --</option>
                  {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* SECTION 2: CONTACT DETAILS */}
          <section className="space-y-4">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 border-b border-indigo-100 pb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              <span>Contact Details</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number *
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

              <div className="sm:col-span-2 lg:col-span-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Emergency Phone
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    placeholder="Optional"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value.replace(/[^\d+\s-]/g, ''))}
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    placeholder="student@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Complete Address *
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="House / Flat No., Building, Street, Landmark, Locality"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  City
                </label>
                <input
                  type="text"
                  placeholder="e.g. Jaipur"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  State
                </label>
                <input
                  type="text"
                  placeholder="e.g. Rajasthan"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PIN Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="e.g. 302001"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </section>

          {/* SECTION 3: LIBRARY DETAILS */}
          <section className="space-y-4">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 border-b border-indigo-100 pb-1.5 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Library Details</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Student ID (Auto-Generated)
                </label>
                <input
                  type="text"
                  readOnly
                  value={generatedStudentId}
                  className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-900 text-sm font-mono font-bold cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Registration Date *
                </label>
                <input
                  type="date"
                  required
                  value={registrationDate}
                  onChange={(e) => setRegistrationDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Monthly Fees ({settings.currencySymbol || '₹'})
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Membership Plan *
                </label>
                <select
                  value={planId}
                  onChange={(e) => {
                    setPlanId(e.target.value);
                    setExpiryManuallyEdited(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                >
                  {activePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {settings.currencySymbol || '₹'}
                      {p.fee} ({p.durationDays} Days)
                    </option>
                  ))}
                </select>
                {selectedPlan && (
                  <p className="text-[11px] text-slate-500 mt-1">{selectedPlan.description}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Membership Start Date *
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    required
                    value={joiningDate}
                    onChange={(e) => {
                      setJoiningDate(e.target.value);
                      setExpiryManuallyEdited(false);
                    }}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="sm:col-span-1 lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Membership Expiry Date *
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    required
                    min={joiningDate}
                    value={expiryDate}
                    onChange={(e) => {
                      setExpiryDate(e.target.value);
                      setExpiryManuallyEdited(true);
                    }}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                {selectedPlan && !expiryManuallyEdited && (
                  <p className="text-[11px] text-emerald-700 mt-1 font-medium">
                    Auto-calculated for {selectedPlan.durationDays} days from start date.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* SECTION 4: SEAT DETAILS */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-1.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                <Armchair className="w-3.5 h-3.5" />
                <span>Seat Details</span>
              </h4>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignSeatNow}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAssignSeatNow(checked);
                    if (!checked) setAllottedSeatId('');
                  }}
                  className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <span>Seat Assignment (Optional)</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Shift Selection *
                </label>
                <div className="relative">
                  <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={shift}
                    onChange={(e) => setShift(e.target.value as ShiftType)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="full_day">Full Day (24/7 Unlimited)</option>
                    <option value="morning">Morning Shift (6:00 AM - 2:00 PM)</option>
                    <option value="evening">Evening Shift (2:00 PM - 10:00 PM)</option>
                    <option value="night">Night Shift (10:00 PM - 6:00 AM)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Seat Number {assignSeatNow ? '(Select Available Seat)' : '(Assign Later)'}
                </label>
                <select
                  value={assignSeatNow ? allottedSeatId : ''}
                  disabled={!assignSeatNow}
                  onChange={(e) => {
                    setAllottedSeatId(e.target.value);
                    if (e.target.value) setAssignSeatNow(true);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">
                    {assignSeatNow ? '-- Select Available Seat --' : 'Not assigned (optional)'}
                  </option>
                  {availableSeats.map((s) => (
                    <option key={s.id} value={s.id}>
                      Seat {s.seatNumber} ({s.floor} - {s.section})
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-emerald-700 block mt-1 font-semibold">
                  {availableSeats.length} vacant seat{availableSeats.length === 1 ? '' : 's'} available
                </span>
              </div>
            </div>
          </section>

          {/* SECTION 5: INITIAL FEE COLLECTION (Preserved) */}
          <section className="space-y-4 bg-slate-50 p-3.5 sm:p-4 rounded-xl border border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>Fee Collection &amp; Receipt</span>
              </h4>
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={collectPaymentNow}
                  onChange={(e) => setCollectPaymentNow(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                Collect Fee Now
              </label>
            </div>

            {collectPaymentNow && (
              <div className="space-y-3 pt-1">
                {applicableOffers.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Apply Festival / Special Offer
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

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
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
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold disabled:bg-slate-100"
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
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Payment Mode
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
          </section>

          {/* Notification Preference */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-indigo-50 border border-indigo-200">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={whatsappConsent}
                onChange={(e) => setWhatsappConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-indigo-400 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
              />
              <div className="text-xs leading-relaxed">
                <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  Library Notification Preference
                </span>
                <p className="text-[11px] text-indigo-800 mt-0.5">
                  Receive fee reminders, payment confirmations, expiry alerts, and announcements via the library desk or Student Portal. Optional and can be updated anytime.
                </p>
              </div>
            </label>
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Remarks / Notes
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Exam preparation batch, special seating request..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Footer Submit */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer transition shadow-md shadow-indigo-600/20 active:scale-98"
            >
              <UserPlus className="w-4 h-4" />
              {isSubmitting ? 'Registering...' : 'Complete Registration & Generate ID'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
