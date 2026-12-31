import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { ReadingRoomProvider, useReadingRoom } from './context/ReadingRoomContext';
import { Sidebar, NavigationTab } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { ToastContainer } from './components/common/Toast';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { LoginPage } from './components/auth/LoginPage';
import { TenantProvider, useTenant } from './context/TenantContext';
import { SuperAdminHQView } from './components/superAdmin/SuperAdminHQView';
import { TenantAccessBanner } from './components/common/SuspendedNotice';
import { OwnerSubscriptionView } from './components/subscription/OwnerSubscriptionView';
import { BookOpen, Loader2, Crown, AlertCircle, RefreshCw, LogOut } from 'lucide-react';

// Module Views
import { DashboardView } from './components/dashboard/DashboardView';
import {
  ReadingRoomMainView,
  ReadingRoomSection,
  ReadingRoomTab,
} from './components/readingRoom/ReadingRoomMainView';
import { FeesPaymentsHubView, FeesPaymentsSubTab } from './components/fees/FeesPaymentsHubView';
import { BooksList } from './components/books/BooksList';
import { BookFormModal } from './components/books/BookFormModal';
import { BookDetailsModal } from './components/books/BookDetailsModal';
import { MembersList } from './components/members/MembersList';
import { MemberFormModal, MemberFormPayload, SeatAssignmentSelection } from './components/members/MemberFormModal';
import { MemberDetailsModal } from './components/members/MemberDetailsModal';
import { ActiveLoansList } from './components/circulation/ActiveLoansList';
import { IssueBookModal } from './components/circulation/IssueBookModal';
import { ReturnBookModal } from './components/circulation/ReturnBookModal';
import { ReservationsList } from './components/reservations/ReservationsList';
import { NewReservationModal } from './components/reservations/NewReservationModal';
import { CollectPaymentModal } from './components/fines/CollectPaymentModal';
import { ReceiptModal } from './components/fines/ReceiptModal';
import { ReportsView } from './components/reports/ReportsView';
import { UsersList } from './components/users/UsersList';
import { SettingsView } from './components/settings/SettingsView';
import { ActivityLogsList } from './components/activity/ActivityLogsList';
import { WhatsAppNotificationsView } from './components/whatsapp/WhatsAppNotificationsView';
import { StudentPortalAdminView } from './components/studentPortal/StudentPortalAdminView';
import { StudentPortalApp } from './components/studentPortal/StudentPortalApp';
import { ExcelImportExportView } from './components/dataTransfer/ExcelImportExportView';

// Types
import { Book, Member, FineRecord } from './types';

