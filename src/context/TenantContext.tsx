import React, { createContext, useContext, useState, useEffect, useRef, ReactNode, useMemo, useCallback } from 'react';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  firestore,
  provisionFirebaseAuthUser,
  sanitizeForFirestore,
} from '../services/firebase';
import { useAuth } from './AuthContext';
import {
  LibraryTenant,
  LibraryStatus,
  LibraryPlan,
  SuperAdminStats,
  SubscriptionPlan,
  LibrarySubscription,
  SubscriptionPayment,
  SubscriptionStatus,
  AccessRestrictions,
  PlatformSaaSConfig,
  ActivityLog,
  PaymentMethod,
} from '../types';

export interface RegisterLibraryPayload {
  name: string;
  code: string;
  ownerName: string;
  ownerEmail: string;
  ownerUid?: string;
  phone: string;
  password?: string;
  plan: LibraryPlan;
  subscriptionPlanId?: string;
  status?: LibraryStatus;
  address?: string;
  city?: string;
  state?: string;
}

export interface TenantAccessState {
  accountStatus: LibraryStatus;
  subscriptionStatus: SubscriptionStatus;
  isSuspended: boolean;
  isPending: boolean;
  isExpired: boolean;
  isCancelled: boolean;
  isRestricted: boolean;
  daysRemaining: number | null;
  restrictionTitle: string;
  restrictionMessage: string;
  restrictions: AccessRestrictions;
}

export interface LibraryInspectSummary {
  staffCount: number;
  totalStudents: number;
  rrStudentsCount: number;
  borrowerMembersCount: number;
  totalBooks: number;
  totalBookCopies: number;
  occupiedSeats: number;
  totalSeats: number;
  feeCollectedTotal: number;
  pendingFeesTotal: number;
  activeLoansCount: number;
  lastActivityAt?: string;
}

interface TenantContextType {
  libraries: LibraryTenant[];
  subscriptionPlans: SubscriptionPlan[];
  subscriptions: LibrarySubscription[];
  subscriptionPayments: SubscriptionPayment[];
  platformLogs: ActivityLog[];
  platformConfig: PlatformSaaSConfig;
  currentLibrary: LibraryTenant | null;
  currentSubscription: LibrarySubscription | null;
  currentLibraryId: string;
  loading: boolean;
  tenantError: string | null;
  retryTenantResolution: () => void;
  isSuperAdmin: boolean;
  isSuspended: boolean;
  isViewingAsTenant: boolean;
  tenantAccess: TenantAccessState;
  superAdminStats: SuperAdminStats;
  switchLibrary: (libraryId: string | null) => void;
  registerLibrary: (
    payload: RegisterLibraryPayload
  ) => Promise<{ success: boolean; libraryId?: string; error?: string }>;
  updateLibraryStatus: (
    libraryId: string,
    status: LibraryStatus,
    reason?: string
  ) => Promise<void>;
  updateLibraryDetails: (libraryId: string, updates: Partial<LibraryTenant>) => Promise<void>;
  exportLibraryBundle: (libraryId: string) => Promise<string>;
  deleteLibrary: (libraryId: string) => Promise<void>;
  returnToSuperAdminHQ: () => void;

