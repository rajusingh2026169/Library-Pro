import React, { useEffect, useState } from 'react';
import {
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Power,
  PowerOff,
  Save,
  Copy,
  Check,
  Lock,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { isValidUpiId, normalizeUpiId, buildUpiPaymentUri } from '../../lib/upi';
import { QRCodeView } from '../common/QRCodeView';

interface SuperAdminUpiSettingsViewProps {
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const SuperAdminUpiSettingsView: React.FC<SuperAdminUpiSettingsViewProps> = ({
  showToast,
}) => {
  const { platformConfig, updatePlatformConfig, subscriptionUpiPayments } = useTenant();

  const [upiId, setUpiId] = useState(platformConfig.upiId || '');
  const [payeeName, setPayeeName] = useState(platformConfig.upiPayeeName || 'LibraryPro');
  const [upiEnabled, setUpiEnabled] = useState(platformConfig.upiEnabled !== false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setUpiId(platformConfig.upiId || '');
    setPayeeName(platformConfig.upiPayeeName || 'LibraryPro');
    setUpiEnabled(platformConfig.upiEnabled !== false);
  }, [platformConfig.upiId, platformConfig.upiPayeeName, platformConfig.upiEnabled]);

  const trimmedNormalized = normalizeUpiId(upiId);
  const upiFormatValid = !trimmedNormalized || isValidUpiId(trimmedNormalized);
  const isSavedVerified =
    Boolean(platformConfig.upiVerified) &&
    Boolean(platformConfig.upiId) &&
    isValidUpiId(platformConfig.upiId);

  const pendingCount = subscriptionUpiPayments.filter(
    (p) => p.status === 'pending_verification'
  ).length;
  const verifiedTotal = subscriptionUpiPayments
    .filter((p) => p.status === 'verified')
    .reduce((sum, p) => sum + (Number(p.finalAmount) || 0), 0);

  const previewUri =
    trimmedNormalized && isValidUpiId(trimmedNormalized)
      ? buildUpiPaymentUri({
          upiId: trimmedNormalized,
          payeeName: payeeName.trim() || 'LibraryPro',
          amount: 249,
          note: 'LibraryPro Monthly Subscription Preview',
          transactionRef: 'LPSUB-PREVIEW',
          appChoice: 'any',
        })
      : '';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUpi = normalizeUpiId(upiId);
    const cleanName = payeeName.trim() || 'LibraryPro';

    if (upiEnabled && !cleanUpi) {
      showToast('Enter a valid Super Admin UPI ID or disable UPI payments.', 'error');
      return;
    }
    if (cleanUpi && !isValidUpiId(cleanUpi)) {
      showToast('Invalid UPI ID format. Example: librarypro@upi or 9876543210@ybl', 'error');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      await updatePlatformConfig({
        upiId: cleanUpi,
        upiPayeeName: cleanName,
        upiEnabled,
        upiVerified: Boolean(cleanUpi && isValidUpiId(cleanUpi)),
        upiUpdatedAt: nowIso,
      });
      showToast(
        cleanUpi
          ? upiEnabled
            ? 'Super Admin UPI settings saved & verified for subscription payments.'
            : 'Super Admin UPI settings saved (subscription UPI payments paused).'
          : 'Super Admin UPI ID cleared and saved.'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to save Super Admin UPI settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUpi = () => {
    if (!trimmedNormalized) return;
    navigator.clipboard.writeText(trimmedNormalized);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6 max-w-4xl animate-fade-in">
      {/* Strict Separation Banner */}
      <div className="p-4 rounded-2xl bg-indigo-950/60 border border-indigo-500/30 flex items-start gap-3">
        <Lock className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
        <div className="text-xs text-indigo-100 leading-relaxed">
          <p className="font-black text-white">
            Super Admin Platform UPI — SaaS Subscriptions Only
          </p>
          <p className="text-indigo-200/90 mt-0.5">
            This UPI ID is used strictly when Library Owners purchase or renew a{' '}
            <strong>LibraryPro</strong> software subscription. It is completely isolated from
            Library Owners&apos; student fee UPI IDs at both the UI and Firestore Security Rules
            layers.
          </p>
        </div>
      </div>

      {/* Status Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            UPI Checkout Status
          </span>
          <div className="mt-1.5 flex items-center gap-2">
            {platformConfig.upiEnabled === false ? (
              <>
                <PowerOff className="w-4 h-4 text-rose-400" />
                <span className="text-sm font-black text-rose-300">Paused / Disabled</span>
              </>
            ) : isSavedVerified ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span className="text-sm font-black text-emerald-300">Active & Verified</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-black text-amber-300">Not Configured</span>
              </>
            )}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <span className="text-[10px] font-bold uppercase text-amber-400 block">
            Pending Verifications
          </span>
          <p className="text-2xl font-black text-white mt-1">{pendingCount}</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <span className="text-[10px] font-bold uppercase text-emerald-400 block">
            Verified UPI Revenue
          </span>
          <p className="text-2xl font-black text-emerald-300 mt-1">
            ₹{verifiedTotal.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Main Form + Live QR Preview */}
      <form
        onSubmit={handleSave}
        className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-5 gap-6"
      >
        <div className="lg:col-span-3 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">
                  Super Admin UPI Payment Settings
                </h2>
                <p className="text-[11px] text-slate-400">
                  Receive direct LibraryPro subscription payments via Google Pay, PhonePe, Paytm
                  &amp; any UPI app.
                </p>
              </div>
            </div>
          </div>

          {/* Enable / Disable Toggle */}
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                {upiEnabled ? (
                  <Power className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <PowerOff className="w-3.5 h-3.5 text-rose-400" />
                )}
                <span>Accept Subscription UPI Payments</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                When turned off, Library Owners cannot initiate new UPI subscription checkouts.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={upiEnabled}
              onClick={() => setUpiEnabled((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                upiEnabled ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                  upiEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* UPI ID Input */}
          <div className="space-y-1.5 text-xs">
            <label className="block font-bold text-slate-300">
              Super Admin UPI ID (VPA) {upiEnabled && <span className="text-rose-400">*</span>}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. librarypro@okaxis or 9876543210@ybl"
                className={`flex-1 px-3.5 py-2.5 bg-slate-950 border rounded-xl text-white font-mono text-xs focus:outline-none focus:ring-2 ${
                  upiFormatValid
                    ? 'border-slate-800 focus:ring-indigo-500/40'
                    : 'border-rose-500 focus:ring-rose-500/40'
                }`}
              />
              {trimmedNormalized && (
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
            {!upiFormatValid && (
              <p className="text-[11px] text-rose-400 font-semibold">
                Please enter a valid UPI ID format (example: name@okhdfcbank, 9876543210@ybl).
              </p>
            )}
          </div>

          {/* Account Holder Name */}
          <div className="space-y-1.5 text-xs">
            <label className="block font-bold text-slate-300">
              Account Holder / Payee Name
            </label>
            <input
              type="text"
              value={payeeName}
              onChange={(e) => setPayeeName(e.target.value)}
              placeholder="LibraryPro"
              maxLength={80}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <p className="text-[11px] text-slate-500">
              Shown to Library Owners inside Google Pay, PhonePe, Paytm and QR receipts (defaults
              to &ldquo;LibraryPro&rdquo;).
            </p>
          </div>

          {/* Verification Metadata */}
          {platformConfig.upiUpdatedAt && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Last saved &amp; format-verified on{' '}
                <span className="font-mono text-slate-200">
                  {new Date(platformConfig.upiUpdatedAt).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
              </span>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving || !upiFormatValid}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving ? 'Saving...' : 'Save & Verify Super Admin UPI'}
              </span>
            </button>
          </div>
        </div>

        {/* Live QR Preview */}
        <div className="lg:col-span-2 bg-slate-950 border border-slate-800 rounded-2xl p-5 flex flex-col items-center justify-center text-center space-y-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Live Subscription QR Preview (₹249 Sample)
          </span>
          {previewUri ? (
            <>
              <div className="bg-white p-3 rounded-2xl shadow-lg">
                <QRCodeView
                  value={previewUri}
                  size={156}
                  label={trimmedNormalized}
                  subLabel={payeeName.trim() || 'LibraryPro'}
                  showActions={false}
                />
              </div>
              <p className="text-[11px] text-slate-400 max-w-xs leading-relaxed">
                Library Owners will see a dynamic QR and deep link with their exact plan amount,
                discount, GST, and unique <code className="text-indigo-300 font-mono">LPSUB</code>{' '}
                reference.
              </p>
            </>
          ) : (
            <div className="py-10 px-4 text-xs text-slate-500 space-y-2">
              <Smartphone className="w-8 h-8 mx-auto text-slate-700" />
              <p>Enter a valid UPI ID to preview the live LibraryPro subscription QR code.</p>
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
