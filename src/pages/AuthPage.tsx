import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { PageRoute } from '../types';
import { formatAuthError, useAuth } from '../components/AuthContext';
import { LocationDetectorField } from '../components/maps/LocationDetectorField';
import { useToast } from '../components/ToastContext';
import {
  clearPendingAuthLocation,
  getPendingAuthLocation,
  savePendingAuthLocation,
  type DetectedLocation,
} from '../lib/location';

interface AuthPageProps {
  initialTab?: 'login' | 'register' | 'admin';
  onSuccess: (nextRoute: PageRoute) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+\d][\d\s()-]{6,20}$/;

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthPage({ initialTab = 'login', onSuccess }: AuthPageProps) {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, sendPasswordReset } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'login' | 'register' | 'admin'>(initialTab);
  const [forgotMode, setForgotMode] = useState(false);

  // Login / Admin credentials
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Forgot password
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);

  // Registration fields
  const [regRole, setRegRole] = useState<'donor' | 'requester'>('donor');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regState, setRegState] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [detectedLocation, setDetectedLocation] = useState<DetectedLocation | null>(() =>
    getPendingAuthLocation(),
  );
  const [locationError, setLocationError] = useState<string | null>(null);

  const [loadingMode, setLoadingMode] = useState<'email' | 'google' | 'reset' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = loadingMode !== null;

  useEffect(() => {
    setTab(initialTab);
    setForgotMode(false);
    setResetSent(false);
    setError(null);
  }, [initialTab]);

  useEffect(() => {
    if (detectedLocation) {
      if (!regCity && detectedLocation.city) setRegCity(detectedLocation.city);
      if (!regState && detectedLocation.state) setRegState(detectedLocation.state);
    }
    // Only prefill blank fields when initial pending location is loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTabChange = (nextTab: 'login' | 'register' | 'admin') => {
    setError(null);
    setLocationError(null);
    setForgotMode(false);
    setResetSent(false);
    setTab(nextTab);
  };

  const handlePostSignIn = (
    signedIn: { role: string; fullName: string },
    sourceTab: 'login' | 'register' | 'admin',
    roleChoice: 'donor' | 'requester',
    verificationEmailSent?: boolean,
  ) => {
    if (sourceTab === 'admin' && signedIn.role !== 'admin') {
      showToast(
        'info',
        'Signed in with standard access',
        'Administrator permissions require an authorized verified coordinator account.',
      );
      onSuccess('dashboard');
      return;
    }
    if (sourceTab === 'register') {
      showToast(
        'success',
        'Account created',
        verificationEmailSent
          ? `Welcome ${signedIn.fullName}. We sent a verification link to your email.`
          : `Welcome to DonorLoop, ${signedIn.fullName}.`,
      );
      if (roleChoice === 'donor' && signedIn.role !== 'admin') {
        onSuccess('donor-register');
      } else {
        onSuccess('dashboard');
      }
      return;
    }
    showToast(
      'success',
      signedIn.role === 'admin' ? 'Administrator signed in' : 'Welcome back',
      `Signed in securely as ${signedIn.fullName}.`,
    );
    onSuccess('dashboard');
  };

  const handleEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const email = loginEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!loginPassword) {
      setError('Please enter your password.');
      return;
    }
    setLoadingMode('email');
    try {
      const signedIn = await signInWithEmail(email, loginPassword);
      handlePostSignIn(signedIn, tab, 'donor');
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoadingMode(null);
    }
  };

  const handleEmailRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLocationError(null);

    const fullName = regName.trim();
    const email = regEmail.trim().toLowerCase();
    const mobile = regMobile.trim();
    const city = regCity.trim();
    const stateVal = regState.trim();

    if (fullName.length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!EMAIL_RE.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!PHONE_RE.test(mobile)) {
      setError('Please enter a valid mobile number (e.g. +91 98480 00000).');
      return;
    }
    if (!city || !stateVal) {
      setError('Please provide both your city and state.');
      return;
    }
    if (regPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!detectedLocation) {
      setLocationError(
        'Exact location detection is required (*). Please click "Detect Exact Location" before registering.',
      );
      return;
    }

    setLoadingMode('email');
    try {
      const { user: signedIn, verificationEmailSent } = await registerWithEmail({
        fullName,
        email,
        password: regPassword,
        mobile,
        city,
        state: stateVal,
        role: regRole,
        detectedLocation,
      });
      clearPendingAuthLocation();
      handlePostSignIn(signedIn, 'register', regRole, verificationEmailSent);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoadingMode(null);
    }
  };

  const handlePasswordReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSent(false);
    const email = resetEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    setLoadingMode('reset');
    try {
      await sendPasswordReset(email);
      setResetSent(true);
      showToast('success', 'Reset link sent', 'Check your inbox for password reset instructions.');
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoadingMode(null);
    }
  };

  const handleGoogleSignIn = async (role: 'donor' | 'requester' = 'donor') => {
    setError(null);
    setLocationError(null);
    if (tab === 'register' && !detectedLocation) {
      setLocationError(
        'Exact location detection is required (*). Please click "Detect Exact Location" before registering.',
      );
      return;
    }
    setLoadingMode('google');
    try {
      const signedIn = await signInWithGoogle(
        role,
        tab === 'register' ? detectedLocation : null,
      );
      if (tab === 'register') {
        clearPendingAuthLocation();
      }
      handlePostSignIn(signedIn, tab, role);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoadingMode(null);
    }
  };

  return (
    <div className="dl-hero-canvas -mt-20 min-h-[calc(100vh-120px)] pt-28 pb-16">
      <div className="mx-auto max-w-xl px-4 sm:px-6">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-[0.14em] text-[#FF8298] uppercase">
            DonorLoop Account Access
          </p>
          <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-4xl">
            {tab === 'login' && (forgotMode ? 'Reset your password' : 'Sign in to DonorLoop')}
            {tab === 'register' && 'Join DonorLoop'}
            {tab === 'admin' && 'Administrator Sign in'}
          </h1>
          <p className="mt-2 text-sm text-[#D8C7F2]/80">
            Register or sign in with your email and password, or continue with Google.
          </p>
        </div>

        <div className="mt-7 overflow-hidden rounded-3xl border border-[#F8E8DC]/18 bg-[#FFF8F4] shadow-[0_32px_80px_-20px_rgba(0,0,0,0.65)]">
          <div className="grid grid-cols-3 border-b border-[#E9DCE3] bg-[#F8E8DC]/65 p-1.5 text-xs font-semibold">
            {[
              { id: 'login', label: 'Sign in' },
              { id: 'register', label: 'Register' },
              { id: 'admin', label: 'Admin Access' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleTabChange(t.id as 'login' | 'register' | 'admin')}
                className={`cursor-pointer rounded-xl py-2.5 transition-all ${
                  tab === t.id
                    ? 'bg-[#310817] text-[#FFF8F4] shadow-sm'
                    : 'text-[#5C5364] hover:text-[#17131D]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="space-y-5 p-6 sm:p-8">
            {error && (
              <div className="rounded-xl border border-[#FDA4AF] bg-[#FFF1F2] p-3 text-sm text-[#9F1239]">
                {error}
              </div>
            )}

            {/* -------------------- SIGN IN (WITH FORGOT PASSWORD) -------------------- */}
            {tab === 'login' && forgotMode && (
              <form onSubmit={(e) => void handlePasswordReset(e)} className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(false);
                    setResetSent(false);
                    setError(null);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#5C5364] hover:text-[#D7193F]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </button>

                <p className="text-sm leading-relaxed text-[#5C5364]">
                  Enter the email address linked to your DonorLoop account and we will send a
                  password reset link.
                </p>

                {resetSent && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3.5 text-sm text-[#166534]">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      If an account exists for <strong>{resetEmail}</strong>, a password reset
                      link has been sent. Please check your inbox and spam folder.
                    </span>
                  </div>
                )}

                <div>
                  <label htmlFor="reset-email" className="block text-xs font-semibold text-[#3E3548]">
                    Email Address
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8C7F95]" />
                    <input
                      id="reset-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-[#E9DCE3] bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="dl-btn-primary flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" />
                  {loadingMode === 'reset' ? 'Sending Reset Link...' : 'Send Reset Link'}
                </button>
              </form>
            )}

            {tab === 'login' && !forgotMode && (
              <form onSubmit={(e) => void handleEmailLogin(e)} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-semibold text-[#3E3548]">
                    Email Address
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8C7F95]" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-[#E9DCE3] bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-xs font-semibold text-[#3E3548]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(loginEmail);
                        setForgotMode(true);
                        setResetSent(false);
                        setError(null);
                      }}
                      className="cursor-pointer text-xs font-semibold text-[#D7193F] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8C7F95]" />
                    <input
                      id="login-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-[#E9DCE3] bg-white py-2.5 pr-10 pl-10 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-[#7E7287] hover:text-[#17131D]"
                    >
                      {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="dl-btn-primary w-full cursor-pointer rounded-2xl px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  {loadingMode === 'email' ? 'Signing in...' : 'Sign in with Email'}
                </button>
              </form>
            )}

            {/* -------------------- REGISTER -------------------- */}
            {tab === 'register' && (
              <form onSubmit={(e) => void handleEmailRegister(e)} className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#3E3548]">Choose your starting role</p>
                  <div className="grid grid-cols-2 gap-3">
                    {(['donor', 'requester'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRegRole(r)}
                        className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border p-3.5 text-sm font-semibold transition-all ${
                          regRole === r
                            ? 'border-[#310817] bg-[#310817] text-[#FFF8F4]'
                            : 'border-[#E9DCE3] bg-white text-[#4B4453]'
                        }`}
                      >
                        <UserCheck className="h-4 w-4" />
                        {r === 'donor' ? 'Donor' : 'Requester'}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-[#6A5F72]">
                    {regRole === 'donor'
                      ? 'After registering, complete your donor profile to receive a unique DNR ID.'
                      : 'After registering, create and track structured blood requests with REQ IDs.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-[#3E3548]">
                      Full Name *
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      autoComplete="name"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g. Priya Sharma"
                      className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-white px-3.5 py-2.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-semibold text-[#3E3548]">
                      Email Address *
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      maxLength={150}
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-white px-3.5 py-2.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-mobile" className="block text-xs font-semibold text-[#3E3548]">
                      Mobile Number *
                    </label>
                    <input
                      id="reg-mobile"
                      type="tel"
                      required
                      maxLength={30}
                      autoComplete="tel"
                      value={regMobile}
                      onChange={(e) => setRegMobile(e.target.value)}
                      placeholder="+91 98480 00000"
                      className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-white px-3.5 py-2.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-city" className="block text-xs font-semibold text-[#3E3548]">
                      City *
                    </label>
                    <input
                      id="reg-city"
                      type="text"
                      required
                      maxLength={80}
                      value={regCity}
                      onChange={(e) => setRegCity(e.target.value)}
                      placeholder="e.g. Hyderabad"
                      className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-white px-3.5 py-2.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-state" className="block text-xs font-semibold text-[#3E3548]">
                      State *
                    </label>
                    <input
                      id="reg-state"
                      type="text"
                      required
                      maxLength={80}
                      value={regState}
                      onChange={(e) => setRegState(e.target.value)}
                      placeholder="e.g. Telangana"
                      className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-white px-3.5 py-2.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-semibold text-[#3E3548]">
                      Password *
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Min 8 characters"
                        className="w-full rounded-xl border border-[#E9DCE3] bg-white py-2.5 pr-10 pl-3.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((prev) => !prev)}
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-[#7E7287] hover:text-[#17131D]"
                      >
                        {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-confirm" className="block text-xs font-semibold text-[#3E3548]">
                      Confirm Password *
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="reg-confirm"
                        type={showRegConfirm ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        className="w-full rounded-xl border border-[#E9DCE3] bg-white py-2.5 pr-10 pl-3.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirm((prev) => !prev)}
                        aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-[#7E7287] hover:text-[#17131D]"
                      >
                        {showRegConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <LocationDetectorField
                  label="Exact Location (GPS Detection)"
                  helperText="Required (*) during registration so your exact pin appears when donors or requesters track you."
                  required
                  compact
                  value={detectedLocation}
                  onChange={(loc) => {
                    setDetectedLocation(loc);
                    savePendingAuthLocation(loc);
                    if (loc.city) setRegCity(loc.city);
                    if (loc.state) setRegState(loc.state);
                    setLocationError(null);
                  }}
                  validationError={locationError}
                />

                <button
                  type="submit"
                  disabled={busy}
                  className="dl-btn-primary w-full cursor-pointer rounded-2xl px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  {loadingMode === 'email'
                    ? 'Creating Account...'
                    : `Create ${regRole === 'donor' ? 'Donor' : 'Requester'} Account`}
                </button>
              </form>
            )}

            {/* -------------------- ADMIN ACCESS -------------------- */}
            {tab === 'admin' && (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#C9B4EA]/60 bg-[#D8C7F2]/30 p-4 text-xs leading-relaxed text-[#310817]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D7193F]" />
                  <span>
                    Sign in with your authorized verified administrator account to unlock user
                    management, donor verification, request moderation, inquiries, analytics, and
                    one-click demo seeding.
                  </span>
                </div>

                <form onSubmit={(e) => void handleEmailLogin(e)} className="space-y-3.5">
                  <div>
                    <label htmlFor="admin-email" className="block text-xs font-semibold text-[#3E3548]">
                      Administrator Email
                    </label>
                    <input
                      id="admin-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="admin@example.com"
                      className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-white px-3.5 py-2.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-password" className="block text-xs font-semibold text-[#3E3548]">
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="admin-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter administrator password"
                        className="w-full rounded-xl border border-[#E9DCE3] bg-white py-2.5 pr-10 pl-3.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-[#7E7287] hover:text-[#17131D]"
                      >
                        {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full cursor-pointer rounded-2xl bg-[#310817] px-5 py-3 text-sm font-bold text-[#FFF8F4] transition-colors hover:bg-[#491026] disabled:opacity-60"
                  >
                    {loadingMode === 'email' ? 'Verifying...' : 'Sign in as Administrator'}
                  </button>
                </form>
              </div>
            )}

            {/* -------------------- GOOGLE ALTERNATIVE -------------------- */}
            {!(tab === 'login' && forgotMode) && (
              <>
                <div className="flex items-center gap-3 text-[11px] font-semibold tracking-wider text-[#8C7F95] uppercase">
                  <span className="h-px flex-1 bg-[#E9DCE3]" />
                  <span>or continue with</span>
                  <span className="h-px flex-1 bg-[#E9DCE3]" />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleSignIn(tab === 'register' ? regRole : 'donor')}
                  className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-2xl border border-[#E9DCE3] bg-white px-5 py-3 text-sm font-bold text-[#17131D] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#D7193F]/45 hover:shadow-md disabled:opacity-60"
                >
                  <GoogleIcon />
                  {loadingMode === 'google'
                    ? 'Connecting to Google...'
                    : tab === 'admin'
                      ? 'Continue with Administrator Google Account'
                      : tab === 'register'
                        ? `Register as ${regRole === 'donor' ? 'Donor' : 'Requester'} with Google`
                        : 'Continue with Google'}
                </button>
              </>
            )}

            <div className="text-center text-xs text-[#6A5F72]">
              {tab === 'login' && !forgotMode && (
                <>
                  New to DonorLoop?{' '}
                  <button
                    type="button"
                    onClick={() => handleTabChange('register')}
                    className="cursor-pointer font-semibold text-[#D7193F] hover:underline"
                  >
                    Create an account
                  </button>
                </>
              )}
              {tab === 'register' && (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => handleTabChange('login')}
                    className="cursor-pointer font-semibold text-[#D7193F] hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>

            <div className="flex items-start gap-2 rounded-2xl border border-[#E9DCE3] bg-[#F8E8DC]/50 p-3.5 text-xs text-[#5C5364]">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D7193F]" />
              <span>
                Your email and phone number are stored in a private collection locked to you and
                authorized coordinators. Donors control when contact info is shared.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
