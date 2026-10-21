import React from 'react';
import {
  CheckCircle2,
  Sparkles,
  Trophy,
  GraduationCap,
  Wrench,
  Play,
  List,
  X,
  Clock,
  Layers,
} from 'lucide-react';

export interface ActivitySavedModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  type?: 'QUIZ_INTERATIVO' | 'AVALIACAO' | 'AVALIAÇAO' | 'ATIVIDADE' | string;
  questionsCount?: number;
  totalTimeMinutes?: number;
  onLaunchNow?: () => void;
  onGoToList?: () => void;
}

export const ActivitySavedModal: React.FC<ActivitySavedModalProps> = ({
  isOpen,
  onClose,
  title,
  type = 'QUIZ_INTERATIVO',
  questionsCount = 1,
  totalTimeMinutes,
  onLaunchNow,
  onGoToList,
}) => {
  if (!isOpen) return null;

  const qType = String(type).toUpperCase();
  const isExam = qType.includes('AVALIA');
  const isPractice = qType.includes('ATIVIDADE') || qType.includes('PRAT');

  // Configuração visual temática por modalidade
  const theme = isExam
    ? {
        badge: 'Avaliação Formal',
        badgeColor: 'text-blue-400 bg-blue-500/10 border-blue-500/30',
        icon: GraduationCap,
        glow: 'from-blue-600/20 via-indigo-600/10 to-transparent',
        border: 'border-blue-500/40',
        btnLaunchText: 'Lançar Prova na Turma',
        btnLaunchClass: 'bg-blue-600 hover:bg-blue-500 shadow-blue-600/30 text-white',
      }
    : isPractice
    ? {
        badge: 'Atividade Prática / Oficina',
        badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
        icon: Wrench,
        glow: 'from-emerald-600/20 via-teal-600/10 to-transparent',
        border: 'border-emerald-500/40',
        btnLaunchText: 'Iniciar Prática na Turma',
        btnLaunchClass: 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/30 text-white',
      }
    : {
        badge: 'Quiz Interativo Gamificado',
        badgeColor: 'text-purple-400 bg-purple-500/10 border-purple-500/30',
        icon: Trophy,
        glow: 'from-purple-600/20 via-pink-600/10 to-transparent',
        border: 'border-purple-500/40',
        btnLaunchText: 'Abrir Arena & Telão',
        btnLaunchClass: 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 shadow-purple-600/30 text-white',
      };

  const IconComponent = theme.icon;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in font-sans">
      <div
        className={`relative w-full max-w-md bg-slate-900 border ${theme.border} rounded-3xl p-6 sm:p-8 shadow-2xl overflow-hidden text-center space-y-6`}
      >
        {/* Glow Superior Suave */}
        <div
          className={`absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-36 bg-gradient-to-b ${theme.glow} blur-3xl pointer-events-none rounded-full`}
        />

        {/* Botão Fechar */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-xl bg-slate-950/60 hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Ícone Central Animado */}
        <div className="relative mx-auto flex items-center justify-center pt-2">
          <div className="w-20 h-20 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center shadow-inner relative">
            <IconComponent className="w-9 h-9 text-white" />
            <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center text-slate-950 font-black shadow-lg">
              <CheckCircle2 className="w-4 h-4 text-slate-950 stroke-[3]" />
            </span>
          </div>
        </div>

        {/* Textos Informativos */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border">
            <span className={theme.badgeColor + ' px-2.5 py-0.5 rounded-full border'}>
              {theme.badge}
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black text-white leading-snug">
            Atividade Salva com Sucesso!
          </h2>

          <p className="text-sm font-bold text-slate-300 line-clamp-2 px-2">
            "{title}"
          </p>
        </div>

        {/* Ficha Resumo Rápida */}
        <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-950/70 border border-slate-800/80 rounded-2xl text-left">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl text-slate-400 shrink-0">
              <Layers className="w-4 h-4 text-purple-400" />
            </div>
            <div>
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Questões</span>
              <span className="text-xs font-black text-white">{questionsCount} {questionsCount === 1 ? 'item' : 'itens'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-slate-900 border border-slate-800 rounded-xl text-slate-400 shrink-0">
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Tempo Total</span>
              <span className="text-xs font-black text-white">
                {totalTimeMinutes ? `${totalTimeMinutes} min` : 'Cronometrado'}
              </span>
            </div>
          </div>
        </div>

        {/* Ações Imediatas */}
        <div className="space-y-2.5 pt-1">
          {onLaunchNow && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunchNow();
              }}
              className={`w-full font-black py-3.5 rounded-2xl text-xs flex items-center justify-center gap-2 shadow-lg transition-all active:scale-95 cursor-pointer uppercase tracking-wider ${theme.btnLaunchClass}`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{theme.btnLaunchText}</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            {onGoToList && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToList();
                }}
                className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-slate-700 uppercase tracking-wide"
              >
                <List className="w-3.5 h-3.5 text-blue-400" />
                <span>Minhas Atividades</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className={`w-full bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-white font-bold py-3 rounded-xl text-xs transition-colors cursor-pointer border border-slate-800 uppercase tracking-wide ${
                !onGoToList ? 'col-span-2' : ''
              }`}
            >
              <span>Continuar Editando</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};