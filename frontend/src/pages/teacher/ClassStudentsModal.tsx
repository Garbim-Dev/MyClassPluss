import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import {
  formatPersonName,
  formatAcademicTitle,
  sortAlphabeticallyPtBr,
} from '../../utils/formatters';
import { EnrollmentChoiceModal } from './EnrollmentChoiceModal';
import { LiveQrEnrollmentModal } from './LiveQrEnrollmentModal';
import {
  X,
  Users,
  UserPlus,
  Trash2,
  Edit3,
  Loader2,
  CheckCircle2,
  AlertCircle,
  User,
  Save,
  Smile,
  IdCard,
} from 'lucide-react';

interface ClassStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  classId: string | null;
  classCode: string;
  courseName?: string;
  onStudentEnrolled?: () => void;
  onStudentRemoved?: () => void;
}

const normalizeDocumentInput = (value: string): string =>
  String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();

const isSyntheticStudentEmail = (email?: string | null): boolean => {
  if (!email) return true;
  const lower = email.trim().toLowerCase();
  return (
    lower.endsWith('@aluno.myclasspluss.com') ||
    lower.endsWith('@aluno.myclasspluss.local')
  );
};

export const ClassStudentsModal: React.FC<ClassStudentsModalProps> = ({
  isOpen,
  onClose,
  classId,
  classCode,
  courseName = 'Treinamento Técnico',
  onStudentEnrolled,
  onStudentRemoved,
}) => {
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Controle dos modais secundários e formulário manual
  const [isChoiceModalOpen, setIsChoiceModalOpen] = useState(false);
  const [isLiveQrModalOpen, setIsLiveQrModalOpen] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);

  // Estados do Formulário Manual Padronizados com o StudentJoin.tsx
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editingOriginalEmail, setEditingOriginalEmail] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [document, setDocument] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const resetForm = useCallback(() => {
    setEditingStudentId(null);
    setEditingOriginalEmail(null);
    setName('');
    setNickname('');
    setDocument('');
    setFormError('');
  }, []);

  const fetchStudents = useCallback(async () => {
    if (!classId) return;
    try {
      setLoading(true);
      setError('');
      const res = await api.get(`/academic/classes/${classId}/students`);

      const normalized = (res.data || []).map((st: any) => {
        const formattedName = formatPersonName(st.name) || 'Aluno';
        const formattedNick =
          formatPersonName(st.nickname) || formattedName.split(' ')[0] || 'Aluno';

        return {
          ...st,
          name: formattedName,
          nickname: formattedNick,
        };
      });

      setStudents(sortAlphabeticallyPtBr(normalized, (s: any) => s.name));
    } catch (err) {
      setError('Erro ao carregar a lista de alunos.');
    } finally {
      setLoading(false);
    }
  }, [classId]);

  useEffect(() => {
    if (isOpen && classId) {
      fetchStudents();
      resetForm();
      setError('');
      setSuccessMsg('');
      setShowManualForm(false);
    }
  }, [isOpen, classId, fetchStudents, resetForm]);

  if (!isOpen) return null;

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classId || submitting) return;

    setFormError('');
    setError('');

    const cleanFullName = formatPersonName(name);
    const cleanNick = formatPersonName(nickname) || cleanFullName.split(' ')[0] || 'Aluno';
    const cleanDoc = normalizeDocumentInput(document);

    setName(cleanFullName);
    setNickname(cleanNick);

    if (!cleanFullName) {
      setFormError('Nome Completo é obrigatório.');
      return;
    }

    if (!cleanDoc || cleanDoc.length < 3) {
      setFormError('Informe um CPF ou Matrícula válido (mínimo de 3 caracteres).');
      return;
    }

    setSubmitting(true);

    // Gera o e-mail padronizado idêntico ao fluxo do StudentJoin
    const syntheticEmail = `${cleanDoc.toLowerCase()}@aluno.myclasspluss.com`;

    try {
      if (editingStudentId) {
        const emailToSend = isSyntheticStudentEmail(editingOriginalEmail)
          ? syntheticEmail
          : editingOriginalEmail || syntheticEmail;

        await api.put(`/academic/students/${editingStudentId}`, {
          name: cleanFullName,
          nickname: cleanNick,
          document: cleanDoc,
          email: emailToSend,
        });
        setSuccessMsg('Dados do aluno atualizados com sucesso!');
      } else {
        await api.post(`/academic/classes/${classId}/students`, {
          name: cleanFullName,
          nickname: cleanNick,
          document: cleanDoc,
          email: syntheticEmail,
          password: '123456',
          role: 'ALUNO',
        });
        setSuccessMsg('Aluno matriculado com sucesso!');
        if (onStudentEnrolled) onStudentEnrolled();
      }

      resetForm();
      setShowManualForm(false);
      await fetchStudents();
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      const rawMsg = err?.response?.data?.message;
      const message = Array.isArray(rawMsg)
        ? rawMsg.join(' ')
        : rawMsg || 'Erro ao salvar aluno.';
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (st: any) => {
    const formattedName = formatPersonName(st.name);
    const formattedNick = formatPersonName(st.nickname) || formattedName.split(' ')[0] || '';
    const existingDoc =
      st.document ||
      st.enrollmentNumber ||
      st.registration ||
      (st.email && isSyntheticStudentEmail(st.email) ? st.email.split('@')[0] : '');

    setEditingStudentId(st.studentId || st.id || st.userId);
    setEditingOriginalEmail(st.email || null);
    setName(formattedName);
    setNickname(formattedNick);
    setDocument(existingDoc ? String(existingDoc).toUpperCase() : '');
    setFormError('');
    setError('');
    setShowManualForm(true);
  };

  const handleRemoveStudent = async (enrollmentId: string) => {
    if (!window.confirm('Tem certeza que deseja remover este aluno da turma?')) return;

    try {
      setError('');
      await api.delete(`/academic/enrollments/${enrollmentId}`);
      setSuccessMsg('Aluno removido da turma com sucesso!');
      if (onStudentRemoved) onStudentRemoved();
      await fetchStudents();
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      const rawMsg = err?.response?.data?.message;
      const message = Array.isArray(rawMsg)
        ? rawMsg.join(' ')
        : rawMsg || 'Erro ao remover aluno.';
      setError(message);
    }
  };

  const previewDoc = normalizeDocumentInput(document).toLowerCase();
  const formattedCourseName = formatAcademicTitle(courseName);

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in font-sans">
        <div className="bg-[#0b1120] border border-slate-800 rounded-3xl p-6 sm:p-8 max-w-3xl w-full space-y-6 shadow-2xl relative max-h-[92vh] overflow-y-auto text-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Cabeçalho e Botão Principal de Matrícula */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
            <div className="space-y-1">
              <h3 className="text-xl font-black text-white flex items-center gap-2">
                <Users className="w-6 h-6 text-indigo-400" />
                <span>Gerenciamento de Alunos</span>
              </h3>
              <p className="text-xs text-slate-400">
                Turma: <strong className="text-indigo-400 font-mono">{classCode}</strong> •{' '}
                {formattedCourseName}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsChoiceModalOpen(true)}
              className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg shadow-blue-600/30 flex items-center gap-2 transition-colors cursor-pointer active:scale-95"
            >
              <UserPlus className="w-4 h-4" />
              <span>Matricular Aluno</span>
            </button>
          </div>

          {successMsg && (
            <div className="p-3 bg-emerald-950/50 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-300 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-950/50 border border-red-800/80 rounded-xl flex items-center gap-2 text-red-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {/* ========================================================================= */}
          {/* ⚡ FORMULÁRIO DE CADASTRO / EDIÇÃO MANUAL (PADRÃO STUDENTJOIN) */}
          {/* ========================================================================= */}
          {showManualForm && (
            <form
              onSubmit={handleSaveStudent}
              className="bg-[#0f172a] border border-slate-800 p-5 rounded-2xl space-y-4 animate-fade-in"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wide text-slate-200 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                  <span>
                    {editingStudentId ? 'Editar Dados do Aluno' : 'Matrícula Manual de Aluno'}
                  </span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowManualForm(false);
                    resetForm();
                  }}
                  className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
                >
                  Fechar Formulário
                </button>
              </div>

              {formError && (
                <div className="p-3.5 bg-red-950/60 border border-red-700/80 rounded-2xl flex items-center gap-2.5 text-red-200 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-3">
                {/* 1. Nome Completo Oficial */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Nome Completo (Registro Oficial) *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                    <input
                      type="text"
                      required
                      placeholder="Ex: Carlos Eduardo de Oliveira"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (formError) setFormError('');
                      }}
                      onBlur={() => setName((prev) => formatPersonName(prev))}
                      className="w-full bg-[#0b1120] border border-slate-800 focus:border-indigo-500 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* 2. Apelido / Telão */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1 flex items-center gap-1.5">
                      <Smile className="w-3.5 h-3.5 text-amber-400" />
                      <span>Apelido / Nickname (Exibido no Telão) *</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Cadu, Edu, Relâmpago"
                      value={nickname}
                      onChange={(e) => {
                        setNickname(e.target.value);
                        if (formError) setFormError('');
                      }}
                      onBlur={() => setNickname((prev) => formatPersonName(prev))}
                      className="w-full bg-[#0b1120] border border-slate-800 focus:border-indigo-500 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none font-bold"
                    />
                  </div>

                  {/* 3. CPF ou Matrícula Funcional */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1 flex items-center gap-1.5">
                      <IdCard className="w-3.5 h-3.5 text-emerald-400" />
                      <span>CPF ou Matrícula Funcional *</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: MAT-84920 ou 000.000.000-00"
                      value={document}
                      onChange={(e) => {
                        setDocument(e.target.value.toUpperCase());
                        if (formError) setFormError('');
                      }}
                      className="w-full bg-[#0b1120] border border-slate-800 focus:border-indigo-500 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none font-mono"
                    />
                  </div>
                </div>
              </div>

              <span className="text-[10px] text-slate-500 block">
                {editingStudentId && !isSyntheticStudentEmail(editingOriginalEmail)
                  ? `E-mail institucional/pessoal preservado: ${editingOriginalEmail}`
                  : `O e-mail de serviço institucional (${
                      previewDoc
                        ? `${previewDoc}@aluno.myclasspluss.com`
                        : 'documento@aluno.myclasspluss.com'
                    }) é sintetizado automaticamente.`}
              </span>

              <button
                type="submit"
                disabled={submitting}
                className={`w-full font-bold py-2.5 rounded-xl text-xs transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 text-white ${
                  editingStudentId
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : editingStudentId ? (
                  <>
                    <Save className="w-4 h-4" /> Salvar Alterações
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" /> Confirmar Matrícula Manual
                  </>
                )}
              </button>
            </form>
          )}

          {/* LISTA DE ALUNOS MATRICULADOS */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wide text-slate-300">
                Alunos Matriculados ({students.length})
              </h4>
              <span className="text-[11px] text-slate-500 italic">
                Ordem alfabética • Atualização instantânea
              </span>
            </div>

            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
              </div>
            ) : students.length === 0 ? (
              <div className="text-center py-12 bg-[#0f172a]/50 border border-slate-800/80 rounded-2xl space-y-2">
                <div className="w-10 h-10 bg-slate-800/50 text-slate-500 rounded-full flex items-center justify-center mx-auto">
                  <Users className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-slate-300">
                  Nenhum aluno matriculado nesta turma ainda.
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Clique em <strong>"Matricular Aluno"</strong> acima para cadastrar manualmente ou
                  abrir o QR Code interativo.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {students.map((st, idx) => {
                  const displayDoc =
                    st.document ||
                    st.enrollmentNumber ||
                    st.registration ||
                    (st.email ? st.email.split('@')[0] : 'S/N');
                  const displayNick = st.nickname || st.name?.split(' ')[0] || 'Aluno';

                  return (
                    <div
                      key={st.enrollmentId}
                      className="bg-[#0f172a] border border-slate-800/80 p-3 rounded-xl flex items-center justify-between text-xs hover:border-slate-700 transition-colors"
                    >
                      <div className="flex items-center gap-3 truncate pr-2">
                        <span className="w-6 h-6 rounded-lg bg-slate-800 text-slate-300 font-mono font-bold text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="space-y-0.5 truncate">
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-white truncate">{st.name}</p>
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-300 shrink-0">
                              {displayNick}
                            </span>
                          </div>
                          <p className="text-slate-400 text-[11px] font-mono flex items-center gap-1.5">
                            <IdCard className="w-3 h-3 text-emerald-400 shrink-0" />
                            <span>
                              Doc/Matrícula: <strong className="text-slate-200">{displayDoc}</strong>
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[10px] text-slate-500 hidden sm:inline font-mono">
                          Entrada:{' '}
                          {st.joinedAt ? new Date(st.joinedAt).toLocaleDateString('pt-BR') : '--'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(st)}
                          className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-amber-950/40 rounded-lg transition-colors cursor-pointer"
                          title="Editar aluno"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveStudent(st.enrollmentId)}
                          className="p-1.5 text-red-400 hover:text-red-300 hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer"
                          title="Remover aluno da turma"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 1. MODAL DE ESCOLHA (Manual vs QR Code) */}
      <EnrollmentChoiceModal
        isOpen={isChoiceModalOpen}
        onClose={() => setIsChoiceModalOpen(false)}
        classCode={classCode}
        onSelectManual={() => {
          resetForm();
          setShowManualForm(true);
        }}
        onSelectQrCode={() => {
          setIsLiveQrModalOpen(true);
        }}
      />

      {/* 2. PAINEL DE MATRÍCULA AO VIVO (QR Code + Lista em Tempo Real) */}
      <LiveQrEnrollmentModal
        isOpen={isLiveQrModalOpen}
        onClose={() => {
          setIsLiveQrModalOpen(false);
          fetchStudents();
          if (onStudentEnrolled) onStudentEnrolled();
        }}
        classId={classId || ''}
        classCode={classCode}
        courseName={formattedCourseName}
      />
    </>
  );
};

export default ClassStudentsModal;