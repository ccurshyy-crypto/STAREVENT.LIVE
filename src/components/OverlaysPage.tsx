import { ArrowLeft, Lock } from 'lucide-react';
import { useOverlayAccess } from '../context/OverlayAccessContext';
import { Language, tLang } from '../data/content';
import { AuthLoginSignupForm } from './AuthLoginSignupForm';
import { CricketSuiteApp } from './cricket/CricketSuiteApp';

interface OverlaysPageProps {
  lang: Language;
  onBackHome: () => void;
  onOpenOwnerAdmin?: () => void;
}

export function OverlaysPage({ lang, onBackHome, onOpenOwnerAdmin }: OverlaysPageProps) {
  const { session, isUnlocked, isReady, lockAndLogout } = useOverlayAccess();

  const initialUrlId =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('id') || '').trim()
      : '';

  if (!isReady && (!isUnlocked || !session)) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 text-[#F4F4F5]">
        <div className="bg-[#111116] border border-white/15 rounded-2xl px-8 py-6 text-center space-y-2 shadow-2xl">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#FFE600]">
            Star Event Live · Overlay Access
          </p>
          <p className="text-sm text-zinc-300">Verifying overlay access...</p>
        </div>
      </div>
    );
  }

  // Locked Gate: Login & Mobile/Gmail Sign Up
  if (!isUnlocked || !session) {
    return (
      <div className="min-h-[75vh] text-[#F4F4F5] py-8 sm:py-14 px-3 sm:px-6 lg:px-8">
        <div className="max-w-lg mx-auto space-y-5">
          <div className="flex items-center justify-start">
            <button
              type="button"
              onClick={onBackHome}
              className="btn-glass-pro inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-zinc-100 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFE600]"
            >
              <ArrowLeft className="w-4 h-4 text-[#FFE600]" aria-hidden="true" />
              <span>
                {tLang(
                  {
                    en: 'Back to Home',
                    mr: 'मुख्य पृष्ठावर परत जा',
                    hi: 'होम पेज पर वापस जाएं',
                    gu: 'હોમ પેજ પર પાછા જાઓ',
                  },
                  lang
                )}
              </span>
            </button>
          </div>

          <div className="bg-[#111116] border border-[#FFE600]/35 rounded-2xl overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.78)]">
            <div className="h-1 w-full bg-gradient-to-r from-[#DC2626] via-[#FFE600] to-[#DC2626]" />

            <div className="p-5 sm:p-8 space-y-5">
              <div className="text-center space-y-2">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#DC2626]/20 border border-[#FFE600]/45 flex items-center justify-center">
                  <Lock className="w-7 h-7 text-[#FFE600]" aria-hidden="true" />
                </div>
                <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#FFE600]">
                  STAR EVENT LIVE · ACCOUNT ACCESS
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-black text-white leading-tight">
                  Login / Sign Up
                </h1>
                <p className="text-xs sm:text-sm text-zinc-400">
                  Sign up using your Mobile Number or Gmail ID, then log in with your ID &amp; Password to open your live scoreboard dashboard.
                </p>
              </div>

              <AuthLoginSignupForm
                theme="dark"
                initialLoginId={initialUrlId}
                idPrefix="overlays-auth"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Unlocked State: Complete User Dashboard, Live Scoring & Single Permanent Overlay Link
  return (
    <CricketSuiteApp
      session={session}
      onLogout={lockAndLogout}
      onBackHome={onBackHome}
      onOpenOwnerAdmin={onOpenOwnerAdmin}
    />
  );
}
