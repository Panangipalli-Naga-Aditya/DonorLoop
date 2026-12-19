import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  ensureUserRecord,
  getMyDonorProfile,
  getUserRecord,
} from '../lib/firestoreData';
import {
  clearPendingAuthLocation,
  type DetectedLocation,
} from '../lib/location';
import type { DonorProfile, SafeUser } from '../types';

export interface RegisterEmailInput {
  fullName: string;
  email: string;
  password: string;
  mobile: string;
  city: string;
  state: string;
  role: 'donor' | 'requester';
  detectedLocation?: DetectedLocation | null;
}

export type AuthProviderKind = 'google' | 'password' | 'other' | null;

export function formatAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const raw = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet for this Firebase project. Enable it in Firebase Console → Authentication → Sign-in method → Email/Password.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Please sign in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters including letters and numbers.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to authentication service. Check your connection and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in popup was closed before completing. Please try again.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign back in before changing your password.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact the platform coordinator.';
    default:
      if (raw.includes('popup-closed-by-user')) {
        return 'Sign-in popup was closed before completing. Please try again.';
      }
      if (raw.includes('operation-not-allowed')) {
        return 'Email/Password sign-in is not enabled yet for this Firebase project. Enable it in Firebase Console → Authentication → Sign-in method → Email/Password.';
      }
      return raw || 'Authentication failed. Please try again.';
  }
}

function detectProviderKind(fbUser: FirebaseUser | null): AuthProviderKind {
  if (!fbUser) return null;
  const ids = fbUser.providerData.map((p) => p.providerId);
  if (ids.includes('password')) return 'password';
  if (ids.includes('google.com')) return 'google';
  return 'other';
}

