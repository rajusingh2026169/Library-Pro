import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Armchair,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Zap,
  Lightbulb,
  X,
  AlertTriangle,
  Loader2,
  History,
  UserCheck,
  ShieldCheck,
  Ban,
} from 'lucide-react';
import {
  firestore,
  collection,
  doc,
  onSnapshot,
  query,
  where,
  setDoc,
  updateDoc,
  sanitizeForFirestore,
} from '../../services/firebase';
import type {
  RRSeat,
  RRStudent,
  SeatSwapRequest,
  SeatSwapType,
  StudentPortalAccount,
} from '../../types';
import {
  formatPeerDisplayName,
  getSeatSwapStatusLabel,
  isMembershipValidForSwap,
} from '../../lib/seatSwap';

interface StudentSeatSwapSectionProps {
  portalAccount: StudentPortalAccount;
  student: RRStudent;
  currentSeat: RRSeat | null;
  libraryName: string;
  onNotice: (text: string, type?: 'success' | 'error') => void;
}

export const StudentSeatSwapSection: React.FC<StudentSeatSwapSectionProps> = ({
  portalAccount,
  student,
  currentSeat,
  libraryName,
  onNotice,
}) => {
  const [librarySeats, setLibrarySeats] = useState<RRSeat[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<SeatSwapRequest[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<SeatSwapRequest[]>([]);
  const [loadingSeats, setLoadingSeats] = useState(true);

  // Swap modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [swapMode, setSwapMode] = useState<SeatSwapType>('vacant');
  const [selectedSeatId, setSelectedSeatId] = useState<string>('');
  const [floorFilter, setFloorFilter] = useState<string>('all');
  const [seatSearch, setSeatSearch] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Peer consent / cancel action state
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [peerNotes, setPeerNotes] = useState<Record<string, string>>({});

  // Subscribe read-only to THIS student's own library seats
  useEffect(() => {
    const libId = portalAccount.libraryId;
    const unsubSeats = onSnapshot(
      query(collection(firestore, 'rr_seats'), where('libraryId', '==', libId)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as RRSeat), id: d.id }))
          .sort((a, b) => a.seatNumber.localeCompare(b.seatNumber, undefined, { numeric: true }));
        setLibrarySeats(list);
        setLoadingSeats(false);
      },
      () => setLoadingSeats(false)
    );

    const unsubOutgoing = onSnapshot(
      query(
        collection(firestore, 'seat_swap_requests'),
        where('libraryId', '==', libId),
        where('requesterAuthUid', '==', portalAccount.authUid)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as SeatSwapRequest), id: d.id }));
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setOutgoingRequests(list);
      },
      () => {}
    );

    const unsubIncoming = onSnapshot(
      query(
        collection(firestore, 'seat_swap_requests'),
        where('libraryId', '==', libId),
        where('targetStudentDocId', '==', portalAccount.studentDocId)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as SeatSwapRequest), id: d.id }));
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setIncomingRequests(list);
      },
      () => {}
    );

    return () => {
      unsubSeats();
      unsubOutgoing();
      unsubIncoming();
    };
  }, [portalAccount.libraryId, portalAccount.authUid, portalAccount.studentDocId]);

  const eligibility = useMemo(() => isMembershipValidForSwap(student), [student]);

  const availableSeats = useMemo(
    () =>
      librarySeats.filter(
        (s) =>
          s.status === 'available' &&
          (!s.currentStudentId || s.currentStudentId === '') &&
          s.id !== student.allottedSeatId
      ),
    [librarySeats, student.allottedSeatId]
  );

  // Occupied seats belonging to other students (for optional peer-consent direct exchange)
  const peerOccupiedSeats = useMemo(
    () =>
      librarySeats.filter(
        (s) =>
          s.status === 'occupied' &&
          Boolean(s.currentStudentId) &&
          s.currentStudentId !== student.id &&
          s.id !== student.allottedSeatId
      ),
    [librarySeats, student.id, student.allottedSeatId]
  );

  const unavailableCount = useMemo(
    () =>
      librarySeats.filter((s) => s.status === 'reserved' || s.status === 'maintenance').length,
    [librarySeats]
  );

  const availableFloors = useMemo(() => {
    const set = new Set<string>();
    librarySeats.forEach((s) => {
      if (s.floor) set.add(s.floor);
    });
    return Array.from(set).sort();
  }, [librarySeats]);

  const activePendingOutgoing = useMemo(
    () => outgoingRequests.find((r) => r.status === 'pending'),
    [outgoingRequests]
  );

  const awaitingMyConsent = useMemo(
    () =>
      incomingRequests.filter(
        (r) => r.status === 'pending' && r.peerConsentStatus === 'pending'
      ),
    [incomingRequests]
  );

  // Merge outgoing + incoming history without duplicates
  const combinedHistory = useMemo(() => {
    const map = new Map<string, SeatSwapRequest>();
    outgoingRequests.forEach((r) => map.set(r.id, r));
    incomingRequests.forEach((r) => map.set(r.id, r));
    return Array.from(map.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [outgoingRequests, incomingRequests]);

  const candidateSeats = useMemo(() => {
    const base = swapMode === 'vacant' ? availableSeats : peerOccupiedSeats;
    return base.filter((s) => {
      if (floorFilter !== 'all' && s.floor !== floorFilter) return false;
      if (seatSearch.trim()) {
        const q = seatSearch.trim().toLowerCase();
        const matchNum = s.seatNumber.toLowerCase().includes(q);
        const matchSection = (s.section || '').toLowerCase().includes(q);
        const matchPeer =
          swapMode === 'direct' &&
          formatPeerDisplayName(s.currentStudentName).toLowerCase().includes(q);
        if (!matchNum && !matchSection && !matchPeer) return false;
      }
      return true;
    });
  }, [swapMode, availableSeats, peerOccupiedSeats, floorFilter, seatSearch]);

  const selectedSeatObj = useMemo(
    () => librarySeats.find((s) => s.id === selectedSeatId) || null,
    [librarySeats, selectedSeatId]
  );

  const openSwapModal = (defaultMode: SeatSwapType = 'vacant') => {
    setSwapMode(defaultMode);
    setSelectedSeatId('');
    setFloorFilter('all');
    setSeatSearch('');
    setReason('');
    setModalOpen(true);
  };

  const handleSubmitSwapRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!eligibility.eligible) {
      onNotice(eligibility.reason || 'Membership is not eligible for seat swap.', 'error');
      return;
    }
    if (activePendingOutgoing) {
      onNotice('You already have a pending seat swap request.', 'error');
      return;
    }
    if (!selectedSeatObj) {
      onNotice('Please select a seat to swap to.', 'error');
      return;
    }
    if (swapMode === 'direct' && !student.allottedSeatId) {
      onNotice('Direct exchange requires a currently allocated seat.', 'error');
      return;
    }
    if (swapMode === 'vacant' && selectedSeatObj.status !== 'available') {
      onNotice('Selected seat is no longer available.', 'error');
      return;
    }
    if (
      swapMode === 'direct' &&
      (selectedSeatObj.status !== 'occupied' || !selectedSeatObj.currentStudentId)
    ) {
      onNotice('Selected seat is not occupied by another student.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const requestId = `swap_${portalAccount.libraryId}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      const payload: SeatSwapRequest = {
        id: requestId,
        libraryId: portalAccount.libraryId,
        swapType: swapMode,
        requesterAuthUid: portalAccount.authUid,
        requesterStudentDocId: student.id,
        requesterStudentCode: student.studentId || '',
        requesterStudentName: student.name,
        currentSeatId: student.allottedSeatId || '',
        currentSeatNumber: student.allottedSeatNumber || '',
        requestedSeatId: selectedSeatObj.id,
        requestedSeatNumber: selectedSeatObj.seatNumber,
        targetStudentDocId:
          swapMode === 'direct' ? selectedSeatObj.currentStudentId || '' : undefined,
        targetStudentName:
          swapMode === 'direct'
            ? formatPeerDisplayName(selectedSeatObj.currentStudentName)
            : undefined,
        peerConsentStatus: swapMode === 'direct' ? 'pending' : 'not_required',
        reason: reason.trim() || undefined,
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await setDoc(doc(firestore, 'seat_swap_requests', requestId), sanitizeForFirestore(payload));
      setModalOpen(false);
      onNotice(
        swapMode === 'direct'
          ? `Direct swap request sent for Seat #${selectedSeatObj.seatNumber}. Waiting for the other student's consent and library approval.`
          : `Seat swap request submitted for Seat #${selectedSeatObj.seatNumber}. Pending library approval.`,
        'success'
      );
    } catch (err: any) {
      onNotice(err?.message || 'Could not submit seat swap request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePeerConsent = async (req: SeatSwapRequest, decision: 'accepted' | 'declined') => {
    setActionBusyId(req.id);
    try {
      const nowIso = new Date().toISOString();
      await updateDoc(
        doc(firestore, 'seat_swap_requests', req.id),
        sanitizeForFirestore({
          peerConsentStatus: decision,
          peerConsentAt: nowIso,
          peerConsentByUid: portalAccount.authUid,
          peerConsentNote: (peerNotes[req.id] || '').trim() || undefined,
          updatedAt: nowIso,
        })
      );
      onNotice(
        decision === 'accepted'
          ? `Consent accepted for exchanging Seat #${req.requestedSeatNumber} with #${req.currentSeatNumber}. Waiting for Library Owner/Staff final approval.`
          : 'You declined the seat exchange request.',
        'success'
      );
    } catch (err: any) {
      onNotice(err?.message || 'Failed to record your consent response.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelRequest = async (req: SeatSwapRequest) => {
    setActionBusyId(req.id);
    try {
      await updateDoc(doc(firestore, 'seat_swap_requests', req.id), {
        status: 'cancelled',
        updatedAt: new Date().toISOString(),
      });
      onNotice('Seat swap request cancelled.', 'success');
    } catch (err: any) {
      onNotice(err?.message || 'Could not cancel request.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const getStatusBadgeClass = (req: SeatSwapRequest) => {
    if (req.status === 'approved') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (req.status === 'rejected') return 'bg-rose-50 text-rose-700 border-rose-200';
    if (req.status === 'cancelled') return 'bg-slate-100 text-slate-600 border-slate-200';
    if (req.swapType === 'direct' && req.peerConsentStatus === 'declined') {
      return 'bg-rose-50 text-rose-700 border-rose-200';
    }
    if (req.swapType === 'direct' && req.peerConsentStatus === 'pending') {
      return 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Current Seat & Request Action Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Armchair className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">
                {student.allottedSeatNumber
                  ? `Seat #${student.allottedSeatNumber}`
                  : 'No Seat Assigned Yet'}
              </h2>
              <p className="text-xs text-slate-500">
                {libraryName} • Shift:{' '}
                <span className="capitalize">{student.shift.replace('_', ' ')}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!eligibility.eligible || Boolean(activePendingOutgoing)}
            onClick={() => openSwapModal('vacant')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold transition shadow-sm cursor-pointer min-h-[42px]"
          >
            <ArrowLeftRight className="w-4 h-4 shrink-0" />
            <span>Request Seat Swap</span>
          </button>
        </div>

        {/* Eligibility / Pending Alert Banners */}
        {!eligibility.eligible && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div>
              <p className="font-bold">Seat swap unavailable</p>
              <p className="mt-0.5">{eligibility.reason}</p>
            </div>
          </div>
        )}

        {activePendingOutgoing && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <p className="font-bold">
                  Active Request: {student.allottedSeatNumber ? `#${student.allottedSeatNumber}` : 'Unassigned'} → Seat #{activePendingOutgoing.requestedSeatNumber}
                </p>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Status: <span className="font-bold">{getSeatSwapStatusLabel(activePendingOutgoing)}</span>
                  {activePendingOutgoing.swapType === 'direct' &&
                    activePendingOutgoing.peerConsentStatus === 'pending' &&
                    ' • Waiting for the other student to accept.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleCancelRequest(activePendingOutgoing)}
              disabled={actionBusyId === activePendingOutgoing.id}
              className="self-start sm:self-center px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold text-[11px] hover:bg-amber-100 cursor-pointer disabled:opacity-60"
            >
              {actionBusyId === activePendingOutgoing.id ? 'Cancelling...' : 'Cancel Request'}
            </button>
          </div>
        )}

        {/* Current Seat Metadata */}
        {student.allottedSeatNumber ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
            <div className="p-3.5 rounded-xl bg-slate-50">
              <span className="text-slate-500 block text-[11px]">Seat Number</span>
              <span className="text-base font-black text-slate-900">
                {student.allottedSeatNumber}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50">
              <span className="text-emerald-700 block text-[11px]">Allocation Status</span>
              <span className="text-sm font-black text-emerald-700 uppercase">
                {currentSeat?.status || 'Occupied'}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50">
              <span className="text-slate-500 block text-[11px]">Floor</span>
              <span className="font-bold text-slate-900">{currentSeat?.floor || 'Main Floor'}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50">
              <span className="text-slate-500 block text-[11px]">Section / Wing</span>
              <span className="font-bold text-slate-900">
                {currentSeat?.section || 'Reading Hall'}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-slate-500 block text-[11px]">Seat Valid Until</span>
                <span className="font-bold text-indigo-700">{student.expiryDate}</span>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
                {currentSeat?.hasSocket && (
                  <span className="inline-flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-amber-500" /> Power Socket
                  </span>
                )}
                {currentSeat?.hasLight && (
                  <span className="inline-flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500" /> Desk Lamp
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            You do not have a reading room seat assigned right now. You can request an available seat below (subject to Library Owner/Staff approval).
          </div>
        )}
      </div>

      {/* Incoming Direct Swap Requests Requiring This Student's Consent */}
      {awaitingMyConsent.length > 0 && (
        <div className="bg-amber-50/70 rounded-2xl border-2 border-amber-300 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-amber-700" />
            <div>
              <h3 className="text-sm font-black text-amber-950">
                Incoming Seat Exchange Requests ({awaitingMyConsent.length})
              </h3>
              <p className="text-[11px] text-amber-800">
                Another student wants to exchange seats with you. Seats only swap after your consent AND Library Owner/Staff approval.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {awaitingMyConsent.map((req) => (
              <div
                key={req.id}
                className="bg-white rounded-xl border border-amber-200 p-4 space-y-3 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs">
                    <p className="font-bold text-slate-900">
                      {formatPeerDisplayName(req.requesterStudentName)} wants to exchange
                    </p>
                    <p className="text-slate-600 mt-0.5">
                      Their seat{' '}
                      <span className="font-black text-indigo-700">#{req.currentSeatNumber}</span> ↔ Your seat{' '}
                      <span className="font-black text-emerald-700">#{req.requestedSeatNumber}</span>
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                    Needs Your Consent
                  </span>
                </div>

                {req.reason && (
                  <p className="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                    “{req.reason}”
                  </p>
                )}

                <input
                  type="text"
                  maxLength={250}
                  value={peerNotes[req.id] || ''}
                  onChange={(e) =>
                    setPeerNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                  }
                  placeholder="Optional note (e.g., Fine with me)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={actionBusyId === req.id || !eligibility.eligible}
                    onClick={() => handlePeerConsent(req, 'accepted')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {actionBusyId === req.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    Accept Exchange
                  </button>
                  <button
                    type="button"
                    disabled={actionBusyId === req.id}
                    onClick={() => handlePeerConsent(req, 'declined')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Available Seats Preview */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              Available Seats in {libraryName}
            </h3>
            <p className="text-[11px] text-slate-500">
              {loadingSeats
                ? 'Loading seat availability...'
                : `${availableSeats.length} vacant • ${peerOccupiedSeats.length} occupied • ${unavailableCount} reserved/maintenance`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {student.allottedSeatId && peerOccupiedSeats.length > 0 && (
              <button
                type="button"
                disabled={!eligibility.eligible || Boolean(activePendingOutgoing)}
                onClick={() => openSwapModal('direct')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Direct Student Swap
              </button>
            )}
          </div>
        </div>

        {loadingSeats ? (
          <div className="flex items-center justify-center py-8 text-xs text-slate-500 gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading library seats...
          </div>
        ) : availableSeats.length === 0 ? (
          <div className="p-5 rounded-xl bg-slate-50 text-center text-xs text-slate-500">
            No vacant seats are available right now.
            {student.allottedSeatId && peerOccupiedSeats.length > 0 && (
              <span className="block mt-1">
                You may request a direct seat exchange with another student (requires their consent and library approval).
              </span>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5">
            {availableSeats.slice(0, 18).map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={!eligibility.eligible || Boolean(activePendingOutgoing)}
                onClick={() => {
                  setSwapMode('vacant');
                  setSelectedSeatId(s.id);
                  setFloorFilter('all');
                  setSeatSearch('');
                  setReason('');
                  setModalOpen(true);
                }}
                className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-left transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-black text-emerald-900">{s.seatNumber}</span>
                  <div className="flex items-center gap-0.5 text-emerald-700">
                    {s.hasSocket && <Zap className="w-3 h-3" />}
                    {s.hasLight && <Lightbulb className="w-3 h-3" />}
                  </div>
                </div>
                <span className="block text-[10px] text-emerald-700 truncate mt-0.5">
                  {s.section || s.floor || 'Vacant'}
                </span>
              </button>
            ))}
          </div>
        )}
        {availableSeats.length > 18 && (
          <button
            type="button"
            disabled={!eligibility.eligible || Boolean(activePendingOutgoing)}
            onClick={() => openSwapModal('vacant')}
            className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer disabled:opacity-50"
          >
            View all {availableSeats.length} available seats →
          </button>
        )}
      </div>

      {/* Request History */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-black text-slate-900">Seat Swap Request History</h3>
          </div>
          <span className="text-[11px] font-bold text-slate-500">
            {combinedHistory.length} total
          </span>
        </div>

        {combinedHistory.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">
            No seat swap requests submitted yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {combinedHistory.map((req) => {
              const isIncoming = req.targetStudentDocId === student.id;
              return (
                <div key={req.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-slate-900">
                        {req.currentSeatNumber ? `Seat #${req.currentSeatNumber}` : 'No Seat'} → Seat #
                        {req.requestedSeatNumber}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {req.swapType === 'direct' ? 'Direct Swap' : 'Vacant Seat'}
                      </span>
                      {isIncoming && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                          Incoming Request
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {new Date(req.createdAt).toLocaleString()}
                      {req.swapType === 'direct' && (
                        <>
                          {' '}
                          • Peer consent:{' '}
                          <span className="font-semibold capitalize">{req.peerConsentStatus}</span>
                        </>
                      )}
                    </p>
                    {req.reason && (
                      <p className="text-[11px] text-slate-600">Reason: {req.reason}</p>
                    )}
                    {req.reviewNote && (
                      <p className="text-[11px] text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1 inline-block mt-1">
                        Staff note: {req.reviewNote}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${getStatusBadgeClass(
                        req
                      )}`}
                    >
                      {getSeatSwapStatusLabel(req)}
                    </span>
                    {!isIncoming && req.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleCancelRequest(req)}
                        disabled={actionBusyId === req.id}
                        className="text-[11px] font-bold text-rose-600 hover:text-rose-800 cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Request Seat Swap Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2.5 sm:p-4 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92dvh] my-auto flex flex-col overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <ArrowLeftRight className="w-5 h-5 text-indigo-600" />
                  Request Seat Swap
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Current seat:{' '}
                  <span className="font-bold text-slate-800">
                    {student.allottedSeatNumber ? `#${student.allottedSeatNumber}` : 'None assigned'}
                  </span>{' '}
                  • Seat changes apply only after approval.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitSwapRequest} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Swap Mode Switch */}
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setSwapMode('vacant');
                    setSelectedSeatId('');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                    swapMode === 'vacant'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Available Seat ({availableSeats.length})
                </button>
                <button
                  type="button"
                  disabled={!student.allottedSeatId}
                  onClick={() => {
                    setSwapMode('direct');
                    setSelectedSeatId('');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    swapMode === 'direct'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Direct Student Swap ({peerOccupiedSeats.length})
                </button>
              </div>

              {swapMode === 'direct' && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 flex items-start gap-2 text-[11px] text-indigo-900">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
                  <span>
                    Direct student-to-student exchanges require the <strong>other student’s consent</strong> and final <strong>Library Owner/Staff approval</strong> before seats are exchanged. Only seat number and short display name are shown.
                  </span>
                </div>
              )}

              {/* Search & Floor Filter */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={seatSearch}
                    onChange={(e) => setSeatSearch(e.target.value)}
                    placeholder={
                      swapMode === 'vacant'
                        ? 'Search seat number or section...'
                        : 'Search seat number, section, or student...'
                    }
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                {availableFloors.length > 1 && (
                  <select
                    value={floorFilter}
                    onChange={(e) => setFloorFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="all">All Floors</option>
                    {availableFloors.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Seat Grid */}
              {candidateSeats.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                  <Ban className="w-6 h-6 text-slate-300" />
                  {swapMode === 'vacant'
                    ? 'No matching available seats found. Reserved and maintenance seats cannot be selected.'
                    : 'No matching occupied seats available for direct exchange.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
                  {candidateSeats.map((s) => {
                    const isSelected = selectedSeatId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSeatId(s.id)}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : swapMode === 'vacant'
                            ? 'bg-emerald-50/70 hover:bg-emerald-100 border-emerald-200 text-slate-900'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-sm font-black">#{s.seatNumber}</span>
                          <div className={`flex items-center gap-1 ${isSelected ? 'text-indigo-200' : 'text-amber-500'}`}>
                            {s.hasSocket && <Zap className="w-3 h-3" />}
                            {s.hasLight && <Lightbulb className="w-3 h-3" />}
                          </div>
                        </div>
                        <span
                          className={`block text-[10px] truncate mt-0.5 ${
                            isSelected ? 'text-indigo-100' : 'text-slate-500'
                          }`}
                        >
                          {s.floor || 'Main'} • {s.section || 'Hall'}
                        </span>
                        {swapMode === 'direct' && (
                          <span
                            className={`block text-[10px] font-bold truncate mt-1 ${
                              isSelected ? 'text-white' : 'text-indigo-700'
                            }`}
                          >
                            {formatPeerDisplayName(s.currentStudentName)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Optional Reason */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Reason for Seat Swap <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  maxLength={350}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Need a seat near a power socket or quieter corner..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              {/* Footer Actions */}
              <div className="pt-2 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  {selectedSeatObj
                    ? `Selected: Seat #${selectedSeatObj.seatNumber}`
                    : 'Choose a seat above to continue.'}
                </span>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !selectedSeatObj}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Submit Request
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
