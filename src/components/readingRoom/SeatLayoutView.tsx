import React, { useState, useMemo } from 'react';
import {
  Armchair,
  CheckCircle,
  AlertCircle,
  Zap,
  Lightbulb,
  Plus,
  Minus,
  UserCheck,
  UserX,
  Phone,
  Shield,
  Filter,
  Eye,
  Calendar,
  X,
  Sliders,
  Trash2,
  Search,
  Loader2,
  ChevronDown,
  Clock,
  Ban,
  AlertTriangle,
  Mail,
  Check,
} from 'lucide-react';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { useApp } from '../../context/AppContext';
import { RRSeat, RRStudent, ShiftType } from '../../types/readingRoom';
import { formatStoredMobile } from '../../lib/phone';

interface SeatLayoutViewProps {
  onOpenAdmissionWithSeat: (seatId: string) => void;
  onOpenStudentIdCard: (student: any) => void;
  onOpenCollectFee: (student: any) => void;
}

const SHIFT_LABELS: Record<ShiftType, string> = {
  full_day: 'Full Day (24/7 Unlimited)',
  morning: 'Morning Shift (6:00 AM - 2:00 PM)',
  evening: 'Evening Shift (2:00 PM - 10:00 PM)',
  night: 'Night Shift (10:00 PM - 6:00 AM)',
};

