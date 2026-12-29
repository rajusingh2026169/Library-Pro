import React, { useState, useRef, useEffect } from 'react';
import {
  Settings,
  Save,
  Download,
  Upload,
  RotateCcw,
  Building,
  Clock,
  Receipt,
  Database,
  CheckCircle2,
  AlertTriangle,
  Info,
  Smartphone,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { LibrarySettings } from '../../types';
import { buildUpiPaymentUri, isValidUpiId, normalizeUpiId } from '../../lib/upi';
import { QRCodeView } from '../common/QRCodeView';

export const SettingsView: React.FC = () => {
  const { settings, updateSettings, exportBackupData, importBackupData, hasPermission, addToast } = useApp();

  const [form, setForm] = useState<LibrarySettings>({ ...settings });
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm({ ...settings });
  }, [settings]);

  const handleChange = (field: keyof LibrarySettings, value: any) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUpi = normalizeUpiId(form.upiId);
    const upiEnabled = form.upiEnabled !== false;
    if (cleanedUpi && !isValidUpiId(cleanedUpi)) {
      addToast({
        type: 'error',
        title: 'Invalid UPI ID',
        message: 'Enter a valid UPI ID such as yourlibrary@okaxis or 9876543210@ybl.',
      });
      return;
    }
    const changedUpi =
      cleanedUpi !== normalizeUpiId(settings.upiId) ||
      (form.upiPayeeName || '').trim() !== (settings.upiPayeeName || '').trim();
    updateSettings({
      ...form,
      upiId: cleanedUpi,
      upiPayeeName: (form.upiPayeeName || form.libraryName || '').trim(),
      upiEnabled,
      upiVerified: cleanedUpi ? (changedUpi ? false : Boolean(form.upiVerified)) : false,
    });
  };

  const handleSaveAndVerifyUpi = () => {
    const cleanedUpi = normalizeUpiId(form.upiId);
    const payeeName = (form.upiPayeeName || form.libraryName || '').trim();
    const upiEnabled = form.upiEnabled !== false;

    if (!cleanedUpi) {
      if (upiEnabled) {
        addToast({
          type: 'error',
          title: 'UPI ID Required',
          message: 'Enter your library UPI ID before enabling & verifying student UPI payments.',
        });
        return;
      }
      updateSettings({
        ...form,
        upiId: '',
        upiPayeeName: payeeName,
        upiEnabled: false,
        upiVerified: false,
        upiVerifiedAt: '',
      });
      return;
    }

    if (!isValidUpiId(cleanedUpi)) {
      addToast({
        type: 'error',
        title: 'Invalid UPI ID Format',
        message: 'Use a valid format such as yourlibrary@okaxis, 9876543210@ybl, or name@upi.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    updateSettings({
      ...form,
      upiId: cleanedUpi,
      upiPayeeName: payeeName,
      upiEnabled,
      upiVerified: true,
      upiVerifiedAt: nowIso,
    });
    addToast({
      type: 'success',
      title: 'UPI Details Saved & Verified',
      message: `Student fee payments for this library are bound to ${cleanedUpi}.`,
    });
  };

  const cleanedFormUpi = normalizeUpiId(form.upiId);
  const previewUpiValid = isValidUpiId(cleanedFormUpi);
  const previewUpiUri = previewUpiValid
    ? buildUpiPaymentUri({
        upiId: cleanedFormUpi,
        payeeName: (form.upiPayeeName || form.libraryName || 'Library').trim(),
        amount: 1,
        note: `${form.libraryName || 'Library'} Fee UPI Check`,
        transactionRef: `VERIFY-${form.branchCode || 'LIB'}`,
        appChoice: 'any',
      })
    : '';

  const handleDownloadBackup = () => {
    const jsonStr = exportBackupData();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `librarypro_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        importBackupData(content);
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Library Configuration & Parameters
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Configure institutional profile, loan quotas, grace periods, overdue fee schedules, and disaster recovery.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Section 1: Institution & Branch Identity */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Building className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Institution & Branch Profile</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Institution Name
              </label>
              <input
                type="text"
                value={form.institutionName}
                onChange={(e) => handleChange('institutionName', e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Library Name
              </label>
              <input
                type="text"
                value={form.libraryName}
                onChange={(e) => handleChange('libraryName', e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Branch Identifier Code
              </label>
              <input
                type="text"
                value={form.branchCode}
                onChange={(e) => handleChange('branchCode', e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Official Contact Email
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => handleChange('email', e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Circulation Desk Phone
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => handleChange('phone', e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Campus Physical Address
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => handleChange('address', e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Circulation Policies & Fine Rules */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Clock className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Circulation & Overdue Policies</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Student Loan Period (Days)
              </label>
              <input
                type="number"
                min={1}
                value={form.defaultLoanPeriodDays}
                onChange={(e) => handleChange('defaultLoanPeriodDays', Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Faculty Loan Period (Days)
              </label>
              <input
                type="number"
                min={1}
                value={form.facultyLoanPeriodDays}
                onChange={(e) => handleChange('facultyLoanPeriodDays', Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Grace Period (Days)
              </label>
              <input
                type="number"
                min={0}
                value={form.gracePeriodDays}
                onChange={(e) => handleChange('gracePeriodDays', Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Daily Fine Rate ({form.currencySymbol})
              </label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={form.finePerDay}
                onChange={(e) => handleChange('finePerDay', Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Max Unpaid Fine Before Block ({form.currencySymbol})
              </label>
              <input
                type="number"
                min={1}
                value={form.maxFineBeforeBlock}
                onChange={(e) => handleChange('maxFineBeforeBlock', Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Max Renewals Permitted
              </label>
              <input
                type="number"
                min={0}
                max={10}
                value={form.maxRenewalsAllowed}
                onChange={(e) => handleChange('maxRenewalsAllowed', Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Billing & Receipt Customization */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Receipt className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Billing & Receipt Customization</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Currency Symbol
              </label>
              <input
                type="text"
                value={form.currencySymbol}
                onChange={(e) => handleChange('currencySymbol', e.target.value)}
                placeholder="₹"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Currency Code
              </label>
              <input
                type="text"
                value={form.currency}
                onChange={(e) => handleChange('currency', e.target.value)}
                placeholder="INR"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500 uppercase font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Receipt Footer Notice
              </label>
              <input
                type="text"
                value={form.receiptFooter}
                onChange={(e) => handleChange('receiptFooter', e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-indigo-500"
              />
            </div>

          </div>
        </div>

        {/* Section 4: Dedicated Library Owner UPI Payment Settings (Student Fee Collection) */}
        <div className="bg-white p-6 rounded-2xl border-2 border-emerald-200/80 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  UPI Payment Settings (Student Fee Collection)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Saved exclusively for this library (<span className="font-mono font-semibold text-slate-700">{form.libraryId || 'current'}</span>)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {previewUpiValid && form.upiVerified && form.upiEnabled !== false ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verified &amp; Active
                </span>
              ) : form.upiEnabled === false ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold">
                  Disabled for Students
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                  <AlertTriangle className="w-3.5 h-3.5" /> Needs Verification
                </span>
              )}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <p>
              <strong>Strict Separation:</strong> This UPI ID is used <strong>only</strong> for students of{' '}
              <strong>{form.libraryName || 'your library'}</strong> paying their membership fees. LibraryPro SaaS subscription payments go separately to the Super Admin&apos;s UPI ID.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            <div className="lg:col-span-2 space-y-4">
              <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-slate-900 block">
                    Enable Student UPI Payments
                  </span>
                  <span className="text-[11px] text-slate-500">
                    When disabled, the &ldquo;Pay Now&rdquo; button in the Student Portal is paused.
                  </span>
                </div>
                <input
                  type="checkbox"
                  disabled={!hasPermission('OWNER')}
                  checked={form.upiEnabled !== false}
                  onChange={(e) => handleChange('upiEnabled', e.target.checked)}
                  className="w-5 h-5 accent-emerald-600 cursor-pointer"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Library UPI ID *
                  </label>
                  <input
                    type="text"
                    disabled={!hasPermission('OWNER')}
                    value={form.upiId || ''}
                    onChange={(e) => {
                      setForm((prev) => ({
                        ...prev,
                        upiId: e.target.value,
                        upiVerified: false,
                      }));
                    }}
                    placeholder="e.g. mylibrary@okaxis"
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-emerald-500 font-mono"
                  />
                  {form.upiId && !previewUpiValid && (
                    <p className="text-[11px] text-rose-600 mt-1 font-medium">
                      Invalid UPI ID format (expected name@bank).
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Account Holder / Library Name *
                  </label>
                  <input
                    type="text"
                    disabled={!hasPermission('OWNER')}
                    value={form.upiPayeeName || ''}
                    onChange={(e) => handleChange('upiPayeeName', e.target.value)}
                    placeholder={form.libraryName || 'Your Library Name'}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:border-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Shown in Google Pay, PhonePe &amp; Paytm during fee payment.
                  </p>
                </div>
              </div>

              {form.upiVerifiedAt && form.upiVerified && (
                <p className="text-[11px] text-emerald-700 font-medium">
                  Last saved &amp; verified: {new Date(form.upiVerifiedAt).toLocaleString('en-IN')}
                </p>
              )}

              {hasPermission('OWNER') && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveAndVerifyUpi}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Save &amp; Verify UPI Details
                  </button>
                  <span className="text-[11px] text-slate-500">
                    Scan the preview QR with a UPI app to double-check payee name before enabling.
                  </span>
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center justify-center text-center">
              {previewUpiValid ? (
                <QRCodeView
                  value={previewUpiUri}
                  size={132}
                  label={cleanedFormUpi}
                  subLabel={(form.upiPayeeName || form.libraryName || 'Library').trim()}
                />
              ) : (
                <div className="py-6 px-3 text-xs text-slate-500 space-y-1">
                  <Smartphone className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="font-semibold text-slate-700">UPI QR Preview</p>
                  <p className="text-[11px]">Enter a valid UPI ID to preview your library payment QR code.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Save button */}
        {hasPermission('OWNER') && (
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl transition shadow-xs cursor-pointer active:scale-98"
            >
              <Save className="w-4 h-4" />
              Save Configuration
            </button>
          </div>
        )}
      </form>


      {/* Section 5: Data Backup, Import & Disaster Recovery */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <Database className="w-5 h-5 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">Database Backup, Export & Recovery</h3>
        </div>

        <p className="text-xs text-slate-600">
          Export a complete, self-contained JSON snapshot of all library collections (catalog, members, active & returned loans, hold reservations, fine ledgers, and audit logs).
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Full JSON Backup
          </button>

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".json"
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Restore from JSON File
          </button>
        </div>
      </div>
    </div>
  );
};
