import React from 'react';
import {
  LayoutDashboard,
  Users,
  Sparkles,
  Receipt,
  Menu,
  Armchair,
  Clock,
  CreditCard,
  Tag,
  BookOpen,
  PlusCircle,
  CornerDownLeft,
  BookmarkCheck,
  BarChart3,
  Crown,
  Settings,
  GraduationCap,
  MessageSquare,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NavigationTab } from './Sidebar';
import { ReadingRoomSection, ReadingRoomTab } from '../readingRoom/ReadingRoomMainView';
import { FeesPaymentsSubTab } from '../fees/FeesPaymentsHubView';

interface MobileBottomNavProps {
  activeTab: NavigationTab;
  readingRoomSection: ReadingRoomSection;
  readingRoomTab?: ReadingRoomTab;
  feesSubTab: FeesPaymentsSubTab;
  isMenuOpen: boolean;
  onNavigate: (tab: NavigationTab) => void;
  onReadingRoomSectionChange: (section: ReadingRoomSection) => void;
  onReadingRoomTabChange?: (tab: ReadingRoomTab) => void;
  onFeesSubTabChange: (subTab: FeesPaymentsSubTab) => void;
  onOpenMenu: () => void;
  onOpenQuickIssue: () => void;
  onOpenQuickReturn: () => void;
}

interface ContextAction {
  key: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  active?: boolean;
  onClick: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  readingRoomSection,
  readingRoomTab = 'attendance',
  feesSubTab,
  isMenuOpen,
  onNavigate,
  onReadingRoomSectionChange,
  onReadingRoomTabChange,
  onFeesSubTabChange,
  onOpenMenu,
  onOpenQuickIssue,
  onOpenQuickReturn,
}) => {
  const { language, hasPermission, metrics } = useApp();
  const isHindi = language === 'hi';
  const isOwner = hasPermission('OWNER');

  // Contextual related-feature buttons tailored to the active screen/page
  const contextActions: ContextAction[] = React.useMemo(() => {
    if (activeTab === 'reading_room' || activeTab === 'seats') {
      return [
        {
          key: 'rr_att',
          label: isHindi ? 'हाजिरी' : 'Attendance',
          icon: Clock,
          active:
            activeTab === 'reading_room' &&
            readingRoomSection === 'management' &&
            readingRoomTab === 'attendance',
          onClick: () => {
            onReadingRoomSectionChange('management');
            onReadingRoomTabChange?.('attendance');
            onNavigate('reading_room');
          },
        },
        {
          key: 'rr_seats',
          label: isHindi ? 'सीटें' : 'Seats',
          icon: Armchair,
          active:
            activeTab === 'seats' ||
            (activeTab === 'reading_room' && readingRoomSection === 'seats'),
          onClick: () => {
            onReadingRoomSectionChange('seats');
            onNavigate('seats');
          },
        },
      ];
    }

    if (
      activeTab === 'fees_payments' ||
      activeTab === 'fines' ||
      activeTab === 'payments' ||
      activeTab === 'student_fees'
    ) {
      const items: ContextAction[] = [
        {
          key: 'fee_ledger',
          label: isHindi ? 'लेजर' : 'Fee Ledger',
          icon: Receipt,
          active: feesSubTab === 'ledger',
          onClick: () => {
            onFeesSubTabChange('ledger');
            onNavigate('fines');
          },
        },
        {
          key: 'fee_receipts',
          label: isHindi ? 'रसीदें' : 'Receipts',
          icon: CreditCard,
          active: feesSubTab === 'payments',
          onClick: () => {
            onFeesSubTabChange('payments');
            onNavigate('payments');
          },
        },
      ];
      if (isOwner) {
        items.push({
          key: 'fee_offers',
          label: isHindi ? 'प्लान व ऑफर' : 'Plans & Offers',
          icon: Tag,
          active: feesSubTab === 'offers',
          onClick: () => {
            onFeesSubTabChange('offers');
            onNavigate('student_fees');
          },
        });
      }
      return items;
    }

    if (activeTab === 'books' || activeTab === 'circulation' || activeTab === 'reservations') {
      return [
        {
          key: 'bk_list',
          label: isHindi ? 'किताबें' : 'Books',
          icon: BookOpen,
          active: activeTab === 'books',
          onClick: () => onNavigate('books'),
        },
        {
          key: 'bk_issue',
          label: isHindi ? 'जारी करें' : 'Issue',
          icon: PlusCircle,
          onClick: onOpenQuickIssue,
        },
        {
          key: 'bk_return',
          label: isHindi ? 'जमा लें' : 'Return',
          icon: CornerDownLeft,
          onClick: onOpenQuickReturn,
        },
        {
          key: 'bk_holds',
          label: isHindi ? 'बुकिंग' : 'Holds',
          icon: BookmarkCheck,
          active: activeTab === 'reservations',
          onClick: () => onNavigate('reservations'),
        },
      ];
    }

    if (
      activeTab === 'settings' ||
      activeTab === 'subscription' ||
      activeTab === 'users' ||
      activeTab === 'whatsapp' ||
      activeTab === 'student_portal'
    ) {
      const items: ContextAction[] = [
        {
          key: 'st_portal',
          label: isHindi ? 'पोर्टल' : 'Portal',
          icon: GraduationCap,
          active: activeTab === 'student_portal',
          onClick: () => onNavigate('student_portal'),
        },
        {
          key: 'st_alerts',
          label: isHindi ? 'सूचनाएँ' : 'Alerts',
          icon: MessageSquare,
          active: activeTab === 'whatsapp',
          onClick: () => onNavigate('whatsapp'),
        },
        {
          key: 'st_plan',
          label: isHindi ? 'प्लान' : 'Plan',
          icon: Crown,
          active: activeTab === 'subscription',
          onClick: () => onNavigate('subscription'),
        },
      ];
      if (isOwner) {
        items.push({
          key: 'st_cfg',
          label: isHindi ? 'सेटिंग्स' : 'Settings',
          icon: Settings,
          active: activeTab === 'settings',
          onClick: () => onNavigate('settings'),
        });
      }
      return items;
    }

    if (activeTab === 'dashboard') {
      return [
        {
          key: 'db_issue',
          label: isHindi ? 'किताब दें' : 'Issue Book',
          icon: PlusCircle,
          onClick: onOpenQuickIssue,
        },
        {
          key: 'db_return',
          label: isHindi ? 'वापस लें' : 'Return',
          icon: CornerDownLeft,
          onClick: onOpenQuickReturn,
        },
        {
          key: 'db_books',
          label: isHindi ? 'किताबें' : 'Books',
          icon: BookOpen,
          onClick: () => onNavigate('books'),
        },
        {
          key: 'db_reports',
          label: isHindi ? 'रिपोर्ट' : 'Reports',
          icon: BarChart3,
          onClick: () => onNavigate('reports'),
        },
      ];
    }

    return [];
  }, [
    activeTab,
    readingRoomSection,
    readingRoomTab,
    feesSubTab,
    isHindi,
    isOwner,
    onNavigate,
    onReadingRoomSectionChange,
    onReadingRoomTabChange,
    onFeesSubTabChange,
    onOpenQuickIssue,
    onOpenQuickReturn,
  ]);

  const isReadingActive = activeTab === 'reading_room' || activeTab === 'seats';
  const isFeesActive =
    activeTab === 'fees_payments' ||
    activeTab === 'fines' ||
    activeTab === 'payments' ||
    activeTab === 'student_fees';

  const primaryItems = [
    {
      id: 'dashboard',
      label: isHindi ? 'होम' : 'Home',
      icon: LayoutDashboard,
      active: activeTab === 'dashboard' && !isMenuOpen,
      onClick: () => onNavigate('dashboard'),
    },
    {
      id: 'members',
      label: isHindi ? 'छात्र' : 'Students',
      icon: Users,
      active: activeTab === 'members' && !isMenuOpen,
      onClick: () => onNavigate('members'),
    },
    {
      id: 'reading_room',
      label: isHindi ? 'रीडिंग रूम' : 'Reading',
      icon: Sparkles,
      active: isReadingActive && !isMenuOpen,
      onClick: () => onNavigate('reading_room'),
    },
    {
      id: 'fees_payments',
      label: isHindi ? 'फीस' : 'Fees',
      icon: Receipt,
      active: isFeesActive && !isMenuOpen,
      badge: metrics.pendingFines > 0,
      onClick: () => onNavigate('fees_payments'),
    },
    {
      id: 'menu',
      label: isHindi ? 'मेनू' : 'Menu',
      icon: Menu,
      active: isMenuOpen,
      onClick: onOpenMenu,
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden print:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] mobile-safe-bottom"
    >
      {/* Contextual related feature bar */}
      {contextActions.length > 0 && (
        <div className="px-2 pt-1.5 pb-1 border-b border-slate-100">
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${contextActions.length}, minmax(0, 1fr))` }}
          >
            {contextActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.key}
                  type="button"
                  onClick={act.onClick}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition cursor-pointer min-w-0 ${
                    act.active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200 active:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span className="truncate">{act.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main 5-column Bottom Tab Bar */}
      <div className="grid grid-cols-5 items-center px-1 pt-1 pb-0.5">
        {primaryItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl transition cursor-pointer min-h-[48px] ${
                item.active
                  ? 'text-indigo-600'
                  : 'text-slate-500 hover:text-slate-800 active:bg-slate-100'
              }`}
            >
              <span
                className={`relative flex items-center justify-center w-8 h-6 rounded-full transition ${
                  item.active ? 'bg-indigo-50' : ''
                }`}
              >
                <Icon className="w-4.5 h-4.5" />
                {item.badge && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 absolute -top-0.5 right-0.5 ring-2 ring-white" />
                )}
              </span>
              <span className="text-[10px] font-bold leading-none truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
