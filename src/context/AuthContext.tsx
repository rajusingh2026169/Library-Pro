import React, { createContext, useContext, useEffect, useState, useRef, ReactNode } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
  UserCredential,
} from 'firebase/auth';
import {
  auth,
  firestore,
  doc,
  getDoc,
  setDoc,
  sanitizeForFirestore,
} from '../services/firebase';

interface SignUpOptions {
  deferStateUpdate?: boolean;
}

interface SignInOptions {
  deferStateUpdate?: boolean;
  skipUserDocSync?: boolean;
}

interface VerifyStudentLoginParams {
  email: string;
  studentId: string;
  password: string;
  isHindi?: boolean;
  skipEmailMatch?: boolean;
}

interface UnifiedSignInResult {
  requiresStudentId: boolean;
  studentEmail?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<UserCredential | undefined>;
  signInWithEmail: (
    email: string,
    pass: string,
    options?: SignInOptions
  ) => Promise<UserCredential>;
  signInWithEmailUnified: (email: string, pass: string) => Promise<UnifiedSignInResult>;
  verifyStudentPortalLogin: (params: VerifyStudentLoginParams) => Promise<UserCredential>;
  signUpWithEmail: (
    email: string,
    pass: string,
    displayName?: string,
    options?: SignUpOptions
  ) => Promise<UserCredential>;
  commitAuthUser: () => void;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
  getFormattedErrorMessage: (err: any, isHindi?: boolean) => string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const EXPECTED_AUTH_ERROR_CODES = new Set([
  'auth/invalid-credential',
  'auth/wrong-password',
  'auth/user-not-found',
  'auth/email-already-in-use',
  'auth/invalid-email',
  'auth/weak-password',
  'auth/too-many-requests',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/network-request-failed',
]);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const suppressAuthSyncRef = useRef<boolean>(false);

