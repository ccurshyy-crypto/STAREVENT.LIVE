import { FormEvent, useState } from 'react';
import { Eye, EyeOff, Lock, User } from 'lucide-react';
import {
  type UnlockedOverlaySession,
  useOverlayAccess,
} from '../context/OverlayAccessContext';

interface AuthLoginSignupFormProps {
  theme?: 'navy' | 'light' | 'dark';
  initialLoginId?: string;
  idPrefix: string;
  onLoginSuccess?: (session?: UnlockedOverlaySession) => void;
}

export function AuthLoginSignupForm({
  theme = 'navy',
  initialLoginId = '',
  idPrefix,
  onLoginSuccess,
}: AuthLoginSignupFormProps) {
  const { unlockWithCredentials } = useOverlayAccess();

  const [loginId, setLoginId] = useState(initialLoginId);
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isLight = theme === 'light';

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setShowForgotHelp(false);

    const cleanId = loginId.trim();
    const cleanPass = loginPassword.trim();
    if (!cleanId || !cleanPass) {
      setErrorMsg('Please enter your Login ID and Password.');
      return;
    }

    setBusy(true);
    const res = await unlockWithCredentials(cleanId, cleanPass);
    setBusy(false);

    if (!res.ok) {
      setErrorMsg(
        res.error || 'Invalid Login ID or Password. Please check the credentials provided by Admin.'
      );
      return;
    }

    setLoginId('');
    setLoginPassword('');
    onLoginSuccess?.(res.session);
  };

  const inputShellClass = isLight
    ? 'w-full h-12 pl-11 pr-4 rounded-lg bg-white border border-slate-300 focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/20 focus:outline-none text-sm text-slate-900 placeholder:text-slate-400 transition'
    : 'w-full h-12 pl-11 pr-4 rounded-md bg-white border border-white/20 focus:border-[#3B82F6] focus:ring-2 focus:ring-[#3B82F6]/35 focus:outline-none text-sm font-medium text-slate-900 placeholder:text-slate-400 shadow-sm transition';

  return (
    <form onSubmit={handleLoginSubmit} className="space-y-4">
      {errorMsg && (
        <div
          role="alert"
          className={`rounded-md px-4 py-3 text-xs sm:text-sm font-medium ${
            isLight
              ? 'bg-red-50 border border-red-200 text-red-700'
              : 'bg-red-950/85 border border-red-400/50 text-red-100'
          }`}
        >
          {errorMsg}
        </div>
      )}

      {/* Login ID / Email Input */}
      <div className="relative">
        <label htmlFor={`${idPrefix}-login-id`} className="sr-only">
          Login ID or Email
        </label>
        <User
          className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          id={`${idPrefix}-login-id`}
          type="text"
          autoComplete="username"
          value={loginId}
          onChange={(e) => setLoginId(e.target.value)}
          placeholder="Enter Login ID or Email"
          className={inputShellClass}
        />
      </div>

      {/* Password Input */}
      <div className="relative">
        <label htmlFor={`${idPrefix}-login-pass`} className="sr-only">
          Password
        </label>
        <Lock
          className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          id={`${idPrefix}-login-pass`}
          type={showLoginPass ? 'text' : 'password'}
          autoComplete="current-password"
          value={loginPassword}
          onChange={(e) => setLoginPassword(e.target.value)}
          placeholder="Enter Password"
          className={`${inputShellClass} pr-11`}
        />
        <button
          type="button"
          onClick={() => setShowLoginPass((v) => !v)}
          aria-label={showLoginPass ? 'Hide password' : 'Show password'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-500 hover:text-slate-900 transition-colors"
        >
          {showLoginPass ? (
            <EyeOff className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Eye className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Primary Login Button */}
      <button
        type="submit"
        disabled={busy}
        className="w-full h-12 inline-flex items-center justify-center px-6 rounded-md bg-[#1677FF] hover:bg-[#0958D9] active:bg-[#003EB3] disabled:opacity-60 text-white font-semibold text-sm sm:text-base tracking-wide shadow-[0_8px_24px_rgba(22,119,255,0.35)] transition-colors cursor-pointer"
      >
        {busy ? 'Logging in...' : 'Login'}
      </button>

      {/* Forgot Password Helper */}
      <div className="text-center pt-1">
        <button
          type="button"
          onClick={() => setShowForgotHelp((v) => !v)}
          className={`text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
            isLight
              ? 'text-slate-600 hover:text-[#1677FF]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Forgot Password?
        </button>
        {showForgotHelp && (
          <p
            className={`mt-2 text-xs leading-relaxed rounded-md px-3.5 py-2.5 ${
              isLight
                ? 'bg-slate-100 text-slate-600 border border-slate-200'
                : 'bg-white/8 text-blue-100/90 border border-white/15'
            }`}
          >
            Login ID &amp; Password are created by Star Event Live Admin. Please contact the admin to receive or reset your credentials.
          </p>
        )}
      </div>
    </form>
  );
}
