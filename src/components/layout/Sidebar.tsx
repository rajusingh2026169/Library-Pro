import React from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Users,
  Repeat,
  BookmarkCheck,
  Receipt,
  BarChart3,
  ShieldCheck,
  Settings,
  History,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  LogOut,
  Clock,
  Crown,
  X,
  MessageSquare,
  GraduationCap,
  FileSpreadsheet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useTenant } from '../../context/TenantContext';
import { LibraryProLogo } from '../common/LibraryProLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';

export type NavigationTab =
  | 'dashboard'
  | 'books'
  | 'members'
  | 'reading_room'
  | 'seats'
  | 'attendance'
  | 'fees_payments'
  | 'fines'
  | 'payments'
  | 'student_fees'
  | 'circulation'
  | 'reservations'
  | 'users'
  | 'reports'
  | 'activity'
  | 'whatsapp'
  | 'student_portal'
  | 'excel_transfer'
  | 'subscription'
  | 'settings';

interface SidebarProps {
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  isCollapsed: boolean;
  setIsCollapsed: (collapsed: boolean) => void;
  isMobileOpen: boolean;
  setIsMobileOpen: (open: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isCollapsed,
  setIsCollapsed,
  isMobileOpen,
  setIsMobileOpen,
}) => {
  const { metrics, hasPermission, settings, language } = useApp();
  const { tenantAccess } = useTenant();
  const { logout } = useAuth();

  const isHindi = language === 'hi';

  const navItems = [
    {
      id: 'dashboard' as NavigationTab,
      label: isHindi ? 'डैशबोर्ड (होम)' : 'Dashboard',
      subtitle: isHindi ? 'कुल रिपोर्ट व स्टेटस' : 'Library Overview',
      icon: LayoutDashboard,
      badge: null,
    },
    {
      id: 'books' as NavigationTab,
      label: isHindi ? 'किताबें (Books)' : 'Books',
      subtitle: isHindi ? 'नई किताब जोड़ें / देखें' : 'Catalog & Stock',
      icon: BookOpen,
      badge: metrics.totalBooks.toString(),
    },
    {
      id: 'members' as NavigationTab,
      label: isHindi ? 'छात्र व सदस्य (Students)' : 'Students',
      subtitle: isHindi ? 'छात्र प्रोफाइल व कार्ड' : 'Member Directory',
      icon: Users,
      badge: metrics.activeMembers.toString(),
    },
    {
      id: 'reading_room' as NavigationTab,
      label: isHindi ? 'रीडिंग रूम (Reading Room)' : 'Reading Room',
      subtitle: isHindi ? 'स्टडी हॉल व सीट प्रबंधन' : 'Study Hall & Seat Management',
      icon: Sparkles,
      badge: 'Live',
      badgeColor: 'bg-emerald-500 text-white',
    },
    {
      id: 'attendance' as NavigationTab,
      label: isHindi ? 'हाजिरी (Attendance)' : 'Attendance',
      subtitle: isHindi ? 'दैनिक चेक-इन/आउट' : 'Check-In & Logs',
      icon: Clock,
      badge: null,
    },
    {
      id: 'fees_payments' as NavigationTab,
      label: isHindi ? 'फीस व भुगतान (Fees & Payments)' : 'Fees & Payments',
      subtitle: isHindi ? 'लेजर, रसीद, प्लान व ऑफर' : 'Ledger, Receipts, Plans & Offers',
      icon: Receipt,
      badge: metrics.pendingFines > 0 ? `${settings.currencySymbol}${metrics.pendingFines.toFixed(0)}` : null,
      badgeColor: 'bg-rose-100 text-rose-700',
    },
    {
      id: 'circulation' as NavigationTab,
      label: isHindi ? 'किताब देना / लेना (Issue/Return)' : 'Issue / Return',
      subtitle: isHindi ? 'किताब जारी या जमा करें' : 'Circulation Desk',
      icon: Repeat,
      badge: metrics.overdueLoans > 0 ? (isHindi ? `${metrics.overdueLoans} लेट` : `${metrics.overdueLoans} overdue`) : `${metrics.issuedBooks}`,
      badgeColor: metrics.overdueLoans > 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600',
    },
    {
      id: 'reservations' as NavigationTab,
      label: isHindi ? 'किताब बुकिंग (Holds)' : 'Reservations',
      subtitle: isHindi ? 'वेटिंग लिस्ट व रिज़र्वेशन' : 'Waitlist Queue',
      icon: BookmarkCheck,
      badge: metrics.activeReservations > 0 ? metrics.activeReservations.toString() : null,
      badgeColor: 'bg-amber-100 text-amber-800',
    },
    {
      id: 'users' as NavigationTab,
      label: isHindi ? 'स्टाफ (Staff)' : 'Staff',
      subtitle: isHindi ? 'स्टाफ अकाउंट व रोल्स' : 'Staff & Roles',
      icon: ShieldCheck,
      badge: null,
      requiresPermission: 'OWNER' as const,
    },
    {
      id: 'reports' as NavigationTab,
      label: isHindi ? 'रिपोर्ट्स (Reports)' : 'Reports',
      subtitle: isHindi ? 'डाउनलोड व प्रिंट' : 'Analytics & CSV',
      icon: BarChart3,
      badge: null,
    },
    {
      id: 'activity' as NavigationTab,
      label: isHindi ? 'गतिविधि लॉग (History)' : 'Activity Logs',
      subtitle: isHindi ? 'किसने क्या काम किया' : 'Audit Trail',
      icon: History,
      badge: null,
    },
    {
      id: 'whatsapp' as NavigationTab,
      label: isHindi ? 'सूचनाएँ और रिमाइंडर' : 'Notifications & Alerts',
      subtitle: isHindi ? 'फीस, समाप्ति व घोषणा' : 'Dues, Expiry & Notices',
      icon: MessageSquare,
      badge: null,
    },
    {
      id: 'student_portal' as NavigationTab,
      label: isHindi ? 'छात्र पोर्टल (Student Portal)' : 'Student Portal',
      subtitle: isHindi ? 'लॉगिन व अनुरोध' : 'Logins & Requests',
      icon: GraduationCap,
      badge: null,
    },
    {
      id: 'excel_transfer' as NavigationTab,
      label: isHindi ? 'एक्सेल इम्पोर्ट / एक्सपोर्ट' : 'Excel Import / Export',
      subtitle: isHindi ? 'XLSX, CSV व PDF' : 'XLSX, CSV & PDF',
      icon: FileSpreadsheet,
      badge: null,
    },
    {
      id: 'subscription' as NavigationTab,
      label: isHindi ? 'सब्सक्रिप्शन (Plan)' : 'Subscription',
      subtitle: isHindi ? 'प्लान, स्थिति व बिल' : 'Plan & Invoices',
      icon: Crown,
      badge: tenantAccess.isRestricted ? tenantAccess.subscriptionStatus.toUpperCase() : null,
      badgeColor: tenantAccess.isRestricted ? 'bg-rose-500 text-white' : undefined,
    },
    {
      id: 'settings' as NavigationTab,
      label: isHindi ? 'लाइब्रेरी सेटिंग्स (Settings)' : 'Settings',
      subtitle: isHindi ? 'नियम, फीस व बैकअप' : 'Policies & Backup',
      icon: Settings,
      badge: null,
      requiresPermission: 'OWNER' as const,
    },
  ];

  return (
    <>
      {/* Mobile overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs lg:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 lg:z-40 flex flex-col bg-slate-900 text-slate-300 transition-all duration-300 ease-in-out border-r border-slate-800 ${
          isCollapsed ? 'w-20' : 'w-[min(18rem,86vw)] lg:w-68'
        } ${isMobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800/80 bg-slate-950/40 shrink-0">
          <div className="flex items-center gap-3 overflow-hidden min-w-0">
            <LibraryProLogo size={isCollapsed ? 'md' : 'lg'} />
            {!isCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="text-base font-extrabold text-white tracking-tight flex items-center gap-1.5">
                  LibraryPro
                  <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-sm bg-amber-500/15 text-amber-300 border border-amber-400/35">
                    Pro
                  </span>
                </span>
                <span className="text-[11px] text-slate-400 truncate max-w-[140px] font-medium">
                  {settings.branchCode || 'Main Campus'}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>

          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
          <div className={`px-2 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 ${isCollapsed ? 'text-center' : ''}`}>
            {isCollapsed ? '—' : 'Main Menu'}
          </div>

          {navItems.map((item) => {
            if (item.requiresPermission && !hasPermission(item.requiresPermission)) {
              return null;
            }

            const isActive =
              activeTab === item.id ||
              (item.id === 'reading_room' && activeTab === 'seats') ||
              (item.id === 'fees_payments' &&
                (activeTab === 'fines' ||
                  activeTab === 'payments' ||
                  activeTab === 'student_fees'));
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setIsMobileOpen(false);
                }}
                title={isCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-3 lg:py-2.5 rounded-xl text-sm font-medium transition-all duration-150 cursor-pointer group relative ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 transition-transform ${
                    isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                  }`}
                />

                {!isCollapsed && (
                  <div className="flex-1 text-left min-w-0">
                    <span className="block text-xs font-bold truncate leading-tight">{item.label}</span>
                    {item.subtitle && (
                      <span className="block text-[10px] opacity-70 truncate leading-tight mt-0.5">{item.subtitle}</span>
                    )}
                  </div>
                )}

                {!isCollapsed && item.badge && (
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                      item.badgeColor || (isActive ? 'bg-indigo-700/80 text-white' : 'bg-slate-800 text-slate-300')
                    }`}
                  >
                    {item.badge}
                  </span>
                )}

                {/* Tooltip on collapsed */}
                {isCollapsed && (
                  <div className="absolute left-full ml-3 px-2.5 py-1 bg-slate-950 text-white text-xs font-semibold rounded-md shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity z-50 border border-slate-800">
                    {item.label}
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Mobile/Tablet Install App Button (strictly hidden on desktop) */}
        <div className="px-3 pb-2 pt-2 border-t border-slate-800/80 lg:hidden">
          <PWAInstallButton
            variant="menu-item"
            label={isHindi ? 'ऐप इंस्टॉल करें (Install)' : 'Install App'}
            sublabel={isHindi ? 'होम स्क्रीन पर जोड़ें' : 'Add LibraryPro to home screen'}
            onAfterClick={() => setIsMobileOpen(false)}
          />
        </div>

        {/* Logout Button */}
        <div className="p-3 pt-1 border-t border-slate-800/80 lg:border-t">
          <button
            onClick={async () => {
              try {
                await logout();
              } catch (err) {
                console.error('Logout error:', err);
              }
            }}
            title={isCollapsed ? (isHindi ? 'लॉगआउट (Sign Out)' : 'Sign Out') : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-bold text-rose-400 hover:text-white hover:bg-rose-950/40 border border-transparent hover:border-rose-900/50 transition cursor-pointer ${
              isCollapsed ? 'justify-center' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0 text-rose-400" />
            {!isCollapsed && <span>{isHindi ? 'लॉगआउट (Sign Out)' : 'Sign Out'}</span>}
          </button>
        </div>

        {/* Footer info card */}
        {!isCollapsed ? (
          <div className="p-3 mobile-safe-bottom border-t border-slate-800/80 bg-slate-950/40">
            <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-800/80 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs text-slate-300 font-medium">System Online</span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono">v2.4 LTS</span>
            </div>
          </div>
        ) : (
          <div className="p-3 border-t border-slate-800/80 flex justify-center">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" title="System Online" />
          </div>
        )}
      </aside>
    </>
  );
};
