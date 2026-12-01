import React, { useState } from 'react';
import {
  Check,
  X,
  ArrowUpRight,
  ArrowDownLeft,
  Target,
  Pencil,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import { PendingAIAction } from '../../types/finance';
import { formatCurrency } from '../../utils/formatters';

interface PendingActionCardProps {
  action: PendingAIAction;
  maskAmount: (text: string) => string;
  onApprove: (action: PendingAIAction) => Promise<void>;
  onReject: (action: PendingAIAction) => Promise<void>;
}

export const PendingActionCard: React.FC<PendingActionCardProps> = ({
  action,
  maskAmount,
  onApprove,
  onReject,
}) => {
  const [isProcessing, setIsProcessing] = useState(false);

  const amountCents =
    typeof action.payload.amount === 'number'
      ? action.payload.amount
      : typeof action.payload.targetAmount === 'number'
      ? action.payload.targetAmount
      : null;

  const isIncome =
    action.toolName === 'create_transaction' && action.payload.type === 'income';
  const isDelete = action.toolName === 'delete_transaction';
  const isGoal = action.toolName === 'create_financial_goal';

  const renderIcon = () => {
    if (isDelete) return <Trash2 className="w-4 h-4 text-[#FF6464]" />;
    if (isGoal) return <Target className="w-4 h-4 text-[#B7FF35]" />;
    if (action.toolName === 'update_transaction') {
      return <Pencil className="w-4 h-4 text-[#FFB020]" />;
    }
    if (isIncome) return <ArrowDownLeft className="w-4 h-4 text-[#32D583]" />;
    return <ArrowUpRight className="w-4 h-4 text-[#FF6464]" />;
  };

  const handleConfirm = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      await onApprove(action);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDecline = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      await onReject(action);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="mt-2 rounded-2xl bg-[#111111] border border-[#2A2A2A] p-3.5 space-y-2.5 shadow-lg">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#1A1A1A] border border-[#2C2C2C] flex items-center justify-center shrink-0">
            {renderIcon()}
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white">{action.title}</span>
              <ShieldCheck className="w-3.5 h-3.5 text-[#B7FF35]" />
            </div>
            <p className="text-[11px] text-[#A1A1A1] leading-snug">{action.summaryText}</p>
          </div>
        </div>

        {amountCents !== null && (
          <span
            className={`text-xs font-extrabold whitespace-nowrap ${
              isDelete
                ? 'text-[#FF6464]'
                : isIncome
                ? 'text-[#32D583]'
                : isGoal
                ? 'text-[#B7FF35]'
                : 'text-white'
            }`}
          >
            {maskAmount(formatCurrency(amountCents))}
          </span>
        )}
      </div>

      {action.status === 'pending' ? (
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleConfirm}
            className="flex-1 py-2 px-3 rounded-xl bg-[#B7FF35] text-black text-[11px] font-bold flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-98 disabled:opacity-50 transition-all cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>{isProcessing ? 'Salvando...' : 'Confirmar e Salvar'}</span>
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleDecline}
            className="py-2 px-3 rounded-xl bg-[#1D1D1D] border border-[#303030] text-[#A1A1A1] hover:text-white text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Recusar</span>
          </button>
        </div>
      ) : (
        <div
          className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 ${
            action.status === 'approved'
              ? 'bg-[#32D583]/15 text-[#32D583] border border-[#32D583]/30'
              : 'bg-[#252525] text-[#888] border border-[#333]'
          }`}
        >
          {action.status === 'approved' ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Aprovado e salvo no seu histórico</span>
            </>
          ) : (
            <>
              <X className="w-3.5 h-3.5" />
              <span>Operação recusada pelo usuário</span>
            </>
          )}
        </div>
      )}
    </div>
  );
};
