import React, { Suspense, lazy, useState, useEffect } from 'react';
import { Header } from './Header';
import { BottomNavigation } from './BottomNavigation';
import { useFinance } from '../../context/FinanceContext';
import { DashboardView } from '../dashboard/DashboardView';
import { TransactionModal } from '../transactions/TransactionModal';
import { isPrivacyLockEnabled, verifyPrivacyPin } from '../../services/privacyLockService';
import { Lock } from 'lucide-react';

const TransactionsView = lazy(() =>
  import('../transactions/TransactionsView').then((m) => ({ default: m.TransactionsView }))
);
const AgentView = lazy(() =>
  import('../agent/AgentView').then((m) => ({ default: m.AgentView }))
);
const PlanningView = lazy(() =>
  import('../planning/PlanningView').then((m) => ({ default: m.PlanningView }))
);
const ProfileView = lazy(() =>
  import('../profile/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const ActivityCenterView = lazy(() =>
  import('../activity/ActivityCenterView').then((m) => ({ default: m.ActivityCenterView }))
);

const ViewFallback: React.FC = () => (
  <div className="px-5 py-12 flex flex-col items-center justify-center gap-2 text-[#888]">
    <div className="w-6 h-6 rounded-full border-2 border-[#B7FF35] border-t-transparent animate-spin" />
    <span className="text-[11px]">Carregando módulo...</span>
  </div>
);

export const AppLayout: React.FC = () => {
  const { activeTab, isLoading } = useFinance();
  const [isLocked, setIsLocked] = useState<boolean>(() => isPrivacyLockEnabled());
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  useEffect(() => {
    setIsLocked(isPrivacyLockEnabled());

    let hiddenAt = 0;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (
        document.visibilityState === 'visible' &&
        isPrivacyLockEnabled() &&
        hiddenAt > 0 &&
        Date.now() - hiddenAt > 15_000
      ) {
        setIsLocked(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await verifyPrivacyPin(pinInput);
    if (res.ok) {
      setIsLocked(false);
      setPinInput('');
      setPinError('');
    } else if (res.lockoutSeconds > 0) {
      setPinError(`Muitas tentativas. Aguarde ${res.lockoutSeconds}s para tentar novamente.`);
      setPinInput('');
    } else {
      setPinError(`PIN incorreto. Restam ${res.attemptsLeft} tentativa(s).`);
      setPinInput('');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#080808] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#B7FF35] text-black flex items-center justify-center font-extrabold text-xl animate-pulse">
            F
          </div>
          <span className="text-xs font-semibold text-[#A1A1A1] tracking-wider uppercase">
            Carregando FINORA AI...
          </span>
        </div>
      </div>
    );
  }

  if (isLocked) {
    return (
      <div className="min-h-screen bg-[#080808] text-white flex items-center justify-center px-6 font-sans">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-xs bg-[#141414] border border-[#282828] rounded-3xl p-6 space-y-4 text-center shadow-2xl"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#B7FF35]/15 border border-[#B7FF35]/40 text-[#B7FF35] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-white">FINORA AI Protegido</h1>
            <p className="text-xs text-[#999] mt-1">
              Digite seu PIN de privacidade para acessar seus dados financeiros.
            </p>
          </div>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
            placeholder="••••"
            autoFocus
            className="w-full text-center tracking-[0.6em] text-lg font-bold bg-[#0D0D0D] border border-[#2F2F2F] rounded-2xl py-3 text-white focus:outline-none focus:border-[#B7FF35]"
          />
          {pinError && <p className="text-[11px] text-[#FF6464]">{pinError}</p>}
          <button
            type="submit"
            disabled={pinInput.length < 4}
            className="w-full py-3 rounded-2xl bg-[#B7FF35] text-black text-xs font-extrabold disabled:opacity-40 cursor-pointer"
          >
            Desbloquear
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080808] text-white flex justify-center font-sans">
      <div className="w-full max-w-md min-h-screen relative flex flex-col bg-[#080808] border-x border-[#1a1a1a]/60 shadow-2xl">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-md h-96 pointer-events-none glow-ambient-top z-0" />
        <div className="absolute top-1/3 right-0 w-60 h-60 bg-[#B7FF35]/5 rounded-full blur-3xl pointer-events-none z-0" />

        <Header />

        <main className="flex-1 relative z-10 pb-28">
          <Suspense fallback={<ViewFallback />}>
            {activeTab === 'home' && <DashboardView />}
            {activeTab === 'transactions' && <TransactionsView />}
            {activeTab === 'agent' && <AgentView />}
            {activeTab === 'planning' && <PlanningView />}
            {activeTab === 'profile' && <ProfileView />}
            {activeTab === 'activity' && <ActivityCenterView />}
          </Suspense>
        </main>

        <TransactionModal />
        <BottomNavigation />
      </div>
    </div>
  );
};
