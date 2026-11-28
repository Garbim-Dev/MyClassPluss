import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../../services/api';
import {
  formatPersonName,
  formatAcademicTitle,
  sortAlphabeticallyPtBr,
} from '../../utils/formatters';
import {
  Users,
  Search,
  IdCard,
  Smile,
  GraduationCap,
  Eye,
  Loader2,
  BookOpen,
  X,
  Printer,
} from 'lucide-react';

interface StudentGlobalItem {
  id: string;
  name: string;
  nickname: string;
  document: string | null;
  documentType: string;
  email: string | null;
  createdAt: string;
  classes: { classId: string; classCode: string; courseName: string }[];
  totalActivities: number;
  averageGrade: number;
  attendanceRate: number;
}

export const StudentsManager: React.FC = () => {
  const [students, setStudents] = useState<StudentGlobalItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [dossierData, setDossierData] = useState<any | null>(null);
  const [loadingDossier, setLoadingDossier] = useState<boolean>(false);

  const fetchStudents = async () => {
    setLoading(true);
    try {
      const res = await api.get('/academic/students');
      const normalized: StudentGlobalItem[] = (res.data || []).map((st: StudentGlobalItem) => {
        const formattedName = formatPersonName(st.name) || 'Aluno';
        const formattedNick = formatPersonName(st.nickname) || formattedName.split(' ')[0];

        return {
          ...st,
          name: formattedName,
          nickname: formattedNick,
          classes: sortAlphabeticallyPtBr(
            (st.classes || []).map((c) => ({
              ...c,
              courseName: formatAcademicTitle(c.courseName),
            })),
            (c) => c.classCode,
          ),
        };
      });

      setStudents(sortAlphabeticallyPtBr(normalized, (s) => s.name));
    } catch (err) {
      console.error('Erro ao listar alunos:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  const handleOpenStudentDossier = async (studentId: string) => {
    setSelectedStudentId(studentId);
    setDossierData(null);
    setLoadingDossier(true);

    try {
      const res = await api.get(`/academic/student-report/${studentId}`);
      const raw = res.data;

      if (raw) {
        const formattedSubjects = sortAlphabeticallyPtBr(
          (raw.subjects || []).map((subj: any) => ({
            ...subj,
            subjectName: formatAcademicTitle(subj.subjectName),
            courseName: formatAcademicTitle(subj.courseName),
          })),
          (s: any) => s.subjectName,
        );

        setDossierData({
          ...raw,
          student: raw.student
            ? {
                ...raw.student,
                name: formatPersonName(raw.student.name) || raw.student.name,
                nickname: raw.student.nickname
                  ? formatPersonName(raw.student.nickname)
                  : null,
              }
            : null,
          subjects: formattedSubjects,
        });
      }
    } catch (err) {
      console.error('Erro ao carregar prontuário do aluno:', err);
    } finally {
      setLoadingDossier(false);
    }
  };

  const handleCloseDossier = () => {
    setSelectedStudentId(null);
    setDossierData(null);
  };

  const filteredStudents = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    const cleanDocTerm = term.replace(/[^a-z0-9]/g, '');

    const filtered = students.filter((s) => {
      if (!term) return true;
      const cleanStudentDoc = (s.document || '').toLowerCase().replace(/[^a-z0-9]/g, '');

      return (
        s.name.toLowerCase().includes(term) ||
        s.nickname.toLowerCase().includes(term) ||
        (s.document && s.document.toLowerCase().includes(term)) ||
        (cleanDocTerm.length > 0 && cleanStudentDoc.includes(cleanDocTerm)) ||
        (s.email && s.email.toLowerCase().includes(term))
      );
    });

    return sortAlphabeticallyPtBr(filtered, (s) => s.name);
  }, [students, searchTerm]);

  return (
    <div className="space-y-6 font-sans animate-fade-in">
      {/* CABEÇALHO */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900/60 border border-slate-800/90 p-6 rounded-3xl shadow-xl backdrop-blur-md">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-2xl">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <span>Gestão Geral de Alunos</span>
              <span className="text-xs bg-blue-500/10 text-blue-400 border border-blue-500/30 px-2.5 py-0.5 rounded-full font-mono">
                {students.length} cadastrados
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Relação completa de estudantes em ordem alfabética, identificadores canônicos (CPF/Matrícula) e prontuários históricos.
            </p>
          </div>
        </div>

        {/* CAMPO DE PESQUISA */}
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
          <input
            type="text"
            placeholder="Buscar por nome, apelido, CPF..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* TABELA DE ALUNOS */}
      <div className="bg-slate-900/60 border border-slate-800/90 rounded-3xl shadow-xl backdrop-blur-md overflow-hidden">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
            <p className="text-xs text-slate-400">Carregando acervo de alunos...</p>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-xs italic">
            Nenhum aluno encontrado correspondente à pesquisa.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 uppercase font-black text-[10px] tracking-wider">
                  <th className="p-4 pl-6">Nº / Nome Completo</th>
                  <th className="p-4">Apelido (Telão)</th>
                  <th className="p-4">Documento (CPF / Matrícula)</th>
                  <th className="p-4">Turma(s) Ativa(s)</th>
                  <th className="p-4 text-center">Média Geral</th>
                  <th className="p-4 text-center">Frequência</th>
                  <th className="p-4 text-right pr-6">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredStudents.map((st, idx) => {
                  const isApproved = st.averageGrade >= 7.0;

                  return (
                    <tr
                      key={st.id}
                      onClick={() => handleOpenStudentDossier(st.id)}
                      className="hover:bg-slate-800/50 transition-colors cursor-pointer group"
                    >
                      <td className="p-4 pl-6">
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 rounded-lg bg-slate-800 text-slate-300 font-mono font-bold text-[11px] flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div>
                            <div className="font-bold text-white text-sm group-hover:text-blue-300 transition-colors">
                              {st.name}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {st.email || 'Sem e-mail'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="p-4">
                        <span className="inline-flex items-center gap-1.5 bg-amber-500/10 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-xl font-bold text-xs">
                          <Smile className="w-3.5 h-3.5 text-amber-400" />
                          <span>{st.nickname}</span>
                        </span>
                      </td>

                      <td className="p-4 font-mono font-bold text-slate-200">
                        <div className="flex items-center gap-1.5">
                          <IdCard className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>{st.document || 'Não informado'}</span>
                        </div>
                      </td>

                      <td className="p-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {st.classes.length === 0 ? (
                            <span className="text-slate-500 italic">Sem turma ativa</span>
                          ) : (
                            st.classes.map((c) => (
                              <span
                                key={c.classId}
                                className="bg-slate-950 border border-slate-800 text-blue-300 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md"
                              >
                                {c.classCode}
                              </span>
                            ))
                          )}
                        </div>
                      </td>

                      <td className="p-4 text-center font-mono font-black text-sm">
                        <span className={isApproved ? 'text-emerald-400' : 'text-amber-400'}>
                          {Number(st.averageGrade ?? 0).toFixed(1)}
                        </span>
                      </td>

                      <td className="p-4 text-center font-mono font-bold">
                        <span className={st.attendanceRate < 75 ? 'text-red-400' : 'text-slate-300'}>
                          {st.attendanceRate}%
                        </span>
                      </td>

                      <td className="p-4 text-right pr-6">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenStudentDossier(st.id);
                          }}
                          className="bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 border border-blue-500/30 px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Ver Dossiê</span>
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

      {/* ========================================================================= */}
      {/* ⚡ MODAL: DOSSIÊ COMPLETO DA VIDA DO ALUNO */}
      {/* ========================================================================= */}
      {selectedStudentId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in font-sans">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-slate-100">
            {/* TOPO DO DOSSIÊ */}
            <div className="p-6 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="p-3 bg-purple-600/20 text-purple-400 rounded-2xl border border-purple-500/30">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded-md">
                      Dossiê Acadêmico Individual
                    </span>
                  </div>
                  <h3 className="text-xl font-black text-white mt-0.5">
                    {dossierData?.student?.name || 'Carregando Estudante...'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Documento:{' '}
                    <strong className="text-emerald-400 font-mono">
                      {dossierData?.student?.document || 'N/D'}
                    </strong>{' '}
                    • E-mail: {dossierData?.student?.email || 'Não informado'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-blue-400" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={handleCloseDossier}
                  className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* CORPO DO PRONTUÁRIO */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {loadingDossier ? (
                <div className="py-20 flex flex-col items-center justify-center space-y-3">
                  <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
                  <p className="text-xs text-slate-400">Carregando histórico completo...</p>
                </div>
              ) : (
                <>
                  {/* RESUMO GERAL */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950 p-4 rounded-2xl border border-slate-800 text-center">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">
                        Atividades Entregues
                      </span>
                      <strong className="text-xl font-black text-white mt-0.5 block">
                        {dossierData?.totalSubmissions ?? 0}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">
                        Disciplinas Cursadas
                      </span>
                      <strong className="text-xl font-black text-blue-400 mt-0.5 block">
                        {dossierData?.subjects?.length ?? 0}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">
                        Status Geral
                      </span>
                      <strong className="text-xl font-black text-emerald-400 mt-0.5 block">
                        Regular
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">
                        Critério Mínimo
                      </span>
                      <strong className="text-xl font-black text-amber-300 mt-0.5 block font-mono">
                        7.0 pts
                      </strong>
                    </div>
                  </div>

                  {/* DISCIPLINAS E NOTAS */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4 text-blue-400" />
                      <span>Desempenho por Disciplina</span>
                    </h4>

                    {(dossierData?.subjects || []).length === 0 ? (
                      <div className="p-8 text-center text-slate-500 text-xs italic bg-slate-950 rounded-2xl border border-slate-800">
                        Nenhuma atividade avaliativa concluída até o momento.
                      </div>
                    ) : (
                      (dossierData?.subjects || []).map((subj: any) => {
                        const activities = sortAlphabeticallyPtBr(
                          [
                            ...(subj.exams || []),
                            ...(subj.quizzes || []),
                            ...(subj.practices || []),
                          ],
                          (act: any) => act.title,
                        );

                        return (
                          <div
                            key={subj.subjectId}
                            className="bg-slate-950 border border-slate-800 p-4 rounded-2xl space-y-3"
                          >
                            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                              <div>
                                <strong className="text-sm font-bold text-white block">
                                  {subj.subjectName}
                                </strong>
                                <span className="text-[11px] text-slate-400">
                                  {subj.courseName}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="text-[10px] font-bold text-slate-400 uppercase block">
                                  Média Final
                                </span>
                                <span
                                  className={`text-base font-black font-mono ${
                                    subj.isApproved ? 'text-emerald-400' : 'text-amber-400'
                                  }`}
                                >
                                  {Number(subj.finalGrade ?? 0).toFixed(1)} / 10
                                </span>
                              </div>
                            </div>

                            {/* LISTAGEM DE ATIVIDADES DESTA DISCIPLINA */}
                            <div className="space-y-1.5 pt-1">
                              {activities.map((act: any) => (
                                <div
                                  key={act.submissionId || act.quizId}
                                  className="flex items-center justify-between text-xs bg-slate-900/80 p-2.5 rounded-xl border border-slate-800"
                                >
                                  <div>
                                    <span className="font-bold text-white block">{act.title}</span>
                                    <span className="text-[10px] text-slate-500 uppercase">
                                      {act.type}
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-emerald-400 bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800">
                                    Nota: {Number(act.score || 0).toFixed(1)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>

            {/* RODAPÉ DO DOSSIÊ */}
            <div className="p-4 border-t border-slate-800 bg-slate-950 flex justify-end">
              <button
                type="button"
                onClick={handleCloseDossier}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Fechar Dossiê
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentsManager;