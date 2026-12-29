import {
  firestore,
  doc,
  runTransaction,
  updateDoc,
  sanitizeForFirestore,
} from '../services/firebase';
import type { RRSeat, RRStudent, SeatSwapRequest } from '../types/readingRoom';

export interface MembershipEligibility {
  eligible: boolean;
  reason?: string;
}

/**
 * Returns today's date in YYYY-MM-DD format using local calendar date.
 */
export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Checks whether a reading room student has an active, unexpired membership
 * eligible to participate in a seat swap.
 */
export function isMembershipValidForSwap(student: RRStudent | null | undefined): MembershipEligibility {
  if (!student) {
    return { eligible: false, reason: 'Student record not found.' };
  }
  if (student.status !== 'active') {
    return {
      eligible: false,
      reason: `Membership is currently ${student.status}. Only active students can request or exchange seats.`,
    };
  }
  const today = getTodayIsoDate();
  if (student.expiryDate && student.expiryDate < today) {
    return {
      eligible: false,
      reason: `Membership expired on ${student.expiryDate}. Please renew your membership before swapping seats.`,
    };
  }
  return { eligible: true };
}

/**
 * Short display label for peer students in the seat directory (no email/phone/address PII).
 */
export function formatPeerDisplayName(fullName?: string): string {
  const clean = (fullName || '').trim();
  if (!clean) return 'Occupied Student';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]?.toUpperCase() || ''}.`;
}

/**
 * Returns a human-friendly status label for a seat swap request.
 */
export function getSeatSwapStatusLabel(req: SeatSwapRequest): string {
  if (req.status === 'approved') return 'Approved';
  if (req.status === 'rejected') return 'Rejected';
  if (req.status === 'cancelled') return 'Cancelled';
  if (req.swapType === 'direct' && req.peerConsentStatus === 'pending') {
    return 'Awaiting Peer Consent';
  }
  if (req.swapType === 'direct' && req.peerConsentStatus === 'declined') {
    return 'Declined by Peer';
  }
  return 'Pending Approval';
}

/**
 * Atomically approves a seat swap request inside a Firestore transaction.
 * Re-reads live seat availability/ownership and both students' membership statuses
 * before committing any change to guarantee zero double-booking.
 */
export async function approveSeatSwapTransaction(params: {
  requestId: string;
  libraryId: string;
  reviewerName: string;
  reviewerUid: string;
  reviewNote?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { requestId, libraryId, reviewerName, reviewerUid, reviewNote } = params;
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(firestore, async (tx) => {
      // 1. Read live swap request
      const reqRef = doc(firestore, 'seat_swap_requests', requestId);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('Seat swap request no longer exists.');
      }
      const req = reqSnap.data() as SeatSwapRequest;
      if (req.libraryId !== libraryId) {
        throw new Error('Cross-library seat swap approval is not permitted.');
      }
      if (req.status !== 'pending') {
        throw new Error(`This request has already been ${req.status}.`);
      }

      // 2. Read requesting student
      const reqStudentRef = doc(firestore, 'rr_students', req.requesterStudentDocId);
      const reqStudentSnap = await tx.get(reqStudentRef);
      if (!reqStudentSnap.exists()) {
        throw new Error('Requesting student record was not found.');
      }
      const reqStudent = { ...(reqStudentSnap.data() as RRStudent), id: reqStudentSnap.id };
      if (reqStudent.libraryId && reqStudent.libraryId !== libraryId) {
        throw new Error('Requesting student does not belong to this library.');
      }
      const reqEligibility = isMembershipValidForSwap(reqStudent);
      if (!reqEligibility.eligible) {
        throw new Error(`Cannot approve: ${reqEligibility.reason}`);
      }

      // 3. Read requested target seat
      const newSeatRef = doc(firestore, 'rr_seats', req.requestedSeatId);
      const newSeatSnap = await tx.get(newSeatRef);
      if (!newSeatSnap.exists()) {
        throw new Error(`Requested seat ${req.requestedSeatNumber} no longer exists.`);
      }
      const newSeat = { ...(newSeatSnap.data() as RRSeat), id: newSeatSnap.id };
      if (newSeat.libraryId && newSeat.libraryId !== libraryId) {
        throw new Error('Requested seat does not belong to this library.');
      }

      const oldSeatId = reqStudent.allottedSeatId || req.currentSeatId || '';
      if (oldSeatId && oldSeatId === newSeat.id) {
        throw new Error('The student is already allotted to this seat.');
      }

      const oldSeatRef = oldSeatId ? doc(firestore, 'rr_seats', oldSeatId) : null;
      const oldSeatSnap = oldSeatRef ? await tx.get(oldSeatRef) : null;
      const oldSeat =
        oldSeatSnap && oldSeatSnap.exists()
          ? ({ ...(oldSeatSnap.data() as RRSeat), id: oldSeatSnap.id } as RRSeat)
          : null;

      if (req.swapType === 'vacant') {
        // Re-verify seat is truly vacant
        const seatHolder = newSeat.currentStudentId;
        if (newSeat.status !== 'available' || (seatHolder && seatHolder !== reqStudent.id)) {
          throw new Error(
            `Seat ${newSeat.seatNumber} is no longer available (current status: ${newSeat.status}). Please reject or ask the student to pick another seat.`
          );
        }

        // Release old seat only if it still belongs to the requesting student
        if (oldSeat && oldSeatRef && oldSeat.currentStudentId === reqStudent.id) {
          tx.update(oldSeatRef, {
            status: 'available',
            currentStudentId: null,
            currentStudentName: null,
            allottedAt: null,
          });
        }

        // Assign requested seat to requesting student
        tx.update(newSeatRef, {
          status: 'occupied',
          currentStudentId: reqStudent.id,
          currentStudentName: reqStudent.name,
          allottedAt: nowIso,
        });

        // Update requesting student record
        tx.update(reqStudentRef, {
          allottedSeatId: newSeat.id,
          allottedSeatNumber: newSeat.seatNumber,
          updatedAt: nowIso,
        });
      } else {
        // Direct student-to-student swap
        if (req.peerConsentStatus !== 'accepted') {
          throw new Error(
            'Peer student consent is required before approving a direct seat exchange.'
          );
        }
        if (!req.targetStudentDocId) {
          throw new Error('Target student information is missing for this direct exchange.');
        }

        const targetStudentRef = doc(firestore, 'rr_students', req.targetStudentDocId);
        const targetStudentSnap = await tx.get(targetStudentRef);
        if (!targetStudentSnap.exists()) {
          throw new Error('The other student record was not found.');
        }
        const targetStudent = {
          ...(targetStudentSnap.data() as RRStudent),
          id: targetStudentSnap.id,
        };
        if (targetStudent.libraryId && targetStudent.libraryId !== libraryId) {
          throw new Error('The other student does not belong to this library.');
        }
        const targetEligibility = isMembershipValidForSwap(targetStudent);
        if (!targetEligibility.eligible) {
          throw new Error(`Cannot approve direct swap: ${targetEligibility.reason}`);
        }

        if (!oldSeat || !oldSeatRef) {
          throw new Error('Requesting student no longer has an active seat to exchange.');
        }
        if (oldSeat.libraryId && oldSeat.libraryId !== libraryId) {
          throw new Error('Requester seat does not belong to this library.');
        }
        if (oldSeat.status !== 'occupied' || oldSeat.currentStudentId !== reqStudent.id) {
          throw new Error(
            `Requester's original seat (${oldSeat.seatNumber}) has changed since the request was submitted.`
          );
        }
        if (newSeat.status !== 'occupied' || newSeat.currentStudentId !== targetStudent.id) {
          throw new Error(
            `Target seat (${newSeat.seatNumber}) is no longer occupied by ${targetStudent.name}.`
          );
        }

        // Atomically exchange seat allocations on both rr_seats docs
        tx.update(oldSeatRef, {
          status: 'occupied',
          currentStudentId: targetStudent.id,
          currentStudentName: targetStudent.name,
          allottedAt: nowIso,
        });
        tx.update(newSeatRef, {
          status: 'occupied',
          currentStudentId: reqStudent.id,
          currentStudentName: reqStudent.name,
          allottedAt: nowIso,
        });

        // Atomically exchange seat references on both rr_students docs
        tx.update(reqStudentRef, {
          allottedSeatId: newSeat.id,
          allottedSeatNumber: newSeat.seatNumber,
          updatedAt: nowIso,
        });
        tx.update(targetStudentRef, {
          allottedSeatId: oldSeat.id,
          allottedSeatNumber: oldSeat.seatNumber,
          updatedAt: nowIso,
        });
      }

      // 4. Mark request as approved
      tx.update(
        reqRef,
        sanitizeForFirestore({
          status: 'approved',
          reviewNote: (reviewNote || '').trim() || undefined,
          reviewedBy: reviewerName || 'Library Staff',
          reviewedByUid: reviewerUid,
          reviewedAt: nowIso,
          updatedAt: nowIso,
        })
      );
    });

    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to approve seat swap request.',
    };
  }
}

/**
 * Rejects a pending seat swap request without modifying any seat allocations.
 */
export async function rejectSeatSwapRequest(params: {
  requestId: string;
  reviewerName: string;
  reviewerUid: string;
  reviewNote?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { requestId, reviewerName, reviewerUid, reviewNote } = params;
  const nowIso = new Date().toISOString();

  try {
    await updateDoc(
      doc(firestore, 'seat_swap_requests', requestId),
      sanitizeForFirestore({
        status: 'rejected',
        reviewNote: (reviewNote || '').trim() || undefined,
        reviewedBy: reviewerName || 'Library Staff',
        reviewedByUid: reviewerUid,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      })
    );
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to reject seat swap request.',
    };
  }
}
