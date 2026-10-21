import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../services/api';
import { MergeStudentsModal } from './MergeStudentsModal';
import {
  Users,
  Calendar,
  Check,
  X,
  AlertCircle,
  Loader2,
  Save,
  UserCheck,
  ShieldAlert,
  Info,
  GitMerge,
} from 'lucide-react';

interface ClassAttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  classId: string | null;
  classCode: string;
  courseName: string;
  startDate?: string;
  endDate?: string;
}

interface StudentAttendanceItem {
  userId: string;
  name: string;
  email: string;
  status: 'PRESENTE' | 'FALTA' | 'JUSTIFICADO';
}

export const ClassAttendanceModal: React.FC<ClassAttendanceModalProps> = ({
  isOpen,
  onClose,
  classId,
  classCode,
  courseName,
  startDate,
  endDate,
}) => {
  const getTodayIso = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [students, setStudents] = useState<StudentAttendanceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIso);
  const [minDate, setMinDate] = useState<string>('');
  const [maxDate, setMaxDate] = useState<string>('');
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // ⚡ Estado para abrir o Modal de Mesclagem diretamente de dentro da Chamada
  const [isMergeModalOpen, setIsMergeModalOpen] = useState<boolean>(false);

  const dateInputRef = useRef<HTMLInputElement>(null);

  const formatDisplayDate = (isoStr: string) => {
    if (!isoStr) return '';
    const parts = isoStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoStr;
  };

  // Carrega as datas de início e término da turma para travar o calendário
  useEffect(() => {
    if (!isOpen || !classId) return;

    const fetchClassPeriod = async () => {
      try {
        if (startDate && endDate) {
          setMinDate(startDate.substring(0, 10));
          setMaxDate(endDate.substring(0, 10));
          return;
        }

        const res = await api.get(`/academic/classes/${classId}`);
        const cData = res.data;
        if (cData?.startDate) {
          setMinDate(String(cData.startDate).substring(0, 10));
        }
        if (cData?.endDate) {
          setMaxDate(String(cData.endDate).substring(0, 10));
        }
      } catch (err) {
        console.warn('Não foi possível obter o intervalo de datas da turma:', err);
      }
    };

    fetchClassPeriod();
  }, [isOpen, classId, startDate, endDate]);

  // Busca os alunos matriculados e a chamada da data selecionada
  const fetchClassStudentsAndAttendance = async () => {
    if (!classId) return;
    setLoading(true);
    setFeedbackMsg(null);
    try {
      const resStudents = await api.get(`/academic/classes/${classId}/students`);
      const list = resStudents.data || [];

      let existingAttendance: any[] = [];
      try {
        const resAtt = await api.get(`/academic/classes/${classId}/attendance`, {
          params: { date: selectedDate },
        });
        existingAttendance = resAtt.data?.records || resAtt.data || [];
      } catch (e) {
        // Sem chamada anterior nesta data
      }

      const mapped: StudentAttendanceItem[] = list
        .map((s: any) => {
          const uId = String(s.studentId || s.userId || s.id);
          const foundRecord = existingAttendance.find(
            (att: any) => String(att.userId || att.studentId) === uId
          );
          return {
            userId: uId,
            name: s.name || 'Aluno',
            email: s.email || '',
            status: foundRecord ? foundRecord.status : 'PRESENTE',
          };
        })
        .sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'accent' }));

      setStudents(mapped);
    } catch (err) {
      console.error('Erro ao carregar dados de chamada:', err);
      setFeedbackMsg({ type: 'error', text: 'Não foi possível carregar os alunos da turma.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && classId) {
      fetchClassStudentsAndAttendance();
    }
  }, [isOpen, classId, selectedDate]);

  const handleOpenCalendar = () => {
    if (dateInputRef.current) {
      if ('showPicker' in HTMLInputElement.prototype) {
        try {
          dateInputRef.current.showPicker();
        } catch {
          dateInputRef.current.focus();
        }
      } else {
        dateInputRef.current.focus();
      }
    }
  };

  const handleToggleStatus = (userId: string) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.userId !== userId) return s;
        let nextStatus: 'PRESENTE' | 'FALTA' | 'JUSTIFICADO' = 'PRESENTE';
        if (s.status === 'PRESENTE') nextStatus = 'FALTA';
        else if (s.status === 'FALTA') nextStatus = 'JUSTIFICADO';
        else nextStatus = 'PRESENTE';

        return { ...s, status: nextStatus };
      })
    );
  };

  const handleMarkAll = (status: 'PRESENTE' | 'FALTA') => {
    setStudents((prev) => prev.map((s) => ({ ...s, status })));
  };

  const handleSaveAttendance = async () => {
    if (!classId) return;
    setSaving(true);
    setFeedbackMsg(null);

    try {
      await api.post(`/academic/classes/${classId}/attendance`, {
        date: selectedDate,
        records: students.map((s) => ({
          userId: s.userId,
          status: s.status,
          isPresent: s.status === 'PRESENTE',
        })),
      });

      setFeedbackMsg({ type: 'success', text: `Chamada de ${formatDisplayDate(selectedDate)} salva com sucesso!` });
      setTimeout(() => {
        setFeedbackMsg(null);
      }, 3000);
    } catch (err: any) {
      setFeedbackMsg({
        type: 'error',
        text: err.response?.data?.message || 'Erro ao salvar a chamada. Tente novamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const totalPresentes = students.filter((s) => s.status === 'PRESENTE').length;
  const totalFaltas = students.filter((s) => s.status === 'FALTA').length;
  const totalJustificados = students.filter((s) => s.status === 'JUSTIFICADO').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fade-in font-sans">
      <div className="bg-[#0b1120] border border-slate-800 rounded-3xl w-full max-w-4xl h-[90vh] shadow-2xl overflow-hidden text-slate-100 flex flex-col">
        
        {/* CABEÇALHO */}
        <div className="p-6 bg-[#080d1a] border-b border-slate-800 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-xl">
              <UserCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">Diário de Classe • Chamada Diária</h2>
              <p className="text-xs text-slate-400">
                Turma: <span className="font-mono text-blue-400 font-bold">{classCode}</span> • {courseName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* ⚡ BOTÃO DE UNIFICAR ALUNOS DIRETO DA CHAMADA */}
            <button
              type="button"
              onClick={() => setIsMergeModalOpen(true)}
              disabled={students.length < 2}
              className="bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/40 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 shadow-sm"
              title="Detectou alunos duplicados? Clique aqui para unificar cadastros e frequências"
            >
              <GitMerge className="w-4 h-4 text-purple-400" />
              <span>Unificar Alunos</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* BARRA DE FILTRO DE DATA E AÇÕES RÁPIDAS */}
        <div className="bg-slate-900/80 px-6 py-4 border-b border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative">
              <div
                onClick={handleOpenCalendar}
                className="flex items-center gap-2 bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-blue-500/60 px-3.5 py-2 rounded-xl transition-all cursor-pointer shadow-inner group select-none"
                title={
                  minDate && maxDate
                    ? `Período do curso: ${formatDisplayDate(minDate)} a ${formatDisplayDate(maxDate)}`
                    : 'Clique para alterar a data da aula'
                }
              >
                <Calendar className="w-4 h-4 text-blue-400 group-hover:scale-110 transition-transform" />
                <span className="text-xs text-slate-400 font-medium">Data da Aula:</span>
                <span className="text-xs font-bold text-white font-mono">
                  {formatDisplayDate(selectedDate)}
                </span>
              </div>

              <input
                ref={dateInputRef}
                type="date"
                min={minDate || undefined}
                max={maxDate || undefined}
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDate(e.target.value);
                  }
                }}
                className="absolute inset-0 opacity-0 pointer-events-none w-full h-full"
              />
            </div>

            {(minDate || maxDate) && (
              <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-slate-400 bg-slate-950/70 border border-slate-800 px-3 py-1.5 rounded-xl font-medium">
                <Info className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>
                  Período:{' '}
                  <strong className="text-slate-200">
                    {minDate ? formatDisplayDate(minDate) : '--'}
                  </strong>{' '}
                  a{' '}
                  <strong className="text-slate-200">
                    {maxDate ? formatDisplayDate(maxDate) : '--'}
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleMarkAll('PRESENTE')}
              className="text-[11px] font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
            >
              Marcar Todos Presentes
            </button>
            <button
              type="button"
              onClick={() => handleMarkAll('FALTA')}
              className="text-[11px] font-bold bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
            >
              Marcar Todos Faltas
            </button>
          </div>
        </div>

        {/* FEEDBACK DE ERRO OU SUCESSO */}
        {feedbackMsg && (
          <div
            className={`mx-6 mt-4 p-3 rounded-xl text-xs flex items-center gap-2 ${
              feedbackMsg.type === 'success'
                ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300'
                : 'bg-red-950/60 border border-red-800 text-red-300'
            }`}
          >
            {feedbackMsg.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{feedbackMsg.text}</span>
          </div>
        )}

        {/* LISTAGEM DE ALUNOS */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 text-xs space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
              <span>Carregando dados da chamada para esta data...</span>
            </div>
          ) : students.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
              <Users className="w-10 h-10 text-slate-600" />
              <p className="text-sm font-bold text-slate-300">Nenhum aluno matriculado nesta turma</p>
              <p className="text-xs text-slate-500 max-w-xs">
                Matricule alunos na turma antes de realizar a chamada.
              </p>
            </div>
          ) : (
            <div className="border border-slate-800 rounded-2xl overflow-hidden bg-[#0f172a]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/90 text-slate-400 uppercase font-bold text-[10px] tracking-wider">
                    <th className="p-3.5 pl-5">Nº / Aluno</th>
                    <th className="p-3.5">E-mail</th>
                    <th className="p-3.5 text-center pr-5">Status de Presença (Clique para Alterar)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {students.map((student, idx) => {
                    const isPresente = student.status === 'PRESENTE';
                    const isFalta = student.status === 'FALTA';
                    const isJustificado = student.status === 'JUSTIFICADO';

                    return (
                      <tr key={student.userId} className="hover:bg-slate-900/40 transition-colors">
                        <td className="p-3.5 pl-5">
                          <div className="flex items-center gap-3">
                            <span className="w-6 h-6 rounded-lg bg-slate-800 text-slate-300 font-mono font-bold text-[11px] flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="font-bold text-white">{student.name}</span>
                          </div>
                        </td>
                        <td className="p-3.5 font-mono text-slate-400">{student.email}</td>
                        <td className="p-3.5 text-center pr-5">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(student.userId)}
                            className={`px-4 py-1.5 rounded-xl font-black text-[11px] border transition-all cursor-pointer shadow-sm inline-flex items-center gap-1.5 ${
                              isPresente
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                                : isFalta
                                ? 'bg-red-500/20 text-red-300 border-red-500/40 hover:bg-red-500/30'
                                : 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                            }`}
                          >
                            {isPresente && <Check className="w-3.5 h-3.5" />}
                            {isFalta && <X className="w-3.5 h-3.5" />}
                            {isJustificado && <ShieldAlert className="w-3.5 h-3.5" />}
                            <span>{student.status}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* RODAPÉ COM RESUMO E BOTÃO DE SALVAR */}
        <div className="p-4 bg-[#080d1a] border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-4 text-slate-400 font-medium">
            <span>Total Matriculados: <strong className="text-white">{students.length}</strong></span>
            <span className="text-emerald-400">Presentes: <strong>{totalPresentes}</strong></span>
            <span className="text-red-400">Faltas: <strong>{totalFaltas}</strong></span>
            <span className="text-amber-400">Justificados: <strong>{totalJustificados}</strong></span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl transition-colors cursor-pointer w-full sm:w-auto"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={saving || students.length === 0}
              onClick={handleSaveAttendance}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-lg shadow-blue-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 w-full sm:w-auto"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Salvar Chamada</span>
            </button>
          </div>
        </div>

      </div>

      {/* ⚡ MODAL DE UNIFICAÇÃO ACOPLADO DIRETAMENTE AO DIÁRIO DE CHAMADA */}
      <MergeStudentsModal
        isOpen={isMergeModalOpen}
        onClose={() => setIsMergeModalOpen(false)}
        classId={classId || ''}
        classCode={classCode}
        students={students.map((s) => ({
          id: s.userId,
          userId: s.userId,
          name: s.name,
          email: s.email,
        }))}
        onMergeSuccess={() => {
          fetchClassStudentsAndAttendance();
        }}
      />
    </div>
  );
};

export default ClassAttendanceModal;