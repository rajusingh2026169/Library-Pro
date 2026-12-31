import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import {
  Book,
  Member,
  Loan,
  Reservation,
  FineRecord,
  LibraryUser,
  LibrarySettings,
  ActivityLog,
  Role,
  PaymentMethod,
  DashboardMetrics,
} from '../types';
import { StorageService } from '../lib/storage';
import { CirculationService } from '../services/circulationService';
import {
  auth,
  firestore,
  storage,
  collection,
  doc,
  getDocs,
  updateDoc,
  onSnapshot,
  setDoc,
  query,
  where,
  sanitizeForFirestore,
  provisionFirebaseAuthUser,
} from '../services/firebase';
import {
  FirestoreBooks,
  FirestoreMembers,
  FirestoreLoans,
  FirestoreFines,
  FirestoreReservations,
  FirestoreSettings,
} from '../lib/firestoreService';
import { useTenant } from './TenantContext';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { FirebaseStorage } from 'firebase/storage';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
}

interface AppContextType {
  // Firebase Services
  auth: Auth;
  firestore: Firestore;
  storage: FirebaseStorage;

  // State collections
  books: Book[];
  members: Member[];
  loans: Loan[];
  reservations: Reservation[];
  fines: FineRecord[];
  users: LibraryUser[];
  settings: LibrarySettings;
  logs: ActivityLog[];
  currentUser: LibraryUser;
  toasts: ToastMessage[];
  metrics: DashboardMetrics;
  language: 'hi' | 'en';
  setLanguage: (lang: 'hi' | 'en') => void;

  // Helpers
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;
  setCurrentUserRole: (role: Role) => void;
  hasPermission: (requiredRole: Role) => boolean;

  // Book Actions
  addBook: (book: Omit<Book, 'id' | 'createdAt' | 'updatedAt' | 'libraryId'>) => { success: boolean; error?: string };
  updateBook: (id: string, updates: Partial<Book>) => { success: boolean; error?: string };
  archiveBook: (id: string) => void;
  restoreBook: (id: string) => void;

  // Member Actions
  addMember: (member: Omit<Member, 'id' | 'createdAt' | 'updatedAt' | 'libraryId' | 'currentLoansCount' | 'outstandingFines'>) => { success: boolean; member?: Member; error?: string };
  updateMember: (id: string, updates: Partial<Member>) => { success: boolean; error?: string };
  updateMemberStatus: (id: string, status: Member['status']) => void;

  // Circulation Actions
  issueBook: (bookId: string, memberId: string, customDueDate?: string, notes?: string, memberOverride?: Member) => { success: boolean; error?: string; loan?: Loan };
  returnBook: (loanId: string, options?: { payFineNow?: boolean; paymentMethod?: PaymentMethod; notes?: string }) => { success: boolean; error?: string; fineRecord?: FineRecord };
  renewLoan: (loanId: string) => { success: boolean; error?: string };

  // Reservation Actions
  createReservation: (bookId: string, memberId: string, notes?: string) => { success: boolean; error?: string };
  updateReservationStatus: (id: string, status: Reservation['status']) => void;
  cancelReservation: (id: string) => void;

  // Fine & Payment Actions
  collectFinePayment: (fineId: string, method: PaymentMethod, notes?: string) => { success: boolean; receiptNumber?: string; error?: string };
  waiveFine: (fineId: string, reason: string) => { success: boolean; error?: string };

