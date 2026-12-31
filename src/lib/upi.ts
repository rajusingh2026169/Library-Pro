import { RRPayment, RRPlan, RRStudent, UpiAppChoice } from '../types';

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export function isValidUpiId(raw?: string): boolean {
  if (!raw) return false;
  return UPI_REGEX.test(raw.trim());
}

export function normalizeUpiId(raw?: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function generatePaymentReference(
  libraryCode: string,
  studentCode: string,
  periodCode?: string
): string {
  const libPart = (libraryCode || 'LIB').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'LIB';
  const stuPart = (studentCode || 'STU').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6) || 'STU';
  const perPart = (periodCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const tsPart = Date.now().toString(36).toUpperCase().slice(-5);
  const randPart = Math.random().toString(36).toUpperCase().slice(2, 4);
  return perPart
    ? `LP-${libPart}-${perPart}-${stuPart}-${tsPart}${randPart}`
    : `LP-${libPart}-${stuPart}-${tsPart}${randPart}`;
}

export function generateSubscriptionPaymentReference(
  libraryCode: string,
  planName: string
): string {
  const libPart = (libraryCode || 'LIB').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'LIB';
  const planPart = (planName || 'PLAN').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'PLAN';
  const tsPart = Date.now().toString(36).toUpperCase().slice(-6);
  const randPart = Math.random().toString(36).toUpperCase().slice(2, 5);
  return `LPSUB-${libPart}-${planPart}-${tsPart}${randPart}`;
}

export function getMembershipPeriodInfo(student: RRStudent | null): {
  code: string;
  label: string;
} {
  const now = new Date();
  const baseDateStr = student?.expiryDate && /^\d{4}-\d{2}-\d{2}/.test(student.expiryDate)
    ? student.expiryDate.slice(0, 10)
    : now.toISOString().slice(0, 10);
  const [y, m] = baseDateStr.split('-');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Math.max(0, Math.min(11, (parseInt(m, 10) || 1) - 1));
  const label = `${monthNames[monthIdx]} ${y}`;
  return {
    code: `${y}${m}`,
    label: student?.joiningDate && student?.expiryDate
      ? `${label} (${student.joiningDate.slice(0, 10)} to ${student.expiryDate.slice(0, 10)})`
      : label,
  };
}

export function getSubscriptionPeriodDates(
  currentExpiryDate: string | undefined,
  durationDays: number,
  isTrial: boolean = false
): { periodStart: string; periodEnd: string } {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  let start = new Date(today.getTime());

  // If library already has an active PAID plan expiring in the future, renew starting from that expiry date
  if (!isTrial && currentExpiryDate && /^\d{4}-\d{2}-\d{2}/.test(currentExpiryDate)) {
    const exp = new Date(`${currentExpiryDate.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(exp.getTime()) && exp.getTime() > today.getTime()) {
      start = exp;
    }
  }

  const end = new Date(start.getTime());
  end.setUTCDate(end.getUTCDate() + Math.max(1, Number(durationDays) || 30));
  return {
    periodStart: start.toISOString().slice(0, 10),
    periodEnd: end.toISOString().slice(0, 10),
  };
}

export function formatMoneyInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(safe) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
  transactionRef: string;
  appChoice?: UpiAppChoice;
}): string {
  const cleanAmount = Math.max(0, Number(params.amount) || 0).toFixed(2);
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: (params.payeeName || 'LibraryPro').trim().slice(0, 60),
    am: cleanAmount,
    cu: 'INR',
    tn: params.note.trim().slice(0, 80),
    tr: params.transactionRef.trim().slice(0, 35),
  }).toString();

  switch (params.appChoice) {
    case 'gpay':
      return `tez://upi/pay?${query}`;
    case 'phonepe':
      return `phonepe://pay?${query}`;
    case 'paytm':
      return `paytmmp://pay?${query}`;
    case 'any':
    default:
      return `upi://pay?${query}`;
  }
}

export interface StudentFeeSummary {
  planFee: number;
  specialDiscount: number;
  recordedDiscounts: number;
  totalDiscount: number;
  netPayable: number;
  verifiedPaid: number;
  outstandingAmount: number;
  canPay: boolean;
  reason?: string;
}

/**
 * Computes the student's actual outstanding fee using:
 * 1. Assigned plan fee (fallback to student.feeAmount)
 * 2. Applicable special discount & verified payment discounts
 * 3. Verified payments from rr_payments and student.paidAmount (never double-counting)
 * 4. Cross-checked against student.dueAmount so partial payments are always respected
 */
export function calculateStudentPendingFee(params: {
  student: RRStudent | null;
  assignedPlan?: RRPlan | null;
  verifiedPayments: RRPayment[];
}): StudentFeeSummary {
  const { student, assignedPlan, verifiedPayments } = params;
  if (!student) {
    return {
      planFee: 0,
      specialDiscount: 0,
      recordedDiscounts: 0,
      totalDiscount: 0,
      netPayable: 0,
      verifiedPaid: 0,
      outstandingAmount: 0,
      canPay: false,
      reason: 'Student profile not loaded.',
    };
  }

  const planFee = Number(assignedPlan?.fee || 0) > 0
    ? Number(assignedPlan?.fee || 0)
    : Math.max(0, Number(student.feeAmount || 0));

  // Special discount assigned to this student profile
  let specialDiscount = 0;
  if (student.specialDiscountType === 'percentage' && Number(student.specialDiscountValue || 0) > 0) {
    specialDiscount = (planFee * Math.min(100, Number(student.specialDiscountValue || 0))) / 100;
  } else if (student.specialDiscountType === 'fixed' && Number(student.specialDiscountValue || 0) > 0) {
    specialDiscount = Math.min(planFee, Number(student.specialDiscountValue || 0));
  }

  // Sum discounts recorded on verified payments for this student
  const recordedDiscounts = verifiedPayments.reduce(
    (sum, p) => sum + Math.max(0, Number(p.discount || 0)),
    0
  );
  // Sum verified amounts actually paid
  const paymentsLedgerTotal = verifiedPayments.reduce(
    (sum, p) => sum + Math.max(0, Number(p.netAmount ?? p.amount ?? 0)),
    0
  );

  // Use the higher of student.paidAmount and verified payments sum ONLY when in same ledger
  // Note: If student has explicit dueAmount from library desk ledger, respect that exact balance
  // while never charging more than (planFee - totalDiscount - verifiedPaid).
  const ledgerDue = Math.max(0, Number(student.dueAmount ?? 0));
  const studentPaid = Math.max(0, Number(student.paidAmount ?? 0));
  const verifiedPaid = Math.max(studentPaid, paymentsLedgerTotal > 0 ? Math.min(paymentsLedgerTotal, studentPaid || paymentsLedgerTotal) : 0);

  const totalDiscount = Math.round((specialDiscount > 0 ? Math.max(specialDiscount, recordedDiscounts) : recordedDiscounts) * 100) / 100;
  const netPayable = Math.max(0, Math.round((planFee - specialDiscount) * 100) / 100);

  let outstandingAmount = ledgerDue;
  if (outstandingAmount === 0 && verifiedPaid < netPayable && student.dueAmount === undefined) {
    outstandingAmount = Math.max(0, netPayable - verifiedPaid);
  }
  outstandingAmount = Math.max(0, Math.round(outstandingAmount * 100) / 100);

  if (outstandingAmount <= 0) {
    return {
      planFee,
      specialDiscount,
      recordedDiscounts,
      totalDiscount,
      netPayable,
      verifiedPaid,
      outstandingAmount: 0,
      canPay: false,
      reason: 'No pending fee due. Your account is fully paid.',
    };
  }

  return {
    planFee,
    specialDiscount,
    recordedDiscounts,
    totalDiscount,
    netPayable,
    verifiedPaid,
    outstandingAmount,
    canPay: true,
  };
}

export function downloadVerifiedReceiptFile(params: {
  libraryName: string;
  libraryCode?: string;
  libraryAddress?: string;
  libraryPhone?: string;
  libraryEmail?: string;
  libraryLogoUrl?: string;
  payment: RRPayment;
}): void {
  const {
    libraryName,
    libraryCode,
    libraryAddress,
    libraryPhone,
    libraryEmail,
    libraryLogoUrl,
    payment,
  } = params;
  const safeName = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const cleanLibraryName = String(libraryName || '').replace(/\s+/g, ' ').trim();
  const cleanAddress = String(libraryAddress || '').replace(/\s+/g, ' ').trim();
  const cleanPhone = String(libraryPhone || '').replace(/\s+/g, ' ').trim();
  const cleanEmail = String(libraryEmail || '').replace(/\s+/g, ' ').trim();
  const contactLine = [
    cleanAddress,
    cleanPhone ? `Tel: ${cleanPhone}` : '',
    cleanEmail ? `Email: ${cleanEmail}` : '',
  ]
    .filter(Boolean)
    .map(safeName)
    .join(' • ');
  const resolvedLogo =
    libraryLogoUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/assets/aistudio/Library_Pro_Academic_Emblem_86082372.png`
      : '');
  const safePrefix = (libraryCode || cleanLibraryName || 'Library')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Library';
  const nameLen = cleanLibraryName.length;
  const libFontSize = nameLen > 90 ? '14px' : nameLen > 60 ? '16px' : nameLen > 35 ? '18px' : '20px';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${cleanLibraryName ? `${safeName(cleanLibraryName)} — ` : ''}Receipt ${safeName(payment.receiptNumber)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; margin: 0; padding: 24px 16px; color: #0f172a; }
  .card { max-width: 640px; margin: 0 auto; background: #fff; border: 2px solid #4f46e5; border-radius: 16px; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
  .head { background: #1e1b4b; color: #fff; padding: 20px 24px; display: flex; align-items: flex-start; gap: 14px; }
  .logo { width: 48px; height: 48px; border-radius: 10px; background: #fff; padding: 2px; object-fit: contain; flex-shrink: 0; }
  .head-text { min-width: 0; flex: 1; }
  .head .lib-name { margin: 0; font-size: ${libFontSize}; font-weight: 800; line-height: 1.3; letter-spacing: 0.01em; color: #fff; white-space: normal; word-wrap: break-word; overflow-wrap: anywhere; }
  .head .lib-contact { margin: 5px 0 0; font-size: 11px; line-height: 1.4; color: #e0e7ff; word-wrap: break-word; overflow-wrap: anywhere; }
  .head .lib-code { display: inline-block; margin-top: 4px; color: #c7d2fe; font-size: 10.5px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
  .head h1 { margin: 10px 0 0; font-size: 13px; font-weight: 700; color: #a5b4fc; text-transform: uppercase; letter-spacing: 0.06em; }
  .body { padding: 20px 24px; }
  .row { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px solid #e2e8f0; font-size: 13px; flex-wrap: wrap; }
  .label { color: #64748b; flex-shrink: 0; }
  .value { font-weight: 700; text-align: right; word-break: break-word; }
  .total { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 0 4px; font-size: 18px; font-weight: 900; color: #047857; }
  .badge { display: inline-block; margin-top: 12px; padding: 4px 10px; border-radius: 999px; background: #d1fae5; color: #065f46; font-size: 11px; font-weight: 700; text-transform: uppercase; }
  .foot { background: #f1f5f9; padding: 12px 24px; font-size: 11px; color: #475569; text-align: center; word-wrap: break-word; overflow-wrap: anywhere; }
  @media print { body { background: #fff; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .card { border-width: 1px; max-width: 100%; border-radius: 8px; } }
</style>
</head>
<body>
  <div class="card">
    <div class="head">
      ${resolvedLogo ? `<img class="logo" src="${safeName(resolvedLogo)}" alt="Library Logo" onerror="this.style.display='none'" />` : ''}
      <div class="head-text">
        ${cleanLibraryName ? `<p class="lib-name">${safeName(cleanLibraryName)}</p>` : ''}
        ${contactLine ? `<p class="lib-contact">${contactLine}</p>` : ''}
        ${libraryCode ? `<span class="lib-code">Code: ${safeName(libraryCode)}</span>` : ''}
        <h1>Official Verified Fee Receipt</h1>
      </div>
    </div>
    <div class="body">
      <div class="row"><span class="label">Receipt Number</span><span class="value">${safeName(payment.receiptNumber)}</span></div>
      <div class="row"><span class="label">Student</span><span class="value">${safeName(payment.studentName)} (${safeName(payment.studentCode)})</span></div>
      <div class="row"><span class="label">Membership Plan</span><span class="value">${safeName(payment.planName)}</span></div>
      <div class="row"><span class="label">Period</span><span class="value">${safeName(payment.periodStart)} to ${safeName(payment.periodEnd)}</span></div>
      <div class="row"><span class="label">Payment Method</span><span class="value">${safeName(payment.paymentMethod)}</span></div>
      <div class="row"><span class="label">Payment Date</span><span class="value">${safeName(payment.paymentDate)}</span></div>
      <div class="row"><span class="label">Verified By</span><span class="value">${safeName(payment.collectedBy || 'Library Desk')}</span></div>
      ${payment.notes ? `<div class="row"><span class="label">Reference / Note</span><span class="value">${safeName(payment.notes)}</span></div>` : ''}
      <div class="total"><span>Amount Paid</span><span>₹${formatMoneyInr(payment.netAmount ?? payment.amount)}</span></div>
      <span class="badge">Verified Payment</span>
    </div>
    <div class="foot">${cleanLibraryName ? `${safeName(cleanLibraryName)} • ` : ''}Computer-generated verified receipt</div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safePrefix}_Receipt-${payment.receiptNumber}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
