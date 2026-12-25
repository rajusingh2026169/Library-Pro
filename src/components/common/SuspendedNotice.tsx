import React from 'react';
import {
  PowerOff,
  AlertTriangle,
  LogOut,
  Mail,
  Building2,
  CreditCard,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { useAuth } from '../../context/AuthContext';

interface TenantAccessBannerProps {
  onOpenSubscription: () => void;
}

export const TenantAccessBanner: React.FC<TenantAccessBannerProps> = ({
  onOpenSubscription,
}) => {
  const { tenantAccess, platformConfig } = useTenant();
  const reminderDays = platformConfig.expiryReminderDaysBefore || 7;

  if (!tenantAccess.isRestricted) {
    // Free Trial active banner (stronger highlight when ending soon)
    if (tenantAccess.isTrial && !tenantAccess.isTrialExpired) {
      const daysLeft = tenantAccess.trialDaysRemaining ?? tenantAccess.daysRemaining ?? 0;
      const isUrgent = daysLeft <= Math.min(3, reminderDays);
      const isReminderWindow = daysLeft <= reminderDays;

      return (
        <div
          className={`border-b px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
            isUrgent
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : isReminderWindow
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-indigo-50 border-indigo-200 text-indigo-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {isUrgent ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <Sparkles className={`w-4 h-4 shrink-0 ${isReminderWindow ? 'text-amber-600' : 'text-indigo-600'}`} />
            )}
            <span>
              <strong>
                {daysLeft === 0
                  ? 'Free Trial Ends Today:'
                  : isUrgent
                  ? 'Free Trial Ending Soon:'
                  : 'Free Trial Active:'}
              </strong>{' '}
              {daysLeft === 0
                ? 'आपका फ्री ट्रायल आज समाप्त हो रहा है। सेवाएं जारी रखने के लिए प्लान चुनें।'
                : `${daysLeft} दिन शेष हैं (${daysLeft} day(s) left in your free trial).`}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSubscription}
            className={`px-3 py-1 rounded-lg text-white font-bold text-[11px] transition cursor-pointer ${
              isUrgent
                ? 'bg-rose-600 hover:bg-rose-700'
                : isReminderWindow
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            View Plans & Upgrade
          </button>
        </div>
      );
    }

    // Soft expiry reminder banner within N days before paid subscription expiry
    if (
      tenantAccess.daysRemaining !== null &&
      tenantAccess.daysRemaining >= 0 &&
      tenantAccess.daysRemaining <= reminderDays
    ) {
      return (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-900">
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Subscription Expiring Soon:</strong> Your SaaS license renews in{' '}
              <strong>{tenantAccess.daysRemaining}</strong> day(s) (आपका प्लान जल्द समाप्त होने वाला है).
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSubscription}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] transition cursor-pointer"
          >
            View Subscription
          </button>
        </div>
      );
    }
    return null;
  }

  return (
    <div
      role="alert"
      className="bg-rose-600 text-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm"
    >
      <div className="flex items-start sm:items-center gap-2.5 text-xs">
        <AlertTriangle className="w-4 h-4 text-amber-200 shrink-0 mt-0.5 sm:mt-0" />
        <div>
          <span className="font-black uppercase tracking-wide mr-2">
            {tenantAccess.isTrialExpired
              ? 'Free Trial Expired / फ्री ट्रायल समाप्त:'
              : `${tenantAccess.restrictionTitle}:`}
          </span>
          <span className="text-rose-100">
            {tenantAccess.isTrialExpired
              ? 'आपका फ्री ट्रायल समाप्त हो चुका है। सभी सुविधाएं दोबारा चालू करने के लिए सब्सक्रिप्शन प्लान चुनें।'
              : tenantAccess.restrictionMessage}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenSubscription}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-rose-700 hover:bg-rose-50 font-bold text-xs transition shrink-0 cursor-pointer"
      >
        <CreditCard className="w-3.5 h-3.5" />
        <span>{tenantAccess.isTrialExpired ? 'Choose Plan & Renew' : 'Account & Subscription Details'}</span>
      </button>
    </div>
  );
};

export const SuspendedNotice: React.FC = () => {
  const { currentLibrary } = useTenant();
  const { logout } = useAuth();

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6 text-center font-sans">
      <div className="max-w-md w-full bg-slate-900 border border-rose-900/60 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="w-16 h-16 rounded-3xl bg-rose-950/60 border border-rose-800 text-rose-400 flex items-center justify-center mx-auto shadow-xl shadow-rose-950/40">
          <PowerOff className="w-8 h-8" />
        </div>

        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
            Account Inactive / Suspended
          </span>
          <h2 className="text-xl font-extrabold text-white mt-2">
            Library Access Suspended
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            पुस्तकालय खाता निलंबित कर दिया गया है
          </p>
        </div>

        {currentLibrary && (
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800/80 text-left text-xs space-y-1.5">
            <div className="flex items-center gap-2 text-white font-bold">
              <Building2 className="w-4 h-4 text-indigo-400" />
              <span>{currentLibrary.name}</span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono">
              Library Code: {currentLibrary.code}
            </p>
            {currentLibrary.suspendedReason && (
              <div className="mt-2 pt-2 border-t border-slate-800 text-[11px] text-rose-300 bg-rose-950/30 p-2 rounded-xl">
                <p className="font-semibold text-rose-400">Suspension Notice:</p>
                <p>{currentLibrary.suspendedReason}</p>
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-slate-800 flex flex-col gap-2.5">
          <a
            href="mailto:admin@librarypro.com?subject=LibraryPro%20Account%20Reactivation"
            className="w-full py-2.5 px-4 rounded-xl font-bold text-xs text-white bg-indigo-600 hover:bg-indigo-500 transition shadow-md shadow-indigo-600/30 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Contact Platform Administrator (admin@librarypro.com)</span>
          </a>

          <button
            onClick={async () => {
              try {
                await logout();
              } catch (e) {
                console.error(e);
              }
            }}
            className="w-full py-2 px-4 rounded-xl font-semibold text-xs text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-750 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
