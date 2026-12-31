import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  Phone,
  IdCard,
  Armchair,
  AlertCircle,
  Loader2,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { StudentPhotoUpload } from '../common/StudentPhotoUpload';
import { Member, MemberType, MemberStatus } from '../../types';
import { ShiftType } from '../../types/readingRoom';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { useTenant } from '../../context/TenantContext';

export type MemberFormPayload = Omit<
  Member,
  'id' | 'createdAt' | 'updatedAt' | 'libraryId' | 'currentLoansCount' | 'outstandingFines'
>;

export interface SeatAssignmentSelection {
  seatId: string | null;
  shift: ShiftType;
}

interface MemberFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (
    data: MemberFormPayload,
    seatSelection: SeatAssignmentSelection
  ) => Promise<{ success: boolean; error?: string }> | { success: boolean; error?: string };
  initialData?: Member | null;
  existingCount: number;
}

const SHIFT_OPTIONS: { value: ShiftType; label: string; labelHi: string }[] = [
  { value: 'full_day', label: 'Full Day', labelHi: 'फुल डे (Full Day)' },
  { value: 'morning', label: 'Morning Shift', labelHi: 'सुबह की शिफ्ट (Morning)' },
  { value: 'evening', label: 'Evening Shift', labelHi: 'शाम की शिफ्ट (Evening)' },
  { value: 'night', label: 'Night Shift', labelHi: 'रात की शिफ्ट (Night)' },
];

const getDefaultMaxLoans = (type: MemberType, maxBooksStudent?: number): number => {
  if (type === 'faculty') return 8;
  if (type === 'staff') return 5;
  if (type === 'student') return maxBooksStudent || 3;
  return 2;
};

const addDaysToDate = (dateStr: string, days: number): string => {
  const base = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return dateStr;
  base.setDate(base.getDate() + days);
  return base.toISOString().split('T')[0];
};

const computeMonthlyFee = (fee: number, durationDays: number): number => {
  if (!fee || fee <= 0) return 0;
  if (!durationDays || durationDays <= 35) return Math.round(fee);
  return Math.round((fee / durationDays) * 30);
};

