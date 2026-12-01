import React from 'react';
import { SlidersHorizontal, Eye, EyeOff, Bell } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { useFinance } from '../../context/FinanceContext';
import { formatDate } from '../../utils/formatters';

export const Header: React.FC = () => {
  const { profile, setActiveTab, activeTab, isPrivacyMode, togglePrivacyMode } = useFinance();

  const pendingDetectedCount =
    useLiveQuery(
      () => db.detectedTransactions.where('status').equals('pending').count(),
      []
    ) || 0;

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Bom dia';
    if (hour < 18) return 'Boa tarde';
    return 'Boa noite';
  };

  const todayStr = new Date().toISOString().split('T')[0];

  return (
    <header className="relative z-10 px-5 pt-6 pb-4 flex items-center justify-between">
      {/* Left: User Avatar + Personalized Greeting */}
      <div className="flex items-center gap-3">
        <div
          onClick={() => setActiveTab('profile')}
          className="relative w-11 h-11 rounded-full p-0.5 bg-gradient-to-tr from-[#B7FF35] to-[#292929] cursor-pointer hover:opacity-90 transition-opacity"
        >
          <div className="w-full h-full bg-[#151515] rounded-full flex items-center justify-center font-bold text-sm text-[#B7FF35]">
            {profile?.name ? profile.name.slice(0, 2).toUpperCase() : 'FI'}
          </div>
          <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#32D583] border-2 border-[#080808] rounded-full" />
        </div>

        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[#A1A1A1] font-normal">{getGreeting()},</span>
            <span className="text-xs font-semibold text-white">{profile?.name || 'Usuário'}</span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <div className="flex items-center gap-1.5">
              <img src="/favicon.png" alt="FINORA AI" className="w-4 h-4 rounded-sm object-cover" />
              <span className="text-[11px] font-bold tracking-wider text-white">FINORA <span className="text-[#B7FF35]">AI</span></span>
            </div>
            <span className="text-[10px] text-[#666]">•</span>
            <span className="text-[10px] text-[#A1A1A1]">{formatDate(todayStr, 'short')}</span>
          </div>
        </div>
      </div>

      {/* Right: Activity Bell + Quick Privacy Toggle + Settings Pill */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setActiveTab('activity')}
          className={`relative w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer ${
            activeTab === 'activity'
              ? 'bg-[#B7FF35]/10 border-[#B7FF35] text-[#B7FF35]'
              : 'bg-[#151515] border-[#292929] text-[#A1A1A1] hover:text-white hover:border-[#383838]'
          }`}
          title="Central de Atividades e Notificações"
          aria-label="Central de Atividades"
        >
          <Bell className="w-4 h-4" />
          {pendingDetectedCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#B7FF35] text-black text-[9px] font-extrabold flex items-center justify-center">
              {pendingDetectedCount > 9 ? '9+' : pendingDetectedCount}
            </span>
          )}
        </button>

        <button
          onClick={togglePrivacyMode}
          className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer ${
            isPrivacyMode
              ? 'bg-[#B7FF35]/10 border-[#B7FF35] text-[#B7FF35] shadow-[0_0_12px_rgba(183,255,55,0.25)]'
              : 'bg-[#151515] border-[#292929] text-[#A1A1A1] hover:text-white hover:border-[#383838]'
          }`}
          title={isPrivacyMode ? 'Desativar Modo Privacidade' : 'Ativar Modo Privacidade (Ocultar Saldos)'}
          aria-label={isPrivacyMode ? 'Desativar Modo Privacidade' : 'Ativar Modo Privacidade'}
        >
          {isPrivacyMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>

        <button
          onClick={() => setActiveTab('profile')}
          className="w-10 h-10 rounded-full bg-[#151515] border border-[#292929] flex items-center justify-center text-[#A1A1A1] hover:text-white hover:border-[#383838] transition-colors cursor-pointer"
          aria-label="Configurações e Perfil"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
