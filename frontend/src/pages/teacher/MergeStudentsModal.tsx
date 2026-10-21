import React, { useState } from 'react';
import { api } from '../../services/api';
import {
  X,
  GitMerge,
  UserCheck,
  UserMinus,
  AlertTriangle,
  ArrowRight,
  Loader2,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';

interface StudentItem {
  id: string;
  userId?: string;
  name: string;
  email?: string;
  enrollmentNumber?: string;
  registration?: string;
  cpf?: string;
  averageGrade?: number;
  finalGrade?: number;
}

interface MergeStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  classId: string;
  classCode: string;
  students: StudentItem[];
  onMergeSuccess: () => void;
}

export const MergeStudentsModal: React.FC<MergeStudentsModalProps> = ({
  isOpen,
  onClose,
  classId,
  classCode,
  students,
  onMergeSuccess,
}) => {
  const [targetId, setTargetId] = useState<string>('');
  const [sourceId, setSourceId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  if (!isOpen) return null;

  const targetStudent = students.find((s) => (s.userId || s.id) === targetId);
  const sourceStudent = students.find((s) => (s.userId || s.id) === sourceId);

  const handleExecuteMerge = async () => {
    setError('');

    if (!targetId || !sourceId) {
      setError('Selecione tanto o Aluno Principal quanto o Cadastro Duplicado.');
      return;
    }

    if (targetId === sourceId) {
      setError('O Aluno Principal e o Cadastro Duplicado não podem ser o mesmo registro.');
      return;
    }

    const confirmMsg =
      `Atenção: Todo o histórico pedagógico (notas, provas e presenças) de:\n\n` +
      `"${sourceStudent?.name}"\n\n` +
      `será transferido em definitivo para:\n\n` +
      `"${targetStudent?.name}"\n\n` +
      `O cadastro secundário será removido desta turma. Deseja prosseguir?`;

    if (!window.confirm(confirmMsg)) return;

    setLoading(true);

    try {
      await api.post(`/academic/classes/${classId}/merge-students`, {
        targetUserId: targetId,
        sourceUserId: sourceId,
      });

      onMergeSuccess();
      onClose();
    } catch (err: any) {
      console.error('Erro na mesclagem:', err);
      setError(err.response?.data?.message || 'Falha ao unificar os alunos selecionados.');
    } finally {
      setLoading(false);
    }
  };

  const formatDoc = (s?: StudentItem) => {
    if (!s) return '';
    return s.enrollmentNumber || s.registration || s.cpf || s.email || 'Sem documento';
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in font-sans">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* CABEÇALHO */}
        <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-purple-600/20 text-purple-400 border border-purple-500/30 rounded-2xl">
              <GitMerge className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-white">
                Unificar Cadastros Duplicados
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Turma: <strong className="text-blue-400 font-mono uppercase">{classCode}</strong> • Mesclagem de histórico e notas
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO DO MODAL */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          
          <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-300 leading-relaxed">
              Esta ferramenta transfere todas as notas de avaliações formais, pontos da arena e presenças do <strong>Cadastro Duplicado</strong> para o <strong>Aluno Principal</strong>. Ao término, a matrícula secundária é excluída da turma.
            </p>
          </div>

          {error && (
            <div className="p-3 bg-red-950/60 border border-red-800 rounded-2xl text-xs text-red-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            
            {/* SELEÇÃO: ALUNO PRINCIPAL */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-emerald-500/30 space-y-3 shadow-inner">
              <div className="flex items-center gap-2 text-emerald-400">
                <UserCheck className="w-5 h-5" />
                <span className="text-xs font-black uppercase tracking-wider">
                  1. Aluno Principal (Manter)
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Este cadastro receberá o histórico completo e permanecerá ativo na turma.
              </p>

              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-500 text-xs text-white font-bold p-3 rounded-xl focus:outline-none cursor-pointer"
              >
                <option value="">Selecione o Aluno Principal...</option>
                {students.map((st) => {
                  const uid = st.userId || st.id;
                  const doc = formatDoc(st);
                  return (
                    <option key={uid} value={uid} disabled={uid === sourceId}>
                      {st.name} — ({doc})
                    </option>
                  );
                })}
              </select>

              {targetStudent && (
                <div className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 space-y-1 text-xs">
                  <span className="text-slate-400 block font-medium">Nome Oficial:</span>
                  <strong className="text-white block text-sm">{targetStudent.name}</strong>
                  <span className="text-slate-500 block font-mono text-[11px]">
                    Documento: {formatDoc(targetStudent)}
                  </span>
                </div>
              )}
            </div>

            {/* SELEÇÃO: CADASTRO DUPLICADO */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-red-500/30 space-y-3 shadow-inner">
              <div className="flex items-center gap-2 text-red-400">
                <UserMinus className="w-5 h-5" />
                <span className="text-xs font-black uppercase tracking-wider">
                  2. Cadastro Duplicado (Remover)
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Os dados deste registro serão migrados para o principal e ele será excluído.
              </p>

              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 focus:border-red-500 text-xs text-white font-bold p-3 rounded-xl focus:outline-none cursor-pointer"
              >
                <option value="">Selecione o Cadastro Duplicado...</option>
                {students.map((st) => {
                  const uid = st.userId || st.id;
                  const doc = formatDoc(st);
                  return (
                    <option key={uid} value={uid} disabled={uid === targetId}>
                      {st.name} — ({doc})
                    </option>
                  );
                })}
              </select>

              {sourceStudent && (
                <div className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 space-y-1 text-xs">
                  <span className="text-slate-400 block font-medium">Cadastro Secundário:</span>
                  <strong className="text-red-300 block text-sm">{sourceStudent.name}</strong>
                  <span className="text-slate-500 block font-mono text-[11px]">
                    Documento: {formatDoc(sourceStudent)}
                  </span>
                </div>
              )}
            </div>

          </div>

          {/* PRÉVIA DO FLUXO DE UNIFICAÇÃO */}
          {targetStudent && sourceStudent && (
            <div className="p-4 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border border-purple-500/40 rounded-2xl flex items-center justify-between gap-4 text-xs">
              <div className="truncate flex-1">
                <span className="text-[10px] text-red-400 font-black uppercase block">Origem (Apagado)</span>
                <span className="text-slate-200 font-bold truncate block">{sourceStudent.name}</span>
              </div>

              <div className="p-2 bg-purple-600/20 text-purple-400 rounded-xl shrink-0">
                <ArrowRight className="w-5 h-5 animate-pulse" />
              </div>

              <div className="truncate flex-1 text-right">
                <span className="text-[10px] text-emerald-400 font-black uppercase block">Destino (Consolidado)</span>
                <span className="text-white font-black truncate block">{targetStudent.name}</span>
              </div>
            </div>
          )}

        </div>

        {/* RODAPÉ */}
        <div className="p-5 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition-colors cursor-pointer"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={handleExecuteMerge}
            disabled={loading || !targetId || !sourceId}
            className="px-6 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-black rounded-xl text-xs flex items-center gap-2 transition-all shadow-lg shadow-purple-600/30 cursor-pointer active:scale-95 uppercase tracking-wider"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Unificando Cadastros...</span>
              </>
            ) : (
              <>
                <GitMerge className="w-4 h-4" />
                <span>Confirmar Unificação</span>
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
};

export default MergeStudentsModal;