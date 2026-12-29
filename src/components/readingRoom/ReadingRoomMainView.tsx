import React, { useState } from 'react';
import {
  Armchair,
  Users,
  Clock,
  Receipt,
  Sparkles,
  UserPlus,
  CreditCard,
  BarChart3,
  Sliders,
  ShieldCheck,
  CheckCircle,
  ArrowLeftRight,
} from 'lucide-react';
import { SeatLayoutView } from './SeatLayoutView';
import { SeatSwapRequestsView } from './SeatSwapRequestsView';
import { StudentDirectoryView } from './StudentDirectoryView';
import { AttendanceTrackerView } from './AttendanceTrackerView';
import { ReadingRoomReportsView } from './ReadingRoomReportsView';
import { AdmissionModal } from './AdmissionModal';
import { StudentIdCardModal } from './StudentIdCardModal';
import { ReceiptPrintModal } from './ReceiptPrintModal';
import { FeeCollectionModal } from './FeeCollectionModal';
import { PlanManagementModal } from './PlanManagementModal';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import { useApp } from '../../context/AppContext';
import { useTenant } from '../../context/TenantContext';
import { firestore, collection, query, where, onSnapshot } from '../../services/firebase';
import { RRStudent, RRPayment, SeatSwapRequest } from '../../types/readingRoom';

export type ReadingRoomTab = 'seats' | 'students' | 'attendance' | 'reports';
export type ReadingRoomSection = 'management' | 'seats';
type ManagementSubTab = 'attendance' | 'students' | 'reports';
type SeatSubTab = 'layout' | 'swaps';

interface ReadingRoomMainViewProps {
  initialTab?: ReadingRoomTab;
  initialSection?: ReadingRoomSection;
  onSectionChange?: (section: ReadingRoomSection) => void;
}