function MainApp() {
  const { books, members, fines, addBook, updateBook, addMember, updateMember } = useApp();
  const { syncMemberSeatAssignment, vacateSeat } = useReadingRoom();

  const [activeTab, setActiveTab] = useState<NavigationTab>('dashboard');
  const [readingRoomSection, setReadingRoomSection] = useState<ReadingRoomSection>('management');
  const [readingRoomTab, setReadingRoomTab] = useState<ReadingRoomTab>('attendance');
  const [feesSubTab, setFeesSubTab] = useState<FeesPaymentsSubTab>('ledger');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const handleNavigate = (tab: NavigationTab) => {
    if (tab === 'reading_room') {
      setReadingRoomSection('management');
      setActiveTab('reading_room');
      return;
    }
    if (tab === 'seats') {
      setReadingRoomSection('seats');
      setActiveTab('reading_room');
      return;
    }
    if (tab === 'fines') {
      setFeesSubTab('ledger');
      setActiveTab('fees_payments');
      return;
    }
    if (tab === 'payments') {
      setFeesSubTab('payments');
      setActiveTab('fees_payments');
      return;
    }
    if (tab === 'student_fees') {
      setFeesSubTab('offers');
      setActiveTab('fees_payments');
      return;
    }
    setActiveTab(tab);
  };

  const handleReadingRoomSectionChange = (section: ReadingRoomSection) => {
    setReadingRoomSection(section);
    if (activeTab === 'seats') {
      setActiveTab('reading_room');
    }
  };

  // Modals state
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [issuePreselectedBookId, setIssuePreselectedBookId] = useState<string | undefined>();
  const [issuePreselectedMemberId, setIssuePreselectedMemberId] = useState<string | undefined>();

  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [returnPreselectedLoanId, setReturnPreselectedLoanId] = useState<string | undefined>();

  const [isBookFormOpen, setIsBookFormOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [selectedBookDetails, setSelectedBookDetails] = useState<Book | null>(null);

  const [isMemberFormOpen, setIsMemberFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [selectedMemberDetails, setSelectedMemberDetails] = useState<Member | null>(null);

  const [isNewReservationOpen, setIsNewReservationOpen] = useState(false);
  const [reservationPreselectedBookId, setReservationPreselectedBookId] = useState<string | undefined>();

  const [collectingFine, setCollectingFine] = useState<FineRecord | null>(null);
  const [viewingReceiptFine, setViewingReceiptFine] = useState<FineRecord | null>(null);

  // Handlers
  const handleOpenQuickIssue = (bookId?: string, memberId?: string) => {
    setIssuePreselectedBookId(bookId);
    setIssuePreselectedMemberId(memberId);
    setIsIssueModalOpen(true);
  };

  const handleOpenQuickReturn = (loanId?: string) => {
    setReturnPreselectedLoanId(loanId);
    setIsReturnModalOpen(true);
  };

  const handleOpenReservation = (bookId?: string) => {
    setReservationPreselectedBookId(bookId);
    setIsNewReservationOpen(true);
  };

  const handleSelectBookFromSearch = (bookId: string) => {
    const book = books.find((b) => b.id === bookId);
    if (book) {
      setSelectedBookDetails(book);
    }
  };

  const handleSelectMemberFromSearch = (memberId: string) => {
    const member = members.find((m) => m.id === memberId);
    if (member) {
      setSelectedMemberDetails(member);
    }
  };

  const handleReceiptGenerated = (fine: FineRecord) => {
    setViewingReceiptFine(fine);
  };

  const handleMemberFormSubmit = async (
    data: MemberFormPayload,
    seatSelection: SeatAssignmentSelection
  ): Promise<{ success: boolean; error?: string }> => {
    if (editingMember) {
      const needsSeatSync =
        Boolean(seatSelection.seatId) ||
        Boolean(editingMember.allottedSeatId) ||
        Boolean(editingMember.rrStudentId);

      let seatResult: Awaited<ReturnType<typeof syncMemberSeatAssignment>> = { success: true };
      if (needsSeatSync) {
        seatResult = await syncMemberSeatAssignment({
          memberCode: data.memberCode,
          fullName: data.fullName,
          phone: data.phone,
          email: data.email,
          dateOfBirth: data.dateOfBirth,
          gender: data.gender,
          address: data.address,
          city: data.city,
          state: data.state,
          pinCode: data.pinCode,
          photoUrl: data.photoUrl,
          joinDate: data.joinDate,
          expiryDate: data.expiryDate,
          planId: data.planId,
          planName: data.planName,
          monthlyFee: data.monthlyFee,
          status: data.status,
          notes: data.notes,
          seatId: seatSelection.seatId,
          shift: seatSelection.shift,
          previousSeatId: editingMember.allottedSeatId,
          existingRrStudentId: editingMember.rrStudentId,
        });
        if (!seatResult.success) {
          return { success: false, error: seatResult.error || 'Failed to update seat assignment.' };
        }
      }

      const updateRes = updateMember(editingMember.id, {
        ...data,
        allottedSeatId: seatResult.allottedSeatId ?? null,
        allottedSeatNumber: seatResult.allottedSeatNumber ?? null,
        shift: seatResult.shift ?? null,
        rrStudentId: seatResult.rrStudentId ?? editingMember.rrStudentId,
      });
      return updateRes.success ? { success: true } : { success: false, error: 'Failed to update student.' };
    }

    // Creating a new student: verify uniqueness before allocating a seat
    if (members.some((m) => m.memberCode.trim().toLowerCase() === data.memberCode.trim().toLowerCase())) {
      return { success: false, error: `Student ID "${data.memberCode}" is already in use.` };
    }

    let allottedSeatId: string | null = null;
    let allottedSeatNumber: string | null = null;
    let assignedShift: SeatAssignmentSelection['shift'] | null = null;
    let rrStudentId: string | undefined;

    if (seatSelection.seatId) {
      const seatResult = await syncMemberSeatAssignment({
        memberCode: data.memberCode,
        fullName: data.fullName,
        phone: data.phone,
        email: data.email,
        dateOfBirth: data.dateOfBirth,
        gender: data.gender,
        address: data.address,
        city: data.city,
        state: data.state,
        pinCode: data.pinCode,
        photoUrl: data.photoUrl,
        joinDate: data.joinDate,
        expiryDate: data.expiryDate,
        planId: data.planId,
        planName: data.planName,
        monthlyFee: data.monthlyFee,
        status: data.status,
        notes: data.notes,
        seatId: seatSelection.seatId,
        shift: seatSelection.shift,
      });
      if (!seatResult.success) {
        return { success: false, error: seatResult.error || 'Failed to allocate selected seat.' };
      }
      allottedSeatId = seatResult.allottedSeatId ?? null;
      allottedSeatNumber = seatResult.allottedSeatNumber ?? null;
      assignedShift = seatResult.shift ?? seatSelection.shift;
      rrStudentId = seatResult.rrStudentId;
    }

    const addRes = addMember({
      ...data,
      allottedSeatId,
      allottedSeatNumber,
      shift: assignedShift,
      rrStudentId,
    });

    if (!addRes.success) {
      if (allottedSeatId) {
        await vacateSeat(allottedSeatId);
      }
      return { success: false, error: addRes.error || 'Failed to register student.' };
    }

    return { success: true };
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex font-sans antialiased">
      {/* Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={handleNavigate}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        isMobileOpen={isMobileSidebarOpen}
        setIsMobileOpen={setIsMobileSidebarOpen}
      />

      {/* Main content wrapper */}
      <div
        className={`flex-1 min-w-0 flex flex-col min-h-screen transition-all duration-300 ease-in-out ${
          isSidebarCollapsed ? 'lg:pl-20' : 'lg:pl-68'
        }`}
      >
        {/* Topbar */}
        <Topbar
          onOpenMobileSidebar={() => setIsMobileSidebarOpen((v) => !v)}
          isMobileSidebarOpen={isMobileSidebarOpen}
          onOpenQuickIssue={() => handleOpenQuickIssue()}
          onOpenQuickReturn={() => handleOpenQuickReturn()}
          onSelectBookResult={handleSelectBookFromSearch}
          onSelectMemberResult={handleSelectMemberFromSearch}
        />

        {/* Tenant Account & Subscription Restriction Banner */}
        <TenantAccessBanner onOpenSubscription={() => setActiveTab('subscription')} />

        {/* Dynamic Page Views */}
        <main className="flex-1 min-w-0 p-3 pb-28 sm:p-6 sm:pb-28 lg:p-8 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              onNavigate={handleNavigate}
              onOpenQuickIssue={() => handleOpenQuickIssue()}
              onOpenQuickReturn={() => handleOpenQuickReturn()}
              onOpenAddBook={() => {
                setEditingBook(null);
                setIsBookFormOpen(true);
              }}
              onOpenAddMember={() => {
                setEditingMember(null);
                setIsMemberFormOpen(true);
              }}
              onSelectLoanForReturn={(loanId) => handleOpenQuickReturn(loanId)}
            />
          )}

          {(activeTab === 'reading_room' || activeTab === 'seats') && (
            <ReadingRoomMainView
              initialSection={readingRoomSection}
              initialTab={readingRoomTab}
              onSectionChange={handleReadingRoomSectionChange}
            />
          )}
          {(activeTab === 'fees_payments' ||
            activeTab === 'fines' ||
            activeTab === 'payments' ||
            activeTab === 'student_fees') && (
            <FeesPaymentsHubView
              initialSubTab={feesSubTab}
              onSubTabChange={setFeesSubTab}
              onOpenCollectFine={(fine) => setCollectingFine(fine)}
              onOpenFineReceipt={(fine) => setViewingReceiptFine(fine)}
            />
          )}

          {activeTab === 'books' && (
            <BooksList
              onOpenAddBook={() => {
                setEditingBook(null);
                setIsBookFormOpen(true);
              }}
              onOpenEditBook={(book) => {
                setEditingBook(book);
                setIsBookFormOpen(true);
              }}
              onSelectBookDetails={(book) => setSelectedBookDetails(book)}
              onIssueBook={(bookId) => handleOpenQuickIssue(bookId)}
              onReserveBook={(bookId) => handleOpenReservation(bookId)}
            />
          )}

          {activeTab === 'members' && (
            <MembersList
              onOpenAddMember={() => {
                setEditingMember(null);
                setIsMemberFormOpen(true);
              }}
              onOpenEditMember={(member) => {
                setEditingMember(member);
                setIsMemberFormOpen(true);
              }}
              onSelectMemberDetails={(member) => setSelectedMemberDetails(member)}
              onIssueBookToMember={(memberId) => handleOpenQuickIssue(undefined, memberId)}
            />
          )}

          {activeTab === 'circulation' && (
            <ActiveLoansList
              onOpenIssueModal={() => handleOpenQuickIssue()}
              onOpenReturnModal={(loanId) => handleOpenQuickReturn(loanId)}
            />
          )}

          {activeTab === 'reservations' && (
            <ReservationsList
              onOpenNewReservation={() => handleOpenReservation()}
              onFulfillToIssue={(bookId, memberId) => handleOpenQuickIssue(bookId, memberId)}
            />
          )}

          {activeTab === 'reports' && <ReportsView />}

          {activeTab === 'users' && <UsersList />}

          {activeTab === 'subscription' && <OwnerSubscriptionView />}

          {activeTab === 'settings' && <SettingsView />}

          {activeTab === 'activity' && <ActivityLogsList />}

          {activeTab === 'whatsapp' && <WhatsAppNotificationsView />}

          {activeTab === 'student_portal' && <StudentPortalAdminView />}

          {activeTab === 'excel_transfer' && <ExcelImportExportView />}
        </main>
      </div>

      {/* Mobile App-Like Bottom Navigation Dock (hidden on desktop) */}
      <MobileBottomNav
        activeTab={activeTab}
        readingRoomSection={readingRoomSection}
        readingRoomTab={readingRoomTab}
        feesSubTab={feesSubTab}
        isMenuOpen={isMobileSidebarOpen}
        onNavigate={handleNavigate}
        onReadingRoomSectionChange={handleReadingRoomSectionChange}
        onReadingRoomTabChange={setReadingRoomTab}
        onFeesSubTabChange={setFeesSubTab}
        onOpenMenu={() => setIsMobileSidebarOpen((v) => !v)}
        onOpenQuickIssue={() => handleOpenQuickIssue()}
        onOpenQuickReturn={() => handleOpenQuickReturn()}
      />

      {/* Global Circulation Modals */}
      <IssueBookModal
        isOpen={isIssueModalOpen}
        onClose={() => setIsIssueModalOpen(false)}
        preselectedBookId={issuePreselectedBookId}
        preselectedMemberId={issuePreselectedMemberId}
      />

      <ReturnBookModal
        isOpen={isReturnModalOpen}
        onClose={() => setIsReturnModalOpen(false)}
        preselectedLoanId={returnPreselectedLoanId}
        onReceiptGenerated={handleReceiptGenerated}
      />

      {/* Book Modals */}
      <BookFormModal
        isOpen={isBookFormOpen}
        onClose={() => {
          setIsBookFormOpen(false);
          setEditingBook(null);
        }}
        onSubmit={(data) => {
          if (editingBook) {
            updateBook(editingBook.id, data);
          } else {
            addBook(data);
          }
        }}
        initialData={editingBook}
      />

      <BookDetailsModal
        book={selectedBookDetails}
        isOpen={Boolean(selectedBookDetails)}
        onClose={() => setSelectedBookDetails(null)}
        onIssueBook={(bookId) => handleOpenQuickIssue(bookId)}
        onReserveBook={(bookId) => handleOpenReservation(bookId)}
      />

      {/* Member Modals */}
      <MemberFormModal
        isOpen={isMemberFormOpen}
        onClose={() => {
          setIsMemberFormOpen(false);
          setEditingMember(null);
        }}
        onSubmit={handleMemberFormSubmit}
        initialData={editingMember}
        existingCount={members.length}
      />

      <MemberDetailsModal
        member={selectedMemberDetails}
        isOpen={Boolean(selectedMemberDetails)}
        onClose={() => setSelectedMemberDetails(null)}
        onIssueBookToMember={(memberId) => handleOpenQuickIssue(undefined, memberId)}
        onOpenCollectFine={(fine) => setCollectingFine(fine)}
      />

      {/* Reservation Modal */}
      <NewReservationModal
        isOpen={isNewReservationOpen}
        onClose={() => setIsNewReservationOpen(false)}
        preselectedBookId={reservationPreselectedBookId}
      />

      {/* Fine Payment & Receipt Modals */}
      <CollectPaymentModal
        isOpen={Boolean(collectingFine)}
        onClose={() => setCollectingFine(null)}
        fine={collectingFine}
        onReceiptReady={(receiptNo) => {
          const paidFine = fines.find((f) => f.id === collectingFine?.id);
          if (paidFine) {
            setViewingReceiptFine({ ...paidFine, receiptNumber: receiptNo, status: 'paid' });
          }
        }}
      />

      <ReceiptModal
        isOpen={Boolean(viewingReceiptFine)}
        onClose={() => setViewingReceiptFine(null)}
        fine={viewingReceiptFine}
      />

      {/* Toast Notifications */}
      <ToastContainer />
    </div>
  );
}