  // Settings & Management
  updateSettings: (newSettings: Partial<LibrarySettings>) => void;
  addUser: (
    user: Omit<LibraryUser, 'id' | 'createdAt' | 'libraryId'> & { password?: string }
  ) => Promise<{ success: boolean; error?: string }> | { success: boolean; error?: string };
  updateUserRole: (userId: string, role: Role) => void;
  toggleUserStatus: (userId: string) => void;
  importBackupData: (json: string) => { success: boolean; error?: string };
  exportBackupData: () => string;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentLibraryId, currentLibrary, isSuperAdmin, userAccountRole, tenantAccess } = useTenant();

  const [books, setBooks] = useState<Book[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [fines, setFines] = useState<FineRecord[]>([]);
  const [users, setUsers] = useState<LibraryUser[]>([]);
  const [settings, setSettings] = useState<LibrarySettings>(() => StorageService.getSettings());
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [language, setLanguageState] = useState<'hi' | 'en'>(() => {
    return (localStorage.getItem('librarypro_lang_pref') as 'hi' | 'en') || 'en';
  });

  const setLanguage = (lang: 'hi' | 'en') => {
    setLanguageState(lang);
    localStorage.setItem('librarypro_lang_pref', lang);
  };

  // Current active user
  const [currentUserId, setCurrentUserId] = useState<string>(() => StorageService.getCurrentUserId());

  const currentUser = useMemo<LibraryUser>(() => {
    const authUid = auth.currentUser?.uid;
    const authEmail = auth.currentUser?.email?.toLowerCase();
    const found =
      (authUid ? users.find((u) => u.id === authUid) : undefined) ||
      (authEmail ? users.find((u) => u.email?.toLowerCase() === authEmail) : undefined) ||
      (!authUid ? users.find((u) => u.id === currentUserId) : undefined);
    if (found) return found;
    const fallbackRole: Role = isSuperAdmin
      ? 'SUPER_ADMIN'
      : userAccountRole === 'LIBRARIAN' || userAccountRole === 'ASSISTANT' || userAccountRole === 'OWNER'
      ? (userAccountRole as Role)
      : 'OWNER';
    return {
      id: authUid || 'user_active',
      libraryId: currentLibraryId || '',
      email: auth.currentUser?.email || '',
      displayName: auth.currentUser?.displayName || auth.currentUser?.email?.split('@')[0] || 'Library User',
      role: fallbackRole,
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
  }, [users, currentUserId, currentLibraryId, isSuperAdmin, userAccountRole]);

  // Tenant-scoped Firestore synchronization filtered strictly by currentLibraryId
  useEffect(() => {
    if (!currentLibraryId || !auth.currentUser) {
      setBooks([]);
      setMembers([]);
      setLoans([]);
      setReservations([]);
      setFines([]);
      setLogs([]);
      setUsers([]);
      return;
    }

    const qBooks = query(collection(firestore, 'books'), where('libraryId', '==', currentLibraryId));
    const qMembers = query(collection(firestore, 'members'), where('libraryId', '==', currentLibraryId));
    const qLoans = query(collection(firestore, 'loans'), where('libraryId', '==', currentLibraryId));
    const qReservations = query(collection(firestore, 'reservations'), where('libraryId', '==', currentLibraryId));
    const qFines = query(collection(firestore, 'fines'), where('libraryId', '==', currentLibraryId));
    const qLogs = query(collection(firestore, 'activity_logs'), where('libraryId', '==', currentLibraryId));
    const qUsers = query(collection(firestore, 'users'), where('libraryId', '==', currentLibraryId));

    const unsubBooks = onSnapshot(
      qBooks,
      (snapshot) => {
        const loaded: Book[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Book),
          id: docSnap.id,
        }));
        setBooks(loaded);
      },
      (err) => console.warn('Books onSnapshot sync warning:', err?.code || err?.message)
    );

    const unsubMembers = onSnapshot(
      qMembers,
      (snapshot) => {
        const loaded: Member[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Member),
          id: docSnap.id,
        }));
        setMembers(loaded);
      },
      (err) => console.warn('Members onSnapshot sync warning:', err?.code || err?.message)
    );

    const unsubLoans = onSnapshot(
      qLoans,
      (snapshot) => {
        const loaded: Loan[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Loan),
          id: docSnap.id,
        }));
        setLoans(loaded);
      },
      (err) => console.warn('Loans onSnapshot sync warning:', err?.code || err?.message)
    );

    const unsubReservations = onSnapshot(
      qReservations,
      (snapshot) => {
        const loaded: Reservation[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Reservation),
          id: docSnap.id,
        }));
        setReservations(loaded);
      },
      (err) => console.warn('Reservations onSnapshot sync warning:', err?.code || err?.message)
    );

    const unsubFines = onSnapshot(
      qFines,
      (snapshot) => {
        const loaded: FineRecord[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as FineRecord),
          id: docSnap.id,
        }));
        setFines(loaded);
      },
      (err) => console.warn('Fines onSnapshot sync warning:', err?.code || err?.message)
    );

    // Settings listener - tenant specific
    const settingsDocId = `settings_${currentLibraryId}`;
    const unsubSettings = onSnapshot(
      doc(firestore, 'settings', settingsDocId),
      (docSnap) => {
        if (docSnap.exists()) {
          const loaded = docSnap.data() as LibrarySettings;
          const needsInrNormalized =
            !loaded.currencySymbol ||
            loaded.currencySymbol === '$' ||
            loaded.currency === 'USD';
          setSettings(
            needsInrNormalized
              ? { ...loaded, libraryId: currentLibraryId, currency: 'INR', currencySymbol: '₹' }
              : { ...loaded, libraryId: currentLibraryId }
          );
        } else if (currentLibrary) {
          setSettings((prev) => ({
            ...prev,
            id: settingsDocId,
            libraryId: currentLibrary.id,
            libraryName: currentLibrary.name,
            institutionName: currentLibrary.name,
            branchCode: currentLibrary.code,
            email: currentLibrary.ownerEmail,
            phone: currentLibrary.phone || '',
            address: currentLibrary.address || currentLibrary.city || '',
            currency: !prev.currency || prev.currency === 'USD' ? 'INR' : prev.currency,
            currencySymbol: !prev.currencySymbol || prev.currencySymbol === '$' ? '₹' : prev.currencySymbol,
          }));
        }
      },
      (err) => console.warn('Settings onSnapshot warning:', err?.code || err?.message)
    );

    const unsubLogs = onSnapshot(
      qLogs,
      (snapshot) => {
        const loaded = snapshot.docs.map((d) => ({ ...(d.data() as ActivityLog), id: d.id }));
        loaded.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        setLogs(loaded);
      },
      (err) => console.warn('Activity logs onSnapshot warning:', err?.code || err?.message)
    );

    const unsubUsers = onSnapshot(
      qUsers,
      (snapshot) => {
        const loaded = snapshot.docs.map((d) => ({ ...(d.data() as LibraryUser), id: d.id }));
        setUsers(loaded);
      },
      (err) => console.warn('Users onSnapshot warning:', err?.code || err?.message)
    );

    return () => {
      unsubBooks();
      unsubMembers();
      unsubLoans();
      unsubReservations();
      unsubFines();
      unsubSettings();
      unsubLogs();
      unsubUsers();
    };
  }, [currentLibraryId, currentLibrary]);

  // Sync to local cache storage on updates as fallback
  useEffect(() => {
    StorageService.saveBooks(books);
  }, [books]);

  useEffect(() => {
    StorageService.saveMembers(members);
  }, [members]);

  useEffect(() => {
    StorageService.saveLoans(loans);
  }, [loans]);

  useEffect(() => {
    StorageService.saveReservations(reservations);
  }, [reservations]);

  useEffect(() => {
    StorageService.saveFines(fines);
  }, [fines]);

  useEffect(() => {
    StorageService.saveUsers(users);
  }, [users]);

  useEffect(() => {
    StorageService.saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    StorageService.saveLogs(logs);
  }, [logs]);

  useEffect(() => {
    StorageService.saveCurrentUserId(currentUserId);
  }, [currentUserId]);

  // Check and update overdue statuses periodically
  useEffect(() => {
    const now = new Date();
    let hasChanges = false;
    const updatedLoans = loans.map((loan) => {
      if (loan.status === 'active' && new Date(loan.dueDate) < now) {
        hasChanges = true;
        const { fineAmount } = CirculationService.calculateOverdueFine(loan.dueDate, settings, now);
        const updated = {
          ...loan,
          status: 'overdue' as const,
          fineAmount,
        };
        updateDoc(doc(firestore, 'loans', loan.id), { status: 'overdue', fineAmount }).catch(console.error);
        return updated;
      }
      return loan;
    });

    if (hasChanges) {
      setLoans(updatedLoans);
    }
  }, [settings]);

  // Toast helpers
  const addToast = (toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      removeToast(id);
    }, 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Role permissions
  const hasPermission = (requiredRole: Role): boolean => {
    const roleHierarchy: Record<Role, number> = {
      SUPER_ADMIN: 4,
      OWNER: 3,
      LIBRARIAN: 2,
      ASSISTANT: 1,
    };
    return (roleHierarchy[currentUser.role] || 1) >= (roleHierarchy[requiredRole] || 1);
  };

  const setCurrentUserRole = (role: Role) => {
    const targetUser = users.find((u) => u.role === role);
    if (targetUser) {
      setCurrentUserId(targetUser.id);
      addToast({
        type: 'info',
        title: `Switched Active User`,
        message: `Now acting as ${targetUser.displayName} (${role.replace('_', ' ')})`,
      });
    }
  };

  // Activity Logger scoped to active libraryId
  const logActivity = (
    action: ActivityLog['action'],
    entityType: ActivityLog['entityType'],
    entityId: string,
    description: string
  ) => {
    const targetLibId = currentLibraryId || settings.libraryId;
    if (!targetLibId) return;
    const logId = `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newLog: ActivityLog = {
      id: logId,
      libraryId: targetLibId,
      scope: 'TENANT',
      userId: currentUser.id,
      userName: currentUser.displayName,
      userRole: currentUser.role,
      action,
      entityType,
      entityId,
      description,
      timestamp: new Date().toISOString(),
    };
    setLogs((prev) => [newLog, ...prev.slice(0, 199)]);
    setDoc(doc(firestore, 'activity_logs', logId), sanitizeForFirestore(newLog)).catch((err) =>
      console.error('Failed to log to Firestore:', err)
    );
  };

  // Helper to block restricted write operations when library is suspended, pending, cancelled, or expired
  const guardTenantWrite = (restrictionKey: keyof typeof tenantAccess.restrictions): string | null => {
    if (isSuperAdmin) return null;
    if (!tenantAccess.isRestricted) return null;
    if (tenantAccess.isSuspended || tenantAccess.isPending || tenantAccess.isCancelled || tenantAccess.restrictions[restrictionKey]) {
      const msg = tenantAccess.restrictionMessage || 'This action is restricted due to your account or subscription status.';
      addToast({ type: 'error', title: tenantAccess.restrictionTitle || 'Action Restricted', message: msg });
      return msg;
    }
    return null;
  };

  // Dashboard Metrics
  const metrics = useMemo<DashboardMetrics>(() => {
    const totalBooks = books.length;
    const totalCopies = books.reduce((sum, b) => sum + (b.totalCopies || 0), 0);
    const availableCopies = books.reduce((sum, b) => sum + (b.availableCopies || 0), 0);
    const activeLoans = loans.filter((l) => l.status === 'active' || l.status === 'overdue');
    const issuedBooks = activeLoans.length;
    const activeMembers = members.filter((m) => m.status === 'active').length;
    const overdueLoans = loans.filter((l) => l.status === 'overdue').length;
    const pendingFines = fines
      .filter((f) => f.status === 'pending')
      .reduce((sum, f) => sum + (f.amount || 0), 0);

    const todayStr = new Date().toISOString().split('T')[0];
    const todayIssues = loans.filter((l) => l.issuedAt && l.issuedAt.startsWith(todayStr)).length;
    const todayReturns = loans.filter((l) => l.returnedAt && l.returnedAt.startsWith(todayStr)).length;
    const activeReservations = reservations.filter(
      (r) => r.status === 'pending' || r.status === 'ready_for_pickup'
    ).length;

    return {
      totalBooks,
      totalCopies,
      availableCopies,
      issuedBooks,
      activeMembers,
      overdueLoans,
      pendingFines,
      todayIssues,
      todayReturns,
      activeReservations,
    };
  }, [books, members, loans, reservations, fines]);

  // Book Actions
  const addBook = (bookData: Omit<Book, 'id' | 'createdAt' | 'updatedAt' | 'libraryId'>) => {
    const blocked = guardTenantWrite('blockBookIssues');
    if (blocked) return { success: false, error: blocked };

    if (!hasPermission('LIBRARIAN')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Only Librarians and Admins can catalog books.' });
      return { success: false, error: 'Unauthorized' };
    }

    if (books.some((b) => b.isbn.trim() === bookData.isbn.trim())) {
      const err = `A book with ISBN "${bookData.isbn}" already exists in the catalog.`;
      addToast({ type: 'error', title: 'Duplicate ISBN', message: err });
      return { success: false, error: err };
    }

    const docRef = doc(collection(firestore, 'books'));
    const bookId = docRef.id;
    const nowIso = new Date().toISOString();
    const newBook: Book = {
      ...bookData,
      id: bookId,
      libraryId: currentLibraryId || settings.libraryId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setBooks((prev) => [newBook, ...prev.filter((b) => b.id !== bookId)]);

    setDoc(docRef, sanitizeForFirestore(newBook)).catch((err) => {
      console.error('Error saving book to Firestore with setDoc:', err);
    });

    logActivity('BOOK_CREATED', 'BOOK', bookId, `Cataloged new book "${newBook.title}" (ISBN: ${newBook.isbn})`);
    addToast({ type: 'success', title: 'Book Added', message: `"${newBook.title}" added to catalog.` });
    return { success: true };
  };

  const updateBook = (id: string, updates: Partial<Book>) => {
    if (!hasPermission('LIBRARIAN')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Permission denied.' });
      return { success: false, error: 'Unauthorized' };
    }

    let updatedBook: Book | null = null;
    const updatedPayload = { ...updates, updatedAt: new Date().toISOString() };

    setBooks((prev) =>
      prev.map((b) => {
        if (b.id === id) {
          updatedBook = {
            ...b,
            ...updatedPayload,
          };
          return updatedBook;
        }
        return b;
      })
    );

    if (updatedBook) {
      updateDoc(doc(firestore, 'books', id), updatedPayload).catch((err) =>
        console.error('Error updating book in Firestore with updateDoc:', err)
      );
      logActivity('BOOK_UPDATED', 'BOOK', id, `Updated details for book "${(updatedBook as Book).title}"`);
      addToast({ type: 'success', title: 'Book Updated', message: 'Catalog record saved.' });
      return { success: true };
    }
    return { success: false, error: 'Book not found' };
  };

  const archiveBook = (id: string) => {
    const blocked = guardTenantWrite('blockBookIssues');
    if (blocked) return;
    if (!hasPermission('OWNER')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Only Library Owners and Admins can archive books.' });
      return;
    }
    const updatedAt = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, status: 'archived', updatedAt } : b))
    );
    updateDoc(doc(firestore, 'books', id), { status: 'archived', updatedAt }).catch(console.error);
    logActivity('BOOK_ARCHIVED', 'BOOK', id, `Archived book record (ID: ${id})`);
    addToast({ type: 'info', title: 'Book Archived', message: 'Book marked as archived.' });
  };

  const restoreBook = (id: string) => {
    const blocked = guardTenantWrite('blockBookIssues');
    if (blocked) return;
    if (!hasPermission('OWNER')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Permission denied.' });
      return;
    }
    const updatedAt = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, status: 'available', updatedAt } : b))
    );
    updateDoc(doc(firestore, 'books', id), { status: 'available', updatedAt }).catch(console.error);
    addToast({ type: 'success', title: 'Book Restored', message: 'Book marked as available in catalog.' });
  };

  // Member Actions
  const addMember = (
    memberData: Omit<Member, 'id' | 'createdAt' | 'updatedAt' | 'libraryId' | 'currentLoansCount' | 'outstandingFines'>
  ) => {
    const blocked = guardTenantWrite('blockStudentAdmissions');
    if (blocked) return { success: false, error: blocked };
    if (!hasPermission('ASSISTANT')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Permission denied.' });
      return { success: false, error: 'Unauthorized' };
    }

    if (members.some((m) => m.memberCode.toLowerCase() === memberData.memberCode.toLowerCase())) {
      const err = `Member Code "${memberData.memberCode}" is already in use.`;
      addToast({ type: 'error', title: 'Duplicate Member Code', message: err });
      return { success: false, error: err };
    }

    const docRef = doc(collection(firestore, 'members'));
    const memberId = docRef.id;
    const nowIso = new Date().toISOString();
    const newMember: Member = {
      ...memberData,
      id: memberId,
      libraryId: currentLibraryId || settings.libraryId,
      currentLoansCount: 0,
      outstandingFines: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setMembers((prev) => [newMember, ...prev.filter((m) => m.id !== memberId)]);

    setDoc(docRef, sanitizeForFirestore(newMember)).catch((err) => {
      console.error('Error saving member to Firestore with setDoc:', err);
    });

    logActivity('MEMBER_REGISTERED', 'MEMBER', memberId, `Registered member ${newMember.fullName} (${newMember.memberCode})`);
    addToast({ type: 'success', title: 'Member Registered', message: `Added ${newMember.fullName} to member registry.` });
    return { success: true, member: newMember };
  };

  const updateMember = (id: string, updates: Partial<Member>) => {
    const updatedPayload = sanitizeForFirestore({ ...updates, updatedAt: new Date().toISOString() });
    setMembers((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...updatedPayload } : m))
    );
    updateDoc(doc(firestore, 'members', id), updatedPayload).catch((err) =>
      console.error('Error updating member in Firestore with updateDoc:', err)
    );
    logActivity('MEMBER_UPDATED', 'MEMBER', id, `Updated profile for member ID: ${id}`);
    addToast({ type: 'success', title: 'Member Updated', message: 'Patron profile updated successfully.' });
    return { success: true };
  };

  const updateMemberStatus = (id: string, status: Member['status']) => {
    const updatedAt = new Date().toISOString();
    setMembers((prev) =>
      prev.map((m) => (m.id === id ? { ...m, status, updatedAt } : m))
    );
    updateDoc(doc(firestore, 'members', id), { status, updatedAt }).catch(console.error);
    logActivity('MEMBER_STATUS_CHANGED', 'MEMBER', id, `Changed member status to ${status.toUpperCase()}`);
    addToast({ type: 'info', title: 'Status Changed', message: `Member is now marked as ${status}.` });
  };

  // Issue Book (Circulation)
  const issueBook = (bookId: string, memberId: string, customDueDate?: string, notes?: string, memberOverride?: Member) => {
    const blocked = guardTenantWrite('blockBookIssues');
    if (blocked) return { success: false, error: blocked };

    const book = books.find((b) => b.id === bookId);
    const member = members.find((m) => m.id === memberId) || memberOverride;

    if (!book) return { success: false, error: 'Selected book not found.' };
    if (!member) return { success: false, error: 'Selected member not found.' };

    const activeMemberLoans = loans.filter(
      (l) => l.memberId === memberId && (l.status === 'active' || l.status === 'overdue')
    );

    const validation = CirculationService.validateIssueEligibility(book, member, settings, activeMemberLoans);
    if (!validation.allowed) {
      addToast({ type: 'error', title: 'Issue Blocked', message: validation.reason });
      return { success: false, error: validation.reason };
    }

    const calculatedDueDate = customDueDate || CirculationService.calculateDueDate(member.memberType, settings).toISOString();
    const loanDocRef = doc(collection(firestore, 'loans'));
    const loanId = loanDocRef.id;

    const newLoan: Loan = {
      id: loanId,
      libraryId: currentLibraryId || settings.libraryId,
      bookId: book.id,
      bookTitle: book.title,
      bookIsbn: book.isbn,
      memberId: member.id,
      memberCode: member.memberCode,
      memberName: member.fullName,
      memberEmail: member.email,
      issuedAt: new Date().toISOString(),
      dueDate: calculatedDueDate,
      status: 'active' as const,
      renewalCount: 0,
      maxRenewals: settings.maxRenewalsAllowed,
      issuedByUserId: currentUser.id,
      issuedByUserName: currentUser.displayName,
      fineAmount: 0,
      finePaid: false,
      notes: notes || '',
    };

    const newCopies = Math.max(0, book.availableCopies - 1);
    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, availableCopies: newCopies } : b))
    );
    updateDoc(doc(firestore, 'books', book.id), { availableCopies: newCopies }).catch(console.error);

    const newCount = member.currentLoansCount + 1;
    setMembers((prev) =>
      prev.map((m) => (m.id === member.id ? { ...m, currentLoansCount: newCount } : m))
    );
    updateDoc(doc(firestore, 'members', member.id), { currentLoansCount: newCount }).catch(console.error);

    setLoans((prev) => [newLoan, ...prev.filter((l) => l.id !== loanId)]);

    // Save directly to Firestore with guaranteed consistent ID
    setDoc(loanDocRef, newLoan).catch((err) =>
      console.error('Error saving loan to Firestore with setDoc:', err)
    );

    setReservations((prev) =>
      prev.map((r) => {
        if (r.bookId === book.id && r.memberId === member.id && (r.status === 'pending' || r.status === 'ready_for_pickup')) {
          const fulfilledAt = new Date().toISOString();
          updateDoc(doc(firestore, 'reservations', r.id), { status: 'fulfilled', fulfilledAt }).catch(console.error);
          return { ...r, status: 'fulfilled', fulfilledAt };
        }
        return r;
      })
    );

    logActivity(
      'BOOK_ISSUED',
      'LOAN',
      loanId,
      `Issued "${book.title}" to ${member.fullName} (${member.memberCode}). Due: ${new Date(calculatedDueDate).toLocaleDateString()}`
    );

    addToast({
      type: 'success',
      title: 'Book Issued Successfully',
      message: `"${book.title}" checked out to ${member.fullName}.`,
    });

    return { success: true, loan: newLoan };
  };

  // Return Book (Circulation)
  const returnBook = (
    loanId: string,
    options?: { payFineNow?: boolean; paymentMethod?: PaymentMethod; notes?: string }
  ) => {
    const loan = loans.find((l) => l.id === loanId);
    if (!loan) return { success: false, error: 'Loan record not found.' };

    if (loan.status === 'returned') {
      addToast({ type: 'warning', title: 'Already Returned', message: 'This book has already been marked as returned.' });
      return { success: false, error: 'Book already returned' };
    }

    const returnDate = new Date();
    const { overdueDays, fineAmount } = CirculationService.calculateOverdueFine(loan.dueDate, settings, returnDate);

    let createdFine: FineRecord | undefined;
    const isFineApplicable = fineAmount > 0;

    if (isFineApplicable) {
      const fineDocRef = doc(collection(firestore, 'fines'));
      const fineId = fineDocRef.id;
      const receiptNo = options?.payFineNow
        ? `REC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
        : undefined;

      createdFine = {
        id: fineId,
        libraryId: currentLibraryId || settings.libraryId,
        loanId: loan.id,
        memberId: loan.memberId,
        memberCode: loan.memberCode,
        memberName: loan.memberName,
        bookTitle: loan.bookTitle,
        amount: fineAmount,
        overdueDays,
        status: options?.payFineNow ? ('paid' as const) : ('pending' as const),
        reason: `Late return by ${overdueDays} days (${settings.gracePeriodDays} days grace period applied).`,
        createdAt: new Date().toISOString(),
        paidAt: options?.payFineNow ? new Date().toISOString() : undefined,
        paymentMethod: options?.payFineNow ? options.paymentMethod || 'CASH' : undefined,
        receiptNumber: receiptNo,
        collectedByUserId: options?.payFineNow ? currentUser.id : undefined,
        collectedByUserName: options?.payFineNow ? currentUser.displayName : undefined,
      };

      setFines((prev) => [createdFine!, ...prev.filter((f) => f.id !== fineId)]);

      // Save directly to Firestore with guaranteed consistent ID
      setDoc(fineDocRef, createdFine).catch((err) =>
        console.error('Error saving fine to Firestore with setDoc:', err)
      );
    }

    const updatedLoanFields = {
      status: 'returned' as const,
      returnedAt: returnDate.toISOString(),
      fineAmount,
      finePaid: Boolean(options?.payFineNow),
      notes: options?.notes ? `${loan.notes ? loan.notes + ' | ' : ''}${options.notes}` : loan.notes,
    };

    setLoans((prev) =>
      prev.map((l) => (l.id === loanId ? { ...l, ...updatedLoanFields } : l))
    );
    updateDoc(doc(firestore, 'loans', loanId), updatedLoanFields).catch(console.error);

    const book = books.find((b) => b.id === loan.bookId);
    if (book) {
      const newAvail = Math.min(book.totalCopies, book.availableCopies + 1);
      setBooks((prev) =>
        prev.map((b) => (b.id === loan.bookId ? { ...b, availableCopies: newAvail } : b))
      );
      updateDoc(doc(firestore, 'books', loan.bookId), { availableCopies: newAvail }).catch(console.error);
    }

    const member = members.find((m) => m.id === loan.memberId);
    if (member) {
      const addedUnpaidFine = isFineApplicable && !options?.payFineNow ? fineAmount : 0;
      const newLoansCount = Math.max(0, member.currentLoansCount - 1);
      const newFines = member.outstandingFines + addedUnpaidFine;
      setMembers((prev) =>
        prev.map((m) =>
          m.id === loan.memberId
            ? {
                ...m,
                currentLoansCount: newLoansCount,
                outstandingFines: newFines,
              }
            : m
        )
      );
      updateDoc(doc(firestore, 'members', loan.memberId), {
        currentLoansCount: newLoansCount,
        outstandingFines: newFines,
      }).catch(console.error);
    }

    setReservations((prev) => {
      const pendingReservations = prev
        .filter((r) => r.bookId === loan.bookId && r.status === 'pending')
        .sort((a, b) => a.queuePosition - b.queuePosition);

      if (pendingReservations.length > 0) {
        const top = pendingReservations[0];
        const holdDate = new Date();
        holdDate.setDate(holdDate.getDate() + 3);

        addToast({
          type: 'info',
          title: 'Reservation Alert',
          message: `Book placed on hold for next member in queue: ${top.memberName}`,
        });

        updateDoc(doc(firestore, 'reservations', top.id), {
          status: 'ready_for_pickup',
          readyUntil: holdDate.toISOString(),
        }).catch(console.error);

        return prev.map((r) =>
          r.id === top.id
            ? { ...r, status: 'ready_for_pickup', readyUntil: holdDate.toISOString() }
            : r
        );
      }
      return prev;
    });

    logActivity(
      'BOOK_RETURNED',
      'LOAN',
      loan.id,
      `Returned "${loan.bookTitle}" from ${loan.memberName}. ${
        fineAmount > 0
          ? `Overdue fine: ${settings.currencySymbol}${fineAmount.toFixed(2)} (${options?.payFineNow ? 'Paid' : 'Pending'})`
          : 'Returned on time.'
      }`
    );

    addToast({
      type: 'success',
      title: 'Book Returned',
      message: `"${loan.bookTitle}" is restocked. ${
        fineAmount > 0
          ? `Fine assessed: ${settings.currencySymbol}${fineAmount.toFixed(2)} (${options?.payFineNow ? 'Paid' : 'Pending'})`
          : ''
      }`,
    });

    return { success: true, fineRecord: createdFine };
  };

  // Renew Loan
  const renewLoan = (loanId: string) => {
    const loan = loans.find((l) => l.id === loanId);
    if (!loan) return { success: false, error: 'Loan not found.' };

    const val = CirculationService.validateRenewalEligibility(loan, settings);
    if (!val.allowed) {
      addToast({ type: 'error', title: 'Renewal Denied', message: val.reason });
      return { success: false, error: val.reason };
    }

    const hasReservation = reservations.some(
      (r) => r.bookId === loan.bookId && (r.status === 'pending' || r.status === 'ready_for_pickup')
    );
    if (hasReservation) {
      addToast({
        type: 'error',
        title: 'Renewal Blocked',
        message: 'Another patron has an active reservation hold on this book. Renewal is not allowed.',
      });
      return { success: false, error: 'Reserved by another patron.' };
    }

    const currentDue = new Date(loan.dueDate);
    const newDueDate = new Date(currentDue);
    newDueDate.setDate(newDueDate.getDate() + settings.defaultLoanPeriodDays);

    const renewalUpdates = {
      dueDate: newDueDate.toISOString(),
      renewalCount: loan.renewalCount + 1,
      status: 'active' as const,
      fineAmount: 0,
    };

    setLoans((prev) =>
      prev.map((l) => (l.id === loanId ? { ...l, ...renewalUpdates } : l))
    );
    updateDoc(doc(firestore, 'loans', loanId), renewalUpdates).catch(console.error);

    logActivity(
      'LOAN_RENEWED',
      'LOAN',
      loan.id,
      `Renewed loan for "${loan.bookTitle}". New due date: ${newDueDate.toLocaleDateString()}`
    );

    addToast({
      type: 'success',
      title: 'Loan Renewed',
      message: `New due date is ${newDueDate.toLocaleDateString()} (Renewal #${loan.renewalCount + 1}/${settings.maxRenewalsAllowed}).`,
    });

    return { success: true };
  };

  // Reservation Actions
  const createReservation = (bookId: string, memberId: string, notes?: string) => {
    const book = books.find((b) => b.id === bookId);
    const member = members.find((m) => m.id === memberId);

    if (!book || !member) return { success: false, error: 'Invalid book or member.' };

    const existing = reservations.find(
      (r) => r.bookId === bookId && r.memberId === memberId && (r.status === 'pending' || r.status === 'ready_for_pickup')
    );
    if (existing) {
      addToast({ type: 'warning', title: 'Already Reserved', message: 'Member already has an active hold queue entry for this title.' });
      return { success: false, error: 'Already reserved.' };
    }

    const currentQueue = reservations.filter(
      (r) => r.bookId === bookId && (r.status === 'pending' || r.status === 'ready_for_pickup')
    ).length;

    const resDocRef = doc(collection(firestore, 'reservations'));
    const resId = resDocRef.id;
    const newRes: Reservation = {
      id: resId,
      libraryId: currentLibraryId || settings.libraryId,
      bookId: book.id,
      bookTitle: book.title,
      bookIsbn: book.isbn,
      memberId: member.id,
      memberCode: member.memberCode,
      memberName: member.fullName,
      queuePosition: currentQueue + 1,
      status: book.availableCopies > 0 ? ('ready_for_pickup' as const) : ('pending' as const),
      reservedAt: new Date().toISOString(),
      notes: notes || '',
    };

    setReservations((prev) => [newRes, ...prev.filter((r) => r.id !== resId)]);

    // Save directly to Firestore with guaranteed consistent ID
    setDoc(resDocRef, newRes).catch((err) =>
      console.error('Error saving reservation to Firestore with setDoc:', err)
    );

    logActivity(
      'RESERVATION_CREATED',
      'RESERVATION',
      resId,
      `Reserved "${book.title}" for ${member.fullName} (Queue Position #${newRes.queuePosition})`
    );

    addToast({
      type: 'success',
      title: 'Reservation Confirmed',
      message: `Hold placed for ${member.fullName}. Queue position: #${newRes.queuePosition}`,
    });

    return { success: true };
  };

  const updateReservationStatus = (id: string, status: Reservation['status']) => {
    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status } : r))
    );
    updateDoc(doc(firestore, 'reservations', id), { status }).catch(console.error);
    logActivity('RESERVATION_STATUS_CHANGED', 'RESERVATION', id, `Updated reservation status to ${status}`);
    addToast({ type: 'info', title: 'Reservation Updated', message: `Hold status set to ${status}.` });
  };

  const cancelReservation = (id: string) => {
    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: 'cancelled' } : r))
    );
    updateDoc(doc(firestore, 'reservations', id), { status: 'cancelled' }).catch(console.error);
    logActivity('RESERVATION_STATUS_CHANGED', 'RESERVATION', id, `Cancelled reservation`);
    addToast({ type: 'info', title: 'Hold Cancelled', message: 'Reservation was cancelled.' });
  };

  // Fine Payment Actions
  const collectFinePayment = (fineId: string, method: PaymentMethod, notes?: string) => {
    const blocked = guardTenantWrite('blockFeeCollection');
    if (blocked) return { success: false, error: blocked };

    const fine = fines.find((f) => f.id === fineId);
    if (!fine) return { success: false, error: 'Fine record not found' };
    if (fine.status === 'paid') return { success: false, error: 'Fine is already paid' };

    const receiptNumber = `REC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const fineUpdates = {
      status: 'paid' as const,
      paidAt: new Date().toISOString(),
      paymentMethod: method,
      receiptNumber,
      collectedByUserId: currentUser.id,
      collectedByUserName: currentUser.displayName,
      notes: notes ? `${fine.notes ? fine.notes + ' | ' : ''}${notes}` : fine.notes,
    };

    setFines((prev) =>
      prev.map((f) => (f.id === fineId ? { ...f, ...fineUpdates } : f))
    );
    updateDoc(doc(firestore, 'fines', fineId), sanitizeForFirestore(fineUpdates)).catch(console.error);

    const member = members.find((m) => m.id === fine.memberId);
    if (member) {
      const newFines = Math.max(0, member.outstandingFines - fine.amount);
      const newStatus =
        member.status === 'suspended' && newFines < settings.maxFineBeforeBlock
          ? 'active'
          : member.status;

      setMembers((prev) =>
        prev.map((m) =>
          m.id === fine.memberId
            ? {
                ...m,
                outstandingFines: newFines,
                status: newStatus,
              }
            : m
        )
      );
      updateDoc(doc(firestore, 'members', fine.memberId), {
        outstandingFines: newFines,
        status: newStatus,
      }).catch(console.error);
    }

    logActivity(
      'FINE_COLLECTED',
      'FINE',
      fine.id,
      `Collected ${settings.currencySymbol}${fine.amount.toFixed(2)} via ${method} from ${fine.memberName} (Receipt: ${receiptNumber})`
    );

    addToast({
      type: 'success',
      title: 'Payment Recorded',
      message: `Receipt #${receiptNumber} generated for ${settings.currencySymbol}${fine.amount.toFixed(2)}.`,
    });

    return { success: true, receiptNumber };
  };

  const waiveFine = (fineId: string, reason: string) => {
    const blocked = guardTenantWrite('blockFeeCollection');
    if (blocked) return { success: false, error: blocked };
    if (!hasPermission('OWNER')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Only Library Owners and Super Admins can waive fines.' });
      return { success: false, error: 'Unauthorized' };
    }

    const fine = fines.find((f) => f.id === fineId);
    if (!fine) return { success: false, error: 'Fine not found' };

    const waiveUpdates = {
      status: 'waived' as const,
      notes: `${fine.notes ? fine.notes + ' | ' : ''}Waived by ${currentUser.displayName}: ${reason}`,
    };

    setFines((prev) =>
      prev.map((f) => (f.id === fineId ? { ...f, ...waiveUpdates } : f))
    );
    updateDoc(doc(firestore, 'fines', fineId), waiveUpdates).catch(console.error);

    const member = members.find((m) => m.id === fine.memberId);
    if (member) {
      const newFines = Math.max(0, member.outstandingFines - fine.amount);
      setMembers((prev) =>
        prev.map((m) =>
          m.id === fine.memberId
            ? {
                ...m,
                outstandingFines: newFines,
              }
            : m
        )
      );
      updateDoc(doc(firestore, 'members', fine.memberId), { outstandingFines: newFines }).catch(console.error);
    }

    logActivity('FINE_WAIVED', 'FINE', fine.id, `Waived ${settings.currencySymbol}${fine.amount.toFixed(2)} for ${fine.memberName}. Reason: ${reason}`);

    addToast({
      type: 'info',
      title: 'Fine Waived',
      message: `Waived fine of ${settings.currencySymbol}${fine.amount.toFixed(2)}.`,
    });

    return { success: true };
  };

  // Settings & Users
  const updateSettings = (newSettings: Partial<LibrarySettings>) => {
    const blocked = guardTenantWrite('blockStaffChanges');
    if (blocked) return;
    if (!hasPermission('OWNER')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Only Library Owners and Admins can update settings.' });
      return;
    }
    const updated = { ...settings, ...newSettings, libraryId: currentLibraryId };
    setSettings(updated);
    StorageService.saveSettings(updated);
    const settingsDocId = `settings_${currentLibraryId}`;
    setDoc(doc(firestore, 'settings', settingsDocId), sanitizeForFirestore(updated), { merge: true }).catch(console.error);
    logActivity('SETTINGS_UPDATED', 'SETTINGS', settings.id, 'Updated library configuration and circulation policies');
    addToast({ type: 'success', title: 'Settings Saved', message: 'Library parameters updated.' });
  };

  const addUser = async (
    userData: Omit<LibraryUser, 'id' | 'createdAt' | 'libraryId'> & { password?: string }
  ) => {
    const blocked = guardTenantWrite('blockStaffChanges');
    if (blocked) return { success: false, error: blocked };
    if (!hasPermission('OWNER')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Permission denied.' });
      return { success: false, error: 'Unauthorized' };
    }
    if (currentLibrary?.maxStaff && users.length >= currentLibrary.maxStaff) {
      const msg = `Staff limit (${currentLibrary.maxStaff}) reached for your current SaaS subscription plan.`;
      addToast({ type: 'error', title: 'Plan Limit Reached', message: msg });
      return { success: false, error: msg };
    }
    // Never allow library owners to create SUPER_ADMIN staff accounts
    const safeRole: Role = userData.role === 'SUPER_ADMIN' && !isSuperAdmin ? 'OWNER' : userData.role;
    const { password: staffPassword, ...cleanUserFields } = userData;

    let userId = '';
    if (staffPassword && staffPassword.length >= 6) {
      const authRes = await provisionFirebaseAuthUser(
        cleanUserFields.email,
        staffPassword,
        cleanUserFields.displayName
      );
      if (authRes.error) {
        addToast({ type: 'error', title: 'Staff Auth Provisioning Failed', message: authRes.error });
        return { success: false, error: authRes.error };
      }
      userId = authRes.uid || '';
    }

    const userDocRef = userId ? doc(firestore, 'users', userId) : doc(collection(firestore, 'users'));
    const finalUserId = userDocRef.id;
    const newUser: LibraryUser = {
      ...cleanUserFields,
      role: safeRole,
      id: finalUserId,
      libraryId: currentLibraryId || settings.libraryId,
      createdAt: new Date().toISOString(),
    };

    setUsers((prev) => [...prev.filter((u) => u.id !== finalUserId), newUser]);
    await setDoc(userDocRef, sanitizeForFirestore(newUser), { merge: true }).catch(console.error);

    logActivity('USER_CREATED', 'USER', finalUserId, `Added staff account for ${newUser.displayName} (${newUser.role})`);
    addToast({ type: 'success', title: 'User Created', message: `Staff account added for ${newUser.displayName}.` });
    return { success: true };
  };

  const updateUserRole = (userId: string, role: Role) => {
    const blocked = guardTenantWrite('blockStaffChanges');
    if (blocked) return;
    if (!hasPermission('OWNER')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Permission denied.' });
      return;
    }
    const safeRole: Role = role === 'SUPER_ADMIN' && !isSuperAdmin ? 'OWNER' : role;
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: safeRole } : u)));
    updateDoc(doc(firestore, 'users', userId), { role: safeRole }).catch(console.error);
    logActivity('USER_UPDATED', 'USER', userId, `Changed role to ${safeRole}`);
    addToast({ type: 'info', title: 'Role Updated', message: 'Staff permission tier updated.' });
  };

  const toggleUserStatus = (userId: string) => {
    const blocked = guardTenantWrite('blockStaffChanges');
    if (blocked) return;
    if (!hasPermission('OWNER')) {
      addToast({ type: 'error', title: 'Unauthorized', message: 'Permission denied.' });
      return;
    }
    if (userId === currentUser.id) {
      addToast({ type: 'error', title: 'Action Denied', message: 'You cannot deactivate your own active session account.' });
      return;
    }
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    const newStatus = target.status === 'active' ? 'inactive' : 'active';
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, status: newStatus } : u))
    );
    updateDoc(doc(firestore, 'users', userId), { status: newStatus }).catch(console.error);
    addToast({ type: 'info', title: 'User Status Toggled', message: 'Staff status updated.' });
  };

  const importBackupData = (json: string) => {
    const blocked = guardTenantWrite('blockStaffChanges');
    if (blocked) return { success: false, error: blocked };
    const res = StorageService.importBackup(json);
    if (res.success) {
      const targetLibId = currentLibraryId || settings.libraryId;
      const bks = StorageService.getBooks().map((x) => ({ ...x, libraryId: targetLibId }));
      const mems = StorageService.getMembers().map((x) => ({ ...x, libraryId: targetLibId }));
      const lns = StorageService.getLoans().map((x) => ({ ...x, libraryId: targetLibId }));
      const rsvs = StorageService.getReservations().map((x) => ({ ...x, libraryId: targetLibId }));
      const fns = StorageService.getFines().map((x) => ({ ...x, libraryId: targetLibId }));
      const usrs = StorageService.getUsers().map((x) => ({ ...x, libraryId: targetLibId }));
      const setts = { ...StorageService.getSettings(), libraryId: targetLibId };
      const lgs = StorageService.getLogs().map((x) => ({ ...x, libraryId: targetLibId }));

      setBooks(bks);
      setMembers(mems);
      setLoans(lns);
      setReservations(rsvs);
      setFines(fns);
      setUsers(usrs);
      setSettings(setts);
      setLogs(lgs);

      for (const b of bks) FirestoreBooks.add(b).catch(console.error);
      for (const m of mems) FirestoreMembers.add(m).catch(console.error);
      for (const l of lns) FirestoreLoans.add(l).catch(console.error);
      for (const f of fns) FirestoreFines.add(f).catch(console.error);
      for (const r of rsvs) FirestoreReservations.add(r).catch(console.error);
      FirestoreSettings.save(setts).catch(console.error);

      logActivity('DATA_RESTORED', 'SYSTEM', 'system_restore', 'Restored library database from backup archive');
      addToast({ type: 'success', title: 'Backup Restored', message: 'Database successfully imported and synced.' });
    } else {
      addToast({ type: 'error', title: 'Import Failed', message: res.error });
    }
    return res;
  };

  const exportBackupData = () => {
    logActivity('DATA_EXPORTED', 'SYSTEM', 'system_export', 'Exported full library database JSON backup');
    const backup = {
      version: '2.0',
      libraryId: currentLibraryId,
      libraryName: currentLibrary?.name || settings.libraryName,
      exportedAt: new Date().toISOString(),
      books,
      members,
      loans,
      reservations,
      fines,
      users,
      settings,
      logs,
    };
    return JSON.stringify(backup, null, 2);
  };

  return (
    <AppContext.Provider
      value={{
        auth,
        firestore,
        storage,
        books,
        members,
        loans,
        reservations,
        fines,
        users,
        settings,
        logs,
        currentUser,
        toasts,
        metrics,
        language,
        setLanguage,
        addToast,
        removeToast,
        setCurrentUserRole,
        hasPermission,
        addBook,
        updateBook,
        archiveBook,
        restoreBook,
        addMember,
        updateMember,
        updateMemberStatus,
        issueBook,
        returnBook,
        renewLoan,
        createReservation,
        updateReservationStatus,
        cancelReservation,
        collectFinePayment,
        waiveFine,
        updateSettings,
        addUser,
        updateUserRole,
        toggleUserStatus,
        importBackupData,
        exportBackupData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
