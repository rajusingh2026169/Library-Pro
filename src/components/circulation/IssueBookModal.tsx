import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../common/Modal';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { useTenant } from '../../context/TenantContext';
import { CirculationService } from '../../services/circulationService';
import { Member } from '../../types';
import { RRStudent } from '../../types/readingRoom';
import { AlertCircle, CheckCircle2, Calendar, BookOpen, User, QrCode } from 'lucide-react';
import { QRScannerModal, ScannedResult } from '../common/QRScannerModal';

interface IssueBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedBookId?: string;
  preselectedMemberId?: string;
}

const normalizePhone = (phone?: string) => (phone || '').replace(/\D/g, '').slice(-10);

export const IssueBookModal: React.FC<IssueBookModalProps> = ({
  isOpen,
  onClose,
  preselectedBookId,
  preselectedMemberId,
}) => {
  const { books, members, loans, settings, issueBook, addMember, language } = useApp();
  const { students: rrStudents } = useReadingRoom();
  const { currentLibraryId } = useTenant();
  const isHindi = language === 'hi';

  const [selectedBookId, setSelectedBookId] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [customDueDate, setCustomDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanTarget, setScanTarget] = useState<'book' | 'member'>('book');

  const findMatchingMember = (stu: RRStudent): Member | undefined => {
    const stuCode = (stu.studentId || '').trim().toLowerCase();
    const stuEmail = (stu.email || '').trim().toLowerCase();
    const stuPhone = normalizePhone(stu.mobile);
    const stuName = (stu.name || '').trim().toLowerCase();

    return members.find((m) => {
      if (stuCode && m.memberCode.trim().toLowerCase() === stuCode) return true;
      if (stuEmail && m.email && m.email.trim().toLowerCase() === stuEmail) return true;
      const mPhone = normalizePhone(m.phone);
      if (stuPhone.length >= 7 && mPhone.length >= 7 && stuPhone === mPhone) return true;
      if (stuName && m.fullName.trim().toLowerCase() === stuName) return true;
      return false;
    });
  };

  // Reading room students who do not yet have a corresponding Library Member record
  const extraRRStudents = useMemo(
    () => rrStudents.filter((stu) => stu.status !== 'inactive' && !findMatchingMember(stu)),
    [rrStudents, members]
  );

  const mapRRStudentToPreviewMember = (stu: RRStudent): Member => {
    const today = new Date().toISOString().split('T')[0];
    const isExpired = stu.status === 'expired' || (stu.expiryDate ? stu.expiryDate < today : false);
    return {
      id: `rr:${stu.id}`,
      libraryId: stu.libraryId || currentLibraryId || settings.libraryId,
      memberCode: stu.studentId,
      fullName: stu.name,
      email: stu.email?.trim() || `${stu.studentId.toLowerCase()}@library.local`,
      phone: stu.mobile || '',
      memberType: 'student',
      department: stu.allottedSeatNumber
        ? `Reading Room • Seat ${stu.allottedSeatNumber}`
        : 'Reading Room',
      status: isExpired ? 'expired' : 'active',
      joinDate: stu.joiningDate || today,
      expiryDate: stu.expiryDate || today,
      maxLoansAllowed: settings.maxBooksStudent || 3,
      currentLoansCount: 0,
      outstandingFines: 0,
      photoUrl: stu.photoUrl || '',
      notes: stu.notes || `Linked from Reading Room (${stu.studentId})`,
      createdAt: stu.createdAt,
      updatedAt: stu.updatedAt,
    };
  };

  const handleScan = (result: ScannedResult) => {
    const raw = (result.id || result.raw || '').trim().toLowerCase();
    if (scanTarget === 'book') {
      const found = books.find(
        (b) =>
          b.id.toLowerCase() === raw ||
          b.isbn.toLowerCase() === raw ||
          (result.data?.isbn && b.isbn.toLowerCase() === result.data.isbn.toLowerCase()) ||
          b.title.toLowerCase().includes(raw)
      );
      if (found) {
        setSelectedBookId(found.id);
        setIsScannerOpen(false);
      }
    } else {
      const foundMember = members.find(
        (m) =>
          m.id.toLowerCase() === raw ||
          m.memberCode.toLowerCase() === raw ||
          m.fullName.toLowerCase().includes(raw)
      );
      if (foundMember) {
        setSelectedMemberId(foundMember.id);
        setIsScannerOpen(false);
        return;
      }

      const foundRR = rrStudents.find(
        (s) =>
          s.status !== 'inactive' &&
          (s.id.toLowerCase() === raw ||
            s.studentId.toLowerCase() === raw ||
            s.mobile.toLowerCase() === raw ||
            s.name.toLowerCase().includes(raw))
      );
      if (foundRR) {
        const matched = findMatchingMember(foundRR);
        setSelectedMemberId(matched ? matched.id : `rr:${foundRR.id}`);
        setIsScannerOpen(false);
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSelectedBookId(preselectedBookId || '');
      if (preselectedMemberId) {
        const directMember = members.find((m) => m.id === preselectedMemberId);
        if (directMember) {
          setSelectedMemberId(directMember.id);
        } else {
          const rrStu = rrStudents.find((s) => s.id === preselectedMemberId);
          if (rrStu) {
            const matched = findMatchingMember(rrStu);
            setSelectedMemberId(matched ? matched.id : `rr:${rrStu.id}`);
          } else {
            setSelectedMemberId(preselectedMemberId);
          }
        }
      } else {
        setSelectedMemberId('');
      }
      setNotes('');
      // Compute default due date
      const due = CirculationService.calculateDueDate('student', settings);
      setCustomDueDate(due.toISOString().split('T')[0]);
    }
  }, [isOpen, preselectedBookId, preselectedMemberId, settings, members, rrStudents]);

  const selectedBook = useMemo(() => books.find((b) => b.id === selectedBookId), [books, selectedBookId]);
  const selectedMember = useMemo(() => {
    if (!selectedMemberId) return undefined;
    if (selectedMemberId.startsWith('rr:')) {
      const rrId = selectedMemberId.slice(3);
      const stu = rrStudents.find((s) => s.id === rrId);
      return stu ? mapRRStudentToPreviewMember(stu) : undefined;
    }
    return members.find((m) => m.id === selectedMemberId);
  }, [members, rrStudents, selectedMemberId, currentLibraryId, settings]);

  // When member changes, update due date based on their member type (e.g. faculty vs student)
  useEffect(() => {
    if (selectedMember) {
      const due = CirculationService.calculateDueDate(selectedMember.memberType, settings);
      setCustomDueDate(due.toISOString().split('T')[0]);
    }
  }, [selectedMember, settings]);

  // Check eligibility in real time
  const eligibility = useMemo(() => {
    if (!selectedBook || !selectedMember) return null;
    const activeMemberLoans = selectedMember.id.startsWith('rr:')
      ? []
      : loans.filter(
          (l) => l.memberId === selectedMember.id && (l.status === 'active' || l.status === 'overdue')
        );
    return CirculationService.validateIssueEligibility(selectedBook, selectedMember, settings, activeMemberLoans);
  }, [selectedBook, selectedMember, loans, settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookId || !selectedMemberId || !eligibility?.allowed) return;

    const dueDateIso = customDueDate ? new Date(customDueDate).toISOString() : undefined;

    if (selectedMemberId.startsWith('rr:')) {
      const rrId = selectedMemberId.slice(3);
      const stu = rrStudents.find((s) => s.id === rrId);
      if (!stu) return;

      const existing = findMatchingMember(stu);
      if (existing) {
        const res = issueBook(selectedBookId, existing.id, dueDateIso, notes.trim(), existing);
        if (res.success) onClose();
        return;
      }

      const today = new Date().toISOString().split('T')[0];
      const twoYearsOut = new Date();
      twoYearsOut.setFullYear(twoYearsOut.getFullYear() + 2);
      const fallbackExpiry = twoYearsOut.toISOString().split('T')[0];

      const codeTaken = members.some(
        (m) => m.memberCode.trim().toLowerCase() === stu.studentId.trim().toLowerCase()
      );
      const memberCode = codeTaken
        ? `${stu.studentId}-${Date.now().toString().slice(-3)}`
        : stu.studentId;

      const addRes = addMember({
        memberCode,
        fullName: stu.name,
        email: stu.email?.trim() || `${stu.studentId.toLowerCase()}@library.local`,
        phone: stu.mobile || '',
        memberType: 'student',
        department: stu.allottedSeatNumber
          ? `Reading Room • Seat ${stu.allottedSeatNumber}`
          : 'Reading Room',
        status: selectedMember?.status === 'expired' ? 'expired' : 'active',
        joinDate: stu.joiningDate || today,
        expiryDate: stu.expiryDate || fallbackExpiry,
        maxLoansAllowed: settings.maxBooksStudent || 3,
        photoUrl: stu.photoUrl || '',
        notes: stu.notes || `Auto-linked from Reading Room (${stu.studentId})`,
      });

      if (!addRes.success || !addRes.member) return;

      const res = issueBook(selectedBookId, addRes.member.id, dueDateIso, notes.trim(), addRes.member);
      if (res.success) {
        onClose();
      }
      return;
    }

    const res = issueBook(selectedBookId, selectedMemberId, dueDateIso, notes.trim());

    if (res.success) {
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isHindi ? 'किताब जारी करें (Issue Book to Student)' : 'Circulation Checkout — Issue Book'}
      subtitle={
        isHindi
          ? 'किताब चुनें, छात्र चुनें और वापस करने की अंतिम तारीख तय करके किताब दें।'
          : 'Validate patron eligibility, book copy availability, and set loan due date'
      }
      maxWidth="2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Book Selector */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
              {isHindi ? '1. किताब का नाम चुनें (Select Book) *' : 'Select Book Title *'}
            </label>
            <button
              type="button"
              onClick={() => {
                setScanTarget('book');
                setIsScannerOpen(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              {isHindi ? 'QR / बारकोड स्कैन करें' : 'Scan Book QR'}
            </button>
          </div>
          <select
            value={selectedBookId}
            onChange={(e) => setSelectedBookId(e.target.value)}
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-hidden bg-white"
          >
            <option value="">{isHindi ? '-- किताब चुनें --' : '-- Choose a cataloged book --'}</option>
            {books
              .filter((b) => b.status === 'available')
              .map((b) => (
                <option key={b.id} value={b.id} disabled={b.availableCopies <= 0}>
                  {b.title} (ISBN: {b.isbn}) — [{b.availableCopies} {isHindi ? 'उपलब्ध' : 'avail'} / {b.totalCopies} {isHindi ? 'कुल' : 'total'}]
                </option>
              ))}
          </select>
        </div>

        {/* Selected Book Summary Pill */}
        {selectedBook && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <span className="font-bold text-slate-800">{selectedBook.title}</span>
                <span className="text-[11px] text-slate-500 block">
                  {isHindi ? 'लेखक:' : 'Author:'} {selectedBook.author} • {isHindi ? 'अलमारी:' : 'Shelf:'} {selectedBook.shelfNumber}
                </span>
              </div>
            </div>
            <span
              className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                selectedBook.availableCopies > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {selectedBook.availableCopies} {isHindi ? 'उपलब्ध' : 'in stock'}
            </span>
          </div>
        )}

        {/* Member Selector */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
              {isHindi ? '2. छात्र या सदस्य चुनें (Select Patron) *' : 'Select Patron / Member *'}
            </label>
            <button
              type="button"
              onClick={() => {
                setScanTarget('member');
                setIsScannerOpen(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              {isHindi ? 'सदस्य ID स्कैन करें' : 'Scan Member QR'}
            </button>
          </div>
          <select
            value={selectedMemberId}
            onChange={(e) => setSelectedMemberId(e.target.value)}
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-hidden bg-white"
          >
            <option value="">{isHindi ? '-- छात्र या सदस्य चुनें --' : '-- Choose a registered member / student --'}</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName} ({m.memberCode}) — [{m.memberType.toUpperCase()}] — {m.status.toUpperCase()}
              </option>
            ))}
            {extraRRStudents.map((stu) => (
              <option key={`rr:${stu.id}`} value={`rr:${stu.id}`}>
                {stu.name} ({stu.studentId}) — [READING ROOM{stu.allottedSeatNumber ? ` • Seat ${stu.allottedSeatNumber}` : ''}] — {stu.status.toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        {/* Selected Member Summary Pill */}
        {selectedMember && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5">
              <User className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <span className="font-bold text-slate-800">{selectedMember.fullName}</span>
                <span className="text-[11px] text-slate-500 block">
                  {selectedMember.memberCode} • Loans: {selectedMember.currentLoansCount}/{selectedMember.maxLoansAllowed}
                </span>
              </div>
            </div>
            <div className="text-right">
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                  selectedMember.status === 'active'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {selectedMember.status}
              </span>
              {selectedMember.outstandingFines > 0 && (
                <span className="block text-[10px] font-bold text-rose-600 mt-0.5">
                  Dues: {settings.currencySymbol}{selectedMember.outstandingFines.toFixed(2)}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Real-time Eligibility Warning / Approval Banner */}
        {eligibility && (
          <div
            className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
              eligibility.allowed
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {eligibility.allowed ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">
                    {isHindi ? 'छात्र किताब लेने के लिए योग्य है।' : 'Patron is eligible to borrow.'}
                  </span>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    {isHindi
                      ? `कोई बाकी जुर्माना नहीं, लिमिट के अंदर (${selectedMember?.currentLoansCount}/${selectedMember?.maxLoansAllowed}), और किताब स्टॉक में उपलब्ध है।`
                      : `No conflicting dues, within active loan quota (${selectedMember?.currentLoansCount}/${selectedMember?.maxLoansAllowed}), copy is available.`}
                  </p>
                </div>
              </>
            ) : (
              <>
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">
                    {isHindi ? 'किताब जारी नहीं की जा सकती (रोक)' : 'Checkout Not Allowed'}
                  </span>
                  <p className="text-[11px] opacity-90 mt-0.5">{eligibility.reason}</p>
                </div>
              </>
            )}
          </div>
        )}

        {/* Due Date & Loan Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {isHindi ? '3. वापस करने की अंतिम तारीख (Due Date) *' : 'Due Date *'}
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={customDueDate}
                onChange={(e) => setCustomDueDate(e.target.value)}
                min={new Date().toISOString().split('T')[0]}
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-hidden bg-white"
              />
            </div>
            <p className="text-[10px] text-slate-400 mt-1">
              {isHindi
                ? `नियम अनुसार: ${selectedMember?.memberType === 'faculty' ? settings.facultyLoanPeriodDays : settings.defaultLoanPeriodDays} दिनों की अनुमति`
                : `Default policy: ${selectedMember?.memberType === 'faculty' ? settings.facultyLoanPeriodDays : settings.defaultLoanPeriodDays} days.`}
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {isHindi ? 'अतिरिक्त नोट (वैकल्पिक)' : 'Checkout Notes (Optional)'}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isHindi ? 'जैसे: प्रोजेक्ट या असाइनमेंट के लिए' : 'e.g. Issued for lab assignment'}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-hidden"
            />
          </div>
        </div>

        {/* Buttons */}
        <div className="mt-6 flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
          >
            {isHindi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={!selectedBookId || !selectedMemberId || eligibility?.allowed === false}
            className={`px-5 py-2 text-xs sm:text-sm font-bold rounded-xl transition shadow-xs cursor-pointer ${
              selectedBookId && selectedMemberId && eligibility?.allowed
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            {isHindi ? 'किताब जारी करें (Confirm Issue)' : 'Confirm Issue'}
          </button>
        </div>
      </form>

      {/* QR Scanner Modal for Book / Patron Barcode */}
      <QRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleScan}
        expectedType={scanTarget === 'book' ? 'BOOK' : 'MEMBER'}
        title={
          scanTarget === 'book'
            ? isHindi
              ? 'किताब का QR / बारकोड स्कैन करें'
              : 'Scan Book QR / Barcode'
            : isHindi
            ? 'छात्र कार्ड / सदस्य QR स्कैन करें'
            : 'Scan Patron / Member QR'
        }
      />
    </Modal>
  );
};