  // SaaS Plan CRUD
  saveSubscriptionPlan: (
    plan: Omit<SubscriptionPlan, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<{ success: boolean; error?: string }>;
  toggleSubscriptionPlanStatus: (planId: string) => Promise<void>;

  // Subscription Lifecycle
  assignOrChangeSubscription: (params: {
    libraryId: string;
    planId: string;
    startDate: string;
    expiryDate?: string;
    status?: SubscriptionStatus;
    paymentStatus?: LibrarySubscription['paymentStatus'];
    mode?: 'assign' | 'upgrade' | 'downgrade';
  }) => Promise<{ success: boolean; error?: string }>;
  renewSubscription: (
    subscriptionId: string,
    customDurationDays?: number
  ) => Promise<{ success: boolean; error?: string }>;
  cancelSubscription: (subscriptionId: string, reason: string) => Promise<void>;
  updateSubscriptionRestrictions: (
    subscriptionId: string,
    restrictions: AccessRestrictions
  ) => Promise<void>;

  // Subscription Payments & Invoices
  recordSubscriptionPayment: (params: {
    libraryId: string;
    subscriptionId?: string;
    planId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    paymentStatus: SubscriptionPayment['paymentStatus'];
    paymentDate: string;
    periodStart: string;
    periodEnd: string;
    transactionReference?: string;
    paymentGateway?: SubscriptionPayment['paymentGateway'];
    notes?: string;
  }) => Promise<{ success: boolean; payment?: SubscriptionPayment; error?: string }>;
  updateSubscriptionPaymentStatus: (
    paymentId: string,
    status: SubscriptionPayment['paymentStatus']
  ) => Promise<void>;

  // Platform Config & Library Inspection
  updatePlatformConfig: (updates: Partial<PlatformSaaSConfig>) => Promise<void>;
  fetchLibraryAuditSummary: (libraryId: string) => Promise<LibraryInspectSummary>;
  logPlatformAction: (
    action: ActivityLog['action'],
    entityType: ActivityLog['entityType'],
    entityId: string,
    description: string,
    targetLibraryId?: string
  ) => Promise<void>;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

const BOOTSTRAPPED_SUPER_ADMIN_EMAILS = ['admin@librarypro.com'];

const DEFAULT_RESTRICTIONS: AccessRestrictions = {
  allowReadOnly: true,
  blockBookIssues: true,
  blockStudentAdmissions: true,
  blockSeatChanges: true,
  blockFeeCollection: true,
  blockStaffChanges: true,
};

const DEFAULT_PLATFORM_CONFIG: PlatformSaaSConfig = {
  id: 'saas_config',
  defaultExpiredRestrictions: DEFAULT_RESTRICTIONS,
  expiryReminderDaysBefore: 7,
  allowSelfServeActivation: true,
  supportEmail: 'admin@librarypro.com',
  supportPhone: '+91 98000 00000',
  companyName: 'LibraryPro SaaS Cloud Pvt. Ltd.',
  companyAddress: 'Tech Park, Sector 62, Noida, UP, India',
  gstNumber: '',
  updatedAt: new Date().toISOString(),
};

const DEFAULT_SAAS_PLANS: SubscriptionPlan[] = [
  {
    id: 'saas_plan_monthly',
    name: 'Monthly Plan',
    billingCycle: 'monthly',
    price: 499,
    durationDays: 30,
    features: [
      '105+ Reading Room Desks',
      'Up to 5,000 Catalog Books',
      'Up to 500 Active Students',
      'Up to 5 Staff Accounts',
      'INR Fee Receipts & Attendance',
    ],
    maxStaff: 5,
    maxStudents: 500,
    maxSeats: 150,
    maxBooks: 5000,
    tierKey: 'starter',
    status: 'active',
    description: 'Flexible monthly SaaS license for growing libraries and study halls.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'saas_plan_quarterly',
    name: 'Quarterly Plan',
    billingCycle: 'quarterly',
    price: 1299,
    durationDays: 90,
    features: [
      '120+ Reading Room Desks',
      'Up to 20,000 Catalog Books',
      'Up to 1,500 Active Students',
      'Up to 12 Staff Accounts',
      'Full Export, ID Cards & Reports',
    ],
    maxStaff: 12,
    maxStudents: 1500,
    maxSeats: 300,
    maxBooks: 20000,
    tierKey: 'pro',
    status: 'active',
    description: '3-month value plan ideal for multi-shift study centers.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'saas_plan_half_yearly',
    name: 'Half-Yearly Plan',
    billingCycle: 'half_yearly',
    price: 2399,
    durationDays: 180,
    features: [
      '150+ Reading Room Desks',
      'Up to 35,000 Catalog Books',
      'Up to 3,000 Active Students',
      'Up to 20 Staff Accounts',
      'Priority Cloud Backup & Analytics',
    ],
    maxStaff: 20,
    maxStudents: 3000,
    maxSeats: 600,
    maxBooks: 35000,
    tierKey: 'pro',
    status: 'active',
    description: '6-month plan with discounted per-month SaaS billing.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'saas_plan_yearly',
    name: 'Yearly Plan',
    billingCycle: 'yearly',
    price: 4499,
    durationDays: 365,
    features: [
      'Unlimited / 150+ Reading Room Desks',
      'Up to 50,000 Catalog Books',
      'Up to 10,000 Active Students',
      'Up to 50 Staff Accounts',
      'Annual Audit Logs & Dedicated Support',
    ],
    maxStaff: 50,
    maxStudents: 10000,
    maxSeats: 2000,
    maxBooks: 50000,
    tierKey: 'enterprise',
    status: 'active',
    description: 'Best annual savings for large campuses and multi-floor reading halls.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

function addDaysToYmd(startDateYmd: string, days: number): string {
  const dt = new Date(startDateYmd || new Date().toISOString().split('T')[0]);
  dt.setDate(dt.getDate() + Math.max(1, days));
  return dt.toISOString().split('T')[0];
}

function daysDiffFromToday(targetYmd?: string): number | null {
  if (!targetYmd) return null;
  const todayStr = new Date().toISOString().split('T')[0];
  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
  const targetMs = new Date(`${targetYmd.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(targetMs)) return null;
  return Math.ceil((targetMs - todayMs) / (1000 * 60 * 60 * 24));
}

export const TenantProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [libraries, setLibraries] = useState<LibraryTenant[]>([]);
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlan[]>(DEFAULT_SAAS_PLANS);
  const [subscriptions, setSubscriptions] = useState<LibrarySubscription[]>([]);
  const [subscriptionPayments, setSubscriptionPayments] = useState<SubscriptionPayment[]>([]);
  const [platformLogs, setPlatformLogs] = useState<ActivityLog[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformSaaSConfig>(DEFAULT_PLATFORM_CONFIG);
  const [userAssignedLibraryId, setUserAssignedLibraryId] = useState<string | null>(null);
  const [userAccountStatus, setUserAccountStatus] = useState<string | null>(null);
  const [resolvedUserUid, setResolvedUserUid] = useState<string | null>(null);
  const [tenantError, setTenantError] = useState<string | null>(null);
  const [resolutionNonce, setResolutionNonce] = useState<number>(0);
  const autoProvisionedUidsRef = useRef<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [activeLibraryId, setActiveLibraryId] = useState<string>(() => {
    return localStorage.getItem('librarypro_active_library_id') || '';
  });
  const [isViewingAsTenant, setIsViewingAsTenant] = useState<boolean>(false);

  const retryTenantResolution = useCallback(() => {
    if (user?.uid) {
      autoProvisionedUidsRef.current.delete(user.uid);
    }
    setTenantError(null);
    setResolutionNonce((n) => n + 1);
  }, [user?.uid]);

  const isSuperAdmin = useMemo(() => {
    if (!user || !user.email) return false;
    const email = user.email.toLowerCase().trim();
    return BOOTSTRAPPED_SUPER_ADMIN_EMAILS.some((adminEmail) => adminEmail.toLowerCase() === email);
  }, [user]);

  const isUserDocReady = !user || isSuperAdmin || resolvedUserUid === user.uid;

  // 1. Public/Authenticated Plan Catalog + Platform Config listeners
  useEffect(() => {
    const plansSource = isSuperAdmin
      ? collection(firestore, 'subscriptionPlans')
      : query(collection(firestore, 'subscriptionPlans'), where('status', '==', 'active'));

    const unsubPlans = onSnapshot(
      plansSource,
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({ ...(d.data() as SubscriptionPlan), id: d.id }));
          list.sort((a, b) => (a.price || 0) - (b.price || 0));
          setSubscriptionPlans(list);
        } else {
          setSubscriptionPlans(DEFAULT_SAAS_PLANS);
        }
      },
      (err) => {
        console.warn('subscriptionPlans listener info:', err?.code || err?.message);
      }
    );

    if (!user) {
      return () => {
        unsubPlans();
      };
    }

    const unsubConfig = onSnapshot(
      doc(firestore, 'platform_settings', 'saas_config'),
      (snap) => {
        if (snap.exists()) {
          setPlatformConfig({ ...(snap.data() as PlatformSaaSConfig), id: snap.id });
        }
      },
      (err) => {
        console.warn('platform_settings listener info:', err?.code || err?.message);
      }
    );

    return () => {
      unsubPlans();
      unsubConfig();
    };
  }, [user, isSuperAdmin]);

  // Seed default SaaS subscription plans into Firestore once when Super Admin opens HQ and collection is empty
  useEffect(() => {
    if (!user || !isSuperAdmin) return;
    const ensurePlansAndConfig = async () => {
      try {
        const snap = await getDocs(collection(firestore, 'subscriptionPlans'));
        if (snap.empty) {
          const batch = writeBatch(firestore);
          for (const plan of DEFAULT_SAAS_PLANS) {
            batch.set(doc(firestore, 'subscriptionPlans', plan.id), sanitizeForFirestore(plan));
          }
          await batch.commit();
        }
        const cfgSnap = await getDoc(doc(firestore, 'platform_settings', 'saas_config'));
        if (!cfgSnap.exists()) {
          await setDoc(
            doc(firestore, 'platform_settings', 'saas_config'),
            sanitizeForFirestore(DEFAULT_PLATFORM_CONFIG)
          );
        }
      } catch (err) {
        console.warn('Super Admin plan bootstrap warning:', err);
      }
    };
    void ensurePlansAndConfig();
  }, [user, isSuperAdmin]);

  // 2. Resolve signed-in user's assigned libraryId from /users/{uid}
  useEffect(() => {
    if (!user || isSuperAdmin) {
      setUserAssignedLibraryId(null);
      setUserAccountStatus(null);
      setResolvedUserUid(null);
      setTenantError(null);
      return;
    }

    setUserAssignedLibraryId(null);
    setUserAccountStatus(null);
    setTenantError(null);

    const targetUid = user.uid;
    const unsubUser = onSnapshot(
      doc(firestore, 'users', targetUid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as any;
          if (data?.libraryId && data.libraryId !== 'platform_hq') {
            setUserAssignedLibraryId(data.libraryId);
          } else {
            setUserAssignedLibraryId(null);
          }
          setUserAccountStatus(data?.status || null);
        } else {
          setUserAssignedLibraryId(null);
          setUserAccountStatus(null);
        }
        setResolvedUserUid(targetUid);
      },
      (err) => {
        console.warn('User tenant resolution info:', err?.code || err?.message);
        setResolvedUserUid(targetUid);
      }
    );
    return () => unsubUser();
  }, [user, isSuperAdmin]);

  // 3. Libraries & Subscriptions listeners — STRICTLY scoped by role!
  useEffect(() => {
    if (!user) {
      setLibraries([]);
      setSubscriptions([]);
      setSubscriptionPayments([]);
      setPlatformLogs([]);
      setTenantError(null);
      setLoading(false);
      return;
    }

    if (!isSuperAdmin && !isUserDocReady) {
      setLoading(true);
      return;
    }

    setLoading(true);
    setTenantError(null);

    if (isSuperAdmin) {
      const unsubLibs = onSnapshot(
        collection(firestore, 'libraries'),
        (snapshot) => {
          const loaded: LibraryTenant[] = snapshot.docs.map((d) => ({
            ...(d.data() as LibraryTenant),
            id: d.id,
          }));
          loaded.sort(
            (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
          );
          setLibraries(loaded);
          setLoading(false);
        },
        (error) => {
          console.error('Super Admin libraries listener error:', error);
          setLoading(false);
        }
      );

      const unsubSubs = onSnapshot(
        collection(firestore, 'subscriptions'),
        (snap) => {
          const loaded = snap.docs.map((d) => ({
            ...(d.data() as LibrarySubscription),
            id: d.id,
          }));
          setSubscriptions(loaded);
        },
        (err) => console.warn('subscriptions listener warning:', err)
      );

      const unsubSubPayments = onSnapshot(
        collection(firestore, 'subscriptionPayments'),
        (snap) => {
          const loaded = snap.docs.map((d) => ({
            ...(d.data() as SubscriptionPayment),
            id: d.id,
          }));
          loaded.sort(
            (a, b) =>
              new Date(b.paymentDate || b.createdAt).getTime() -
              new Date(a.paymentDate || a.createdAt).getTime()
          );
          setSubscriptionPayments(loaded);
        },
        (err) => console.warn('subscriptionPayments listener warning:', err)
      );

      const unsubLogs = onSnapshot(
        collection(firestore, 'activity_logs'),
        (snap) => {
          const loaded = snap.docs.map((d) => ({ ...(d.data() as ActivityLog), id: d.id }));
          loaded.sort(
            (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
          );
          setPlatformLogs(loaded);
        },
        (err) => console.warn('platformLogs listener warning:', err)
      );

      return () => {
        unsubLibs();
        unsubSubs();
        unsubSubPayments();
        unsubLogs();
      };
    } else {
      // Tenant User (Owner / Staff): Resolve via direct doc, ownerUid, or ownerEmail, and auto-provision if none exists
      let cancelled = false;
      let unsubLibDoc: (() => void) | null = null;

      const subscribeToSingleLibraryDoc = (libId: string) => {
        if (cancelled) return;
        unsubLibDoc = onSnapshot(
          doc(firestore, 'libraries', libId),
          (docSnap) => {
            if (cancelled) return;
            if (docSnap.exists()) {
              setLibraries([{ ...(docSnap.data() as LibraryTenant), id: docSnap.id }]);
            } else {
              setLibraries([]);
            }
            setLoading(false);
          },
          (error) => {
            if (cancelled) return;
            console.warn('Tenant library doc listener warning:', error?.code || error?.message);
            setLoading(false);
          }
        );
      };

      const resolveTenantLibrary = async () => {
        try {
          if (userAccountStatus === 'inactive') {
            if (!cancelled) {
              setLibraries([]);
              setTenantError('This user account is marked inactive. Please contact your library owner.');
              setLoading(false);
            }
            return;
          }

          // 1. Direct lookup using /users/{uid}.libraryId (works for both owners and staff via rules)
          if (userAssignedLibraryId) {
            try {
              const directSnap = await getDoc(doc(firestore, 'libraries', userAssignedLibraryId));
              if (!cancelled && directSnap.exists()) {
                subscribeToSingleLibraryDoc(directSnap.id);
                return;
              }
            } catch (err) {
              console.warn('Direct assigned library lookup warning:', err);
            }
          }

          // 2. Fallback lookup by ownerUid
          try {
            const byUidSnap = await getDocs(
              query(collection(firestore, 'libraries'), where('ownerUid', '==', user.uid))
            );
            if (!cancelled && !byUidSnap.empty) {
              subscribeToSingleLibraryDoc(byUidSnap.docs[0].id);
              return;
            }
          } catch (err) {
            console.warn('Owner UID library lookup warning:', err);
          }

          // 3. Fallback lookup by ownerEmail
          const normalizedEmail = (user.email || '').toLowerCase().trim();
          if (normalizedEmail) {
            try {
              const byEmailSnap = await getDocs(
                query(collection(firestore, 'libraries'), where('ownerEmail', '==', normalizedEmail))
              );
              if (!cancelled && !byEmailSnap.empty) {
                subscribeToSingleLibraryDoc(byEmailSnap.docs[0].id);
                return;
              }
            } catch (err) {
              console.warn('Owner email library lookup warning:', err);
            }
          }

          // 4. No library exists yet for this signed-in account — auto-provision cleanly so dashboard opens directly
          if (!cancelled && normalizedEmail && !autoProvisionedUidsRef.current.has(user.uid)) {
            autoProvisionedUidsRef.current.add(user.uid);
            const rawDisplay = user.displayName?.trim() || '';
            const emailPrefix = (normalizedEmail.split('@')[0] || 'Library')
              .replace(/[^a-zA-Z0-9 ]/g, ' ')
              .trim();
            const ownerName = rawDisplay || emailPrefix || 'Library Owner';
            const libName = rawDisplay
              ? `${rawDisplay}'s Library`
              : `${emailPrefix || 'My'} Library & Reading Room`;
            const codeBase = (ownerName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'LIB').toUpperCase();
            const libCode = `${codeBase}-${user.uid.slice(0, 4).toUpperCase()}`;
            const defaultPlan =
              subscriptionPlans.find((p) => p.status === 'active') ||
              subscriptionPlans[0] ||
              DEFAULT_SAAS_PLANS[0];

            const provisionRes = await registerLibrary({
              name: libName,
              code: libCode,
              ownerName,
              ownerEmail: normalizedEmail,
              ownerUid: user.uid,
              phone: user.phoneNumber || '',
              address: 'Main Campus',
              plan: (defaultPlan?.tierKey || 'pro') as LibraryPlan,
              subscriptionPlanId: defaultPlan?.id,
            });

            if (cancelled) return;

            if (provisionRes.success && provisionRes.libraryId) {
              subscribeToSingleLibraryDoc(provisionRes.libraryId);
              return;
            }

            setTenantError(provisionRes.error || 'Could not initialize your library workspace.');
            setLoading(false);
            return;
          }

          if (!cancelled) {
            setLoading(false);
          }
        } catch (err: any) {
          if (!cancelled) {
            console.warn('Tenant library resolution warning:', err);
            setTenantError(err?.message || 'Unable to load library workspace.');
            setLoading(false);
          }
        }
      };

      void resolveTenantLibrary();

      return () => {
        cancelled = true;
        if (unsubLibDoc) {
          unsubLibDoc();
        }
      };
    }
  }, [user, isSuperAdmin, userAssignedLibraryId, userAccountStatus, isUserDocReady, resolutionNonce]);

  // Real aggregate metrics across tenants — ONLY when isSuperAdmin is true!
  const [globalCounts, setGlobalCounts] = useState({
    books: 0,
    students: 0,
    seats: 0,
    revenue: 0,
  });

  useEffect(() => {
    if (!user || !isSuperAdmin) {
      setGlobalCounts({ books: 0, students: 0, seats: 0, revenue: 0 });
      return;
    }

    const unsubStudents = onSnapshot(
      collection(firestore, 'rr_students'),
      (snap) => setGlobalCounts((prev) => ({ ...prev, students: snap.size })),
      (err) => console.warn('rr_students global count warning:', err)
    );

    const unsubBooks = onSnapshot(
      collection(firestore, 'books'),
      (snap) => {
        let totalCopies = 0;
        snap.forEach((d) => {
          totalCopies += Number(d.data().totalCopies) || 1;
        });
        setGlobalCounts((prev) => ({ ...prev, books: totalCopies }));
      },
      (err) => console.warn('books global count warning:', err)
    );

    const unsubSeats = onSnapshot(
      collection(firestore, 'rr_seats'),
      (snap) => setGlobalCounts((prev) => ({ ...prev, seats: snap.size })),
      (err) => console.warn('rr_seats global count warning:', err)
    );

    const unsubPayments = onSnapshot(
      collection(firestore, 'rr_payments'),
      (snap) => {
        let sum = 0;
        snap.forEach((d) => {
          sum += Number(d.data().amount) || 0;
        });
        setGlobalCounts((prev) => ({ ...prev, revenue: sum }));
      },
      (err) => console.warn('rr_payments global count warning:', err)
    );

    return () => {
      unsubStudents();
      unsubBooks();
      unsubSeats();
      unsubPayments();
    };
  }, [user, isSuperAdmin]);

  // Determine current active library
  const currentLibrary = useMemo(() => {
    if (libraries.length === 0) return null;

    if (user && !isSuperAdmin) {
      if (userAssignedLibraryId) {
        const byUidLib = libraries.find((l) => l.id === userAssignedLibraryId);
        if (byUidLib) return byUidLib;
      }
      if (user.email) {
        const email = user.email.toLowerCase().trim();
        const ownedLib = libraries.find((lib) => lib.ownerEmail?.toLowerCase() === email);
        if (ownedLib) return ownedLib;
      }
    }

    const found = libraries.find((l) => l.id === activeLibraryId);
    return found || libraries[0] || null;
  }, [libraries, activeLibraryId, user, isSuperAdmin, userAssignedLibraryId]);

  const currentLibraryId = currentLibrary?.id || userAssignedLibraryId || '';

  // Auto-link /users/{uid} with libraryId if an owner signed in (e.g. Google Sign-In or legacy library) without a tenant link
  useEffect(() => {
    if (!user || isSuperAdmin || !currentLibrary) return;
    if (userAssignedLibraryId === currentLibrary.id) return;

    const normalizedEmail = (user.email || '').toLowerCase().trim();
    const isMatchedOwner =
      currentLibrary.ownerUid === user.uid ||
      (normalizedEmail !== '' && currentLibrary.ownerEmail?.toLowerCase().trim() === normalizedEmail);

    if (!isMatchedOwner) return;

    const syncOwnerUserDoc = async () => {
      try {
        await setDoc(
          doc(firestore, 'users', user.uid),
          sanitizeForFirestore({
            id: user.uid,
            libraryId: currentLibrary.id,
            email: normalizedEmail || currentLibrary.ownerEmail,
            displayName: user.displayName || currentLibrary.ownerName,
            role: 'OWNER',
            status: 'active',
          }),
          { merge: true }
        );
        setUserAssignedLibraryId(currentLibrary.id);
      } catch (err) {
        console.warn('Owner tenant user-doc sync info:', err);
      }
    };
    void syncOwnerUserDoc();
  }, [user, isSuperAdmin, currentLibrary, userAssignedLibraryId]);

  // Subscribe to current library's subscription + subscription payments when signed in as a Library Owner/Staff
  useEffect(() => {
    if (!user || isSuperAdmin || !currentLibraryId) return;

    const subQ = query(
      collection(firestore, 'subscriptions'),
      where('libraryId', '==', currentLibraryId)
    );
    const unsubSub = onSnapshot(
      subQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as LibrarySubscription), id: d.id }));
        setSubscriptions(list);
      },
      (err) => console.warn('Tenant subscription listener warning:', err)
    );

    const payQ = query(
      collection(firestore, 'subscriptionPayments'),
      where('libraryId', '==', currentLibraryId)
    );
    const unsubPay = onSnapshot(
      payQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as SubscriptionPayment), id: d.id }));
        list.sort(
          (a, b) =>
            new Date(b.paymentDate || b.createdAt).getTime() -
            new Date(a.paymentDate || a.createdAt).getTime()
        );
        setSubscriptionPayments(list);
      },
      (err) => console.warn('Tenant subscriptionPayments listener warning:', err)
    );

    return () => {
      unsubSub();
      unsubPay();
    };
  }, [user, isSuperAdmin, currentLibraryId]);

  const currentSubscription = useMemo<LibrarySubscription | null>(() => {
    if (!currentLibraryId) return null;
    const matches = subscriptions.filter((s) => s.libraryId === currentLibraryId);
    if (matches.length === 0) return null;
    return (
      matches.find((s) => s.id === currentLibrary?.subscriptionId) ||
      matches.sort(
        (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      )[0]
    );
  }, [subscriptions, currentLibraryId, currentLibrary]);

  // Evaluate tenant access control & configured restrictions
  const tenantAccess = useMemo<TenantAccessState>(() => {
    const accountStatus: LibraryStatus = currentLibrary?.status || 'active';
    const rawExpiry =
      currentSubscription?.expiryDate || currentLibrary?.subscriptionExpiryDate || '';
    const daysRemaining = daysDiffFromToday(rawExpiry);
    const rawSubStatus: SubscriptionStatus =
      currentSubscription?.status || currentLibrary?.subscriptionStatus || 'active';

    const effectiveSubStatus: SubscriptionStatus =
      rawSubStatus === 'cancelled'
        ? 'cancelled'
        : rawSubStatus === 'pending'
        ? 'pending'
        : rawSubStatus === 'expired' || (daysRemaining !== null && daysRemaining < 0)
        ? 'expired'
        : 'active';

    const isSuspended = accountStatus === 'suspended';
    const isPending = accountStatus === 'pending' || effectiveSubStatus === 'pending';
    const isCancelled = effectiveSubStatus === 'cancelled';
    const isExpired = effectiveSubStatus === 'expired';
    const isRestricted = !isSuperAdmin && (isSuspended || isPending || isExpired || isCancelled);

    const configuredRestrictions: AccessRestrictions =
      currentSubscription?.restrictions ||
      platformConfig.defaultExpiredRestrictions ||
      DEFAULT_RESTRICTIONS;

    let restrictionTitle = '';
    let restrictionMessage = '';

    if (isSuspended) {
      restrictionTitle = 'Account Suspended';
      restrictionMessage =
        currentLibrary?.suspendedReason ||
        'This library account has been suspended by the platform administrator. You can view your subscription & account status in read-only mode.';
    } else if (isPending) {
      restrictionTitle = 'Account Pending Verification';
      restrictionMessage =
        'Your library account or subscription activation is pending administrator approval. Management write operations are paused until activated.';
    } else if (isCancelled) {
      restrictionTitle = 'Subscription Cancelled';
      restrictionMessage =
        currentSubscription?.cancelReason ||
        'Your SaaS subscription has been cancelled. Renew or contact platform support to restore full operations.';
    } else if (isExpired) {
      restrictionTitle = 'Subscription Expired';
      restrictionMessage = `Your subscription expired on ${rawExpiry}. Configured access restrictions are active until renewed.`;
    }

    const activeRestrictions: AccessRestrictions = isSuspended
      ? {
          allowReadOnly: true,
          blockBookIssues: true,
          blockStudentAdmissions: true,
          blockSeatChanges: true,
          blockFeeCollection: true,
          blockStaffChanges: true,
        }
      : isRestricted
      ? configuredRestrictions
      : {
          allowReadOnly: false,
          blockBookIssues: false,
          blockStudentAdmissions: false,
          blockSeatChanges: false,
          blockFeeCollection: false,
          blockStaffChanges: false,
        };

    return {
      accountStatus,
      subscriptionStatus: effectiveSubStatus,
      isSuspended,
      isPending,
      isExpired,
      isCancelled,
      isRestricted,
      daysRemaining,
      restrictionTitle,
      restrictionMessage,
      restrictions: activeRestrictions,
    };
  }, [currentLibrary, currentSubscription, platformConfig, isSuperAdmin]);

  const isSuspended = tenantAccess.isSuspended;

  const switchLibrary = (libraryId: string | null) => {
    if (!libraryId) {
      setIsViewingAsTenant(false);
      return;
    }
    setActiveLibraryId(libraryId);
    localStorage.setItem('librarypro_active_library_id', libraryId);
    if (isSuperAdmin) {
      setIsViewingAsTenant(true);
    }
  };

  const returnToSuperAdminHQ = () => {
    setIsViewingAsTenant(false);
  };

  const logPlatformAction = useCallback(
    async (
      action: ActivityLog['action'],
      entityType: ActivityLog['entityType'],
      entityId: string,
      description: string,
      targetLibraryId: string = 'platform_hq'
    ) => {
      try {
        const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const entry: ActivityLog = {
          id: logId,
          libraryId: targetLibraryId,
          scope: targetLibraryId === 'platform_hq' || isSuperAdmin ? 'PLATFORM' : 'TENANT',
          userId: auth.currentUser?.uid || 'system',
          userName:
            auth.currentUser?.displayName ||
            auth.currentUser?.email?.split('@')[0] ||
            'Platform Admin',
          userRole: isSuperAdmin ? 'SUPER_ADMIN' : 'OWNER',
          action,
          entityType,
          entityId,
          description,
          timestamp: new Date().toISOString(),
        };
        await setDoc(doc(firestore, 'activity_logs', logId), sanitizeForFirestore(entry));
      } catch (err) {
        console.warn('Failed to write audit log:', err);
      }
    },
    [isSuperAdmin]
  );

  // Register a brand new library tenant (Public Registration OR Super Admin HQ)
  const registerLibrary = async (payload: RegisterLibraryPayload) => {
    try {
      const normalizedEmail = payload.ownerEmail.trim().toLowerCase();
      if (normalizedEmail === 'admin@librarypro.com') {
        return {
          success: false,
          error: 'admin@librarypro.com is reserved for the platform Super Admin.',
        };
      }

      const slug = payload.code.toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'lib';
      const libraryId = `lib_${slug}_${Date.now()}`;

      // If Super Admin creates a library from HQ with a password, provision Firebase Auth via secondary app
      let ownerUid = payload.ownerUid || (!isSuperAdmin ? auth.currentUser?.uid : '') || `pending_owner_${libraryId}`;
      if (isSuperAdmin && payload.password) {
        const authRes = await provisionFirebaseAuthUser(
          normalizedEmail,
          payload.password,
          payload.ownerName.trim()
        );
        if (authRes.error) {
          return { success: false, error: authRes.error };
        }
        if (authRes.uid) {
          ownerUid = authRes.uid;
        }
      }

      // Resolve selected SaaS Plan
      const selectedPlan =
        subscriptionPlans.find((p) => p.id === payload.subscriptionPlanId) ||
        subscriptionPlans.find((p) => p.tierKey === payload.plan && p.status === 'active') ||
        subscriptionPlans[0] ||
        DEFAULT_SAAS_PLANS[0];

      const tierKey: LibraryPlan = selectedPlan.tierKey || payload.plan || 'pro';
      const initialSeatCount =
        tierKey === 'enterprise' ? 150 : tierKey === 'pro' ? 120 : 105;

      const todayYmd = new Date().toISOString().split('T')[0];
      const expiryYmd = addDaysToYmd(todayYmd, selectedPlan.durationDays || 30);
      const subscriptionId = `sub_${libraryId}`;
      const accountStatus: LibraryStatus = payload.status || 'active';
      const subStatus: SubscriptionStatus = accountStatus === 'pending' ? 'pending' : 'active';
      const nowIso = new Date().toISOString();

      const newLib: LibraryTenant = {
        id: libraryId,
        name: payload.name.trim(),
        code: payload.code.trim().toUpperCase(),
        ownerName: payload.ownerName.trim(),
        ownerEmail: normalizedEmail,
        ownerUid,
        phone: payload.phone.trim(),
        address: payload.address?.trim() || '',
        city: payload.city?.trim() || '',
        state: payload.state?.trim() || '',
        plan: tierKey,
        status: accountStatus,
        subscriptionId,
        planId: selectedPlan.id,
        planName: selectedPlan.name,
        subscriptionStatus: subStatus,
        subscriptionStartDate: todayYmd,
        subscriptionExpiryDate: expiryYmd,
        maxSeats: Math.max(selectedPlan.maxSeats || 1000, 1000),
        maxBooks: selectedPlan.maxBooks || 20000,
        maxStaff: selectedPlan.maxStaff || 10,
        maxStudents: selectedPlan.maxStudents || 1500,
        seatCapacityConfigured: true,
        lastActivityAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // 1. Create library record in Firestore
      await setDoc(doc(firestore, 'libraries', libraryId), sanitizeForFirestore(newLib));

      // 2. Create/update owner user profile with libraryId immediately so subsequent tenant-scoped writes pass Firestore Security Rules
      const ownerUser = {
        id: ownerUid,
        libraryId,
        email: newLib.ownerEmail,
        displayName: newLib.ownerName,
        role: 'OWNER',
        status: 'active',
        createdAt: nowIso,
      };
      await setDoc(doc(firestore, 'users', ownerUid), sanitizeForFirestore(ownerUser), {
        merge: true,
      });

      // 3. Create subscription record
      const newSub: LibrarySubscription = {
        id: subscriptionId,
        libraryId,
        libraryName: newLib.name,
        libraryCode: newLib.code,
        planId: selectedPlan.id,
        planName: selectedPlan.name,
        billingCycle: selectedPlan.billingCycle,
        price: selectedPlan.price,
        status: subStatus,
        paymentStatus: 'pending',
        startDate: todayYmd,
        expiryDate: expiryYmd,
        autoRenew: true,
        restrictions: platformConfig.defaultExpiredRestrictions || DEFAULT_RESTRICTIONS,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestore, 'subscriptions', subscriptionId), sanitizeForFirestore(newSub));

      // 4. Initialize default library settings for this tenant (INR)
      const defaultSettings = {
        id: `settings_${libraryId}`,
        libraryId,
        libraryName: newLib.name,
        institutionName: newLib.name,
        branchCode: newLib.code,
        email: newLib.ownerEmail,
        phone: newLib.phone,
        address: newLib.address || newLib.city || 'Main Campus',
        website: `https://${slug}.librarypro.cloud`,
        currency: 'INR',
        currencySymbol: '₹',
        defaultLoanPeriodDays: 14,
        facultyLoanPeriodDays: 30,
        maxBooksStudent: 3,
        maxBooksFaculty: 10,
        maxBooksGeneral: 2,
        gracePeriodDays: 2,
        finePerDay: 5,
        maxFineBeforeBlock: 200,
        maxRenewalsAllowed: 2,
        receiptHeader: `${newLib.name}\nOfficial Library & Reading Room Receipt`,
        receiptFooter: 'Thank you for keeping our library quiet, clean and studious.',
        autoSendEmailAlerts: true,
      };
      await setDoc(
        doc(firestore, 'settings', `settings_${libraryId}`),
        sanitizeForFirestore(defaultSettings)
      );

      // 5. Seed initial 100+ seats for the new library's reading room in a single batch
      const seatBatch = writeBatch(firestore);
      for (let i = 1; i <= initialSeatCount; i++) {
        const seatNo = `S-${i.toString().padStart(2, '0')}`;
        const floor = i <= 60 ? 'Ground Floor' : i <= 110 ? '1st Floor' : '2nd Floor';
        const section =
          i <= 60 ? 'AC Main Hall' : i <= 110 ? 'Silent Reading Zone' : 'Exam Prep Wing';
        const seatDoc = {
          id: `seat_${libraryId}_${i}`,
          libraryId,
          seatNumber: seatNo,
          floor,
          section,
          status: 'available',
          hasSocket: true,
          hasLight: true,
        };
        seatBatch.set(doc(firestore, 'rr_seats', seatDoc.id), sanitizeForFirestore(seatDoc));
      }
      await seatBatch.commit();

      // 6. Seed standard reading room fee plans for the new library (INR)
      const rrPlans = [
        {
          id: `plan_${libraryId}_daily`,
          libraryId,
          name: 'Daily Pass',
          planType: 'daily',
          durationDays: 1,
          fee: 100,
          description: '1-Day seat pass with Wi-Fi & power outlet',
          isActive: true,
        },
        {
          id: `plan_${libraryId}_monthly`,
          libraryId,
          name: 'Monthly Study Pass',
          planType: 'monthly',
          durationDays: 30,
          fee: 1200,
          description: 'Full monthly reserved desk with high-speed internet',
          isActive: true,
        },
        {
          id: `plan_${libraryId}_quarterly`,
          libraryId,
          name: 'Quarterly Dedicated Desk',
          planType: 'quarterly',
          durationDays: 90,
          fee: 3200,
          description: '3 Months dedicated seat with locker facility',
          isActive: true,
        },
      ];
      const rrPlanBatch = writeBatch(firestore);
      for (const p of rrPlans) {
        rrPlanBatch.set(doc(firestore, 'rr_plans', p.id), sanitizeForFirestore(p));
      }
      await rrPlanBatch.commit();

      // 7. Audit log
      await logPlatformAction(
        'LIBRARY_REGISTERED',
        'LIBRARY',
        libraryId,
        `Registered library "${newLib.name}" (${newLib.code}) on ${selectedPlan.name}`,
        libraryId
      );

      // Update local state cleanly
      if (!isSuperAdmin) {
        setUserAssignedLibraryId(libraryId);
        setLibraries([newLib]);
        setSubscriptions([newSub]);
        setActiveLibraryId(libraryId);
        setIsViewingAsTenant(false);
        localStorage.setItem('librarypro_active_library_id', libraryId);
      }

      return { success: true, libraryId };
    } catch (err: any) {
      console.error('Register library error:', err);
      return { success: false, error: err.message || 'Failed to register library' };
    }
  };

  const updateLibraryStatus = async (
    libraryId: string,
    status: LibraryStatus,
    reason?: string
  ) => {
    const lib = libraries.find((l) => l.id === libraryId);
    const updates: any = {
      status,
      updatedAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
    };
    if (status === 'suspended') {
      updates.suspendedAt = new Date().toISOString();
      updates.suspendedReason = reason || 'Suspended by Super Administrator';
    } else {
      updates.suspendedAt = null;
      updates.suspendedReason = null;
    }
    await updateDoc(doc(firestore, 'libraries', libraryId), sanitizeForFirestore(updates));

    // If activating a pending library, also activate its pending subscription if present
    if (status === 'active') {
      const sub = subscriptions.find((s) => s.libraryId === libraryId);
      if (sub && sub.status === 'pending') {
        await updateDoc(doc(firestore, 'subscriptions', sub.id), {
          status: 'active',
          updatedAt: new Date().toISOString(),
        });
        await updateDoc(doc(firestore, 'libraries', libraryId), {
          subscriptionStatus: 'active',
        });
      }
    }

    const actionType =
      status === 'suspended'
        ? 'LIBRARY_SUSPENDED'
        : lib?.status === 'suspended'
        ? 'LIBRARY_REACTIVATED'
        : 'LIBRARY_ACTIVATED';

    await logPlatformAction(
      actionType,
      'LIBRARY',
      libraryId,
      `${actionType.replace(/_/g, ' ')} for "${lib?.name || libraryId}"${reason ? ` (${reason})` : ''}`,
      libraryId
    );
  };

  const updateLibraryDetails = async (libraryId: string, updates: Partial<LibraryTenant>) => {
    await updateDoc(
      doc(firestore, 'libraries', libraryId),
      sanitizeForFirestore({
        ...updates,
        updatedAt: new Date().toISOString(),
      })
    );
    await logPlatformAction(
      'LIBRARY_UPDATED',
      'LIBRARY',
      libraryId,
      `Updated profile/configuration for library ${updates.name || libraryId}`,
      libraryId
    );
  };

  // Export complete tenant JSON backup before deletion or for compliance
  const exportLibraryBundle = async (libraryId: string): Promise<string> => {
    const lib = libraries.find((l) => l.id === libraryId) || null;
    const tenantCollections = [
      'settings',
      'users',
      'books',
      'members',
      'loans',
      'fines',
      'reservations',
      'rr_students',
      'rr_seats',
      'rr_plans',
      'rr_payments',
      'rr_attendance',
      'subscriptions',
      'subscriptionPayments',
      'activity_logs',
    ];

    const bundle: Record<string, any> = {
      exportedAt: new Date().toISOString(),
      exportedBy: auth.currentUser?.email || 'Super Admin',
      libraryId,
      library: lib,
      collections: {},
    };

    for (const colName of tenantCollections) {
      try {
        const snap = await getDocs(
          query(collection(firestore, colName), where('libraryId', '==', libraryId))
        );
        bundle.collections[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        bundle.collections[colName] = [];
      }
    }

    await logPlatformAction(
      'LIBRARY_EXPORTED',
      'LIBRARY',
      libraryId,
      `Exported full JSON backup bundle for "${lib?.name || libraryId}"`,
      libraryId
    );

    return JSON.stringify(bundle, null, 2);
  };

  const deleteLibrary = async (libraryId: string) => {
    if (!isSuperAdmin) {
      throw new Error('Only Super Admin can permanently delete a library.');
    }
    const targetLib = libraries.find((l) => l.id === libraryId);

    // Delete library record + operational tenant collections; preserve financial payment audit unless needed
    await deleteDoc(doc(firestore, 'libraries', libraryId));

    const operationalCollections = [
      'settings',
      'books',
      'members',
      'loans',
      'reservations',
      'rr_students',
      'rr_seats',
      'rr_plans',
      'rr_attendance',
    ];

    for (const colName of operationalCollections) {
      try {
        const snap = await getDocs(
          query(collection(firestore, colName), where('libraryId', '==', libraryId))
        );
        if (!snap.empty) {
          for (let i = 0; i < snap.docs.length; i += 400) {
            const chunk = snap.docs.slice(i, i + 400);
            const batch = writeBatch(firestore);
            chunk.forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }
      } catch {
        // continue cleaning other collections
      }
    }

    // Cancel any active subscription for the deleted library rather than destroying financial history
    try {
      const subsSnap = await getDocs(
        query(collection(firestore, 'subscriptions'), where('libraryId', '==', libraryId))
      );
      for (const s of subsSnap.docs) {
        await updateDoc(s.ref, {
          status: 'cancelled',
          cancelReason: 'Library deleted by Super Admin',
          cancelledAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    } catch {
      // ignore
    }

    await logPlatformAction(
      'LIBRARY_DELETED',
      'LIBRARY',
      libraryId,
      `Permanently removed library "${targetLib?.name || libraryId}" (${targetLib?.code || ''})`,
      'platform_hq'
    );

    if (activeLibraryId === libraryId) {
      const remaining = libraries.filter((l) => l.id !== libraryId);
      const fallback = remaining.length > 0 ? remaining[0].id : '';
      setActiveLibraryId(fallback);
      localStorage.setItem('librarypro_active_library_id', fallback);
    }
  };

  // SaaS Plan CRUD
  const saveSubscriptionPlan = async (
    planInput: Omit<SubscriptionPlan, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    try {
      const isEdit = Boolean(planInput.id);
      const planId = planInput.id || `saas_plan_${Date.now()}`;
      const existing = subscriptionPlans.find((p) => p.id === planId);
      const nowIso = new Date().toISOString();
      const planDoc: SubscriptionPlan = {
        ...planInput,
        id: planId,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestore, 'subscriptionPlans', planId), sanitizeForFirestore(planDoc));
      await logPlatformAction(
        isEdit ? 'PLAN_UPDATED' : 'PLAN_CREATED',
        'PLAN',
        planId,
        `${isEdit ? 'Updated' : 'Created'} SaaS plan "${planDoc.name}" (₹${planDoc.price} / ${planDoc.durationDays}d)`
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save plan' };
    }
  };

  const toggleSubscriptionPlanStatus = async (planId: string) => {
    const plan = subscriptionPlans.find((p) => p.id === planId);
    if (!plan) return;
    const nextStatus = plan.status === 'active' ? 'inactive' : 'active';
    await updateDoc(doc(firestore, 'subscriptionPlans', planId), {
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
    await logPlatformAction(
      'PLAN_UPDATED',
      'PLAN',
      planId,
      `Marked plan "${plan.name}" as ${nextStatus}`
    );
  };

  // Subscription Lifecycle
  const assignOrChangeSubscription = async (params: {
    libraryId: string;
    planId: string;
    startDate: string;
    expiryDate?: string;
    status?: SubscriptionStatus;
    paymentStatus?: LibrarySubscription['paymentStatus'];
    mode?: 'assign' | 'upgrade' | 'downgrade';
  }) => {
    try {
      const lib = libraries.find((l) => l.id === params.libraryId);
      const plan = subscriptionPlans.find((p) => p.id === params.planId);
      if (!lib || !plan) {
        return { success: false, error: 'Library or selected plan not found.' };
      }

      const startYmd = params.startDate || new Date().toISOString().split('T')[0];
      const expiryYmd = params.expiryDate || addDaysToYmd(startYmd, plan.durationDays);
      const subId = lib.subscriptionId || `sub_${lib.id}`;
      const existingSub = subscriptions.find((s) => s.id === subId || s.libraryId === lib.id);
      const nextStatus: SubscriptionStatus = params.status || 'active';
      const nowIso = new Date().toISOString();

      const subDoc: LibrarySubscription = {
        id: existingSub?.id || subId,
        libraryId: lib.id,
        libraryName: lib.name,
        libraryCode: lib.code,
        planId: plan.id,
        planName: plan.name,
        billingCycle: plan.billingCycle,
        price: plan.price,
        status: nextStatus,
        paymentStatus: params.paymentStatus || existingSub?.paymentStatus || 'pending',
        startDate: startYmd,
        expiryDate: expiryYmd,
        autoRenew: existingSub?.autoRenew ?? true,
        restrictions:
          existingSub?.restrictions || platformConfig.defaultExpiredRestrictions || DEFAULT_RESTRICTIONS,
        createdAt: existingSub?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      await setDoc(doc(firestore, 'subscriptions', subDoc.id), sanitizeForFirestore(subDoc));
      await updateDoc(
        doc(firestore, 'libraries', lib.id),
        sanitizeForFirestore({
          subscriptionId: subDoc.id,
          planId: plan.id,
          planName: plan.name,
          plan: plan.tierKey || lib.plan,
          subscriptionStatus: nextStatus,
          subscriptionStartDate: startYmd,
          subscriptionExpiryDate: expiryYmd,
          maxSeats: Math.max(lib.maxSeats || 100, plan.maxSeats),
          maxBooks: plan.maxBooks,
          maxStaff: plan.maxStaff,
          maxStudents: plan.maxStudents,
          updatedAt: nowIso,
        })
      );

      const actionName =
        params.mode === 'upgrade' || params.mode === 'downgrade'
          ? 'SUBSCRIPTION_UPGRADED'
          : 'SUBSCRIPTION_ASSIGNED';

      await logPlatformAction(
        actionName,
        'SUBSCRIPTION',
        subDoc.id,
        `${params.mode === 'downgrade' ? 'Downgraded' : params.mode === 'upgrade' ? 'Upgraded' : 'Assigned'} "${lib.name}" to ${plan.name} (Expires: ${expiryYmd})`,
        lib.id
      );

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update subscription' };
    }
  };

  const renewSubscription = async (subscriptionId: string, customDurationDays?: number) => {
    try {
      const sub = subscriptions.find((s) => s.id === subscriptionId);
      if (!sub) return { success: false, error: 'Subscription not found.' };
      const plan = subscriptionPlans.find((p) => p.id === sub.planId);
      const duration = customDurationDays || plan?.durationDays || 30;
      const todayYmd = new Date().toISOString().split('T')[0];
      const baseYmd = sub.expiryDate > todayYmd ? sub.expiryDate : todayYmd;
      const newExpiry = addDaysToYmd(baseYmd, duration);
      const nowIso = new Date().toISOString();

      await updateDoc(doc(firestore, 'subscriptions', sub.id), {
        status: 'active',
        expiryDate: newExpiry,
        updatedAt: nowIso,
      });
      await updateDoc(doc(firestore, 'libraries', sub.libraryId), {
        subscriptionStatus: 'active',
        subscriptionExpiryDate: newExpiry,
        updatedAt: nowIso,
      });

      await logPlatformAction(
        'SUBSCRIPTION_RENEWED',
        'SUBSCRIPTION',
        sub.id,
        `Renewed ${sub.planName} for "${sub.libraryName}" until ${newExpiry}`,
        sub.libraryId
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to renew subscription' };
    }
  };

  const cancelSubscription = async (subscriptionId: string, reason: string) => {
    const sub = subscriptions.find((s) => s.id === subscriptionId);
    if (!sub) return;
    const nowIso = new Date().toISOString();
    await updateDoc(doc(firestore, 'subscriptions', sub.id), {
      status: 'cancelled',
      paymentStatus: 'cancelled',
      cancelledAt: nowIso,
      cancelReason: reason || 'Cancelled by Super Administrator',
      updatedAt: nowIso,
    });
    await updateDoc(doc(firestore, 'libraries', sub.libraryId), {
      subscriptionStatus: 'cancelled',
      updatedAt: nowIso,
    });
    await logPlatformAction(
      'SUBSCRIPTION_CANCELLED',
      'SUBSCRIPTION',
      sub.id,
      `Cancelled subscription for "${sub.libraryName}": ${reason || 'Admin action'}`,
      sub.libraryId
    );
  };

  const updateSubscriptionRestrictions = async (
    subscriptionId: string,
    restrictions: AccessRestrictions
  ) => {
    await updateDoc(doc(firestore, 'subscriptions', subscriptionId), {
      restrictions: sanitizeForFirestore(restrictions),
      updatedAt: new Date().toISOString(),
    });
  };

  const recordSubscriptionPayment = async (params: {
    libraryId: string;
    subscriptionId?: string;
    planId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    paymentStatus: SubscriptionPayment['paymentStatus'];
    paymentDate: string;
    periodStart: string;
    periodEnd: string;
    transactionReference?: string;
    paymentGateway?: SubscriptionPayment['paymentGateway'];
    notes?: string;
  }) => {
    try {
      const lib = libraries.find((l) => l.id === params.libraryId);
      const plan = subscriptionPlans.find((p) => p.id === params.planId);
      if (!lib) return { success: false, error: 'Library not found.' };

      const year = new Date().getFullYear();
      const seq = subscriptionPayments.length + 1001;
      const invoiceNumber = `INV-SAAS-${year}-${seq}`;
      const receiptNumber = `RCP-SAAS-${year}-${seq}`;
      const paymentId = `spay_${Date.now()}`;
      const subId = params.subscriptionId || lib.subscriptionId || `sub_${lib.id}`;
      const nowIso = new Date().toISOString();

      const paymentDoc: SubscriptionPayment = {
        id: paymentId,
        invoiceNumber,
        receiptNumber,
        subscriptionId: subId,
        libraryId: lib.id,
        libraryName: lib.name,
        libraryCode: lib.code,
        ownerName: lib.ownerName,
        ownerEmail: lib.ownerEmail,
        planId: params.planId,
        planName: plan?.name || lib.planName || 'Subscription Plan',
        amount: Number(params.amount),
        currency: 'INR',
        currencySymbol: '₹',
        paymentMethod: params.paymentMethod,
        paymentStatus: params.paymentStatus,
        paymentDate: params.paymentDate,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        recordedBy: auth.currentUser?.email || 'Super Admin',
        transactionReference: params.transactionReference?.trim() || '',
        paymentGateway: params.paymentGateway || 'MANUAL',
        notes: params.notes?.trim() || '',
        createdAt: nowIso,
      };

      await setDoc(
        doc(firestore, 'subscriptionPayments', paymentId),
        sanitizeForFirestore(paymentDoc)
      );

      // Update associated subscription paymentStatus & period if paid
      const existingSub = subscriptions.find((s) => s.id === subId || s.libraryId === lib.id);
      if (existingSub && params.paymentStatus === 'paid') {
        await updateDoc(doc(firestore, 'subscriptions', existingSub.id), {
          paymentStatus: 'paid',
          status: 'active',
          startDate: params.periodStart,
          expiryDate: params.periodEnd,
          updatedAt: nowIso,
        });
        await updateDoc(doc(firestore, 'libraries', lib.id), {
          subscriptionStatus: 'active',
          subscriptionStartDate: params.periodStart,
          subscriptionExpiryDate: params.periodEnd,
          updatedAt: nowIso,
        });
      }

      await logPlatformAction(
        'SUBSCRIPTION_PAYMENT_RECORDED',
        'PAYMENT',
        paymentId,
        `Recorded ${params.paymentStatus} SaaS payment ₹${params.amount} (${invoiceNumber}) for "${lib.name}"`,
        lib.id
      );

      return { success: true, payment: paymentDoc };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to record payment' };
    }
  };

  const updateSubscriptionPaymentStatus = async (
    paymentId: string,
    status: SubscriptionPayment['paymentStatus']
  ) => {
    const payment = subscriptionPayments.find((p) => p.id === paymentId);
    if (!payment) return;
    await updateDoc(doc(firestore, 'subscriptionPayments', paymentId), {
      paymentStatus: status,
    });
    await logPlatformAction(
      'SUBSCRIPTION_PAYMENT_RECORDED',
      'PAYMENT',
      paymentId,
      `Updated payment ${payment.invoiceNumber} status to ${status}`,
      payment.libraryId
    );
  };

  const updatePlatformConfig = async (updates: Partial<PlatformSaaSConfig>) => {
    const updated: PlatformSaaSConfig = {
      ...platformConfig,
      ...updates,
      id: 'saas_config',
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(firestore, 'platform_settings', 'saas_config'), sanitizeForFirestore(updated), {
      merge: true,
    });
    setPlatformConfig(updated);
    await logPlatformAction(
      'SETTINGS_UPDATED',
      'SETTINGS',
      'saas_config',
      'Updated global SaaS access restriction & platform policies'
    );
  };

  const fetchLibraryAuditSummary = async (libraryId: string): Promise<LibraryInspectSummary> => {
    const [
      usersSnap,
      rrStuSnap,
      membersSnap,
      booksSnap,
      seatsSnap,
      rrPaySnap,
      finesSnap,
      loansSnap,
    ] = await Promise.all([
      getDocs(query(collection(firestore, 'users'), where('libraryId', '==', libraryId))),
      getDocs(query(collection(firestore, 'rr_students'), where('libraryId', '==', libraryId))),
      getDocs(query(collection(firestore, 'members'), where('libraryId', '==', libraryId))),
      getDocs(query(collection(firestore, 'books'), where('libraryId', '==', libraryId))),
      getDocs(query(collection(firestore, 'rr_seats'), where('libraryId', '==', libraryId))),
      getDocs(query(collection(firestore, 'rr_payments'), where('libraryId', '==', libraryId))),
      getDocs(query(collection(firestore, 'fines'), where('libraryId', '==', libraryId))),
      getDocs(query(collection(firestore, 'loans'), where('libraryId', '==', libraryId))),
    ]);

    let totalBookCopies = 0;
    booksSnap.forEach((d) => {
      totalBookCopies += Number(d.data().totalCopies) || 1;
    });

    let occupiedSeats = 0;
    seatsSnap.forEach((d) => {
      if (d.data().status === 'occupied') occupiedSeats++;
    });

    let feeCollectedTotal = 0;
    rrPaySnap.forEach((d) => {
      feeCollectedTotal += Number(d.data().netAmount || d.data().amount) || 0;
    });

    let pendingFeesTotal = 0;
    rrStuSnap.forEach((d) => {
      pendingFeesTotal += Number(d.data().dueAmount) || 0;
    });
    finesSnap.forEach((d) => {
      const f = d.data();
      if (f.status === 'paid') feeCollectedTotal += Number(f.amount) || 0;
      else if (f.status === 'pending') pendingFeesTotal += Number(f.amount) || 0;
    });

    let activeLoansCount = 0;
    loansSnap.forEach((d) => {
      const st = d.data().status;
      if (st === 'active' || st === 'overdue') activeLoansCount++;
    });

    const libLogs = platformLogs.filter((l) => l.libraryId === libraryId);

    return {
      staffCount: usersSnap.size,
      totalStudents: rrStuSnap.size + membersSnap.size,
      rrStudentsCount: rrStuSnap.size,
      borrowerMembersCount: membersSnap.size,
      totalBooks: booksSnap.size,
      totalBookCopies,
      occupiedSeats,
      totalSeats: seatsSnap.size,
      feeCollectedTotal,
      pendingFeesTotal,
      activeLoansCount,
      lastActivityAt: libLogs[0]?.timestamp,
    };
  };

  // Aggregated Super Admin Stats calculated from real live Firestore data
  const superAdminStats: SuperAdminStats = useMemo(() => {
    const total = libraries.length;
    const active = libraries.filter((l) => l.status === 'active').length;
    const suspended = libraries.filter((l) => l.status === 'suspended').length;
    const pending = libraries.filter((l) => l.status === 'pending').length;

    const todayStr = new Date().toISOString().split('T')[0];
    const currentMonthPrefix = todayStr.slice(0, 7);

    const expiredSubscriptions = libraries.filter((lib) => {
      const sub = subscriptions.find((s) => s.libraryId === lib.id);
      const status = sub?.status || lib.subscriptionStatus;
      const expiry = sub?.expiryDate || lib.subscriptionExpiryDate;
      return status === 'expired' || (expiry ? expiry < todayStr && status !== 'cancelled' : false);
    }).length;

    const totalSubscribers = subscriptions.filter((s) => s.status === 'active').length;

    const paidSubPayments = subscriptionPayments.filter((p) => p.paymentStatus === 'paid');
    const monthlySubscriptionRevenue = paidSubPayments
      .filter((p) => (p.paymentDate || '').startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalSubscriptionRevenue = paidSubPayments.reduce(
      (sum, p) => sum + (Number(p.amount) || 0),
      0
    );

    const provisionedSeats =
      globalCounts.seats > 0
        ? globalCounts.seats
        : libraries.reduce((acc, l) => acc + (l.maxSeats || 120), 0);

    return {
      totalLibraries: total,
      activeLibraries: active,
      suspendedLibraries: suspended,
      pendingLibraries: pending,
      expiredSubscriptions,
      totalSubscribers,
      monthlySubscriptionRevenue,
      totalSubscriptionRevenue,
      totalBooksAcrossTenants: globalCounts.books,
      totalStudentsAcrossTenants: globalCounts.students,
      totalSeatsAcrossTenants: provisionedSeats,
      totalRevenueAcrossTenants: globalCounts.revenue,
    };
  }, [libraries, subscriptions, subscriptionPayments, globalCounts]);

  return (
    <TenantContext.Provider
      value={{
        libraries,
        subscriptionPlans,
        subscriptions,
        subscriptionPayments,
        platformLogs,
        platformConfig,
        currentLibrary,
        currentSubscription,
        currentLibraryId,
        loading,
        tenantError,
        retryTenantResolution,
        isSuperAdmin,
        isSuspended,
        isViewingAsTenant,
        tenantAccess,
        superAdminStats,
        switchLibrary,
        registerLibrary,
        updateLibraryStatus,
        updateLibraryDetails,
        exportLibraryBundle,
        deleteLibrary,
        returnToSuperAdminHQ,
        saveSubscriptionPlan,
        toggleSubscriptionPlanStatus,
        assignOrChangeSubscription,
        renewSubscription,
        cancelSubscription,
        updateSubscriptionRestrictions,
        recordSubscriptionPayment,
        updateSubscriptionPaymentStatus,
        updatePlatformConfig,
        fetchLibraryAuditSummary,
        logPlatformAction,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = () => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
};
