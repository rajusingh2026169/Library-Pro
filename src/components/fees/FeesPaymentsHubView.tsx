import React, { useState, useEffect } from 'react';
import { Receipt, CreditCard, Tag, Plus } from 'lucide-react';
import { FinesList } from '../fines/FinesList';
import { ReadingRoomReportsView } from '../readingRoom/ReadingRoomReportsView';
import { StudentFeesManagementView } from '../readingRoom/StudentFeesManagementView';
import { ReceiptPrintModal } from '../readingRoom/ReceiptPrintModal';
import { FeeCollectionModal } from '../readingRoom/FeeCollectionModal';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { FineRecord } from '../../types';
import { RRPayment, RRStudent } from '../../types/readingRoom';

export type FeesPaymentsSubTab = 'ledger' | 'payments' | 'offers';

interface FeesPaymentsHubViewProps {
  initialSubTab?: FeesPaymentsSubTab;
  onSubTabChange?: (subTab: FeesPaymentsSubTab) => void;
  onOpenCollectFine: (fine: FineRecord) => void;
  onOpenFineReceipt: (fine: FineRecord) => void;
}

export const FeesPaymentsHubView: React.FC<FeesPaymentsHubViewProps> = ({
  initialSubTab = 'ledger',
  onSubTabChange,
  onOpenCollectFine,
  onOpenFineReceipt,
}) => {
  const { metrics, settings, hasPermission, language } = useApp();
  const { payments } = useReadingRoom();
  const isHindi = language === 'hi';
  const canManagePricing = hasPermission('OWNER');

  const resolveAllowedTab = (tab: FeesPaymentsSubTab): FeesPaymentsSubTab => {
    if (tab === 'offers' && !canManagePricing) return 'ledger';
    return tab;
  };

  const [activeSubTab, setActiveSubTab] = useState<FeesPaymentsSubTab>(() =>
    resolveAllowedTab(initialSubTab)
  );

  // Reading Room payment/receipt modal state (reuses existing components & Firestore context)
  const [viewingReceipt, setViewingReceipt] = useState<RRPayment | null>(null);
  const [feeModalStudent, setFeeModalStudent] = useState<RRStudent | null>(null);
  const [isFeeModalOpen, setIsFeeModalOpen] = useState(false);

  useEffect(() => {
    setActiveSubTab(resolveAllowedTab(initialSubTab));
  }, [initialSubTab, canManagePricing]);

  const handleSelectTab = (tab: FeesPaymentsSubTab) => {
    const next = resolveAllowedTab(tab);
    setActiveSubTab(next);
    onSubTabChange?.(next);
  };

  const tabs: Array<{
    id: FeesPaymentsSubTab;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    badge: string | null;
    badgeClass: string;
  }> = [
    {
      id: 'ledger',
      label: isHindi ? 'फीस व जुर्माना लेजर' : 'Fees & Fine Ledger',
      subtitle: isHindi ? 'बकाया, शुल्क व लेट जुर्माना' : 'Dues, collected fees & fines',
      icon: Receipt,
      badge:
        metrics.pendingFines > 0
          ? `${settings.currencySymbol}${metrics.pendingFines.toFixed(0)}`
          : null,
      badgeClass: 'bg-rose-100 text-rose-700',
    },
    {
      id: 'payments',
      label: isHindi ? 'भुगतान व रसीद' : 'Payments & Receipts',
      subtitle: isHindi ? 'पेमेंट एंट्री, इतिहास व रसीद' : 'Payment entries, history & receipts',
      icon: CreditCard,
      badge: payments.length > 0 ? payments.length.toString() : null,
      badgeClass: 'bg-emerald-100 text-emerald-700',
    },
  ];

  if (canManagePricing) {
    tabs.push({
      id: 'offers',
      label: isHindi ? 'छात्र फीस, प्लान व ऑफर' : 'Student Fees, Plans & Offers',
      subtitle: isHindi ? 'सदस्यता प्लान, डिस्काउंट व GST' : 'Plans, pricing, discounts & GST',
      icon: Tag,
      badge: null,
      badgeClass: 'bg-indigo-100 text-indigo-700',
    });
  }

  return (
    <div className="space-y-5 animate-fade-in min-w-0">
      {/* Unified Fees & Payments Navigation Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              {isHindi ? 'फीस व भुगतान (Fees & Payments)' : 'Fees & Payments'}
            </h1>
            <p className="text-xs text-slate-500">
              {isHindi
                ? 'फीस व जुर्माना लेजर, भुगतान रसीद और छात्र प्लान, ऑफर व GST प्रबंधन एक ही स्थान पर।'
                : 'Manage fee & fine ledger, payment receipts, membership plans, offers, and GST settings in one place.'}
            </p>
          </div>

          {activeSubTab === 'payments' && (
            <button
              type="button"
              onClick={() => {
                setFeeModalStudent(null);
                setIsFeeModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition shadow-xs cursor-pointer shrink-0 w-full sm:w-auto"
            >
              <Plus className="w-4 h-4" />
              <span>{isHindi ? 'नई फीस जमा करें' : 'Collect Fee'}</span>
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Fees and Payments Sections"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectTab(tab.id)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer min-w-0 ${
                  isActive
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20'
                    : 'bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    isActive ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200/80'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="block text-xs font-bold truncate leading-tight">{tab.label}</span>
                  <span
                    className={`block text-[10px] truncate leading-tight mt-0.5 ${
                      isActive ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    {tab.subtitle}
                  </span>
                </div>
                {tab.badge && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      isActive ? 'bg-indigo-700 text-white' : tab.badgeClass
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-module Panels (reuse existing working modules untouched) */}
      {activeSubTab === 'ledger' && (
        <FinesList
          onOpenCollectPayment={onOpenCollectFine}
          onOpenReceipt={onOpenFineReceipt}
        />
      )}

      {activeSubTab === 'payments' && (
        <ReadingRoomReportsView
          onOpenReceipt={(receipt) => setViewingReceipt(receipt)}
          onOpenCollectFee={(student) => {
            setFeeModalStudent(student);
            setIsFeeModalOpen(true);
          }}
        />
      )}

      {activeSubTab === 'offers' && canManagePricing && <StudentFeesManagementView />}

      {/* Existing Receipt & Fee Collection Modals wired to ReadingRoomContext */}
      <ReceiptPrintModal
        isOpen={Boolean(viewingReceipt)}
        onClose={() => setViewingReceipt(null)}
        receipt={viewingReceipt}
      />

      <FeeCollectionModal
        isOpen={isFeeModalOpen}
        onClose={() => {
          setIsFeeModalOpen(false);
          setFeeModalStudent(null);
        }}
        preselectedStudent={feeModalStudent}
        onSuccess={(receipt) => setViewingReceipt(receipt)}
      />
    </div>
  );
};
