import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Check,
  X,
  ShieldAlert,
  Sparkles,
  ArrowDownLeft,
  ArrowUpRight,
  Trash2,
  ClipboardPaste,
  Pencil,
} from 'lucide-react';
import { db } from '../../db/database';
import { useFinance } from '../../context/FinanceContext';
import { DetectedTransaction } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';
import {
  getMonitorStatus,
  ingestRawNotification,
} from '../../services/notificationBridge';
import { saveMerchantCategoryPreference } from '../../services/notificationParser';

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
  const { addTransaction, categories, maskAmount } = useFinance();

  const detectedItems =
    useLiveQuery(() => db.detectedTransactions.orderBy('detectedAt').reverse().toArray(), []) ||
    [];

  const [pastedText, setPastedText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    getMonitorStatus().catch(() => {});
  }, []);

  const handleIngestPastedText = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pastedText.trim();
    if (!clean) return;

    const added = await ingestRawNotification({
      id: `paste_${Date.now()}`,
      packageName: 'manual.import',
      title: 'Comprovante / Texto Importado',
      text: clean,
      postTime: Date.now(),
    });

    if (added) {
      setPastedText('');
      setFeedback(`Movimentação de ${formatCurrency(added.amount)} identificada (${added.category}) para sua revisão!`);
    } else {
      setFeedback('Não foi possível identificar um valor monetário válido (ex: R$ 45,90) ou o item já foi importado.');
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

  const startEditing = (item: DetectedTransaction) => {
    setEditingId(item.id);
    setEditDesc(item.description);
    setEditCategory(item.category);
  };

  const handleApprove = async (item: DetectedTransaction) => {
    const finalDesc = editingId === item.id && editDesc.trim() ? editDesc.trim() : item.description;
    const finalCategory =
      editingId === item.id && editCategory.trim() ? editCategory.trim() : item.category;

    if (finalCategory !== item.category) {
      saveMerchantCategoryPreference(finalDesc, finalCategory);
    }

    await addTransaction({
      description: finalDesc,
      amount: item.amount,
      type: item.type,
      category: finalCategory,
      date: item.date,
      paymentMethod: item.paymentMethod,
      status: 'paid',
      notes: `Detectado via Central de Atividades (${item.sourceApp})`,
    });
    await db.detectedTransactions.update(item.id, {
      status: 'approved',
      description: finalDesc,
      category: finalCategory,
    });
    setEditingId(null);
    setFeedback('Movimentação aprovada e incorporada ao seu histórico.');
  };

  const handleIgnore = async (item: DetectedTransaction) => {
    if (editingId === item.id) setEditingId(null);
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
            Importação inteligente de comprovantes e revisão obrigatória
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

      {/* Paste Receipt / SMS / Pix Text Card */}
      <form
        onSubmit={handleIngestPastedText}
        className="bg-[#151515] border border-[#262626] rounded-3xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-[#B7FF35]" />
            <span className="text-xs font-bold text-white">Colar Comprovante / SMS Bancário</span>
          </div>
          <button
            type="button"
            onClick={handleSimulateNotification}
            className="py-1 px-2.5 rounded-xl bg-[#B7FF35]/15 border border-[#B7FF35]/40 text-[#B7FF35] text-[10px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#B7FF35]/25"
          >
            <Sparkles className="w-3 h-3" />
            <span>Simular</span>
          </button>
        </div>

        <textarea
          rows={2}
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          placeholder='Ex: "Compra aprovada no cartão de R$ 89,90 em Mercado Central"'
          className="w-full bg-[#0F0F0F] border border-[#2A2A2A] rounded-2xl p-3 text-xs text-white placeholder-[#666] focus:outline-none focus:border-[#B7FF35] resize-none"
        />

        <button
          type="submit"
          disabled={!pastedText.trim()}
          className="w-full py-2.5 rounded-xl bg-[#B7FF35] text-black text-xs font-extrabold disabled:opacity-40 cursor-pointer"
        >
          Extrair Movimentação para Revisão
        </button>
      </form>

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
              Cole o texto de um comprovante acima ou toque em Simular para testar.
            </p>
          </div>
        ) : (
          pendingItems.map((item) => {
            const isIncome = item.type === 'income';
            const isEditing = editingId === item.id;
            const availableCats = categories.filter((c) => c.type === item.type);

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
                          {isEditing ? editCategory : item.category}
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

                {isEditing && (
                  <div className="space-y-2 p-2.5 rounded-2xl bg-[#101010] border border-[#282828]">
                    <input
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="Descrição"
                      className="w-full bg-[#181818] border border-[#2E2E2E] rounded-xl px-2.5 py-1.5 text-[11px] text-white"
                    />
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="w-full bg-[#181818] border border-[#2E2E2E] rounded-xl px-2.5 py-1.5 text-[11px] text-white"
                    >
                      {availableCats.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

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
                    onClick={() => (isEditing ? setEditingId(null) : startEditing(item))}
                    className="py-2 px-2.5 rounded-xl bg-[#1F1F1F] border border-[#303030] text-[#A1A1A1] hover:text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    title="Editar antes de aprovar"
                  >
                    <Pencil className="w-3.5 h-3.5" />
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