  useEffect(() => {
    // Monitor real Firebase Auth state changes
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        if (!suppressAuthSyncRef.current) {
          setUser(currentUser);
        }
        setLoading(false);
      },
      (authError) => {
        console.warn('Firebase Auth state listener warning:', authError);
        setError(authError.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const commitAuthUser = () => {
    suppressAuthSyncRef.current = false;
    setUser(auth.currentUser);
  };

  const getFormattedErrorMessage = (err: any, isHindi: boolean = false): string => {
    const code = err?.code || '';
    const message = err?.message || '';

    switch (code) {
      case 'auth/operation-not-allowed':
        return isHindi
          ? 'Firebase Console में Email/Password प्रदाता अभी सक्षम (Enable) नहीं है। कृपया "Google से लॉगिन करें" विकल्प का उपयोग करें, या Firebase Console (Authentication > Sign-in method) में Email/Password को Enable करें।'
          : 'Email/Password sign-in is not yet enabled in Firebase Console. Please use "Sign in with Google", or enable "Email/Password" in Firebase Console (Authentication > Sign-in method).';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
        return isHindi
          ? 'ईमेल या पासवर्ड अमान्य है। कृपया अपनी क्रेडेंशियल जांचें, नया पुस्तकालय रजिस्टर करें, या पासवर्ड रीसेट करें।'
          : 'Invalid email or password. Please verify your credentials, register your library, or use Forgot Password.';
      case 'auth/user-not-found':
        return isHindi
          ? 'इस ईमेल से कोई खाता पंजीकृत नहीं है।'
          : 'No account registered with this email address.';
      case 'auth/email-already-in-use':
        return isHindi
          ? 'इस ईमेल से खाता पहले से मौजूद है। कृपया सीधे लॉगिन करें।'
          : 'An account with this email already exists. Please sign in instead.';
      case 'auth/invalid-email':
        return isHindi
          ? 'अमान्य ईमेल पता दर्ज किया गया है।'
          : 'Please enter a valid email address.';
      case 'auth/weak-password':
        return isHindi
          ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
          : 'Password must be at least 6 characters.';
      case 'auth/too-many-requests':
        return isHindi
          ? 'अत्यधिक असफल प्रयासों के कारण पहुंच अस्थायी रूप से अवरुद्ध है। कृपया कुछ देर बाद प्रयास करें।'
          : 'Access temporarily disabled due to many failed attempts. Please try again later.';
      case 'auth/network-request-failed':
        return isHindi
          ? 'नेटवर्क कनेक्शन में समस्या है। कृपया अपना इंटरनेट जांचें।'
          : 'Network error. Please check your internet connection.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return isHindi
          ? 'Google साइन-इन विंडो बंद कर दी गई।'
          : 'Google sign-in popup was closed before completing.';
      default:
        return message || (isHindi ? 'प्रमाणीकरण विफल रहा।' : 'Authentication failed. Please try again.');
    }
  };

  const logAuthErrorIfUnexpected = (contextLabel: string, err: any) => {
    const code = err?.code || '';
    if (!EXPECTED_AUTH_ERROR_CODES.has(code)) {
      console.warn(`${contextLabel}:`, err);
    }
  };

  const syncStaffUserDoc = async (signedInUser: User, fallbackEmail: string) => {
    const normalizedEmail = signedInUser.email?.toLowerCase().trim() || fallbackEmail.trim().toLowerCase();
    const isSuper = normalizedEmail === 'admin@librarypro.com';
    const userDocRef = doc(firestore, 'users', signedInUser.uid);
    await setDoc(
      userDocRef,
      sanitizeForFirestore({
        id: signedInUser.uid,
        email: normalizedEmail,
        displayName: signedInUser.displayName || fallbackEmail.split('@')[0],
        lastLoginAt: new Date().toISOString(),
        ...(isSuper ? { role: 'SUPER_ADMIN', libraryId: 'platform_hq', status: 'active' } : {}),
      }),
      { merge: true }
    );

    if (isSuper) {
      await setDoc(
        doc(firestore, 'super_admins', signedInUser.uid),
        {
          id: signedInUser.uid,
          email: normalizedEmail,
          role: 'SUPER_ADMIN',
          lastLoginAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
  };

  const signInWithGoogle = async () => {
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      setUser(cred.user);
      return cred;
    } catch (err: any) {
      logAuthErrorIfUnexpected('Google Sign-in warning', err);
      const friendlyMsg = getFormattedErrorMessage(err);
      setError(friendlyMsg);
      throw err;
    }
  };

  const signInWithEmail = async (email: string, pass: string, options?: SignInOptions) => {
    setError(null);
    const deferStateUpdate = Boolean(options?.deferStateUpdate);
    const skipUserDocSync = Boolean(options?.skipUserDocSync);
    if (deferStateUpdate) {
      suppressAuthSyncRef.current = true;
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
      if (!deferStateUpdate) {
        setUser(cred.user);
      }

      if (cred.user && !skipUserDocSync) {
        try {
          // Never create a stray /users/{uid} record for student portal accounts
          const studentSnap = await getDoc(doc(firestore, 'student_portal_accounts', cred.user.uid));
          if (!studentSnap.exists()) {
            await syncStaffUserDoc(cred.user, email);
          }
        } catch (dbErr) {
          console.warn('Could not sync user record on login:', dbErr);
        }
      }

      return cred;
    } catch (err: any) {
      if (deferStateUpdate) {
        suppressAuthSyncRef.current = false;
      }
      logAuthErrorIfUnexpected('Email Sign-in warning', err);
      const friendlyMsg = getFormattedErrorMessage(err);
      setError(friendlyMsg);
      throw err;
    }
  };

  const signInWithEmailUnified = async (email: string, pass: string): Promise<UnifiedSignInResult> => {
    setError(null);
    const normalizedEmail = email.trim().toLowerCase();
    const cred = await signInWithEmail(normalizedEmail, pass, {
      deferStateUpdate: true,
      skipUserDocSync: true,
    });

    try {
      const isSuper = normalizedEmail === 'admin@librarypro.com';
      if (!isSuper) {
        let isStudentAccount = false;
        try {
          const studentSnap = await getDoc(doc(firestore, 'student_portal_accounts', cred.user.uid));
          isStudentAccount = studentSnap.exists();
        } catch {
          isStudentAccount = false;
        }

        if (isStudentAccount) {
          // Require full Email + Student ID verification without keeping an unverified session open
          await firebaseSignOut(auth);
          suppressAuthSyncRef.current = false;
          setUser(null);
          return { requiresStudentId: true, studentEmail: normalizedEmail };
        }
      }

      try {
        await syncStaffUserDoc(cred.user, normalizedEmail);
      } catch (dbErr) {
        console.warn('Could not sync user record on unified login:', dbErr);
      }

      commitAuthUser();
      return { requiresStudentId: false };
    } catch (err: any) {
      await firebaseSignOut(auth).catch(() => {});
      suppressAuthSyncRef.current = false;
      setUser(null);
      throw err;
    }
  };

  const verifyStudentPortalLogin = async ({
    email,
    studentId,
    password,
    isHindi = false,
    skipEmailMatch = false,
  }: VerifyStudentLoginParams): Promise<UserCredential> => {
    setError(null);
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedStudentId = studentId.trim().toUpperCase();

    const cred = await signInWithEmail(normalizedEmail, password, {
      deferStateUpdate: true,
      skipUserDocSync: true,
    });

    const rejectWith = async (msg: string): Promise<never> => {
      await firebaseSignOut(auth).catch(() => {});
      suppressAuthSyncRef.current = false;
      setUser(null);
      setError(msg);
      throw new Error(msg);
    };

    try {
      const portalSnap = await getDoc(doc(firestore, 'student_portal_accounts', cred.user.uid));
      if (!portalSnap.exists()) {
        return await rejectWith(
          isHindi
            ? 'यह खाता छात्र पोर्टल के रूप में पंजीकृत नहीं है। कृपया Admin / Owner / Staff साइन-इन चुनें या अपनी लाइब्रेरी से संपर्क करें।'
            : 'This account is not registered as a Student Portal account. Please use the Admin / Owner / Staff option or contact your library.'
        );
      }

      const account = portalSnap.data() as Record<string, any>;
      const libId = String(account.libraryId || '').trim();
      const studentDocId = String(account.studentDocId || '').trim();
      const accountEmail = String(account.email || cred.user.email || '').trim().toLowerCase();
      const accountStudentCode = String(account.studentCode || '').trim().toUpperCase();

      if (!libId || !studentDocId) {
        return await rejectWith(
          isHindi
            ? 'आपके छात्र खाते से कोई लाइब्रेरी रिकॉर्ड लिंक नहीं है। कृपया अपनी लाइब्रेरी से संपर्क करें।'
            : 'Your student account is not linked to a registered library record. Please contact your library.'
        );
      }

      if (account.status !== 'active' || account.portalEnabled !== true) {
        return await rejectWith(
          isHindi
            ? 'आपका छात्र पोर्टल खाता अभी निष्क्रिय या निलंबित है। कृपया अपनी लाइब्रेरी से संपर्क करें।'
            : 'Your Student Portal account is currently suspended or disabled. Please contact your library.'
        );
      }

      if (!skipEmailMatch && accountEmail !== normalizedEmail) {
        return await rejectWith(
          isHindi
            ? 'पंजीकृत ईमेल पता आपके छात्र रिकॉर्ड से मेल नहीं खाता।'
            : 'The registered email address does not match your student record.'
        );
      }

      if (normalizedStudentId) {
        // Verify Student ID strictly against the student's OWN record in their registered library
        const stuSnap = await getDoc(doc(firestore, 'rr_students', studentDocId));
        if (!stuSnap.exists()) {
          return await rejectWith(
            isHindi
              ? 'आपकी लाइब्रेरी में आपका छात्र रिकॉर्ड नहीं मिला।'
              : 'Your student record could not be found in your registered library.'
          );
        }

        const stuData = stuSnap.data() as Record<string, any>;
        const stuLibraryId = String(stuData.libraryId || '').trim();
        const authoritativeStudentId = String(stuData.studentId || accountStudentCode)
          .trim()
          .toUpperCase();

        if (stuLibraryId !== libId || authoritativeStudentId !== normalizedStudentId) {
          return await rejectWith(
            isHindi
              ? 'छात्र ID आपके पंजीकृत ईमेल या लाइब्रेरी रिकॉर्ड से मेल नहीं खाती। कृपया अपनी लाइब्रेरी द्वारा दी गई सही Student ID दर्ज करें।'
              : 'Student ID does not match your registered email and library record. Please check the Student ID provided by your library.'
          );
        }
      }

      commitAuthUser();
      return cred;
    } catch (err: any) {
      await firebaseSignOut(auth).catch(() => {});
      suppressAuthSyncRef.current = false;
      setUser(null);
      if (err instanceof Error && err.message) {
        throw err;
      }
      throw new Error(getFormattedErrorMessage(err, isHindi));
    }
  };

  const signUpWithEmail = async (
    email: string,
    pass: string,
    displayName?: string,
    options?: SignUpOptions
  ) => {
    setError(null);
    const deferStateUpdate = Boolean(options?.deferStateUpdate);
    if (deferStateUpdate) {
      suppressAuthSyncRef.current = true;
    }

    try {
      const normalizedEmail = email.trim().toLowerCase();
      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, pass);
      if (displayName && cred.user) {
        await updateProfile(cred.user, { displayName });
      }
      if (!deferStateUpdate) {
        setUser(cred.user);
      }

      if (cred.user) {
        try {
          const userDocRef = doc(firestore, 'users', cred.user.uid);
          const isSuper = normalizedEmail === 'admin@librarypro.com';
          await setDoc(
            userDocRef,
            sanitizeForFirestore({
              id: cred.user.uid,
              email: normalizedEmail,
              displayName: displayName || normalizedEmail.split('@')[0],
              role: isSuper ? 'SUPER_ADMIN' : 'OWNER',
              ...(isSuper ? { libraryId: 'platform_hq' } : {}),
              status: 'active',
              createdAt: new Date().toISOString(),
              registeredAt: new Date().toISOString(),
            }),
            { merge: true }
          );

          if (isSuper) {
            await setDoc(
              doc(firestore, 'super_admins', cred.user.uid),
              {
                id: cred.user.uid,
                email: normalizedEmail,
                role: 'SUPER_ADMIN',
                createdAt: new Date().toISOString(),
              },
              { merge: true }
            );
          }
        } catch (dbErr) {
          console.warn('Failed to record user profile in Firestore:', dbErr);
        }
      }

      return cred;
    } catch (err: any) {
      if (deferStateUpdate) {
        suppressAuthSyncRef.current = false;
      }
      logAuthErrorIfUnexpected('Sign-up warning', err);
      const friendlyMsg = getFormattedErrorMessage(err);
      setError(friendlyMsg);
      throw err;
    }
  };

  const sendPasswordReset = async (email: string) => {
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: any) {
      logAuthErrorIfUnexpected('Password reset warning', err);
      const friendlyMsg = getFormattedErrorMessage(err);
      setError(friendlyMsg);
      throw err;
    }
  };

  const logout = async () => {
    setError(null);
    suppressAuthSyncRef.current = false;
    try {
      await firebaseSignOut(auth);
      setUser(null);
    } catch (err: any) {
      console.warn('Logout warning:', err);
      setError(err.message || 'Failed to sign out');
      throw err;
    }
  };

  const clearError = () => setError(null);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        signInWithGoogle,
        signInWithEmail,
        signInWithEmailUnified,
        verifyStudentPortalLogin,
        signUpWithEmail,
        commitAuthUser,
        sendPasswordReset,
        logout,
        clearError,
        getFormattedErrorMessage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
