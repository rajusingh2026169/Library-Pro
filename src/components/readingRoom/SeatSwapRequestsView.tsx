import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Loader2,
  Users,
  ShieldCheck,
  AlertTriangle,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTenant } from '../../context/TenantContext';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import type { SeatSwapRequest } from '../../types';
import {
  approveSeatSwapTransaction,
  getSeatSwapStatusLabel,
  rejectSeatSwapRequest,
} from '../../lib/seatSwap';

interface SeatSwapRequestsViewProps {
  requests: SeatSwapRequest[];
  isLoading: boolean;
}

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'cancelled';

export const SeatSwapRequestsView: React.FC<SeatSwapRequestsViewProps> = ({
  requests,
  isLoading,
}) => {
  const { user: firebaseUser } = useAuth();
  const { currentLibraryId, userAccountRole } = useTenant();
  const { currentUser, addToast, language } = useApp();
  const { seats } = useReadingRoom();
  const isHindi = language === 'hi';

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Confirm review modal state
  const [reviewTarget, setReviewTarget] = useState<{
    request: SeatSwapRequest;
    action: 'approve' | 'reject';
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  const canManage =
    userAccountRole === 'OWNER' ||
    userAccountRole === 'LIBRARIAN' ||
    userAccountRole === 'ASSISTANT' ||
    userAccountRole === 'SUPER_ADMIN' ||
    Boolean(currentUser);

  const seatLookup = useMemo(() => {
    const map = new Map<string, (typeof seats)[number]>();
    seats.forEach((s) => map.set(s.id, s));
    return map;
  }, [seats]);

  const counts = useMemo(() => {
    let pending = 0;
    let awaitingPeer = 0;
    let approved = 0;
    let rejected = 0;
    requests.forEach((r) => {
      if (r.status === 'pending') {
        pending += 1;
        if (r.swapType === 'direct' && r.peerConsentStatus === 'pending') {
          awaitingPeer += 1;
        }
      } else if (r.status === 'approved') {
        approved += 1;
      } else if (r.status === 'rejected') {
        rejected += 1;
      }
    });
    return { pending, awaitingPeer, approved, rejected, total: requests.length };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hit =
          (r.requesterStudentName || '').toLowerCase().includes(q) ||
          (r.requesterStudentCode || '').toLowerCase().includes(q) ||
          (r.currentSeatNumber || '').toLowerCase().includes(q) ||
          (r.requestedSeatNumber || '').toLowerCase().includes(q) ||
          (r.targetStudentName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [requests, statusFilter, searchQuery]);

  const openReviewModal = (request: SeatSwapRequest, action: 'approve' | 'reject') => {
    setReviewNote('');
    setReviewTarget({ request, action });
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || !firebaseUser || !currentLibraryId) return;

    const { request, action } = reviewTarget;
    setBusyId(request.id);
    const reviewerName = currentUser?.displayName || firebaseUser.displayName || 'Library Staff';

    try {
      if (action === 'approve') {
        const res = await approveSeatSwapTransaction({
          requestId: request.id,
          libraryId: currentLibraryId,
          reviewerName,
          reviewerUid: firebaseUser.uid,
          reviewNote,
        });
        if (res.success) {
          addToast({
            type: 'success',
            title: isHindi ? 'सीट स्वैप स्वीकृत' : 'Seat Swap Approved',
            message:
              request.swapType === 'direct'
                ? `Seats #${request.currentSeatNumber} and #${request.requestedSeatNumber} have been exchanged.`
                : `Seat #${request.requestedSeatNumber} is now assigned to ${request.requesterStudentName}.`,
          });
          setReviewTarget(null);
        } else {
          addToast({
            type: 'error',
            title: 'Cannot Approve Swap',
            message: res.error || 'Live seat validation failed.',
          });
        }
      } else {
        const res = await rejectSeatSwapRequest({
          requestId: request.id,
          reviewerName,
          reviewerUid: firebaseUser.uid,
          reviewNote,
        });
        if (res.success) {
          addToast({
            type: 'info',
            title: isHindi ? 'अनुरोध अस्वीकृत' : 'Seat Swap Rejected',
            message: `Request by ${request.requesterStudentName} has been rejected. Seats remain unchanged.`,
          });
          setReviewTarget(null);
        } else {
          addToast({
            type: 'error',
            title: 'Rejection Failed',
            message: res.error || 'Could not reject request.',
          });
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const getBadgeStyle = (req: SeatSwapRequest) => {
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

  const canApproveRequest = (req: SeatSwapRequest) => {
    if (!canManage || req.status !== 'pending') return false;
    if (req.swapType === 'direct' && req.peerConsentStatus !== 'accepted') return false;
    return true;
  };

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            {isHindi ? 'लंबित अनुरोध' : 'Pending Review'}
          </p>
          <p className="text-2xl font-black text-indigo-700 mt-1">{counts.pending}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            {isHindi ? 'सहमति लंबित' : 'Awaiting Peer Consent'}
          </p>
          <p className="text-2xl font-black text-amber-600 mt-1">{counts.awaitingPeer}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            {isHindi ? 'स्वीकृत' : 'Approved'}
          </p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{counts.approved}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            {isHindi ? 'अस्वीकृत' : 'Rejected'}
          </p>
          <p className="text-2xl font-black text-rose-600 mt-1">{counts.rejected}</p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {(['pending', 'all', 'approved', 'rejected', 'cancelled'] as StatusFilter[]).map((key) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {key}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student name, ID, seat..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Requests Container */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {isLoading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading seat swap requests...
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ArrowLeftRight className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No seat swap requests found</p>
            <p className="text-xs text-slate-500">
              {statusFilter === 'pending'
                ? 'All student seat swap requests have been reviewed.'
                : 'Try switching the status filter or clearing your search.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Seat Change</th>
                    <th className="py-3 px-4">Details / Reason</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRequests.map((req) => {
                    const liveTargetSeat = seatLookup.get(req.requestedSeatId);
                    const seatConflict =
                      req.status === 'pending' &&
                      req.swapType === 'vacant' &&
                      liveTargetSeat &&
                      liveTargetSeat.status !== 'available';

                    return (
                      <tr key={req.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 align-top">
                          <p className="font-bold text-slate-900">{req.requesterStudentName}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {req.requesterStudentCode || '—'}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(req.createdAt).toLocaleString()}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              req.swapType === 'direct'
                                ? 'bg-purple-50 text-purple-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {req.swapType === 'direct' ? (
                              <Users className="w-3 h-3" />
                            ) : (
                              <ArrowLeftRight className="w-3 h-3" />
                            )}
                            {req.swapType === 'direct' ? 'Direct Swap' : 'Vacant Seat'}
                          </span>
                          {req.swapType === 'direct' && (
                            <p className="text-[10px] text-slate-600 mt-1">
                              Peer: <span className="font-semibold">{req.targetStudentName || '—'}</span>
                              <br />
                              Consent:{' '}
                              <span
                                className={`font-bold capitalize ${
                                  req.peerConsentStatus === 'accepted'
                                    ? 'text-emerald-700'
                                    : req.peerConsentStatus === 'declined'
                                    ? 'text-rose-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {req.peerConsentStatus}
                              </span>
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="flex items-center gap-1.5 font-black text-slate-900">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                              {req.currentSeatNumber ? `#${req.currentSeatNumber}` : 'None'}
                            </span>
                            <span>→</span>
                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700">
                              #{req.requestedSeatNumber}
                            </span>
                          </div>
                          {seatConflict && (
                            <p className="text-[10px] text-rose-600 font-semibold mt-1 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> Seat is now {liveTargetSeat.status}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top max-w-xs">
                          {req.reason ? (
                            <p className="text-slate-700">{req.reason}</p>
                          ) : (
                            <p className="text-slate-400 italic">No reason provided</p>
                          )}
                          {req.peerConsentNote && (
                            <p className="text-[10px] text-slate-600 mt-1">
                              Peer note: “{req.peerConsentNote}”
                            </p>
                          )}
                          {req.reviewNote && (
                            <p className="text-[10px] text-indigo-700 mt-1">
                              Review: “{req.reviewNote}” ({req.reviewedBy || 'Staff'})
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <span
                            className={`inline-block text-[10px] font-bold px-2.5 py-1 rounded-full border ${getBadgeStyle(
                              req
                            )}`}
                          >
                            {getSeatSwapStatusLabel(req)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          {req.status === 'pending' && canManage ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!canApproveRequest(req) || busyId === req.id}
                                onClick={() => openReviewModal(req, 'approve')}
                                title={
                                  req.swapType === 'direct' && req.peerConsentStatus !== 'accepted'
                                    ? 'Waiting for peer student consent'
                                    : 'Approve and update seat allocation'
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => openReviewModal(req, 'reject')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {req.reviewedAt ? new Date(req.reviewedAt).toLocaleDateString() : '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredRequests.map((req) => (
                <div key={req.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-slate-900">
                        {req.requesterStudentName}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {req.requesterStudentCode || '—'} •{' '}
                        {new Date(req.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${getBadgeStyle(
                        req
                      )}`}
                    >
                      {getSeatSwapStatusLabel(req)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-black px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                      {req.currentSeatNumber ? `#${req.currentSeatNumber}` : 'None'}
                    </span>
                    <span>→</span>
                    <span className="font-black px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700">
                      #{req.requestedSeatNumber}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {req.swapType === 'direct' ? 'Direct Swap' : 'Vacant Seat'}
                    </span>
                  </div>

                  {req.swapType === 'direct' && (
                    <p className="text-[11px] text-slate-600">
                      Peer: <strong>{req.targetStudentName || '—'}</strong> • Consent:{' '}
                      <strong className="capitalize">{req.peerConsentStatus}</strong>
                    </p>
                  )}

                  {req.reason && (
                    <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
                      {req.reason}
                    </p>
                  )}

                  {req.status === 'pending' && canManage && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!canApproveRequest(req) || busyId === req.id}
                        onClick={() => openReviewModal(req, 'approve')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => openReviewModal(req, 'reject')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Approve / Reject Confirmation Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmReview}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {reviewTarget.action === 'approve' ? (
                  <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
                ) : (
                  <Clock className="w-6 h-6 text-rose-600 shrink-0" />
                )}
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {reviewTarget.action === 'approve'
                      ? 'Confirm Seat Swap Approval'
                      : 'Reject Seat Swap Request'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {reviewTarget.request.requesterStudentName} ({reviewTarget.request.requesterStudentCode})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p className="font-bold text-slate-900">
                {reviewTarget.request.swapType === 'direct'
                  ? `Direct Exchange: Seat #${reviewTarget.request.currentSeatNumber} ↔ Seat #${reviewTarget.request.requestedSeatNumber}`
                  : `Vacant Move: ${reviewTarget.request.currentSeatNumber ? `Seat #${reviewTarget.request.currentSeatNumber}` : 'Unassigned'} → Seat #${reviewTarget.request.requestedSeatNumber}`}
              </p>
              <p className="text-[11px] text-slate-600">
                {reviewTarget.action === 'approve'
                  ? 'Seat availability and active membership status will be re-checked atomically before updating seat assignments.'
                  : 'No seat allocations will be modified.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Reviewer Note <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <textarea
                rows={2}
                maxLength={350}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={
                  reviewTarget.action === 'approve'
                    ? 'e.g., Approved by front desk.'
                    : 'e.g., Seat reserved for exam batch.'
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === reviewTarget.request.id}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${
                  reviewTarget.action === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {busyId === reviewTarget.request.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                {reviewTarget.action === 'approve' ? 'Approve & Update Seats' : 'Confirm Reject'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