export const ReadingRoomMainView: React.FC<ReadingRoomMainViewProps> = ({
  initialTab,
  initialSection,
  onSectionChange,
}) => {
  const { metrics } = useReadingRoom();
  const { language } = useApp();
  const { currentLibraryId } = useTenant();
  const isHindi = language === 'hi';

  const deriveSection = (): ReadingRoomSection => {
    if (initialSection) return initialSection;
    if (initialTab === 'seats') return 'seats';
    return 'management';
  };

  const deriveManagementTab = (): ManagementSubTab => {
    if (initialTab === 'students' || initialTab === 'reports' || initialTab === 'attendance') {
      return initialTab;
    }
    return 'attendance';
  };

  const [activeSection, setActiveSection] = useState<ReadingRoomSection>(deriveSection);
  const [activeSubTab, setActiveSubTab] = useState<ManagementSubTab>(deriveManagementTab);
  const [activeSeatSubTab, setActiveSeatSubTab] = useState<SeatSubTab>('layout');
  const [swapRequests, setSwapRequests] = useState<SeatSwapRequest[]>([]);
  const [loadingSwaps, setLoadingSwaps] = useState(true);

  // Live subscription to tenant-isolated seat swap requests
  React.useEffect(() => {
    if (!currentLibraryId) {
      setSwapRequests([]);
      setLoadingSwaps(false);
      return;
    }
    setLoadingSwaps(true);
    const unsub = onSnapshot(
      query(
        collection(firestore, 'seat_swap_requests'),
        where('libraryId', '==', currentLibraryId)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as SeatSwapRequest), id: d.id }));
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setSwapRequests(list);
        setLoadingSwaps(false);
      },
      () => {
        setSwapRequests([]);
        setLoadingSwaps(false);
      }
    );
    return () => unsub();
  }, [currentLibraryId]);

  const pendingSwapCount = React.useMemo(
    () => swapRequests.filter((r) => r.status === 'pending').length,
    [swapRequests]
  );

  React.useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    } else if (initialTab === 'seats') {
      setActiveSection('seats');
    } else if (initialTab) {
      setActiveSection('management');
    }

    if (initialTab === 'students' || initialTab === 'reports' || initialTab === 'attendance') {
      setActiveSubTab(initialTab);
    }
  }, [initialTab, initialSection]);

  const handleSelectSection = (section: ReadingRoomSection) => {
    setActiveSection(section);
    onSectionChange?.(section);
  };

  // Modals state
  const [isAdmissionOpen, setIsAdmissionOpen] = useState(false);
  const [preselectedSeatForAdmission, setPreselectedSeatForAdmission] = useState<string | undefined>();

  const [viewingIdCardStudent, setViewingIdCardStudent] = useState<RRStudent | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<RRPayment | null>(null);
  const [feeModalStudent, setFeeModalStudent] = useState<RRStudent | null>(null);
  const [isFeeModalOpen, setIsFeeModalOpen] = useState(false);
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);

  // Quick Action Handlers
  const handleOpenAdmission = (seatId?: string) => {
    setPreselectedSeatForAdmission(seatId);
    setIsAdmissionOpen(true);
  };

  const handleOpenFeeModal = (student?: RRStudent) => {
    setFeeModalStudent(student || null);
    setIsFeeModalOpen(true);
  };

  const handleAdmissionSuccess = (student: RRStudent, receipt?: RRPayment) => {
    if (receipt) {
      setViewingReceipt(receipt);
    } else {
      setViewingIdCardStudent(student);
    }
  };

  const handleFeeSuccess = (receipt: RRPayment) => {
    setViewingReceipt(receipt);
  };

  const sectionItems: Array<{
    id: ReadingRoomSection;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    badge: string;
    badgeClass: string;
  }> = [
    {
      id: 'management',
      label: isHindi ? 'हाजिरी व स्टडी डेस्क (Attendance Management)' : 'Attendance Management',
      subtitle: isHindi
        ? 'चेक-इन, चेक-आउट, हाजिरी लॉग, छात्र व रिपोर्ट्स'
        : 'Check-In, Check-Out, Attendance Logs, Students & Reports',
      icon: Sparkles,
      badge: `${metrics.currentlyPresent} ${isHindi ? 'अंदर' : 'Inside'}`,
      badgeClass: 'bg-amber-100 text-amber-800',
    },
    {
      id: 'seats',
      label: isHindi ? 'सीट प्रबंधन (Seat Management)' : 'Seat Management',
      subtitle: isHindi
        ? 'सीट फ्लोर प्लान, खाली/भरी सीटें, आवंटन व स्थिति'
        : 'Seat Floor Plan, available/occupied seats, allocation & status',
      icon: Armchair,
      badge:
        pendingSwapCount > 0
          ? `${metrics.occupiedSeats}/${metrics.totalSeats} • ${pendingSwapCount} Swap`
          : `${metrics.occupiedSeats}/${metrics.totalSeats}`,
      badgeClass: pendingSwapCount > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in min-w-0">
      {/* Top Banner Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-4 sm:p-6 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/30 text-indigo-200 text-xs font-semibold mb-2 backdrop-blur-xs border border-indigo-400/20">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {isHindi ? 'स्टडी रूम व रीडिंग हॉल डेस्क' : 'Study Hall & Reading Room Management'}
          </div>
          <h1 className="text-xl sm:text-3xl font-black tracking-tight">
            {isHindi ? 'रीडिंग रूम प्रबंधन प्रणाली' : 'Reading Room & Study Desk System'}
          </h1>
          <p className="text-xs sm:text-sm text-indigo-200 mt-1 max-w-2xl">
            {isHindi
              ? 'छात्र रजिस्ट्रेशन, सीट आवंटन (Available / Occupied), मासिक/दैनिक फीस रसीद, आईडी कार्ड और चेक-इन हाजिरी।'
              : 'Seat allocation, patron admissions, student ID cards, automated fee receipt generation, attendance check-in/out, and plan rates.'}
          </p>
        </div>

        {/* Quick Action Buttons */}
        <div className="relative z-10 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          <button
            onClick={() => handleOpenAdmission()}
            className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs rounded-xl transition shadow-md shadow-emerald-500/20 cursor-pointer active:scale-98 min-h-[42px]"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span className="truncate">{isHindi ? 'नया एडमिशन' : 'New Admission'}</span>
          </button>
          <button
            onClick={() => handleOpenFeeModal()}
            className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition border border-indigo-400/30 shadow-md cursor-pointer active:scale-98 min-h-[42px]"
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <span className="truncate">{isHindi ? 'फीस जमा करें' : 'Collect Fee'}</span>
          </button>
          <button
            onClick={() => setIsPlanModalOpen(true)}
            className="col-span-2 sm:col-span-1 flex items-center justify-center gap-2 px-3 py-2.5 bg-slate-800/80 hover:bg-slate-800 text-slate-200 font-bold text-xs rounded-xl transition border border-slate-700 cursor-pointer min-h-[40px]"
            title="Configure Plans"
          >
            <Sliders className="w-4 h-4 shrink-0" />
            <span>{isHindi ? 'प्लान सेटिंग्स' : 'Plans'}</span>
          </button>
        </div>

        {/* Ambient background blur */}
        <div className="absolute right-0 top-0 -mt-8 -mr-8 w-60 h-60 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
      </div>

      {/* Primary Two Submenus: Reading Room Management & Seat Management */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-2.5 sm:p-3">
        <div
          role="tablist"
          aria-label="Reading Room Sections"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
        >
          {sectionItems.map((section) => {
            const Icon = section.icon;
            const isActive = activeSection === section.id;

            return (
              <button
                key={section.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectSection(section.id)}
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
                  <span className="block text-xs font-bold truncate leading-tight">{section.label}</span>
                  <span
                    className={`block text-[10px] truncate leading-tight mt-0.5 ${
                      isActive ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    {section.subtitle}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                    isActive ? 'bg-indigo-700 text-white' : section.badgeClass
                  }`}
                >
                  {section.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section Panels */}
      {activeSection === 'management' ? (
        <div className="space-y-4 min-w-0">
          {/* Study Hall Desk Sub-Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
            {[
              {
                id: 'attendance' as ManagementSubTab,
                label: isHindi ? 'हाजिरी व चेक-इन (Attendance)' : 'Attendance & Check-In',
                icon: Clock,
                badge: `${metrics.currentlyPresent} Inside`,
                badgeColor: 'bg-amber-100 text-amber-800',
              },
              {
                id: 'students' as ManagementSubTab,
                label: isHindi ? 'छात्र विवरण (Students)' : 'Students Directory',
                icon: Users,
                badge: metrics.activeStudents.toString(),
                badgeColor: 'bg-indigo-100 text-indigo-800',
              },
              {
                id: 'reports' as ManagementSubTab,
                label: isHindi ? 'फीस व रिपोर्ट्स (Reports)' : 'Reports & Fee Logs',
                icon: BarChart3,
                badge: null,
                badgeColor: '',
              },
            ].map((tab) => {
              const isActive = activeSubTab === tab.id;
              const Icon = tab.icon;

              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                      : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isActive ? 'bg-indigo-700 text-white' : tab.badgeColor
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Study Hall Desk Views */}
          <div>
            {activeSubTab === 'attendance' && <AttendanceTrackerView />}

            {activeSubTab === 'students' && (
              <StudentDirectoryView
                onOpenAdmission={() => handleOpenAdmission()}
                onOpenIdCard={(student) => setViewingIdCardStudent(student)}
                onOpenCollectFee={(student) => handleOpenFeeModal(student)}
              />
            )}

            {activeSubTab === 'reports' && (
              <ReadingRoomReportsView
                onOpenReceipt={(receipt) => setViewingReceipt(receipt)}
                onOpenCollectFee={(student) => handleOpenFeeModal(student)}
              />
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4 min-w-0">
          {/* Seat Management Sub-Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveSeatSubTab('layout')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeSeatSubTab === 'layout'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                  : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60'
              }`}
            >
              <Armchair className="w-4 h-4 shrink-0" />
              <span>{isHindi ? 'सीट फ्लोर प्लान (Floor Plan)' : 'Seat Floor Plan'}</span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  activeSeatSubTab === 'layout'
                    ? 'bg-indigo-700 text-white'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {metrics.occupiedSeats}/{metrics.totalSeats}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSeatSubTab('swaps')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeSeatSubTab === 'swaps'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                  : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60'
              }`}
            >
              <ArrowLeftRight className="w-4 h-4 shrink-0" />
              <span>{isHindi ? 'सीट स्वैप अनुरोध (Swap Requests)' : 'Seat Swap Requests'}</span>
              {pendingSwapCount > 0 && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    activeSeatSubTab === 'swaps'
                      ? 'bg-amber-400 text-slate-900'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {pendingSwapCount} Pending
                </span>
              )}
            </button>
          </div>

          {activeSeatSubTab === 'layout' ? (
            <SeatLayoutView
              onOpenAdmissionWithSeat={(seatId) => handleOpenAdmission(seatId)}
              onOpenStudentIdCard={(student) => setViewingIdCardStudent(student)}
              onOpenCollectFee={(student) => handleOpenFeeModal(student)}
            />
          ) : (
            <SeatSwapRequestsView requests={swapRequests} isLoading={loadingSwaps} />
          )}
        </div>
      )}

      {/* Modals */}
      <AdmissionModal
        isOpen={isAdmissionOpen}
        onClose={() => {
          setIsAdmissionOpen(false);
          setPreselectedSeatForAdmission(undefined);
        }}
        preselectedSeatId={preselectedSeatForAdmission}
        onSuccess={handleAdmissionSuccess}
      />

      <StudentIdCardModal
        isOpen={Boolean(viewingIdCardStudent)}
        onClose={() => setViewingIdCardStudent(null)}
        student={viewingIdCardStudent}
      />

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
        onSuccess={handleFeeSuccess}
      />

      <PlanManagementModal
        isOpen={isPlanModalOpen}
        onClose={() => setIsPlanModalOpen(false)}
      />
    </div>
  );
};