export const SeatLayoutView: React.FC<SeatLayoutViewProps> = ({
  onOpenAdmissionWithSeat,
  onOpenStudentIdCard,
  onOpenCollectFee,
}) => {
  const {
    seats,
    students,
    allotSeat,
    vacateSeat,
    setSeatStatus,
    addSeat,
    deleteSeat,
    adjustSeatCount,
  } = useReadingRoom();
  const { settings, addToast, language } = useApp();
  const isHindi = language === 'hi';

  const [selectedSeat, setSelectedSeat] = useState<RRSeat | null>(null);
  const [floorFilter, setFloorFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [seatSearch, setSeatSearch] = useState<string>('');
  const [isAddSeatOpen, setIsAddSeatOpen] = useState(false);
  const [isAdjustSeatsOpen, setIsAdjustSeatsOpen] = useState(false);
  const [targetSeatCount, setTargetSeatCount] = useState<number>(seats.length || 120);
  const [adjustFloor, setAdjustFloor] = useState('Ground Floor');
  const [adjustSection, setAdjustSection] = useState('AC Main Hall');
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [newSeatNumber, setNewSeatNumber] = useState('');
  const [newFloor, setNewFloor] = useState('Ground Floor');
  const [newSection, setNewSection] = useState('AC Main Hall');

  // Seat Assignment modal & inline selector state
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isAllotting, setIsAllotting] = useState(false);
  const [isConfirmingAllot, setIsConfirmingAllot] = useState(false);
  const [allotStudentId, setAllotStudentId] = useState('');
  const [allotSeatId, setAllotSeatId] = useState('');
  const [allotShift, setAllotShift] = useState<ShiftType>('full_day');
  const [studentSearchTerm, setStudentSearchTerm] = useState('');
  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState(false);

  // Helper to resolve seat currently held by a student (checks both sides to prevent stale double allocations)
  const getStudentActiveSeat = (student: RRStudent): RRSeat | undefined => {
    if (student.allottedSeatId) {
      const byId = seats.find((s) => s.id === student.allottedSeatId);
      if (byId) return byId;
    }
    return seats.find((s) => s.currentStudentId === student.id);
  };

  // All registered students of this library sorted with unassigned active students first
  const sortedRegisteredStudents = useMemo(() => {
    return [...students].sort((a, b) => {
      const aAssigned = Boolean(a.allottedSeatId || seats.some((st) => st.currentStudentId === a.id));
      const bAssigned = Boolean(b.allottedSeatId || seats.some((st) => st.currentStudentId === b.id));
      const aActive = a.status === 'active';
      const bActive = b.status === 'active';
      if (aActive !== bActive) return aActive ? -1 : 1;
      if (aAssigned !== bAssigned) return aAssigned ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
  }, [students, seats]);

  const filteredDropdownStudents = useMemo(() => {
    const q = studentSearchTerm.trim().toLowerCase();
    if (!q) return sortedRegisteredStudents;
    return sortedRegisteredStudents.filter((s) => {
      const nameMatch = (s.name || '').toLowerCase().includes(q);
      const codeMatch = (s.studentId || '').toLowerCase().includes(q);
      const phoneMatch = (s.mobile || '').toLowerCase().includes(q);
      const emailMatch = (s.email || '').toLowerCase().includes(q);
      return nameMatch || codeMatch || phoneMatch || emailMatch;
    });
  }, [sortedRegisteredStudents, studentSearchTerm]);

  const selectedAllotStudent = useMemo(
    () => (allotStudentId ? students.find((s) => s.id === allotStudentId) || null : null),
    [students, allotStudentId]
  );

  const selectedAllotStudentSeat = useMemo(
    () => (selectedAllotStudent ? getStudentActiveSeat(selectedAllotStudent) : undefined),
    [selectedAllotStudent, seats]
  );

  // Strictly available seats only (exclude occupied, reserved, blocked/maintenance)
  const availableSeats = useMemo(
    () => seats.filter((s) => s.status === 'available' && !s.currentStudentId),
    [seats]
  );

  const unallottedStudentsCount = useMemo(
    () => students.filter((s) => s.status === 'active' && !getStudentActiveSeat(s)).length,
    [students, seats]
  );

  const openAssignModal = (presetSeatId?: string) => {
    setAllotStudentId('');
    setStudentSearchTerm('');
    setIsStudentDropdownOpen(false);
    setAllotSeatId(presetSeatId || '');
    setAllotShift('full_day');
    setIsAssignModalOpen(true);
  };

  const handleSelectStudentForSeat = (student: RRStudent) => {
    setAllotStudentId(student.id);
    setAllotShift(student.shift || 'full_day');
    setStudentSearchTerm('');
    setIsStudentDropdownOpen(false);
  };

  // Unique floors available
  const availableFloors = useMemo(() => {
    const set = new Set<string>(['Ground Floor', '1st Floor', '2nd Floor']);
    seats.forEach((s) => {
      if (s.floor) set.add(s.floor);
    });
    return Array.from(set);
  }, [seats]);

  // Filter seats
  const filteredSeats = seats.filter((s) => {
    if (floorFilter !== 'all' && s.floor !== floorFilter) return false;
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (seatSearch.trim()) {
      const q = seatSearch.trim().toLowerCase();
      const seatOccupant = s.currentStudentId ? students.find((st) => st.id === s.currentStudentId) : undefined;
      const matchSeat = s.seatNumber.toLowerCase().includes(q);
      const matchStudent = (s.currentStudentName || '').toLowerCase().includes(q);
      const matchCode = (s.currentStudentCode || seatOccupant?.studentId || '').toLowerCase().includes(q);
      if (!matchSeat && !matchStudent && !matchCode) return false;
    }
    return true;
  });

  const totalSeats = seats.length;
  const occupiedCount = seats.filter((s) => s.status === 'occupied').length;
  const availableCount = seats.filter((s) => s.status === 'available' && !s.currentStudentId).length;
  const reservedCount = seats.filter((s) => s.status === 'reserved').length;
  const maintenanceCount = seats.filter((s) => s.status === 'maintenance').length;
  const occupancyRate = totalSeats > 0 ? Math.round((occupiedCount / totalSeats) * 100) : 0;

  // Find student occupant for selected seat
  const occupant = selectedSeat?.currentStudentId
    ? students.find((s) => s.id === selectedSeat.currentStudentId)
    : null;

  const handleVacate = async (seatId: string) => {
    if (!window.confirm('Are you sure you want to vacate this seat? The student will remain registered but unassigned.')) {
      return;
    }
    const res = await vacateSeat(seatId);
    if (res.success) {
      addToast({ type: 'info', title: 'Seat Vacated', message: 'Seat is now marked as available.' });
      setSelectedSeat(null);
    } else {
      addToast({ type: 'error', title: 'Error', message: res.error });
    }
  };

  const handleConfirmAllot = async (explicitSeatId?: string) => {
    const targetSeatId = explicitSeatId || allotSeatId || selectedSeat?.id || '';
    if (!targetSeatId || !allotStudentId || isConfirmingAllot) return;

    const targetSeatObj = seats.find((s) => s.id === targetSeatId);
    if (!targetSeatObj || targetSeatObj.status !== 'available' || Boolean(targetSeatObj.currentStudentId)) {
      addToast({
        type: 'error',
        title: 'Seat Unavailable',
        message: 'Only vacant, unblocked seats can be assigned.',
      });
      return;
    }

    const stu = students.find((s) => s.id === allotStudentId);
    if (!stu) {
      addToast({ type: 'error', title: 'Student Not Found', message: 'Please select a registered student.' });
      return;
    }

    const existingHeld = getStudentActiveSeat(stu);
    if (existingHeld) {
      addToast({
        type: 'error',
        title: 'Already Assigned',
        message: `${stu.name} (${stu.studentId}) already holds Seat ${existingHeld.seatNumber}. Vacate it first.`,
      });
      return;
    }

    setIsConfirmingAllot(true);
    try {
      const res = await allotSeat(targetSeatId, stu.id, { shift: allotShift });
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Seat Assigned',
          message: `Seat ${targetSeatObj.seatNumber} assigned to ${stu.name} (${stu.studentId}).`,
        });
        setIsAllotting(false);
        setIsAssignModalOpen(false);
        setSelectedSeat(null);
        setAllotStudentId('');
        setAllotSeatId('');
        setStudentSearchTerm('');
        setIsStudentDropdownOpen(false);
      } else {
        addToast({ type: 'error', title: 'Failed to Assign', message: res.error });
      }
    } finally {
      setIsConfirmingAllot(false);
    }
  };

  // Shared searchable registered student picker & details preview
  const renderStudentPicker = () => (
    <div className="space-y-3">
      <div className="relative">
        <label className="block text-xs font-bold text-slate-700 mb-1">
          Select Registered Student *
        </label>
        <button
          type="button"
          onClick={() => setIsStudentDropdownOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-left text-xs hover:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
        >
          {selectedAllotStudent ? (
            <span className="min-w-0 flex-1 truncate">
              <strong className="text-slate-900">{selectedAllotStudent.name}</strong>{' '}
              <span className="font-mono text-indigo-700 font-bold">({selectedAllotStudent.studentId})</span>
            </span>
          ) : (
            <span className="text-slate-400">Search and choose a registered student...</span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              isStudentDropdownOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isStudentDropdownOpen && (
          <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-30 overflow-hidden">
            <div className="p-2 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={studentSearchTerm}
                  onChange={(e) => setStudentSearchTerm(e.target.value)}
                  placeholder="Search name, Student ID, mobile or email..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
              {filteredDropdownStudents.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  No registered students match "{studentSearchTerm}".
                </div>
              ) : (
                filteredDropdownStudents.map((stu) => {
                  const heldSeat = getStudentActiveSeat(stu);
                  const isSelected = allotStudentId === stu.id;
                  const isInactive = stu.status !== 'active';
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => handleSelectStudentForSeat(stu)}
                      className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {stu.photoUrl ? (
                          <img
                            src={stu.photoUrl}
                            alt={stu.name}
                            className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                            {stu.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                            <span>{stu.name}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono truncate">
                            {stu.studentId} • {stu.mobile}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        {heldSeat ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            Seat {heldSeat.seatNumber}
                          </span>
                        ) : isInactive ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 uppercase">
                            {stu.status}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Unassigned
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Selected Student Details Preview */}
      {selectedAllotStudent && (
        <div
          className={`p-3 rounded-xl border text-xs space-y-2.5 ${
            selectedAllotStudentSeat
              ? 'bg-rose-50/70 border-rose-200'
              : 'bg-indigo-50/60 border-indigo-200'
          }`}
        >
          <div className="flex items-center gap-3">
            {selectedAllotStudent.photoUrl ? (
              <img
                src={selectedAllotStudent.photoUrl}
                alt={selectedAllotStudent.name}
                className="w-11 h-11 rounded-full object-cover border-2 border-indigo-400 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-indigo-200 text-indigo-800 font-black text-sm flex items-center justify-center shrink-0">
                {selectedAllotStudent.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-extrabold text-slate-900 truncate">{selectedAllotStudent.name}</p>
              <p className="font-mono text-[11px] font-bold text-indigo-700">
                ID: {selectedAllotStudent.studentId}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3 h-3 text-slate-400" />
                  {formatStoredMobile(selectedAllotStudent.mobile, selectedAllotStudent.countryCode)}
                </span>
                {selectedAllotStudent.email && (
                  <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                    <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{selectedAllotStudent.email}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 text-[11px]">
            <div>
              <span className="text-slate-500 block">Plan</span>
              <span className="font-bold text-slate-800">{selectedAllotStudent.planName}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Valid Upto</span>
              <span className="font-bold text-slate-800 font-mono">
                {selectedAllotStudent.expiryDate || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Current Shift</span>
              <span className="font-semibold text-slate-800 capitalize">
                {(selectedAllotStudent.shift || 'full_day').replace('_', ' ')}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Status</span>
              <span
                className={`font-bold uppercase ${
                  selectedAllotStudent.status === 'active' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {selectedAllotStudent.status}
              </span>
            </div>
          </div>

          {selectedAllotStudentSeat && (
            <div className="flex items-start gap-2 p-2 rounded-lg bg-rose-100/80 text-rose-900 text-[11px] font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
              <span>
                Already assigned to <strong>Seat {selectedAllotStudentSeat.seatNumber}</strong>. Vacate their current seat before assigning a new one to prevent duplicate allocations.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );

  const handleCreateSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSeatNumber.trim()) return;
    const res = await addSeat({
      seatNumber: newSeatNumber.trim().toUpperCase(),
      floor: newFloor,
      section: newSection,
      status: 'available',
      hasSocket: true,
      hasLight: true,
    });
    if (res.success) {
      addToast({ type: 'success', title: 'Seat Added', message: `Added ${newSeatNumber}.` });
      setIsAddSeatOpen(false);
      setNewSeatNumber('');
    } else {
      addToast({ type: 'error', title: 'Failed to Add Seat', message: res.error });
    }
  };

  const handleOpenAdjustModal = () => {
    setTargetSeatCount(totalSeats);
    setIsAdjustSeatsOpen(true);
  };

  const handleApplySeatCount = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAdjusting(true);
    const res = await adjustSeatCount(targetSeatCount, {
      floor: adjustFloor,
      section: adjustSection,
    });
    setIsAdjusting(false);
    if (res.success) {
      const msg =
        res.added && res.added > 0
          ? isHindi
            ? `${res.added} नई सीटें जोड़ी गईं (कुल: ${targetSeatCount})।`
            : `Added ${res.added} seats (Total: ${targetSeatCount}).`
          : res.removed && res.removed > 0
          ? isHindi
            ? `${res.removed} खाली सीटें हटाई गईं (कुल: ${targetSeatCount})।`
            : `Removed ${res.removed} unoccupied seats (Total: ${targetSeatCount}).`
          : isHindi
          ? 'सीट संख्या अपडेट हो गई।'
          : 'Seat count updated.';
      addToast({ type: 'success', title: isHindi ? 'सीट क्षमता अपडेट' : 'Seats Updated', message: msg });
      setIsAdjustSeatsOpen(false);
    } else {
      addToast({ type: 'error', title: 'Could Not Update Seats', message: res.error });
    }
  };

  const handleDeleteSingleSeat = async (seat: RRSeat) => {
    const res = await deleteSeat(seat.id);
    if (res.success) {
      addToast({
        type: 'info',
        title: isHindi ? 'सीट हटाई गई' : 'Seat Removed',
        message: `Removed seat ${seat.seatNumber}.`,
      });
      setSelectedSeat(null);
    } else {
      addToast({ type: 'error', title: 'Cannot Remove Seat', message: res.error });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Occupancy Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-slate-500 tracking-wider">Total Desks</span>
            <h4 className="text-2xl font-black text-slate-900 mt-0.5">{totalSeats}</h4>
            <span className="text-[10px] text-slate-400">Total capacity</span>
          </div>
          <div className="p-3 bg-slate-100 text-slate-700 rounded-xl">
            <Armchair className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-emerald-700 tracking-wider">Available</span>
            <h4 className="text-2xl font-black text-emerald-600 mt-0.5">{availableCount}</h4>
            <span className="text-[10px] text-emerald-600/80 font-medium">Ready to allot</span>
          </div>
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
            <CheckCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-rose-700 tracking-wider">Occupied</span>
            <h4 className="text-2xl font-black text-rose-600 mt-0.5">{occupiedCount}</h4>
            <span className="text-[10px] text-rose-600/80 font-medium">Active students</span>
          </div>
          <div className="p-3 bg-rose-50 text-rose-600 rounded-xl">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-amber-700 tracking-wider">Reserved</span>
            <h4 className="text-2xl font-black text-amber-600 mt-0.5">{reservedCount}</h4>
            <span className="text-[10px] text-amber-600/80 font-medium">On hold</span>
          </div>
          <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="col-span-2 sm:col-span-4 lg:col-span-1 bg-gradient-to-br from-indigo-900 to-slate-900 p-4 rounded-2xl text-white shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-indigo-300 tracking-wider">Occupancy</span>
            <h4 className="text-2xl font-black mt-0.5">{occupancyRate}%</h4>
            <span className="text-[10px] text-indigo-200">Hall fill rate</span>
          </div>
          <div className="w-12 h-12 rounded-full border-4 border-indigo-400/30 border-t-indigo-400 flex items-center justify-center font-bold text-xs">
            {occupancyRate}%
          </div>
        </div>
      </div>

      {/* Filter and Action Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {/* Status Filter */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {[
              { id: 'all', label: 'All Desks' },
              { id: 'available', label: `Available (${availableCount})` },
              { id: 'occupied', label: `Occupied (${occupiedCount})` },
              { id: 'reserved', label: `Reserved (${reservedCount})` },
              ...(maintenanceCount > 0 ? [{ id: 'maintenance', label: `Blocked (${maintenanceCount})` }] : []),
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Floor filter */}
          <select
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Floors & Halls</option>
            {availableFloors.map((fl) => (
              <option key={fl} value={fl}>
                {fl}
              </option>
            ))}
          </select>

          {/* Search seat or student */}
          <div className="relative w-full sm:w-auto">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={seatSearch}
              onChange={(e) => setSeatSearch(e.target.value)}
              placeholder={isHindi ? 'सीट नं., नाम या ID खोजें...' : 'Search seat, name, or ID...'}
              className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-48"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
          <button
            type="button"
            onClick={() => openAssignModal()}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition shadow-sm cursor-pointer whitespace-nowrap active:scale-98"
          >
            <UserCheck className="w-4 h-4" />
            {isHindi ? 'सीट आवंटित करें (Assign Seat)' : 'Assign Seat'}
          </button>

          <button
            onClick={handleOpenAdjustModal}
            className="flex items-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition shadow-sm cursor-pointer whitespace-nowrap active:scale-98"
          >
            <Sliders className="w-4 h-4 text-indigo-300" />
            {isHindi ? `सीटें कम/ज्यादा करें (${totalSeats})` : `Adjust Total Seats (${totalSeats})`}
          </button>

          <button
            onClick={() => setIsAddSeatOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition shadow-sm cursor-pointer whitespace-nowrap active:scale-98"
          >
            <Plus className="w-4 h-4" />
            {isHindi ? 'नई सीट जोड़ें' : 'Add Study Desk'}
          </button>
        </div>
      </div>

      {/* Interactive Seat Grid */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-extrabold text-sm sm:text-base text-slate-900 tracking-tight">
              Floor Plan & Desk Allocation Layout ({filteredSeats.length} / {totalSeats} Desks)
            </h3>
            <p className="text-xs text-slate-500">
              Click on any seat to view occupant profile, allot to student, or vacate desk.
            </p>
          </div>

          {/* Visual Legend */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs font-semibold shrink-0">
            <span className="flex items-center gap-1.5 text-emerald-700">
              <span className="w-3 h-3 rounded-md bg-emerald-500 inline-block" />
              Available
            </span>
            <span className="flex items-center gap-1.5 text-rose-700">
              <span className="w-3 h-3 rounded-md bg-rose-500 inline-block" />
              Occupied
            </span>
            <span className="flex items-center gap-1.5 text-amber-700">
              <span className="w-3 h-3 rounded-md bg-amber-500 inline-block" />
              Reserved
            </span>
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className="w-3 h-3 rounded-md bg-slate-400 inline-block" />
              Blocked
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-2.5 sm:gap-3">
          {filteredSeats.map((seat) => {
            const isOccupied = seat.status === 'occupied';
            const isReserved = seat.status === 'reserved';
            const isMaintenance = seat.status === 'maintenance';
            const seatOccupant = seat.currentStudentId
              ? students.find((st) => st.id === seat.currentStudentId)
              : undefined;
            const occupantCode = seat.currentStudentCode || seatOccupant?.studentId || '';

            return (
              <button
                key={seat.id}
                onClick={() => {
                  setSelectedSeat(seat);
                  setIsAllotting(false);
                  setAllotStudentId('');
                  setAllotSeatId(seat.id);
                  setAllotShift('full_day');
                  setStudentSearchTerm('');
                  setIsStudentDropdownOpen(false);
                }}
                className={`relative flex flex-col items-center justify-between p-3 rounded-xl border-2 transition-all duration-150 cursor-pointer text-left hover:scale-102 hover:shadow-md ${
                  isOccupied
                    ? 'bg-rose-50/50 border-rose-300 hover:border-rose-500 text-rose-950'
                    : isReserved
                    ? 'bg-amber-50/50 border-amber-300 hover:border-amber-500 text-amber-950'
                    : isMaintenance
                    ? 'bg-slate-100 border-slate-300 hover:border-slate-500 text-slate-700'
                    : 'bg-emerald-50/50 border-emerald-300 hover:border-emerald-500 text-emerald-950'
                }`}
              >
                {/* Top Badge: Desk Amenities */}
                <div className="w-full flex items-center justify-between text-[10px] text-slate-400">
                  <div className="flex items-center gap-1">
                    {seat.hasSocket && (
                      <span title="Power Socket">
                        <Zap className="w-2.5 h-2.5 text-amber-500" />
                      </span>
                    )}
                    {seat.hasLight && (
                      <span title="Desk Lamp">
                        <Lightbulb className="w-2.5 h-2.5 text-indigo-500" />
                      </span>
                    )}
                  </div>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold uppercase ${
                      isOccupied
                        ? 'bg-rose-200 text-rose-800'
                        : isReserved
                        ? 'bg-amber-200 text-amber-800'
                        : isMaintenance
                        ? 'bg-slate-300 text-slate-800'
                        : 'bg-emerald-200 text-emerald-800'
                    }`}
                  >
                    {isOccupied ? 'Occupied' : isReserved ? 'Hold' : isMaintenance ? 'Blocked' : 'Open'}
                  </span>
                </div>

                {/* Desk Icon & Seat Number */}
                <div className="my-2 flex flex-col items-center">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-extrabold ${
                      isOccupied
                        ? 'bg-rose-600 text-white'
                        : isReserved
                        ? 'bg-amber-500 text-white'
                        : isMaintenance
                        ? 'bg-slate-500 text-white'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {isMaintenance ? <Ban className="w-5 h-5" /> : <Armchair className="w-5 h-5" />}
                  </div>
                  <span className="text-xs font-black tracking-tight mt-1">{seat.seatNumber}</span>
                </div>

                {/* Bottom details: Name + Student ID when occupied */}
                <div className="w-full text-center border-t border-slate-200/50 pt-1 mt-1">
                  {isOccupied ? (
                    <>
                      <span className="block text-[11px] font-bold text-slate-900 truncate max-w-full">
                        {seat.currentStudentName || seatOccupant?.name || 'Occupant'}
                      </span>
                      {occupantCode && (
                        <span className="block text-[9.5px] font-mono font-bold text-rose-700 truncate max-w-full">
                          {occupantCode}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="block text-[10px] text-slate-500 truncate">
                      {isMaintenance ? 'Maintenance' : seat.floor.split(' ')[0]}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Seat Details / Action Modal */}
      {selectedSeat && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 animate-scale-in my-auto max-h-[90vh] flex flex-col">
            {/* Header */}
            <div
              className={`p-5 text-white flex items-center justify-between ${
                selectedSeat.status === 'occupied'
                  ? 'bg-rose-700'
                  : selectedSeat.status === 'reserved'
                  ? 'bg-amber-600'
                  : selectedSeat.status === 'maintenance'
                  ? 'bg-slate-700'
                  : 'bg-emerald-700'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center font-bold">
                  <Armchair className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h3 className="font-black text-lg">Desk {selectedSeat.seatNumber}</h3>
                  <p className="text-xs text-white/80">
                    {selectedSeat.floor} • {selectedSeat.section}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedSeat(null)}
                className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-black/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              {/* If Occupied */}
              {selectedSeat.status === 'occupied' && occupant ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    {occupant.photoUrl ? (
                      <img
                        src={occupant.photoUrl}
                        alt={occupant.name}
                        className="w-14 h-14 rounded-full object-cover border-2 border-rose-500 shadow-xs shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-rose-100 text-rose-700 border-2 border-rose-300 flex items-center justify-center font-black text-lg shadow-xs shrink-0">
                        {occupant.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold uppercase text-slate-400">Current Occupant</span>
                      <h4 className="font-extrabold text-sm text-slate-900 truncate">{occupant.name}</h4>
                      <p className="text-xs text-indigo-700 font-mono font-bold">ID: {occupant.studentId}</p>
                      <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3 text-slate-400" />{' '}
                        {formatStoredMobile(occupant.mobile, occupant.countryCode)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div>
                      <span className="text-slate-500 block">Plan:</span>
                      <span className="font-bold text-slate-900">{occupant.planName}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Expiry Date:</span>
                      <span className="font-bold text-indigo-700">
                        {new Date(occupant.expiryDate).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Shift:</span>
                      <span className="font-semibold text-slate-800 capitalize">
                        {(selectedSeat.assignedShift || occupant.shift).replace('_', ' ')}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Due Fees:</span>
                      <span className="font-bold text-rose-600">
                        {settings.currencySymbol || '₹'}
                        {occupant.dueAmount}
                      </span>
                    </div>
                  </div>

                  {/* Quick actions for student */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <button
                      onClick={() => {
                        onOpenStudentIdCard(occupant);
                        setSelectedSeat(null);
                      }}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View ID Card
                    </button>
                    <button
                      onClick={() => {
                        onOpenCollectFee(occupant);
                        setSelectedSeat(null);
                      }}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold rounded-xl border border-emerald-200 transition cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      Collect Fee
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-200">
                    <button
                      onClick={() => handleVacate(selectedSeat.id)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-xl transition cursor-pointer"
                    >
                      <UserX className="w-4 h-4" />
                      Vacate Desk (सीट खाली करें)
                    </button>
                  </div>
                </div>
              ) : selectedSeat.status === 'available' ? (
                /* If Available */
                <div className="space-y-4">
                  <p className="text-xs text-slate-600">
                    This desk is vacant and ready for allocation. Assign an existing registered student or admit a new student directly.
                  </p>

                  {!isAllotting ? (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAllotSeatId(selectedSeat.id);
                          setIsAllotting(true);
                          setIsStudentDropdownOpen(true);
                        }}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4" />
                        {isHindi
                          ? `छात्र चुनें और सीट दें (${unallottedStudentsCount} बिना सीट)`
                          : `Assign Seat to Registered Student (${unallottedStudentsCount} waiting)`}
                      </button>

                      <button
                        onClick={() => {
                          onOpenAdmissionWithSeat(selectedSeat.id);
                          setSelectedSeat(null);
                        }}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-xl transition cursor-pointer"
                      >
                        <Armchair className="w-4 h-4" />
                        Admit New Student on Desk {selectedSeat.seatNumber}
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={async () => {
                            await setSeatStatus(selectedSeat.id, 'reserved');
                            addToast({ type: 'info', title: 'Seat Reserved', message: `Marked Seat ${selectedSeat.seatNumber} on hold.` });
                            setSelectedSeat(null);
                          }}
                          className="flex items-center justify-center gap-1.5 px-3 py-2 border border-amber-300 bg-amber-50/50 hover:bg-amber-50 text-amber-800 text-xs font-semibold rounded-xl transition cursor-pointer"
                        >
                          Mark Reserved
                        </button>
                        <button
                          onClick={async () => {
                            await setSeatStatus(selectedSeat.id, 'maintenance');
                            addToast({ type: 'info', title: 'Seat Blocked', message: `Marked Seat ${selectedSeat.seatNumber} as blocked/maintenance.` });
                            setSelectedSeat(null);
                          }}
                          className="flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Block Seat
                        </button>
                      </div>

                      <button
                        onClick={() => handleDeleteSingleSeat(selectedSeat)}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2 border border-rose-200 hover:bg-rose-50 text-rose-600 text-xs font-semibold rounded-xl transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {isHindi ? `सीट ${selectedSeat.seatNumber} हटाएं` : `Remove Desk ${selectedSeat.seatNumber}`}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                      {renderStudentPicker()}

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Applicable Shift *
                        </label>
                        <div className="relative">
                          <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <select
                            value={allotShift}
                            onChange={(e) => setAllotShift(e.target.value as ShiftType)}
                            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            {Object.entries(SHIFT_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsAllotting(false);
                            setIsStudentDropdownOpen(false);
                          }}
                          className="flex-1 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmAllot(selectedSeat.id)}
                          disabled={!allotStudentId || Boolean(selectedAllotStudentSeat) || isConfirmingAllot}
                          className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          {isConfirmingAllot && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Confirm Allocation
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Reserved or Maintenance/Blocked */
                <div className="space-y-4">
                  <p className="text-xs text-slate-600">
                    {selectedSeat.status === 'maintenance'
                      ? 'This desk is currently blocked / under maintenance and cannot be assigned to students.'
                      : 'This desk is marked as Reserved / Hold and cannot be assigned until released.'}
                  </p>
                  <button
                    onClick={async () => {
                      await setSeatStatus(selectedSeat.id, 'available');
                      addToast({ type: 'success', title: 'Seat Released', message: `Seat ${selectedSeat.seatNumber} is now available.` });
                      setSelectedSeat(null);
                    }}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer transition"
                  >
                    Release &amp; Mark as Available
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Standalone Assign Seat Modal (Searchable Student Selection + Available Seat + Shift) */}
      {isAssignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 animate-scale-in my-auto max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-600 rounded-xl">
                  <Armchair className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm sm:text-base">Assign Seat to Student</h4>
                  <p className="text-[11px] text-indigo-200">
                    Select a registered student, available desk, and shift
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAssignModalOpen(false);
                  setIsStudentDropdownOpen(false);
                }}
                aria-label="Close assign seat modal"
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto overscroll-contain flex-1">
              {renderStudentPicker()}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Select Available Seat *
                </label>
                <select
                  value={allotSeatId}
                  onChange={(e) => setAllotSeatId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Choose an Available Seat --</option>
                  {availableSeats.map((s) => (
                    <option key={s.id} value={s.id}>
                      Seat {s.seatNumber} ({s.floor} • {s.section})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-emerald-700 mt-1 font-medium">
                  {availableSeats.length} vacant seat{availableSeats.length === 1 ? '' : 's'} ready for assignment (occupied, reserved, and blocked seats are excluded).
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Applicable Shift *
                </label>
                <div className="relative">
                  <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={allotShift}
                    onChange={(e) => setAllotShift(e.target.value as ShiftType)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {Object.entries(SHIFT_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsAssignModalOpen(false);
                  setIsStudentDropdownOpen(false);
                }}
                className="w-full sm:w-auto px-4 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmAllot()}
                disabled={
                  !allotStudentId ||
                  !allotSeatId ||
                  Boolean(selectedAllotStudentSeat) ||
                  isConfirmingAllot
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm cursor-pointer"
              >
                {isConfirmingAllot && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Seat Assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add New Desk Modal */}
      {isAddSeatOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden border border-slate-200 animate-scale-in my-auto max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h4 className="font-extrabold text-sm">Add New Study Desk</h4>
              <button onClick={() => setIsAddSeatOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSeat} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Seat Number / Code *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. S-31"
                  value={newSeatNumber}
                  onChange={(e) => setNewSeatNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Floor</label>
                <select
                  value={newFloor}
                  onChange={(e) => setNewFloor(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
                >
                  <option value="Ground Floor">Ground Floor</option>
                  <option value="1st Floor">1st Floor</option>
                  <option value="2nd Floor">2nd Floor</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Section / Hall</label>
                <input
                  type="text"
                  value={newSection}
                  onChange={(e) => setNewSection(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddSeatOpen(false)}
                  className="px-3 py-2 border border-slate-300 rounded-xl hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs"
                >
                  Add Desk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjust Total Reading Room Seats Modal */}
      {isAdjustSeatsOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 animate-scale-in my-auto max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-indigo-400" />
                <h4 className="font-extrabold text-sm">
                  {isHindi ? 'रीडिंग रूम सीटें कम या ज्यादा करें' : 'Adjust Reading Room Seat Capacity'}
                </h4>
              </div>
              <button
                onClick={() => setIsAdjustSeatsOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleApplySeatCount} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-center">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Current</span>
                  <span className="text-base font-black text-slate-900">{totalSeats}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-rose-500 block">Occupied</span>
                  <span className="text-base font-black text-rose-600">{occupiedCount}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-emerald-600 block">Removable</span>
                  <span className="text-base font-black text-emerald-600">{totalSeats - occupiedCount}</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  {isHindi ? 'नई कुल सीट संख्या (Total Seats) *' : 'New Total Seat Count *'}
                </label>
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetSeatCount((prev) => Math.max(occupiedCount || 1, prev - 10))}
                    className="px-2 sm:px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer shrink-0"
                    title="Decrease by 10"
                  >
                    -10
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetSeatCount((prev) => Math.max(occupiedCount || 1, prev - 1))}
                    className="p-1.5 sm:p-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                    title="Decrease by 1"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={Math.max(1, occupiedCount)}
                    max={2000}
                    required
                    value={targetSeatCount}
                    onChange={(e) => setTargetSeatCount(Number(e.target.value))}
                    className="flex-1 min-w-0 text-center px-2 sm:px-3 py-2 rounded-xl border border-slate-300 text-base font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setTargetSeatCount((prev) => Math.min(2000, prev + 1))}
                    className="p-1.5 sm:p-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                    title="Increase by 1"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetSeatCount((prev) => Math.min(2000, prev + 10))}
                    className="px-2 sm:px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer shrink-0"
                    title="Increase by 10"
                  >
                    +10
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[50, 100, 120, 150, 200, 300].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTargetSeatCount(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        targetSeatCount === preset
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset} Seats
                    </button>
                  ))}
                </div>
              </div>

              {targetSeatCount > totalSeats && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Floor for New Seats</label>
                    <select
                      value={adjustFloor}
                      onChange={(e) => setAdjustFloor(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
                    >
                      <option value="Ground Floor">Ground Floor</option>
                      <option value="1st Floor">1st Floor</option>
                      <option value="2nd Floor">2nd Floor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Section / Hall</label>
                    <input
                      type="text"
                      value={adjustSection}
                      onChange={(e) => setAdjustSection(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
                    />
                  </div>
                </div>
              )}

              <div
                className={`p-3 rounded-xl border text-xs font-semibold ${
                  targetSeatCount > totalSeats
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : targetSeatCount < totalSeats
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                {targetSeatCount > totalSeats
                  ? isHindi
                    ? `${targetSeatCount - totalSeats} नई सीटें जोड़ी जाएंगी (कुल ${targetSeatCount} सीटें)।`
                    : `Will add ${targetSeatCount - totalSeats} new study desks (Total: ${targetSeatCount}).`
                  : targetSeatCount < totalSeats
                  ? isHindi
                    ? `${totalSeats - targetSeatCount} खाली सीटें हटाई जाएंगी (छात्रों वाली सीट सुरक्षित रहेंगी)।`
                    : `Will remove ${totalSeats - targetSeatCount} unoccupied desks from the highest numbers (occupied seats stay intact).`
                  : isHindi
                  ? 'सीट संख्या वर्तमान के बराबर है।'
                  : 'Target matches current seat count.'}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAdjustSeatsOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAdjusting || targetSeatCount === totalSeats}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs cursor-pointer"
                >
                  {isAdjusting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isHindi ? 'सीट संख्या सेव करें' : 'Apply Seat Count'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
