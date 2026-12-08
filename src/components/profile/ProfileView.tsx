import React, { useState, useRef, useEffect } from 'react';
import {
  User,
  Shield,
  Download,
  Upload,
  RotateCcw,
  Smartphone,
  Check,
  AlertTriangle,
  Key,
  FileSpreadsheet,
  Clock,
  Lock,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { resetDatabase } from '../../db/database';
import { toCents, formatDate } from '../../utils/formatters';
import { encryptText, decryptText } from '../../services/cryptoService';
import { BackupValidationResult, validateBackupJSON } from '../../services/backupService';
import {
  disablePrivacyPin,
  isPrivacyLockEnabled,
  setPrivacyPin,
} from '../../services/privacyLockService';

export const ProfileView: React.FC = () => {
  const {
    profile,
    updateProfile,
    lastBackupDate,
    triggerBackupJSON,
    triggerExportCSV,
    validateAndRestoreBackupFile,
  } = useFinance();

  const [name, setName] = useState(profile?.name || '');
  const [initialBalanceStr, setInitialBalanceStr] = useState(
    profile ? (profile.initialBalance / 100).toFixed(2) : '0.00'
  );
  const [apiKeyCustom, setApiKeyCustom] = useState('');
  const [pinEnabled, setPinEnabled] = useState<boolean>(() => isPrivacyLockEnabled());
  const [newPin, setNewPin] = useState('');
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [backupSuccessMsg, setBackupSuccessMsg] = useState<string | null>(null);
  const [restoreModalData, setRestoreModalData] = useState<{
    file: File;
    stats?: BackupValidationResult['stats'];
  } | null>(null);
  const [restoreErrorMsg, setRestoreErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Decrypt stored API key if encrypted
  useEffect(() => {
    if (profile?.apiKeyCustom) {
      decryptText(profile.apiKeyCustom).then((decrypted) => {
        // Nunca exibe o valor criptografado bruto se a descriptografia falhar
        setApiKeyCustom(decrypted || '');
      });
    } else {
      setApiKeyCustom('');
    }
  }, [profile?.apiKeyCustom]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const balanceCents = toCents(initialBalanceStr);
    
    // Encrypt sensitive custom key before saving to storage
    const encryptedKey = apiKeyCustom.trim() ? await encryptText(apiKeyCustom.trim()) : undefined;

    await updateProfile({
      name: name.trim() || 'Usuário',
      initialBalance: balanceCents,
      apiKeyCustom: encryptedKey,
    });
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  const handleToggleConsent = async () => {
    if (!profile) return;
    const nextConsent = !profile.aiExternalConsent;
    await updateProfile({ aiExternalConsent: nextConsent });
  };

  const handleExportJSON = async () => {
    try {
      const fileName = await triggerBackupJSON();
      setBackupSuccessMsg(`Backup gerado com sucesso: ${fileName}`);
      setTimeout(() => setBackupSuccessMsg(null), 5000);
    } catch (err) {
      alert('Erro ao gerar backup JSON: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleExportCSV = async () => {
    try {
      const fileName = await triggerExportCSV();
      setBackupSuccessMsg(`Extrato exportado para Excel: ${fileName}`);
      setTimeout(() => setBackupSuccessMsg(null), 5000);
    } catch (err) {
      alert('Erro ao exportar CSV: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const validation = await validateBackupJSON(text);

      if (!validation.valid) {
        setRestoreErrorMsg(validation.error || 'Arquivo de backup inválido.');
        setTimeout(() => setRestoreErrorMsg(null), 6000);
        return;
      }

      // Open safe confirmation modal with stats preview
      setRestoreModalData({
        file,
        stats: validation.stats,
      });
    } catch (err) {
      setRestoreErrorMsg('Falha ao ler arquivo: ' + (err instanceof Error ? err.message : String(err)));
      setTimeout(() => setRestoreErrorMsg(null), 6000);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const confirmRestore = async () => {
    if (!restoreModalData) return;
    const result = await validateAndRestoreBackupFile(restoreModalData.file);
    setRestoreModalData(null);

    if (result.success) {
      setBackupSuccessMsg(result.message);
      setTimeout(() => {
        setBackupSuccessMsg(null);
        window.location.reload();
      }, 2000);
    } else {
      setRestoreErrorMsg(result.message);
      setTimeout(() => setRestoreErrorMsg(null), 6000);
    }
  };

  const handleResetData = async () => {
    if (
      confirm(
        'ATENÇÃO CRÍTICA: Isso apagará todas as suas movimentações, metas e orçamentos deste aparelho. Tem certeza absoluta que deseja restaurar os dados de fábrica?'
      )
    ) {
      await resetDatabase();
      alert('Banco de dados restaurado aos padrões iniciais com sucesso!');
      window.location.reload();
    }
  };

  return (
    <div className="px-5 py-2 space-y-5 animate-fadeIn pb-28">
      {/* Header */}
      <div>
        <h1 className="text-xl font-extrabold text-white tracking-tight">Perfil & Configurações</h1>
        <p className="text-xs text-[#A1A1A1]">Privacidade, backup e preferências do FINORA</p>
      </div>

      {/* 1. Informações Básicas do Usuário */}
      <form onSubmit={handleSaveProfile} className="bg-[#151515] border border-[#262626] rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-[#262626]">
          <User className="w-4 h-4 text-[#B7FF35]" />
          <h2 className="text-xs font-bold text-white uppercase tracking-wider">
            Dados Pessoais & Saldo Inicial
          </h2>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#A1A1A1] mb-1.5">
            Seu Nome
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-[#1c1c1c] border border-[#292929] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#B7FF35]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#A1A1A1] mb-1.5">
            Saldo Inicial de Partida (R$)
          </label>
          <input
            type="number"
            step="0.01"
            value={initialBalanceStr}
            onChange={(e) => setInitialBalanceStr(e.target.value)}
            className="w-full bg-[#1c1c1c] border border-[#292929] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#B7FF35]"
          />
          <p className="text-[10px] text-[#666] mt-1">
            Valor de saldo que você possuía antes de iniciar os registros no FINORA.
          </p>
        </div>

        {/* Custom AI Key */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-[#A1A1A1] flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-[#B7FF35]" />
              Chave de API do Assistente (Gemini / OpenAI)
            </label>
            <button
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              className="text-[10px] text-[#888] hover:text-white"
            >
              {showApiKey ? 'Ocultar' : 'Exibir'}
            </button>
          </div>
          <input
            type={showApiKey ? 'text' : 'password'}
            placeholder="Chave do Gemini ou OpenAI"
            value={apiKeyCustom}
            onChange={(e) => setApiKeyCustom(e.target.value)}
            className="w-full bg-[#1c1c1c] border border-[#292929] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#B7FF35] font-mono text-[11px]"
          />
          <p className="text-[10px] text-[#666] mt-1">
            Conectada ao modelo de alta velocidade <strong>Gemini 3.8 Flash</strong> com raciocínio financeiro.
          </p>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 bg-[#B7FF35] text-black text-xs font-bold rounded-xl hover:opacity-90 active:scale-98 transition-all cursor-pointer flex items-center justify-center gap-1.5"
        >
          {saveSuccess ? (
            <>
              <Check className="w-4 h-4 stroke-[3]" /> Dados Salvos!
            </>
          ) : (
            'Salvar Alterações'
          )}
        </button>
      </form>

      {/* 2. Consentimento e Privacidade de IA */}
      <div className="bg-[#151515] border border-[#262626] rounded-3xl p-5 shadow-xl space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-[#262626]">
          <Shield className="w-4 h-4 text-[#38BDF8]" />
          <h2 className="text-xs font-bold text-white uppercase tracking-wider">
            Privacidade & Processamento de IA
          </h2>
        </div>

        <p className="text-xs text-[#A1A1A1] leading-relaxed">
          Com a autorização ativa, o FINORA envia ao Google Gemini suas mensagens ao assistente, saldos e totais do mês, gastos por categoria, metas e a descrição, valor e data de lançamentos recentes e contas pendentes. Com o monitor de notificações ativo, notificações bancárias que o app não consegue ler sozinho também podem ser enviadas para interpretação. Senhas e credenciais bancárias nunca são transmitidas. Sem autorização, nada é enviado e o assistente fica desativado.
        </p>

        <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-2xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-white">Autorizar Análise por IA Externa</div>
            <div className="text-[10px] text-[#777]">
              {profile?.aiExternalConsent ? 'Status: Autorizado' : 'Status: Não autorizado (assistente desativado)'}
            </div>
          </div>

          <button
            onClick={handleToggleConsent}
            className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${
              profile?.aiExternalConsent ? 'bg-[#B7FF35]' : 'bg-[#333]'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full bg-black absolute top-0.5 transition-transform ${
                profile?.aiExternalConsent ? 'right-0.5' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        {/* Bloqueio por PIN local */}
        <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#B7FF35]" />
              <div>
                <div className="text-xs font-bold text-white">Bloqueio de Privacidade (PIN)</div>
                <div className="text-[10px] text-[#777]">
                  {pinEnabled ? 'Ativo na abertura do aplicativo' : 'Desativado'}
                </div>
              </div>
            </div>
            {pinEnabled && (
              <button
                type="button"
                onClick={() => {
                  disablePrivacyPin();
                  setPinEnabled(false);
                  setPinFeedback('Bloqueio por PIN desativado.');
                }}
                className="text-[11px] font-bold text-[#FF6464] hover:underline cursor-pointer"
              >
                Desativar
              </button>
            )}
          </div>

          {!pinEnabled && (
            <div className="flex items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="PIN (4 a 6 dígitos)"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                className="flex-1 bg-[#121212] border border-[#2F2F2F] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#B7FF35]"
              />
              <button
                type="button"
                disabled={newPin.length < 4}
                onClick={async () => {
                  await setPrivacyPin(newPin);
                  setPinEnabled(true);
                  setNewPin('');
                  setPinFeedback('Bloqueio por PIN ativado com hash seguro!');
                }}
                className="px-3 py-2 rounded-xl bg-[#B7FF35] text-black text-[11px] font-bold disabled:opacity-40 cursor-pointer"
              >
                Ativar PIN
              </button>
            </div>
          )}
          {pinFeedback && <p className="text-[11px] text-[#B7FF35]">{pinFeedback}</p>}
        </div>
      </div>

      {/* 3. Gerenciamento de Dados & Backups */}
      <div className="bg-[#151515] border border-[#262626] rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-[#262626]">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#B7FF35]" />
            <h2 className="text-xs font-bold text-white uppercase tracking-wider">
              Gerenciamento de Dados
            </h2>
          </div>
          <span className="text-[10px] text-[#A1A1A1] bg-[#202020] px-2 py-0.5 rounded-full border border-[#292929]">
            Local-First
          </span>
        </div>

        {/* Warning Banner */}
        <div className="bg-[#1c1c1c] border border-[#332a15] rounded-2xl p-3.5 text-xs text-[#A1A1A1] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-white">Importância das Cópias Externas</p>
            <p className="text-[11px] leading-relaxed text-[#888]">
              Seus registros residem exclusivamente no armazenamento do seu navegador/dispositivo. Limpezas de dados do sistema ou desinstalação apagarão esses dados. Gere cópias externas periodicamente para garantir total segurança patrimonial.
            </p>
          </div>
        </div>

        {/* Status Indicators */}
        <div className="bg-[#181818] border border-[#262626] rounded-2xl p-3 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-[#A1A1A1]">
            <Clock className="w-4 h-4 text-[#B7FF35]" />
            <span>Último backup realizado:</span>
          </div>
          <span className="font-semibold text-white">
            {lastBackupDate ? formatDate(lastBackupDate.split('T')[0], 'short') : 'Nenhum backup recente'}
          </span>
        </div>

        {backupSuccessMsg && (
          <div className="p-3 bg-[#32D583]/15 border border-[#32D583]/30 rounded-xl text-xs text-[#32D583] font-semibold flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{backupSuccessMsg}</span>
          </div>
        )}

        {restoreErrorMsg && (
          <div className="p-3 bg-[#FF6464]/15 border border-[#FF6464]/30 rounded-xl text-xs text-[#FF6464] font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{restoreErrorMsg}</span>
          </div>
        )}

        {/* Action Buttons Grid */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleExportJSON}
              className="py-3 px-3 bg-[#1e1e1e] hover:bg-[#252525] border border-[#2d2d2d] rounded-2xl text-xs font-bold text-white transition-all cursor-pointer flex flex-col items-center justify-center gap-1.5 shadow-md active:scale-98"
            >
              <Download className="w-4 h-4 text-[#B7FF35]" />
              <span>Exportar Backup Completo</span>
              <span className="text-[9px] text-[#777] font-normal">Formato JSON seguro</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="py-3 px-3 bg-[#1e1e1e] hover:bg-[#252525] border border-[#2d2d2d] rounded-2xl text-xs font-bold text-white transition-all cursor-pointer flex flex-col items-center justify-center gap-1.5 shadow-md active:scale-98"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#38BDF8]" />
              <span>Exportar Movimentações</span>
              <span className="text-[9px] text-[#777] font-normal">Planilha Excel (CSV)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-3 bg-[#1e1e1e] hover:bg-[#252525] border border-[#2d2d2d] rounded-2xl text-xs font-bold text-white transition-all cursor-pointer flex items-center justify-center gap-2 shadow-md active:scale-98"
          >
            <Upload className="w-4 h-4 text-[#FBBF24]" />
            <span>Importar Backup & Restaurar Dados</span>
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            accept=".json,application/json"
            className="hidden"
          />
        </div>

        {/* Factory Reset */}
        <div className="pt-2 border-t border-[#232323]">
          <button
            type="button"
            onClick={handleResetData}
            className="w-full py-2.5 bg-[#201414] hover:bg-[#2a1717] border border-[#FF6464]/30 rounded-xl text-xs font-semibold text-[#FF6464] transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Restaurar Padrões de Fábrica
          </button>
        </div>
      </div>

      {/* 4. Instalação PWA no Celular */}
      <div className="bg-[#151515] border border-[#262626] rounded-3xl p-5 shadow-xl space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-[#262626]">
          <Smartphone className="w-4 h-4 text-[#B7FF35]" />
          <h2 className="text-xs font-bold text-white uppercase tracking-wider">
            Instalar App no Celular (PWA)
          </h2>
        </div>

        <div className="space-y-2 text-xs text-[#A1A1A1]">
          <div className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-[#202020] text-[#B7FF35] font-bold text-[10px] flex items-center justify-center shrink-0">1</span>
            <p>No Chrome ou Edge do seu celular Android, toque nos <strong>3 pontinhos (Menu)</strong> no canto superior direito.</p>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-[#202020] text-[#B7FF35] font-bold text-[10px] flex items-center justify-center shrink-0">2</span>
            <p>Selecione <strong>"Instalar aplicativo"</strong> ou <strong>"Adicionar à tela inicial"</strong>.</p>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-[#202020] text-[#B7FF35] font-bold text-[10px] flex items-center justify-center shrink-0">3</span>
            <p>O FINORA AI abrirá em tela cheia como um app nativo, mesmo sem conexão à internet.</p>
          </div>
        </div>
      </div>

      {/* Restore Confirmation Modal with Stats Preview */}
      {restoreModalData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#151515] border border-[#333] rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-2xl animate-scaleUp">
            <div className="flex items-center gap-3 text-[#FBBF24]">
              <div className="w-10 h-10 rounded-2xl bg-[#FBBF24]/10 border border-[#FBBF24]/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Confirmar Restauração</h3>
                <p className="text-[11px] text-[#A1A1A1]">Substituição dos dados locais</p>
              </div>
            </div>

            <p className="text-xs text-[#888] leading-relaxed">
              O arquivo foi analisado e validado com sucesso. A restauração substituirá os dados atuais pelo conteúdo do arquivo:
            </p>

            {restoreModalData.stats && (
              <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-2xl p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#888]">Movimentações:</span>
                  <span className="font-bold text-white">{restoreModalData.stats.txCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#888]">Metas Financeiras:</span>
                  <span className="font-bold text-white">{restoreModalData.stats.goalsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#888]">Tetos Orçamentários:</span>
                  <span className="font-bold text-white">{restoreModalData.stats.budgetsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#888]">Categorias:</span>
                  <span className="font-bold text-white">{restoreModalData.stats.categoriesCount}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setRestoreModalData(null)}
                className="py-2.5 px-3 bg-[#202020] hover:bg-[#252525] border border-[#2e2e2e] rounded-xl text-xs font-semibold text-[#A1A1A1] hover:text-white transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmRestore}
                className="py-2.5 px-3 bg-[#B7FF35] hover:opacity-90 text-black text-xs font-bold rounded-xl transition-all cursor-pointer shadow-lg shadow-[#B7FF35]/20"
              >
                Confirmar e Restaurar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