interface AuthContextValue {
  user: SafeUser | null;
  donorProfile: DonorProfile | null;
  loading: boolean;
  authReady: boolean;
  emailVerified: boolean;
  authProvider: AuthProviderKind;
  signInWithGoogle: (
    preferredRole?: 'donor' | 'requester',
    detectedLocation?: DetectedLocation | null,
  ) => Promise<SafeUser>;
  signInWithEmail: (email: string, password: string) => Promise<SafeUser>;
  registerWithEmail: (
    input: RegisterEmailInput,
  ) => Promise<{ user: SafeUser; verificationEmailSent: boolean }>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refreshAuth: () => Promise<void>;
  setDonorProfile: (profile: DonorProfile | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [donorProfile, setDonorProfile] = useState<DonorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [authProvider, setAuthProvider] = useState<AuthProviderKind>(null);
  const isRegisteringRef = useRef(false);

  const hydrateUser = useCallback(
    async (
      uid: string,
      email: string,
      displayName: string,
      isEmailVerified: boolean,
      preferredRole: 'donor' | 'requester' = 'donor',
      detectedLocation?: DetectedLocation | null,
      extraDetails?: { mobile?: string; city?: string; state?: string },
    ): Promise<SafeUser> => {
      const profile =
        detectedLocation || extraDetails
          ? await ensureUserRecord(
              uid,
              email,
              displayName,
              isEmailVerified,
              preferredRole,
              detectedLocation,
              extraDetails,
            )
          : (await getUserRecord(uid)) ||
            (await ensureUserRecord(uid, email, displayName, isEmailVerified, preferredRole));
      if (detectedLocation) {
        clearPendingAuthLocation();
      }
      const donor = await getMyDonorProfile(uid);
      setUser(profile);
      setDonorProfile(donor);
      setEmailVerified(isEmailVerified);
      setAuthProvider(detectProviderKind(auth.currentUser));
      return profile;
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (isRegisteringRef.current) {
        return;
      }
      if (!fbUser || !fbUser.email) {
        setUser(null);
        setDonorProfile(null);
        setEmailVerified(false);
        setAuthProvider(null);
        setAuthReady(true);
        setLoading(false);
        return;
      }
      try {
        await hydrateUser(
          fbUser.uid,
          fbUser.email,
          fbUser.displayName || fbUser.email.split('@')[0],
          fbUser.emailVerified,
        );
      } catch (err) {
        console.error('Failed to hydrate Firebase user profile:', err);
        setUser(null);
        setDonorProfile(null);
        setEmailVerified(false);
        setAuthProvider(null);
      } finally {
        setAuthReady(true);
        setLoading(false);
      }
    });
    return unsubscribe;
  }, [hydrateUser]);

  const refreshAuth = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) {
      setUser(null);
      setDonorProfile(null);
      setEmailVerified(false);
      setAuthProvider(null);
      return;
    }
    try {
      await reload(fbUser);
      await fbUser.getIdToken(true);
    } catch {
      // non-fatal if offline or token refresh throttled
    }
    const freshUser = auth.currentUser || fbUser;
    await hydrateUser(
      freshUser.uid,
      freshUser.email || fbUser.email,
      freshUser.displayName || (freshUser.email || fbUser.email).split('@')[0],
      freshUser.emailVerified,
    );
  }, [hydrateUser]);

  const signInWithGoogle = useCallback(
    async (
      preferredRole: 'donor' | 'requester' = 'donor',
      detectedLocation?: DetectedLocation | null,
    ): Promise<SafeUser> => {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      if (!fbUser.email) {
        throw new Error('Google account did not return an email address.');
      }
      return hydrateUser(
        fbUser.uid,
        fbUser.email,
        fbUser.displayName || fbUser.email.split('@')[0],
        fbUser.emailVerified,
        preferredRole,
        detectedLocation,
      );
    },
    [hydrateUser],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<SafeUser> => {
      const normalizedEmail = email.trim().toLowerCase();
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const fbUser = cred.user;
      if (!fbUser.email) {
        throw new Error('Account did not return an email address.');
      }
      return hydrateUser(
        fbUser.uid,
        fbUser.email,
        fbUser.displayName || fbUser.email.split('@')[0],
        fbUser.emailVerified,
      );
    },
    [hydrateUser],
  );

  const registerWithEmail = useCallback(
    async (
      input: RegisterEmailInput,
    ): Promise<{ user: SafeUser; verificationEmailSent: boolean }> => {
      const cleanName = input.fullName.trim();
      const normalizedEmail = input.email.trim().toLowerCase();
      const cleanMobile = input.mobile.trim();
      const cleanCity = input.city.trim();
      const cleanState = input.state.trim();

      isRegisteringRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, input.password);
        const fbUser = cred.user;
        try {
          await updateProfile(fbUser, { displayName: cleanName });
        } catch {
          // non-fatal; Firestore profile stores canonical fullName
        }

        const profile = await hydrateUser(
          fbUser.uid,
          fbUser.email || normalizedEmail,
          cleanName,
          fbUser.emailVerified,
          input.role,
          input.detectedLocation,
          {
            mobile: cleanMobile,
            city: cleanCity,
            state: cleanState,
          },
        );

        let verificationEmailSent = false;
        try {
          await sendEmailVerification(fbUser);
          verificationEmailSent = true;
        } catch {
          verificationEmailSent = false;
        }

        setAuthReady(true);
        setLoading(false);
        return { user: profile, verificationEmailSent };
      } finally {
        isRegisteringRef.current = false;
      }
    },
    [hydrateUser],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      throw new Error('Please sign in first to resend the verification email.');
    }
    await sendEmailVerification(fbUser);
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) {
      throw new Error('Please sign in again before changing your password.');
    }
    const credential = EmailAuthProvider.credential(fbUser.email, currentPassword);
    await reauthenticateWithCredential(fbUser, credential);
    await updatePassword(fbUser, newPassword);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setDonorProfile(null);
    setEmailVerified(false);
    setAuthProvider(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        donorProfile,
        loading,
        authReady,
        emailVerified,
        authProvider,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        changePassword,
        refreshAuth,
        setDonorProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
