import React from 'react';
import { X, Printer, CheckCircle2, Clock, AlertCircle, ShieldCheck } from 'lucide-react';
import { SubscriptionPayment, PlatformSaaSConfig } from '../../types';
import { LibraryProLogo } from '../common/LibraryProLogo';

interface SubscriptionInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  payment: SubscriptionPayment | null;
  platformConfig: PlatformSaaSConfig;
}

export const SubscriptionInvoiceModal: React.FC<SubscriptionInvoiceModalProps> = ({
  isOpen,
  onClose,
  payment,
  platformConfig,
}) => {
  if (!isOpen || !payment) return null;

  const sym = payment.currencySymbol || '₹';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto print:static print:p-0 print:bg-white">
      <div className="bg-white text-slate-900 rounded-2xl sm:rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto sm:my-4 print:shadow-none print:rounded-none print:my-0">
        {/* Non-print top toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-4 bg-slate-900 text-white print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-5 h-5 text-indigo-400 shrink-0" />
            <h3 className="text-xs sm:text-sm font-bold truncate">Official Subscription Invoice & Receipt</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Body */}
        <div data-print-surface="a4" className="p-4 sm:p-8 space-y-5 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-6 print-keep-together">
            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-2.5">
                <LibraryProLogo
                  size="md"
                  alt={platformConfig.companyName || 'LibraryPro'}
                  className="shrink-0 bg-white border border-slate-200"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-black text-slate-900 break-words whitespace-normal [overflow-wrap:anywhere]">
                    {platformConfig.companyName || 'LibraryPro SaaS Cloud'}
                  </h2>
                  <p className="text-xs text-slate-500 break-words whitespace-normal">
                    {platformConfig.companyAddress}
                  </p>
                </div>
              </div>
              {platformConfig.gstNumber && (
                <p className="text-[11px] text-slate-500 mt-2 font-mono">
                  GSTIN: {platformConfig.gstNumber}
                </p>
              )}
              <p className="text-[11px] text-slate-500 mt-1">
                Support: {platformConfig.supportEmail} • {platformConfig.supportPhone}
              </p>
            </div>

            <div className="text-left sm:text-right">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-md border border-indigo-200">
                Tax Invoice / Receipt
              </span>
              <p className="text-sm font-black font-mono text-slate-900 mt-2">
                {payment.invoiceNumber}
              </p>
              <p className="text-xs text-slate-500 font-mono">
                Receipt: {payment.receiptNumber}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Date: {new Date(payment.paymentDate || payment.createdAt).toLocaleDateString('en-IN')}
              </p>
            </div>
          </div>

          {/* Billed To & Payment Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200/80 print-keep-together">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Billed To (Tenant Library)
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1 break-words whitespace-normal [overflow-wrap:anywhere]">
                {payment.libraryName}
              </p>
              <p className="text-xs text-slate-600">Owner: {payment.ownerName}</p>
              <p className="text-xs text-slate-500 font-mono break-all">{payment.ownerEmail}</p>
              <p className="text-[11px] text-slate-500 font-mono mt-1 break-all">
                Code: {payment.libraryCode} • ID: {payment.libraryId}
              </p>
            </div>

            <div className="sm:text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Payment Details
              </p>
              <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border bg-white">
                {payment.paymentStatus === 'paid' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700 uppercase">Paid</span>
                  </>
                ) : payment.paymentStatus === 'pending' ? (
                  <>
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    <span className="text-amber-700 uppercase">Pending</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                    <span className="text-rose-700 uppercase">{payment.paymentStatus}</span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-2">
                Method: <span className="font-bold">{payment.paymentMethod}</span>
              </p>
              <p className="text-xs text-slate-500">
                Channel: <span className="font-mono">{payment.paymentGateway || 'MANUAL'}</span>
              </p>
              {payment.transactionReference && (
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  Ref: {payment.transactionReference}
                </p>
              )}
            </div>
          </div>

          {/* Line Items Table with Full GST & Discount Breakdown */}
          {(() => {
            const basePrice = Number(payment.basePrice ?? payment.amount) || 0;
            const discountAmount = Number(payment.discountAmount) || 0;
            const taxableAmount =
              payment.taxableAmount !== undefined
                ? Number(payment.taxableAmount)
                : Math.max(0, basePrice - discountAmount);
            const gstEnabled = Boolean(payment.gstEnabled && (Number(payment.gstRate) || 0) > 0);
            const gstRate = Number(payment.gstRate) || 0;
            const gstAmount = Number(payment.gstAmount) || 0;
            const finalAmount = Number(payment.finalAmount ?? payment.amount) || 0;
            const fmt = (n: number) =>
              n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

            return (
              <div className="border border-slate-200 rounded-2xl overflow-x-auto print:overflow-visible">
                <table className="w-full min-w-[440px] text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Subscription Plan</th>
                      <th className="py-3 px-4">Billing Period</th>
                      <th className="py-3 px-4 text-right">Amount ({payment.currency || 'INR'})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="py-4 px-4">
                        <p className="font-bold text-slate-900">{payment.planName}</p>
                        <p className="text-[11px] text-slate-500">
                          LibraryPro Multi-Tenant SaaS License
                        </p>
                      </td>
                      <td className="py-4 px-4 font-mono text-slate-700">
                        {payment.periodStart} to {payment.periodEnd}
                      </td>
                      <td className="py-4 px-4 text-right font-bold text-slate-900 text-sm">
                        {sym}
                        {fmt(basePrice)}
                      </td>
                    </tr>
                  </tbody>
                  <tfoot className="bg-slate-50 border-t border-slate-200 text-xs">
                    <tr>
                      <td colSpan={2} className="py-2 px-4 text-right text-slate-600 font-medium">
                        Base Price
                      </td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-slate-800">
                        {sym}
                        {fmt(basePrice)}
                      </td>
                    </tr>
                    {discountAmount > 0 && (
                      <tr>
                        <td colSpan={2} className="py-2 px-4 text-right text-emerald-700 font-medium">
                          Discount
                          {payment.couponCode ? ` (Coupon: ${payment.couponCode})` : ''}
                          {!payment.couponCode && payment.offerName ? ` (${payment.offerName})` : ''}
                          {payment.discountType === 'percentage' && payment.discountValue
                            ? ` • ${payment.discountValue}%`
                            : ''}
                        </td>
                        <td className="py-2 px-4 text-right font-mono font-semibold text-emerald-700">
                          -{sym}
                          {fmt(discountAmount)}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td colSpan={2} className="py-2 px-4 text-right text-slate-600 font-medium">
                        Taxable Amount
                      </td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-slate-800">
                        {sym}
                        {fmt(taxableAmount)}
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={2} className="py-2 px-4 text-right text-slate-600 font-medium">
                        GST {gstEnabled ? `(${gstRate}% ${payment.gstInclusive ? 'Inclusive' : 'Extra'})` : '(Not Applied)'}
                      </td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-slate-800">
                        {gstEnabled ? `${sym}${fmt(gstAmount)}` : `${sym}0.00`}
                      </td>
                    </tr>
                    <tr className="border-t-2 border-slate-300 bg-indigo-50/70">
                      <td colSpan={2} className="py-3 px-4 text-right font-black text-slate-900">
                        Final Amount ({payment.paymentStatus === 'paid' ? 'Paid' : 'Payable'})
                      </td>
                      <td className="py-3 px-4 text-right font-black font-mono text-indigo-700 text-base">
                        {sym}
                        {fmt(finalAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            );
          })()}

          {payment.notes && (
            <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200 print-keep-together">
              <span className="font-bold text-slate-800">Notes: </span>
              {payment.notes}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-slate-400 print-keep-together">
            <span>Recorded by: {payment.recordedBy}</span>
            <span>This is a computer-generated SaaS billing receipt.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
