import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Check,
  X,
  ShieldAlert,
  Settings,
  RefreshCw,
  Smartphone,
  Sparkles,
  ArrowDownLeft,
  ArrowUpRight,
  Trash2,
} from 'lucide-react';
import { db } from '../../db/database';
import { useFinance } from '../../context/FinanceContext';
import { DetectedTransaction } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';
import {
  getMonitorStatus,
  ingestRawNotification,
  openAndroidNotificationSettings,
  setAndroidMonitorEnabled,
  syncPendingAndroidNotifications,
} from '../../services/notificationBridge';

const SAMPLE_NOTIFICATIONS = [
  {
    packageName: 'com.nu.production',
    title: 'Compra aprovada no cartão',
    text: 'Compra de R$ 48,90 em iFood Restaurante aprovada no cartão de crédito.',
  },
  {
    packageName: 'br.com.intermedium',
    title: 'Pix recebido',
    text: 'Você recebeu um Pix de R$ 350,00 de Cliente Serviços.',
  },
  {
    packageName: 'com.itau',
    title: 'Pagamento de boleto',
    text: 'Boleto de Energia Elétrica no valor de R$ 189,40 pago com sucesso.',
  },
];

export const ActivityCenterView: React.FC = () => {
  const { addTransaction, maskAmount } = useFinance();

  const detectedItems =
    useLiveQuery(() => db.detectedTransactions.orderBy('detectedAt').reverse().toArray(), []) ||
    [];

  const [status, setStatus] = useState({
    supported: false,
    permissionGranted: false,
    enabled: false,
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const refreshStatus = async () => {
    const s = await getMonitorStatus();
    setStatus(s);
  };

  useEffect(() => {
    refreshStatus();
  }, []);

  const handleToggleMonitor = async () => {
    const next = !status.enabled;
    const saved = await setAndroidMonitorEnabled(next);
    setStatus((prev) => ({ ...prev, enabled: saved }));
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    try {
      await refreshStatus();
      const added = await syncPendingAndroidNotifications();
      setFeedback(
        added > 0
          ? `${added} nova(s) movimentação(ões) detectada(s) para revisão.`
          : 'Nenhuma nova notificação financeira na fila.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSimulateNotification = async () => {
    const sample =
      SAMPLE_NOTIFICATIONS[Math.floor(Math.random() * SAMPLE_NOTIFICATIONS.length)];
    const added = await ingestRawNotification({
      id: `sim_${Date.now()}`,
      packageName: sample.packageName,
      title: sample.title,
      text: `${sample.text} (${new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })})`,
      postTime: Date.now(),
    });
    setFeedback(
      added
        ? `Notificação simulada de ${added.sourceApp} capturada para sua revisão!`
        : 'Notificação ignorada ou duplicada.'
    );
  };

  const handleApprove = async (item: DetectedTransaction) => {
    await addTransaction({
      description: item.description,
      amount: item.amount,
      type: item.type,
      category: item.category,
      date: item.date,
      paymentMethod: item.paymentMethod,
      status: 'paid',
      notes: `Detectado via notificação (${item.sourceApp})`,
    });
    await db.detectedTransactions.update(item.id, { status: 'approved' });
    setFeedback('Movimentação aprovada e incorporada ao seu histórico.');
  };

  const handleIgnore = async (item: DetectedTransaction) => {
    await db.detectedTransactions.update(item.id, { status: 'ignored' });
  };

  const handleClearReviewed = async () => {
    const reviewed = detectedItems.filter((i) => i.status !== 'pending');
    for (const r of reviewed) {
      await db.detectedTransactions.delete(r.id);
    }
  };

  const pendingItems = detectedItems.filter((i) => i.status === 'pending');
  const reviewedItems = detectedItems.filter((i) => i.status !== 'pending');

  return (
    <div className="px-5 pt-2 pb-10 space-y-5 animate-fadeIn">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-extrabold text-white flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#B7FF35]" />
            <span>Central de Atividades</span>
          </h1>
          <p className="text-[11px] text-[#A1A1A1]">
            Monitor inteligente de notificações financeiras (revisão obrigatória)
          </p>
        </div>

        {reviewedItems.length > 0 && (
          <button
            type="button"
            onClick={handleClearReviewed}
            className="w-8 h-8 rounded-full bg-[#181818] border border-[#2A2A2A] text-[#888] hover:text-[#FF6464] flex items-center justify-center cursor-pointer"
            title="Limpar itens já revisados"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Android Monitor Status Card */}
      <div className="bg-[#151515] border border-[#262626] rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#1F1F1F] border border-[#2E2E2E] flex items-center justify-center text-[#B7FF35]">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-white">
                {status.supported ? 'Monitor Android Nativo' : 'Importação & Análise Inteligente'}
              </p>
              <p className="text-[10px] text-[#A1A1A1]">
                {status.supported
                  ? status.permissionGranted
                    ? status.enabled
                      ? 'Escuta ativa de notificações bancárias'
                      : 'Permissão concedida (monitor pausado)'
                    : 'Aguardando autorização nas configurações do Android'
                  : 'Cole notificações bancárias ou simule para revisão'}
              </p>
            </div>
          </div>

          {status.supported && status.permissionGranted && (
            <button
              type="button"
              onClick={handleToggleMonitor}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                status.enabled
                  ? 'bg-[#B7FF35] text-black'
                  : 'bg-[#252525] text-[#A1A1A1] border border-[#333]'
              }`}
            >
              {status.enabled ? 'Ativo' : 'Ativar'}
            </button>
          )}
        </div>

        {status.supported ? (
          <div className="flex items-center gap-2">
            {!status.permissionGranted && (
              <button
                type="button"
                onClick={openAndroidNotificationSettings}
                className="flex-1 py-2 px-3 rounded-xl bg-[#B7FF35] text-black text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Autorizar Acesso às Notificações</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={isSyncing}
              className="py-2 px-3 rounded-xl bg-[#1E1E1E] border border-[#2F2F2F] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#222]">
            <p className="text-[10px] text-[#888] leading-snug">
              A captura em segundo plano foi desabilitada nesta build APK para compatibilidade com o Google Play Protect. Você pode testar/simular ou usar o Agente IA para registrar por texto.
            </p>
            <button
              type="button"
              onClick={handleSimulateNotification}
              className="shrink-0 py-1.5 px-3 rounded-xl bg-[#B7FF35]/15 border border-[#B7FF35]/40 text-[#B7FF35] text-[10px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#B7FF35]/25"
            >
              <Sparkles className="w-3 h-3" />
              <span>Simular</span>
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div className="p-3 rounded-2xl bg-[#1A2112] border border-[#B7FF35]/30 text-[11px] text-[#D7FF8C]">
          {feedback}
        </div>
      )}

      {/* Pending Review Queue */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold text-white uppercase tracking-wider">
            Pendentes de Aprovação ({pendingItems.length})
          </h2>
          <span className="text-[10px] text-[#888] flex items-center gap-1">
            <ShieldAlert className="w-3 h-3 text-[#B7FF35]" />
            Nada é salvo sem seu OK
          </span>
        </div>

        {pendingItems.length === 0 ? (
          <div className="bg-[#121212] border border-[#222] rounded-3xl p-6 text-center space-y-2">
            <Bell className="w-7 h-7 text-[#444] mx-auto" />
            <p className="text-xs font-semibold text-[#A1A1A1]">
              Nenhuma movimentação aguardando revisão
            </p>
            <p className="text-[11px] text-[#666]">
              Quando uma notificação bancária for capturada, ela aparecerá aqui para você aprovar ou ignorar.
            </p>
          </div>
        ) : (
          pendingItems.map((item) => {
            const isIncome = item.type === 'income';
            return (
              <div
                key={item.id}
                className="bg-[#151515] border border-[#292929] rounded-3xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-2xl bg-[#1D1D1D] flex items-center justify-center shrink-0">
                      {isIncome ? (
                        <ArrowDownLeft className="w-4 h-4 text-[#32D583]" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-[#FF6464]" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white">{item.sourceApp}</span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-[#222] text-[#A1A1A1]">
                          {item.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#CCC] mt-0.5">{item.description}</p>
                      <p className="text-[10px] text-[#666] mt-0.5">{item.date}</p>
                    </div>
                  </div>

                  <span
                    className={`text-xs font-extrabold whitespace-nowrap ${
                      isIncome ? 'text-[#32D583]' : 'text-[#FF6464]'
                    }`}
                  >
                    {isIncome ? '+' : '-'} {maskAmount(formatCurrency(item.amount))}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleApprove(item)}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#B7FF35] text-black text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Aprovar e Lançar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleIgnore(item)}
                    className="py-2 px-3 rounded-xl bg-[#1F1F1F] border border-[#303030] text-[#A1A1A1] hover:text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Ignorar</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* History of Reviewed Items */}
      {reviewedItems.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="text-[11px] font-bold text-[#777] uppercase tracking-wider">
            Histórico Recente ({reviewedItems.length})
          </h3>
          {reviewedItems.slice(0, 10).map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#111] border border-[#1E1E1E]"
            >
              <div className="min-w-0 pr-2">
                <p className="text-[11px] text-[#CCC] truncate">{item.description}</p>
                <p className="text-[10px] text-[#666]">
                  {item.sourceApp} • {item.status === 'approved' ? 'Aprovado' : 'Ignorado'}
                </p>
              </div>
              <span className="text-[11px] font-bold text-[#888] shrink-0">
                {maskAmount(formatCurrency(item.amount))}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