function AuthenticatedApp() {
  const { user, loading, logout } = useAuth();
  const {
    loading: tenantLoading,
    tenantError,
    retryTenantResolution,
    isSuperAdmin,
    isViewingAsTenant,
    studentPortalAccount,
    isStudentPortalUser,
    currentLibrary,
    returnToSuperAdminHQ,
  } = useTenant();

  // Full-screen loading while Firebase checks session & resolves/auto-provisions tenant workspace
  if (
    loading ||
    (user &&
      (tenantLoading ||
        (!isSuperAdmin && !isStudentPortalUser && !currentLibrary && !tenantError)))
  ) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="w-16 h-16 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 mb-4 animate-pulse">
          <BookOpen className="w-8 h-8" />
        </div>
        <div className="flex items-center gap-2 text-white font-bold text-lg mb-1">
          <Loader2 className="w-5 h-5 text-indigo-400 animate-spin" />
          <span>LibraryPro SaaS</span>
        </div>
        <p className="text-xs text-slate-400 font-medium">
          Loading your library workspace...
        </p>
      </div>
    );
  }

  // Protected Route enforcement: if no authenticated user, render LoginPage
  if (!user) {
    return <LoginPage />;
  }

  // Student Self-Service Portal: strictly isolated read-only portal view
  if (isStudentPortalUser && studentPortalAccount) {
    return <StudentPortalApp portalAccount={studentPortalAccount} />;
  }

  // If user is Global Super Admin and not previewing a specific library, open SuperAdminHQView!
  if (isSuperAdmin && !isViewingAsTenant) {
    return <SuperAdminHQView />;
  }

  // Only if workspace resolution/provisioning hit a real error (e.g. inactive account or network error)
  if (!isSuperAdmin && !currentLibrary && tenantError) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Unable to Open Library Workspace</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">{tenantError}</p>
          </div>
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={retryTenantResolution}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated: mount data providers and dashboard scoped to tenant (suspended/expired owners get read-only access + status banner)
  return (
    <AppProvider>
      <ReadingRoomProvider>
        {/* Sticky Super Admin Preview Notification Bar */}
        {isSuperAdmin && isViewingAsTenant && currentLibrary && (
          <aside aria-label="Super admin inspection mode" className="bg-amber-400 text-slate-950 px-3 sm:px-4 py-2 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2 sticky top-0 z-50 shadow-md">
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="w-4 h-4 text-slate-950 shrink-0" />
              <span className="truncate">
                Super Admin Inspection Mode: Viewing &ldquo;{currentLibrary.name}&rdquo; ({currentLibrary.code})
              </span>
            </div>
            <button
              onClick={returnToSuperAdminHQ}
              className="px-3 py-1.5 sm:py-1 bg-slate-950 text-white rounded-lg text-xs hover:bg-slate-800 transition cursor-pointer shrink-0 self-start sm:self-auto"
            >
              ← Return to Super Admin HQ
            </button>
          </aside>
        )}
        <MainApp />
      </ReadingRoomProvider>
    </AppProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <TenantProvider>
        <AuthenticatedApp />
        <OfflineIndicator />
      </TenantProvider>
    </AuthProvider>
  );
}
