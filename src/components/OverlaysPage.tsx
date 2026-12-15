import { ArrowLeft } from 'lucide-react';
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
      <div className="min-h-[75vh] bg-[#060E38] flex items-center justify-center px-4 py-16 text-white">
        <div className="bg-[#0B174D] border border-white/15 rounded-xl px-8 py-6 text-center space-y-2 shadow-2xl">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#3B82F6]">
            Star Event Live · Dashboard
          </p>
          <p className="text-sm text-blue-100/80">Verifying access...</p>
        </div>
      </div>
    );
  }

  // Clean Admin-Provisioned ID & Password Login Page (matching reference layout)
  if (!isUnlocked || !session) {
    return (
      <div className="min-h-[82vh] bg-gradient-to-b from-[#07113E] via-[#060E38] to-[#040926] text-white flex flex-col">
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-blue-100/85 hover:text-white bg-white/8 hover:bg-white/14 border border-white/15 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            <ArrowLeft className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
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

        <div className="flex-1 flex items-center justify-center px-4 sm:px-6 py-12 sm:py-20">
          <div className="w-full max-w-[460px] space-y-7">
            <div className="flex flex-wrap items-baseline justify-center gap-x-2.5 gap-y-1 text-center">
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                Login
              </h1>
              <span className="text-base sm:text-lg font-semibold text-[#2563EB]">
                Access Your Dashboard
              </span>
            </div>

            <AuthLoginSignupForm
              theme="navy"
              initialLoginId={initialUrlId}
              idPrefix="overlays-auth"
            />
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