export const MemberFormModal: React.FC<MemberFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  existingCount,
}) => {
  const { language, members, settings } = useApp();
  const { seats, plans, students: rrStudents } = useReadingRoom();
  const { currentLibraryId } = useTenant();
  const isHindi = language === 'hi';

  // 1. Student Information
  const [memberCode, setMemberCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<Member['gender'] | ''>('');
  const [photoUrl, setPhotoUrl] = useState('');

  // 2. Contact Information
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');

  // 3. Membership Information
  const [memberType, setMemberType] = useState<MemberType>('student');
  const [department, setDepartment] = useState('');
  const [joinDate, setJoinDate] = useState(new Date().toISOString().split('T')[0]);
  const [planId, setPlanId] = useState('');
  const [monthlyFee, setMonthlyFee] = useState<string>('');
  const [expiryDate, setExpiryDate] = useState('');
  const [status, setStatus] = useState<MemberStatus>('active');

  // 4. Seat Assignment (optional)
  const [selectedSeatId, setSelectedSeatId] = useState('');
  const [shift, setShift] = useState<ShiftType>('full_day');

  // Notes
  const [notes, setNotes] = useState('');

  // UI state
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activePlans = useMemo(() => plans.filter((p) => p.isActive), [plans]);

  // Linked RR student (if editing an existing student who already has one)
  const linkedRRStudent = useMemo(() => {
    if (!initialData) return undefined;
    const codeKey = initialData.memberCode.trim().toLowerCase();
    const emailKey = (initialData.email || '').trim().toLowerCase();
    const phoneDigits = (initialData.phone || '').replace(/\D/g, '').slice(-10);

    return (
      (initialData.rrStudentId ? rrStudents.find((s) => s.id === initialData.rrStudentId) : undefined) ||
      rrStudents.find((s) => s.studentId.trim().toLowerCase() === codeKey) ||
      (phoneDigits.length >= 10
        ? rrStudents.find((s) => s.mobile.replace(/\D/g, '').slice(-10) === phoneDigits)
        : undefined) ||
      (emailKey ? rrStudents.find((s) => (s.email || '').trim().toLowerCase() === emailKey) : undefined)
    );
  }, [initialData, rrStudents]);

  const currentHeldSeatId = initialData?.allottedSeatId || linkedRRStudent?.allottedSeatId || '';

  // Strictly available seats from the current library (+ current student's own seat when editing)
  const selectableSeats = useMemo(() => {
    return seats
      .filter((s) => {
        if (currentLibraryId && s.libraryId && s.libraryId !== currentLibraryId) return false;
        if (currentHeldSeatId && s.id === currentHeldSeatId) return true;
        return s.status === 'available' && !s.currentStudentId;
      })
      .sort((a, b) => a.seatNumber.localeCompare(b.seatNumber, undefined, { numeric: true }));
  }, [seats, currentLibraryId, currentHeldSeatId]);

  const selectedSeatObj = useMemo(
    () => (selectedSeatId ? seats.find((s) => s.id === selectedSeatId) || null : null),
    [seats, selectedSeatId]
  );

  // Collision-free auto-generated Student ID / Member Code
  const generateNextMemberCode = (): string => {
    const year = new Date().getFullYear();
    const prefix = `MEM-${year}-`;
    let maxSeq = 100;

    const scan = (code?: string) => {
      if (!code) return;
      const match = code.trim().toUpperCase().match(/^MEM-\d{4}-(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
      }
    };

    members.forEach((m) => scan(m.memberCode));
    rrStudents.forEach((s) => scan(s.studentId));

    const fallbackSeq = Math.max(maxSeq + 1, existingCount + 101);
    let candidate = `${prefix}${String(fallbackSeq).padStart(3, '0')}`;
    let guard = fallbackSeq;
    while (
      members.some((m) => m.memberCode.toUpperCase() === candidate) ||
      rrStudents.some((s) => s.studentId.toUpperCase() === candidate)
    ) {
      guard += 1;
      candidate = `${prefix}${String(guard).padStart(3, '0')}`;
    }
    return candidate;
  };

  useEffect(() => {
    if (!isOpen) return;

    const today = new Date().toISOString().split('T')[0];

    if (initialData) {
      setMemberCode(initialData.memberCode);
      setFullName(initialData.fullName);
      setDateOfBirth(initialData.dateOfBirth || linkedRRStudent?.dateOfBirth || '');
      setGender(initialData.gender || linkedRRStudent?.gender || '');
      setPhotoUrl(initialData.photoUrl || linkedRRStudent?.photoUrl || '');

      setEmail(initialData.email || '');
      setPhone(initialData.phone || linkedRRStudent?.mobile || '');
      setAddress(initialData.address || linkedRRStudent?.address || '');
      setCity(initialData.city || linkedRRStudent?.city || '');
      setStateName(initialData.state || linkedRRStudent?.state || '');
      setPinCode(initialData.pinCode || linkedRRStudent?.pinCode || '');

      setMemberType(initialData.memberType || 'student');
      setDepartment(initialData.department || '');
      setJoinDate(initialData.joinDate || today);
      setPlanId(initialData.planId || linkedRRStudent?.planId || '');
      const existingFee = initialData.monthlyFee ?? linkedRRStudent?.monthlyFee;
      setMonthlyFee(existingFee !== undefined && existingFee !== null ? String(existingFee) : '');
      setExpiryDate(initialData.expiryDate || linkedRRStudent?.expiryDate || '');
      setStatus(initialData.status || 'active');

      setSelectedSeatId(initialData.allottedSeatId || linkedRRStudent?.allottedSeatId || '');
      setShift(initialData.shift || linkedRRStudent?.shift || 'full_day');

      setNotes(initialData.notes || '');
    } else {
      setMemberCode(generateNextMemberCode());
      setFullName('');
      setDateOfBirth('');
      setGender('');
      setPhotoUrl('');

      setEmail('');
      setPhone('');
      setAddress('');
      setCity('');
      setStateName('');
      setPinCode('');

      setMemberType('student');
      setDepartment('');
      setJoinDate(today);

      const defaultPlan = activePlans.find((p) => p.planType === 'monthly') || activePlans[0];
      if (defaultPlan) {
        setPlanId(defaultPlan.id);
        setMonthlyFee(String(computeMonthlyFee(defaultPlan.fee, defaultPlan.durationDays)));
        setExpiryDate(addDaysToDate(today, defaultPlan.durationDays || 30));
      } else {
        setPlanId('');
        setMonthlyFee('');
        setExpiryDate(addDaysToDate(today, 30));
      }

      setStatus('active');
      setSelectedSeatId('');
      setShift('full_day');
      setNotes('');
    }

    setErrors({});
    setSubmitError(null);
    setIsSubmitting(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData, isOpen]);

  const handlePlanChange = (nextPlanId: string) => {
    setPlanId(nextPlanId);
    const chosen = activePlans.find((p) => p.id === nextPlanId);
    if (chosen) {
      setMonthlyFee(String(computeMonthlyFee(chosen.fee, chosen.durationDays)));
      setExpiryDate(addDaysToDate(joinDate, chosen.durationDays || 30));
    }
  };

  const handleJoinDateChange = (nextDate: string) => {
    setJoinDate(nextDate);
    if (planId && nextDate) {
      const chosen = activePlans.find((p) => p.id === planId);
      if (chosen) {
        setExpiryDate(addDaysToDate(nextDate, chosen.durationDays || 30));
      }
    }
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!memberCode.trim()) {
      newErrors.memberCode = isHindi ? 'छात्र आईडी आवश्यक है' : 'Student ID is required';
    } else if (
      !initialData &&
      members.some((m) => m.memberCode.trim().toLowerCase() === memberCode.trim().toLowerCase())
    ) {
      newErrors.memberCode = isHindi ? 'यह आईडी पहले से मौजूद है' : 'This Student ID is already in use';
    }

    if (!fullName.trim()) {
      newErrors.fullName = isHindi ? 'पूरा नाम आवश्यक है' : 'Full name is required';
    }

    const emailTrim = email.trim().toLowerCase();
    if (!emailTrim || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      newErrors.email = isHindi ? 'सही ईमेल पता दर्ज करें' : 'Valid email address is required';
    } else if (
      members.some(
        (m) => m.id !== initialData?.id && m.email.trim().toLowerCase() === emailTrim
      )
    ) {
      newErrors.email = isHindi
        ? 'यह ईमेल पहले से पंजीकृत है'
        : 'A student with this email is already registered';
    }

    const phoneDigits = phone.replace(/\D/g, '');
    if (!phone.trim() || phoneDigits.length < 10) {
      newErrors.phone = isHindi
        ? 'सही 10 अंकों का मोबाइल नंबर दर्ज करें'
        : 'Valid contact phone number (min 10 digits) is required';
    } else {
      const last10 = phoneDigits.slice(-10);
      const dupPhone = members.find(
        (m) =>
          m.id !== initialData?.id &&
          (m.phone || '').replace(/\D/g, '').slice(-10) === last10
      );
      if (dupPhone) {
        newErrors.phone = isHindi
          ? `यह नंबर पहले से ${dupPhone.fullName} (${dupPhone.memberCode}) के पास है`
          : `Phone already registered to ${dupPhone.fullName} (${dupPhone.memberCode})`;
      }
    }

    if (monthlyFee !== '' && (Number.isNaN(Number(monthlyFee)) || Number(monthlyFee) < 0)) {
      newErrors.monthlyFee = isHindi ? 'सही फीस राशि दर्ज करें' : 'Enter a valid non-negative fee';
    }

    if (!expiryDate) {
      newErrors.expiryDate = isHindi ? 'समाप्ति तारीख आवश्यक है' : 'Expiry date is required';
    }

    if (selectedSeatId && !selectableSeats.some((s) => s.id === selectedSeatId)) {
      newErrors.seatId = isHindi
        ? 'चयनित सीट अब उपलब्ध नहीं है'
        : 'Selected seat is no longer available';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!validate() || isSubmitting) return;

    const chosenPlan = activePlans.find((p) => p.id === planId);
    const preservedMaxLoans = initialData
      ? initialData.maxLoansAllowed || getDefaultMaxLoans(memberType, settings.maxBooksStudent)
      : getDefaultMaxLoans(memberType, settings.maxBooksStudent);

    const parsedFee = monthlyFee.trim() === '' ? undefined : Number(monthlyFee);

    const payload: MemberFormPayload = {
      memberCode: memberCode.trim().toUpperCase(),
      fullName: fullName.trim(),
      dateOfBirth: dateOfBirth || undefined,
      gender: gender || undefined,
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      address: address.trim() || undefined,
      city: city.trim() || undefined,
      state: stateName.trim() || undefined,
      pinCode: pinCode.trim() || undefined,
      memberType,
      department: department.trim(),
      status,
      joinDate,
      expiryDate,
      planId: planId || undefined,
      planName: chosenPlan?.name || (planId ? initialData?.planName : undefined),
      monthlyFee: parsedFee,
      // Preserve borrowing quota internally so the separate Books/Circulation module continues working seamlessly
      maxLoansAllowed: preservedMaxLoans,
      photoUrl: photoUrl || '',
      notes: notes.trim(),
    };

    const seatSelection: SeatAssignmentSelection = {
      seatId: selectedSeatId || null,
      shift,
    };

    setIsSubmitting(true);
    try {
      const result = await onSubmit(payload, seatSelection);
      if (result && result.success === false) {
        setSubmitError(result.error || (isHindi ? 'छात्र को सहेजा नहीं जा सका।' : 'Could not save student.'));
        return;
      }
      onClose();
    } catch (err: any) {
      setSubmitError(err?.message || (isHindi ? 'छात्र को सहेजने में त्रुटि आई।' : 'Failed to save student.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const shiftLabel = SHIFT_OPTIONS.find((opt) => opt.value === shift);
  const currency = settings.currencySymbol || '₹';

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title={
        initialData
          ? isHindi
            ? 'छात्र की जानकारी बदलें (Edit Student)'
            : 'Edit Student Registration'
          : isHindi
          ? 'नया छात्र पंजीकरण (Register Student)'
          : 'Student Registration Form'
      }
      subtitle={
        isHindi
          ? 'व्यक्तिगत विवरण, संपर्क पता, सदस्यता प्लान और वैकल्पिक सीट आवंटन।'
          : 'Complete student profile, contact details, membership plan, and optional seat allocation.'
      }
      maxWidth="3xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        {submitError && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {/* Section 1: Student Information */}
        <section className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" />
              <span>{isHindi ? '1. छात्र की जानकारी' : '1. Student Information'}</span>
            </h4>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
              {memberCode}
            </span>
          </div>

          <StudentPhotoUpload
            value={photoUrl}
            onChange={setPhotoUrl}
            fullName={fullName}
            libraryId={currentLibraryId || settings.libraryId}
            studentCode={memberCode}
            isHindi={isHindi}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Student ID / Member Code */}
            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'छात्र आईडी / सदस्य कोड' : 'Student ID / Member Code'}{' '}
                <span className="text-[10px] font-semibold text-indigo-600">
                  ({isHindi ? 'स्वचालित' : 'Auto-generated'})
                </span>
              </label>
              <input
                type="text"
                value={memberCode}
                readOnly
                className={`w-full px-3 py-2 text-xs sm:text-sm rounded-xl border font-mono bg-slate-50 text-slate-700 cursor-not-allowed ${
                  errors.memberCode ? 'border-rose-400' : 'border-slate-200'
                }`}
              />
              {errors.memberCode && <p className="text-[11px] text-rose-500 mt-1">{errors.memberCode}</p>}
            </div>

            {/* Full Name */}
            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'पूरा नाम (Full Name) *' : 'Full Name *'}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={isHindi ? 'जैसे: राहुल शर्मा' : 'e.g. Rahul Sharma'}
                className={`w-full px-3 py-2 text-xs sm:text-sm rounded-xl border ${
                  errors.fullName ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                } focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden`}
              />
              {errors.fullName && <p className="text-[11px] text-rose-500 mt-1">{errors.fullName}</p>}
            </div>

            {/* Date of Birth */}
            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'जन्म तिथि (Date of Birth)' : 'Date of Birth'}
              </label>
              <input
                type="date"
                value={dateOfBirth}
                max={new Date().toISOString().split('T')[0]}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              />
            </div>

            {/* Gender */}
            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'लिंग (Gender)' : 'Gender'}
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as Member['gender'] | '')}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              >
                <option value="">{isHindi ? 'चुनें...' : 'Select gender'}</option>
                <option value="male">{isHindi ? 'पुरुष (Male)' : 'Male'}</option>
                <option value="female">{isHindi ? 'महिला (Female)' : 'Female'}</option>
                <option value="other">{isHindi ? 'अन्य (Other)' : 'Other'}</option>
                <option value="prefer_not_to_say">{isHindi ? 'बताना नहीं चाहते' : 'Prefer not to say'}</option>
              </select>
            </div>
          </div>
        </section>

        {/* Section 2: Contact Information */}
        <section className="space-y-4">
          <div className="border-b border-slate-200 pb-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5" />
              <span>{isHindi ? '2. संपर्क जानकारी' : '2. Contact Information'}</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {/* Email Address */}
            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'ईमेल पता (Email Address) *' : 'Email Address *'}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
                className={`w-full px-3 py-2 text-xs sm:text-sm rounded-xl border ${
                  errors.email ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                } focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden`}
              />
              {errors.email && <p className="text-[11px] text-rose-500 mt-1">{errors.email}</p>}
            </div>

            {/* Contact Phone (Required) */}
            <div className="sm:col-span-1 lg:col-span-1">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'मोबाइल नंबर (Phone) *' : 'Contact Phone *'}
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className={`w-full px-3 py-2 text-xs sm:text-sm rounded-xl border ${
                  errors.phone ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                } focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden`}
              />
              {errors.phone && <p className="text-[11px] text-rose-500 mt-1">{errors.phone}</p>}
            </div>

            {/* Complete Address */}
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'पूरा पता (Complete Address)' : 'Complete Address'}
              </label>
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={isHindi ? 'मकान नं., गली, मोहल्ला / क्षेत्र...' : 'House no., street, locality, landmark...'}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden resize-none"
              />
            </div>

            {/* City */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'शहर (City)' : 'City'}
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder={isHindi ? 'जैसे: जयपुर' : 'e.g. Jaipur'}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              />
            </div>

            {/* State */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'राज्य (State)' : 'State'}
              </label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder={isHindi ? 'जैसे: राजस्थान' : 'e.g. Rajasthan'}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              />
            </div>

            {/* PIN Code */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'पिन कोड (PIN Code)' : 'PIN Code'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="302001"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 font-mono focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              />
            </div>
          </div>
        </section>

        {/* Section 3: Membership Information */}
        <section className="space-y-4">
          <div className="border-b border-slate-200 pb-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
              <IdCard className="w-3.5 h-3.5" />
              <span>{isHindi ? '3. सदस्यता जानकारी' : '3. Membership Information'}</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {/* Membership Category */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'सदस्यता श्रेणी (Category)' : 'Membership Category'}
              </label>
              <select
                value={memberType}
                onChange={(e) => setMemberType(e.target.value as MemberType)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              >
                <option value="student">{isHindi ? 'छात्र (Student)' : 'Student'}</option>
                <option value="faculty">{isHindi ? 'शिक्षक / शोधकर्ता (Faculty)' : 'Faculty & Researcher'}</option>
                <option value="staff">{isHindi ? 'स्टाफ (Staff)' : 'Staff'}</option>
                <option value="general">{isHindi ? 'सामान्य सदस्य (General)' : 'General / Public'}</option>
              </select>
            </div>

            {/* Department / Class */}
            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'कक्षा / विभाग / परीक्षा (Department / Class)' : 'Department / Class'}
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder={isHindi ? 'जैसे: B.Sc, 12वीं, UPSC, SSC...' : 'e.g. Computer Science, UPSC, Class 12'}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              />
            </div>

            {/* Membership Plan */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'सदस्यता प्लान (Membership Plan)' : 'Membership Plan'}
              </label>
              <select
                value={planId}
                onChange={(e) => handlePlanChange(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              >
                <option value="">
                  {isHindi ? 'कस्टम प्लान (Manual)' : 'Custom / Standard Plan'}
                </option>
                {activePlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({currency}
                    {p.fee} / {p.durationDays}d)
                  </option>
                ))}
              </select>
            </div>

            {/* Monthly Fees */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? `मासिक शुल्क (${currency})` : `Monthly Fees (${currency})`}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  {currency}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(e.target.value)}
                  placeholder="0"
                  className={`w-full pl-7 pr-3 py-2 text-xs sm:text-sm rounded-xl border font-mono ${
                    errors.monthlyFee ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                  } focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden`}
                />
              </div>
              {errors.monthlyFee && <p className="text-[11px] text-rose-500 mt-1">{errors.monthlyFee}</p>}
            </div>

            {/* Status */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'स्थिति (Status)' : 'Status'}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as MemberStatus)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              >
                <option value="active">{isHindi ? 'सक्रिय (Active)' : 'Active'}</option>
                <option value="suspended">{isHindi ? 'निलंबित / निष्क्रिय (Suspended)' : 'Suspended'}</option>
                <option value="expired">{isHindi ? 'समाप्त (Expired)' : 'Expired'}</option>
              </select>
            </div>

            {/* Join Date */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'शामिल होने की तारीख (Join Date)' : 'Join Date'}
              </label>
              <input
                type="date"
                value={joinDate}
                onChange={(e) => handleJoinDateChange(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
              />
            </div>

            {/* Expiry Date */}
            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isHindi ? 'समाप्ति तारीख (Expiry Date) *' : 'Expiry Date *'}
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className={`w-full px-3 py-2 text-xs sm:text-sm rounded-xl border ${
                  errors.expiryDate ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                } focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden`}
              />
              {errors.expiryDate && <p className="text-[11px] text-rose-500 mt-1">{errors.expiryDate}</p>}
            </div>
          </div>
        </section>

        {/* Section 4: Seat Assignment (Optional) */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
              <Armchair className="w-3.5 h-3.5" />
              <span>{isHindi ? '4. सीट आवंटन (वैकल्पिक)' : '4. Seat Assignment (Optional)'}</span>
            </h4>
            <span className="text-[11px] font-semibold text-slate-500">
              {selectableSeats.length}{' '}
              {isHindi ? 'सीटें उपलब्ध' : selectableSeats.length === 1 ? 'seat available' : 'seats available'}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200/80 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Seat Selection Dropdown */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isHindi ? 'उपलब्ध सीट चुनें (Optional)' : 'Select Available Seat (Optional)'}
                </label>
                <select
                  value={selectedSeatId}
                  onChange={(e) => {
                    setSelectedSeatId(e.target.value);
                    setErrors((prev) => ({ ...prev, seatId: '' }));
                  }}
                  className={`w-full px-3 py-2 text-xs sm:text-sm rounded-xl border bg-white ${
                    errors.seatId ? 'border-rose-400' : 'border-emerald-300'
                  } focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 outline-hidden`}
                >
                  <option value="">
                    {isHindi
                      ? 'बिना सीट के सहेजें (Assign Later)'
                      : 'No seat — save without assigning'}
                  </option>
                  {selectableSeats.map((s) => {
                    const isCurrent = currentHeldSeatId === s.id;
                    const extras = [s.section, s.floor].filter(Boolean).join(' • ');
                    return (
                      <option key={s.id} value={s.id}>
                        Seat {s.seatNumber}
                        {extras ? ` (${extras})` : ''}
                        {isCurrent ? (isHindi ? ' — वर्तमान सीट' : ' — Current Seat') : ''}
                      </option>
                    );
                  })}
                </select>
                {errors.seatId && <p className="text-[11px] text-rose-600 mt-1">{errors.seatId}</p>}
              </div>

              {/* Shift Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isHindi ? 'शिफ्ट चुनें (Shift)' : 'Shift'}
                </label>
                <select
                  value={shift}
                  onChange={(e) => setShift(e.target.value as ShiftType)}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-emerald-300 bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 outline-hidden"
                >
                  {SHIFT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isHindi ? opt.labelHi : opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedSeatObj ? (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-white border border-emerald-200 text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <p>
                  {isHindi ? (
                    <>
                      सहेजने के बाद <strong>सीट {selectedSeatObj.seatNumber}</strong> ({shiftLabel?.labelHi}) को{' '}
                      <strong>{fullName.trim() || 'इस छात्र'}</strong> ({memberCode}) के नाम पर{' '}
                      <strong>Occupied</strong> कर दिया जाएगा।
                    </>
                  ) : (
                    <>
                      On save, <strong>Seat {selectedSeatObj.seatNumber}</strong> ({shiftLabel?.label}) will be
                      marked <strong>Occupied</strong> and linked to{' '}
                      <strong>{fullName.trim() || 'this student'}</strong> ({memberCode}).
                    </>
                  )}
                </p>
              </div>
            ) : selectableSeats.length === 0 ? (
              <p className="text-[11px] text-slate-600">
                {isHindi
                  ? 'इस समय कोई खाली सीट उपलब्ध नहीं है। आप बिना सीट चुने छात्र को सहेज सकते हैं और बाद में सीट दे सकते हैं।'
                  : 'No vacant seats are currently available in this library. You can save the student without a seat and assign one later.'}
              </p>
            ) : (
              <p className="text-[11px] text-slate-600">
                {isHindi
                  ? 'यह चरण वैकल्पिक है। आप छात्र को बिना सीट के भी सहेज सकते हैं।'
                  : 'Optional — leave as "No seat" to save the student without allocating a desk.'}
              </p>
            )}
          </div>
        </section>

        {/* Internal Staff Notes */}
        <section className="space-y-2">
          <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>{isHindi ? 'विशेष नोट (Optional Staff Notes)' : 'Staff Notes (Optional)'}</span>
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              isHindi
                ? 'जैसे: छात्रवृत्ति, परीक्षा बैच या विशेष निर्देश...'
                : 'Optional remarks, batch info, or special instructions...'
            }
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden resize-none"
          />
        </section>

        {/* Sticky Footer so Save button is always visible on mobile, tablet & desktop */}
        <div className="sticky -bottom-4 sm:-bottom-5 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3.5 bg-white/95 backdrop-blur-xs border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer disabled:opacity-60"
          >
            {isHindi ? 'रद्द करें (Cancel)' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition shadow-sm cursor-pointer disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {isSubmitting
                ? isHindi
                  ? 'सहेजा जा रहा है...'
                  : 'Saving...'
                : initialData
                ? isHindi
                  ? 'बदलाव सहेजें (Save Changes)'
                  : 'Save Changes'
                : isHindi
                ? 'छात्र सहेजें (Register Student)'
                : 'Save Student'}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
