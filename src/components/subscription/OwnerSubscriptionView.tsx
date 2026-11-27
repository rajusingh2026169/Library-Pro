import React, { useState } from 'react';
import {
  CreditCard,
  ShieldAlert,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Calendar,
  Building2,
  Users,
  BookOpen,
  Armchair,
  Mail,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { SubscriptionPayment } from '../../types';
import { SubscriptionInvoiceModal } from '../superAdmin/SubscriptionInvoiceModal';

export const OwnerSubscriptionView: React.FC = () => {
  const {
    currentLibrary,
    currentSubscription,
    subscriptionPlans,
    subscriptionPayments,
    platformConfig,
    tenantAccess,
    exportLibraryBundle,
  } = useTenant();

  const [selectedInvoice, setSelectedInvoice] = useState<SubscriptionPayment | null>(null);
  const [exporting, setExporting] = useState(false);

  if (!currentLibrary) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
        No library tenant record loaded for this account.
      </div>
    );
  }

  const activePlan =
    subscriptionPlans.find(
      (p) => p.id === (currentSubscription?.planId || currentLibrary.planId)
    ) || null;

  const myPayments = subscriptionPayments.filter((p) => p.libraryId === currentLibrary.id);

  const handleExportBackup = async () => {
    setExporting(true);
    try {
      const jsonStr = await exportLibraryBundle(currentLibrary.id);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${currentLibrary.code}_full_backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const statusBadge = (status: string) => {
    if (status === 'active' || status === 'paid') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status === 'pending') {
      return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    return 'bg-rose-50 text-rose-700 border-rose-200';
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-6xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Account Status & SaaS Subscription
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            View your library account standing, active plan limits, renewal schedule, and official billing invoices.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportBackup}
          disabled={exporting}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          <span>{exporting ? 'Exporting Backup...' : 'Export Library JSON Backup'}</span>
        </button>
      </div>

      {/* Restriction Alert Box if Restricted */}
      {tenantAccess.isRestricted && (
        <div className="p-5 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-black text-rose-900">{tenantAccess.restrictionTitle}</h3>
              <p className="text-xs text-rose-800 mt-1 leading-relaxed">
                {tenantAccess.restrictionMessage}
              </p>
              <div className="flex flex-wrap gap-2 mt-2.5">
                {tenantAccess.restrictions.blockBookIssues && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                    Book Issues Paused
                  </span>
                )}
                {tenantAccess.restrictions.blockStudentAdmissions && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                    New Admissions Paused
                  </span>
                )}
                {tenantAccess.restrictions.blockSeatChanges && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                    Seat Changes Paused
                  </span>
                )}
                {tenantAccess.restrictions.blockFeeCollection && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                    Fee Collection Paused
                  </span>
                )}
              </div>
            </div>
          </div>

          <a
            href={`mailto:${platformConfig.supportEmail}?subject=Subscription%20Renewal%20-%20${encodeURIComponent(currentLibrary.code)}`}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 transition"
          >
            <Mail className="w-4 h-4" />
            <span>Contact Platform Billing</span>
          </a>
        </div>
      )}

      {/* Account + Plan Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Account & Tenant Identity */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Account Status
            </span>
            <span
              className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${statusBadge(
                tenantAccess.accountStatus
              )}`}
            >
              {tenantAccess.accountStatus}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-slate-900 truncate">{currentLibrary.name}</h3>
              <p className="text-xs font-mono text-slate-500">
                {currentLibrary.code} • {currentLibrary.id}
              </p>
              <p className="text-xs text-slate-600 mt-1">Owner: {currentLibrary.ownerName}</p>
              <p className="text-xs text-slate-500 font-mono">{currentLibrary.ownerEmail}</p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>Registered On</span>
            <span className="font-semibold text-slate-800">
              {new Date(currentLibrary.createdAt).toLocaleDateString('en-IN')}
            </span>
          </div>
        </div>

        {/* Active Subscription Card */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Subscription Status
            </span>
            <span
              className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${statusBadge(
                tenantAccess.subscriptionStatus
              )}`}
            >
              {tenantAccess.subscriptionStatus}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">
                {currentSubscription?.planName || currentLibrary.planName || `${currentLibrary.plan.toUpperCase()} Plan`}
              </h3>
              <p className="text-xs text-slate-600 font-semibold mt-0.5">
                ₹{(currentSubscription?.price ?? activePlan?.price ?? 0).toLocaleString('en-IN')} /{' '}
                {currentSubscription?.billingCycle?.replace('_', ' ') || 'term'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div>
              <span className="text-slate-400 block text-[11px]">Start Date</span>
              <span className="font-bold text-slate-800 font-mono">
                {currentSubscription?.startDate || currentLibrary.subscriptionStartDate || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Expiry Date</span>
              <span className="font-bold text-slate-800 font-mono flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                {currentSubscription?.expiryDate || currentLibrary.subscriptionExpiryDate || '—'}
              </span>
            </div>
          </div>

          {tenantAccess.daysRemaining !== null && (
            <div className="text-[11px] font-semibold flex items-center gap-1.5 text-slate-600 bg-slate-50 px-3 py-1.5 rounded-xl">
              {tenantAccess.daysRemaining >= 0 ? (
                <>
                  <Clock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>{tenantAccess.daysRemaining} day(s) remaining in current cycle</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                  <span className="text-rose-700">
                    Expired {Math.abs(tenantAccess.daysRemaining)} day(s) ago
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Plan Quotas */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Plan Entitlements & Quotas
          </span>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                <Users className="w-3.5 h-3.5 text-indigo-500" /> Max Staff
              </div>
              <p className="font-black text-slate-900 mt-0.5 text-sm">
                {currentLibrary.maxStaff || activePlan?.maxStaff || 10}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                <Users className="w-3.5 h-3.5 text-emerald-500" /> Max Students
              </div>
              <p className="font-black text-slate-900 mt-0.5 text-sm">
                {(currentLibrary.maxStudents || activePlan?.maxStudents || 1500).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                <Armchair className="w-3.5 h-3.5 text-amber-500" /> Seat Capacity
              </div>
              <p className="font-black text-slate-900 mt-0.5 text-sm">
                {currentLibrary.maxSeats || activePlan?.maxSeats || 1000}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                <BookOpen className="w-3.5 h-3.5 text-cyan-500" /> Book Catalog
              </div>
              <p className="font-black text-slate-900 mt-0.5 text-sm">
                {(currentLibrary.maxBooks || activePlan?.maxBooks || 20000).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {activePlan?.features && activePlan.features.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1">
              {activePlan.features.slice(0, 3).map((feat, i) => (
                <p key={i} className="text-[11px] text-slate-600 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>{feat}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Subscription Payment History & Invoices */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Subscription Billing & Payment History ({myPayments.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">INR (₹) Official SaaS Invoices</span>
        </div>

        {myPayments.length === 0 ? (
          <div className="py-12 px-4 text-center text-xs text-slate-500">
            No subscription payment records recorded yet. Once Super Admin records your payment, official invoices & receipts will appear here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">Invoice / Receipt</th>
                  <th className="py-3 px-4">Plan & Period</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-mono">
                      <span className="font-bold text-slate-900 block">{p.invoiceNumber}</span>
                      <span className="text-[10px] text-slate-400">{p.receiptNumber}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-800 block">{p.planName}</span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {p.periodStart} → {p.periodEnd}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold">{p.paymentMethod}</td>
                    <td className="py-3 px-4 font-mono">{p.paymentDate}</td>
                    <td className="py-3 px-4 font-black text-slate-900">
                      ₹{Number(p.amount).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${statusBadge(
                          p.paymentStatus
                        )}`}
                      >
                        {p.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] transition cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>View / Print</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SubscriptionInvoiceModal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        payment={selectedInvoice}
        platformConfig={platformConfig}
      />
    </div>
  );
};
