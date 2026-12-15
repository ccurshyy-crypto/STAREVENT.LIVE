import { FormEvent, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  LockOpen,
  Mail,
  Phone,
  UserPlus,
} from 'lucide-react';
import {
  type UnlockedOverlaySession,
  useOverlayAccess,
} from '../context/OverlayAccessContext';

interface AuthLoginSignupFormProps {
  theme?: 'light' | 'dark';
  initialLoginId?: string;
  idPrefix: string;
  onLoginSuccess?: (session?: UnlockedOverlaySession) => void;
}

export function AuthLoginSignupForm({
  theme = 'light',
  initialLoginId = '',
  idPrefix,
  onLoginSuccess,
}: AuthLoginSignupFormProps) {
  const { unlockWithCredentials, signupWithCredentials, unlockWithGoogle } =
    useOverlayAccess();

  const [tab, setTab] = useState<'login' | 'signup'>('login');

  // Login state
  const [loginId, setLoginId] = useState(initialLoginId);
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);

  // Signup state
  const [signupMode, setSignupMode] = useState<'mobile' | 'gmail'>('mobile');
  const [signupName, setSignupName] = useState('');
  const [signupIdentifier, setSignupIdentifier] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [showSignupPass, setShowSignupPass] = useState(false);

  // Shared UI state
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isDark = theme === 'dark';

  const switchTab = (next: 'login' | 'signup') => {
    setTab(next);
    setErrorMsg(null);
    if (next === 'signup') {
      setSuccessMsg(null);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    const res = await unlockWithCredentials(loginId, loginPassword);
    setBusy(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Invalid Mobile Number, Gmail ID, or Password.');
      return;
    }

    setLoginId('');
    setLoginPassword('');
    onLoginSuccess?.(res.session);
  };

  const handleSignupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanName = signupName.trim();
    const cleanIdentifier = signupIdentifier.trim();
    const cleanPass = signupPassword.trim();
    const cleanConfirm = signupConfirmPassword.trim();

    if (cleanName.length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!cleanIdentifier) {
      setErrorMsg(
        signupMode === 'mobile'
          ? 'Please enter your 10-digit Mobile Number.'
          : 'Please enter your Gmail ID.'
      );
      return;
    }
    if (cleanPass.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (cleanPass !== cleanConfirm) {
      setErrorMsg('Password and Confirm Password do not match.');
      return;
    }

    setBusy(true);
    const res = await signupWithCredentials({
      mode: signupMode,
      name: cleanName,
      identifier: cleanIdentifier,
      password: cleanPass,
    });
    setBusy(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Signup failed. Please check your details.');
      return;
    }

    const registeredLoginId = res.loginIdentifier || cleanIdentifier;
    setLoginId(registeredLoginId);
    setLoginPassword('');
    setSignupName('');
    setSignupIdentifier('');
    setSignupPassword('');
    setSignupConfirmPassword('');
    setTab('login');
    setSuccessMsg(
      `Account created${res.accessId ? ` (ID: ${res.accessId})` : ''}! Now enter your Password below and click Login.`
    );
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setGoogleBusy(true);
    const res = await unlockWithGoogle();
    setGoogleBusy(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not sign in with Google.');
      return;
    }

    onLoginSuccess?.(res.session);
  };

  const inputBase = isDark
    ? 'w-full px-4 py-3 rounded-xl bg-[#09090D] border border-white/15 focus:border-[#FFE600] focus:outline-none text-sm text-white placeholder:text-zinc-500'
    : 'w-full px-4 py-3 rounded-xl bg-white border border-slate-300 focus:border-[#FF8C00] focus:outline-none text-sm text-slate-900 placeholder:text-slate-400';

  const labelBase = isDark
    ? 'block text-xs font-bold uppercase tracking-wider text-zinc-300'
    : 'block text-xs font-bold uppercase tracking-wider text-slate-700';

  return (
    <div className="space-y-4">
      {/* Login / Sign Up Mode Switcher */}
      <div
        role="tablist"
        aria-label="Account access mode"
        className={`grid grid-cols-2 gap-1.5 p-1 rounded-xl ${
          isDark
            ? 'bg-[#09090D] border border-white/12'
            : 'bg-slate-100 border border-slate-200'
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'login'}
          onClick={() => switchTab('login')}
          className={`min-h-[40px] rounded-lg font-display font-black text-xs sm:text-sm uppercase tracking-wide ${
            tab === 'login'
              ? isDark
                ? 'bg-[#FFE600] text-[#09090D]'
                : 'wo-btn-primary text-white shadow-sm'
              : isDark
                ? 'text-zinc-300 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Login
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'signup'}
          onClick={() => switchTab('signup')}
          className={`min-h-[40px] rounded-lg font-display font-black text-xs sm:text-sm uppercase tracking-wide ${
            tab === 'signup'
              ? isDark
                ? 'bg-[#FFE600] text-[#09090D]'
                : 'wo-btn-primary text-white shadow-sm'
              : isDark
                ? 'text-zinc-300 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Sign Up
        </button>
      </div>

      {/* Feedback Alerts */}
      {successMsg && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-semibold flex items-start gap-2 ${
            isDark
              ? 'bg-emerald-950/75 border border-emerald-400/45 text-emerald-100'
              : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium ${
            isDark
              ? 'bg-red-950/75 border border-red-500/50 text-red-100'
              : 'bg-red-50 border border-red-200 text-red-700'
          }`}
        >
          {errorMsg}
        </div>
      )}

      {tab === 'login' ? (
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={`${idPrefix}-login-id`} className={labelBase}>
              Mobile Number / Gmail ID / Access ID
            </label>
            <input
              id={`${idPrefix}-login-id`}
              type="text"
              autoComplete="username"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              placeholder="e.g. 9876543210 or name@gmail.com"
              className={`${inputBase} font-mono`}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${idPrefix}-login-pass`} className={labelBase}>
              Password
            </label>
            <div className="relative">
              <input
                id={`${idPrefix}-login-pass`}
                type={showLoginPass ? 'text' : 'password'}
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter your password"
                className={`${inputBase} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowLoginPass((v) => !v)}
                aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg ${
                  isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-slate-400 hover:text-[#FF8C00]'
                }`}
              >
                {showLoginPass ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || googleBusy}
            className={`w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl disabled:opacity-60 font-display font-black text-sm sm:text-base uppercase tracking-wide ${
              isDark
                ? 'bg-gradient-to-r from-[#FFE600] to-[#FACC15] hover:from-[#FEF08A] hover:to-[#FFE600] text-[#09090D]'
                : 'wo-btn-primary text-white'
            }`}
          >
            <LockOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{busy ? 'Verifying...' : 'Login'}</span>
          </button>

          <p className={`text-center text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
            New user?{' '}
            <button
              type="button"
              onClick={() => switchTab('signup')}
              className={`font-bold underline ${
                isDark ? 'text-[#FFE600]' : 'text-[#FF8C00]'
              }`}
            >
              Sign Up with Mobile or Gmail
            </button>
          </p>
        </form>
      ) : (
        <form onSubmit={handleSignupSubmit} className="space-y-3.5">
          {/* Choose Mobile Number or Gmail ID */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setSignupMode('mobile');
                setSignupIdentifier('');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold ${
                signupMode === 'mobile'
                  ? isDark
                    ? 'bg-[#FFE600]/15 border-[#FFE600] text-[#FFE600]'
                    : 'bg-[#FFF3E0] border-[#FF8C00] text-[#B45309]'
                  : isDark
                    ? 'bg-[#09090D] border-white/12 text-zinc-400 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Mobile Number</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSignupMode('gmail');
                setSignupIdentifier('');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold ${
                signupMode === 'gmail'
                  ? isDark
                    ? 'bg-[#FFE600]/15 border-[#FFE600] text-[#FFE600]'
                    : 'bg-[#FFF3E0] border-[#FF8C00] text-[#B45309]'
                  : isDark
                    ? 'bg-[#09090D] border-white/12 text-zinc-400 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Gmail ID</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${idPrefix}-signup-name`} className={labelBase}>
              Full Name
            </label>
            <input
              id={`${idPrefix}-signup-name`}
              type="text"
              autoComplete="name"
              value={signupName}
              onChange={(e) => setSignupName(e.target.value)}
              placeholder="e.g. Rahul Sharma"
              maxLength={80}
              className={inputBase}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${idPrefix}-signup-identifier`} className={labelBase}>
              {signupMode === 'mobile' ? 'Mobile Number (10 digits)' : 'Gmail ID'}
            </label>
            {signupMode === 'mobile' ? (
              <div className="flex items-stretch gap-2">
                <span
                  className={`inline-flex items-center px-3 rounded-xl border text-xs font-mono font-bold shrink-0 ${
                    isDark
                      ? 'bg-[#09090D] border-white/15 text-[#FFE600]'
                      : 'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  +91
                </span>
                <input
                  id={`${idPrefix}-signup-identifier`}
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  value={signupIdentifier}
                  onChange={(e) => setSignupIdentifier(e.target.value.replace(/[^\d\s+-]/g, '').slice(0, 14))}
                  placeholder="9876543210"
                  className={`${inputBase} font-mono`}
                />
              </div>
            ) : (
              <input
                id={`${idPrefix}-signup-identifier`}
                type="email"
                autoComplete="email"
                value={signupIdentifier}
                onChange={(e) => setSignupIdentifier(e.target.value)}
                placeholder="yourname@gmail.com"
                maxLength={254}
                className={`${inputBase} font-mono`}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor={`${idPrefix}-signup-pass`} className={labelBase}>
                Create Password
              </label>
              <div className="relative">
                <input
                  id={`${idPrefix}-signup-pass`}
                  type={showSignupPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  placeholder="Min 6 chars"
                  className={`${inputBase} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowSignupPass((v) => !v)}
                  aria-label={showSignupPass ? 'Hide password' : 'Show password'}
                  className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg ${
                    isDark
                      ? 'text-zinc-400 hover:text-white'
                      : 'text-slate-400 hover:text-[#FF8C00]'
                  }`}
                >
                  {showSignupPass ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${idPrefix}-signup-confirm`} className={labelBase}>
                Confirm Password
              </label>
              <input
                id={`${idPrefix}-signup-confirm`}
                type={showSignupPass ? 'text' : 'password'}
                autoComplete="new-password"
                value={signupConfirmPassword}
                onChange={(e) => setSignupConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className={inputBase}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || googleBusy}
            className={`w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl disabled:opacity-60 font-display font-black text-sm sm:text-base uppercase tracking-wide ${
              isDark
                ? 'bg-gradient-to-r from-[#FFE600] to-[#FACC15] hover:from-[#FEF08A] hover:to-[#FFE600] text-[#09090D]'
                : 'wo-btn-primary text-white'
            }`}
          >
            <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{busy ? 'Creating Account...' : 'Create Account (Sign Up)'}</span>
          </button>

          <p className={`text-center text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
            Already registered?{' '}
            <button
              type="button"
              onClick={() => switchTab('login')}
              className={`font-bold underline ${
                isDark ? 'text-[#FFE600]' : 'text-[#FF8C00]'
              }`}
            >
              Go to Login
            </button>
          </p>
        </form>
      )}

      {/* Divider + Google Sign-In */}
      <div className="relative flex items-center py-0.5">
        <div
          className={`flex-grow border-t ${isDark ? 'border-white/15' : 'border-slate-200'}`}
        />
        <span
          className={`mx-3 text-[11px] font-bold uppercase tracking-wider ${
            isDark ? 'text-zinc-500' : 'text-slate-400'
          }`}
        >
          or
        </span>
        <div
          className={`flex-grow border-t ${isDark ? 'border-white/15' : 'border-slate-200'}`}
        />
      </div>

      <button
        type="button"
        disabled={busy || googleBusy}
        onClick={() => void handleGoogleLogin()}
        className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-xl font-display font-bold text-sm disabled:opacity-60 ${
          isDark
            ? 'bg-white hover:bg-zinc-100 text-slate-900'
            : 'bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 shadow-sm'
        }`}
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
          />
          <path
            fill="#34A853"
            d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
          />
          <path
            fill="#EA4335"
            d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
          />
        </svg>
        <span>{googleBusy ? 'Signing in...' : 'Continue with Google'}</span>
      </button>
    </div>
  );
}
