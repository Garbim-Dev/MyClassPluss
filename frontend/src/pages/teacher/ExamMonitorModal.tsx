import React, { useState, useEffect } from 'react';
import {
  FileCheck2,
  Clock,
  Users,
  CheckCircle2,
  X,
  Award,
  FileSpreadsheet,
  Sparkles,
  TrendingUp,
  Play,
  Timer,
  QrCode,
  Copy,
  Check,
  Smartphone,
  Globe,
} from 'lucide-react';
import { getSocket } from '../../services/socket';

interface ExamMonitorModalProps {
  isOpen: boolean;
  onClose: () => void;
  examTitle: string;
  durationMinutes: number;
  totalQuestions: number;
  classId: string;
  onlineStudents: any[];
  isExamRunning: boolean;
  examStartedAt: number | null;
  submissions: any[];
  onStartExam: () => void;
  onFinishExam: () => void;
  classCode?: string;
  qrCodeImage?: string;
  joinUrl?: string;
}

type ExamPhase = 'WAITING' | 'COUNTDOWN' | 'RUNNING';

export const ExamMonitorModal: React.FC<ExamMonitorModalProps> = ({
  isOpen,
  onClose,
  examTitle,
  durationMinutes,
  totalQuestions,
  classId,
  onlineStudents,
  isExamRunning,
  examStartedAt,
  submissions,
  onStartExam,
  onFinishExam,
  classCode = '',
  qrCodeImage = '',
  joinUrl = '',
}) => {
  const [phase, setPhase] = useState<ExamPhase>(isExamRunning ? 'RUNNING' : 'WAITING');
  const [prepCountdown, setPrepCountdown] = useState<number>(8);
  const [timeLeft, setTimeLeft] = useState<number>((durationMinutes || 45) * 60);

  // Controle do overlay de QR Code para alunos atrasados
  const [isQrOverlayOpen, setIsQrOverlayOpen] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  // Ao abrir o modal, decide se retoma o monitoramento em andamento ou inicia na sala de espera
  useEffect(() => {
    if (!isOpen) return;

    setIsQrOverlayOpen(false);
    const totalSecs = (durationMinutes || 45) * 60;

    if (isExamRunning) {
      setPhase('RUNNING');
      const elapsed = examStartedAt ? Math.floor((Date.now() - examStartedAt) / 1000) : 0;
      setTimeLeft(Math.max(0, totalSecs - elapsed));
    } else {
      setPhase('WAITING');
      setPrepCountdown(8);
      setTimeLeft(totalSecs);
    }
  }, [isOpen, isExamRunning, examStartedAt, durationMinutes]);

  // Fecha apenas o overlay do QR Code ao pressionar ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isQrOverlayOpen) {
        setIsQrOverlayOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isQrOverlayOpen]);

  // Contagem regressiva de 8 segundos de preparação
  useEffect(() => {
    if (!isOpen || phase !== 'COUNTDOWN') return;

    if (prepCountdown > 0) {
      const timer = setTimeout(() => {
        setPrepCountdown((prev) => prev - 1);
      }, 1000);
      return () => clearTimeout(timer);
    } else {
      setPhase('RUNNING');
      onStartExam();
    }
  }, [isOpen, phase, prepCountdown, onStartExam]);

  // Cronômetro sincronizado pelo relógio real (mantém precisão mesmo após minimizar e reabrir)
  useEffect(() => {
    if (!isOpen || phase !== 'RUNNING') return;

    const totalSecs = (durationMinutes || 45) * 60;

    const updateRemaining = () => {
      if (examStartedAt) {
        const elapsed = Math.floor((Date.now() - examStartedAt) / 1000);
        setTimeLeft(Math.max(0, totalSecs - elapsed));
      } else {
        setTimeLeft((prev) => Math.max(0, prev - 1));
      }
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [isOpen, phase, examStartedAt, durationMinutes]);

  if (!isOpen) return null;

  const handleTriggerStart = () => {
    setIsQrOverlayOpen(false);
    setPrepCountdown(8);
    setPhase('COUNTDOWN');

    const socket = getSocket();
    socket.emit('exam_warmup', {
      classId,
      examTitle,
      seconds: 8,
    });
  };

  const handleCopyCode = () => {
    if (!classCode) return;
    navigator.clipboard.writeText(classCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const totalConnected = onlineStudents.length;
  const deliveredCount = submissions.length;

  const averageGrade =
    deliveredCount > 0
      ? (submissions.reduce((acc, s) => acc + (Number(s.finalGrade ?? s.totalScore) || 0), 0) / deliveredCount).toFixed(1)
      : '0.0';

  const approvedCount = submissions.filter((s) => Boolean(s.isApproved)).length;
  const approvalRate =
    deliveredCount > 0 ? Math.round((approvedCount / deliveredCount) * 100) : 0;

  const getStudentSubmission = (st: any) => {
    return submissions.find(
      (sub) =>
        (sub.userId && (sub.userId === String(st.userId) || sub.userId === String(st.id))) ||
        (sub.document && st.document && sub.document === st.document) ||
        (sub.studentSessionId && st.studentSessionId && sub.studentSessionId === st.studentSessionId) ||
        (sub.userName && st.userName && sub.userName.trim().toLowerCase() === st.userName.trim().toLowerCase())
    );
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fade-in font-sans">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
          
          {/* CABEÇALHO DO MONITOR */}
          <div className="p-6 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="p-3 bg-emerald-500/20 text-emerald-400 rounded-2xl border border-emerald-500/30 shrink-0">
                <FileCheck2 className="w-6 h-6" />
              </div>
              <div className="truncate">
                <div className="flex items-center gap-2 flex-wrap">
                  {phase === 'WAITING' && (
                    <span className="text-[10px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2.5 py-0.5 rounded-full">
                      ● Aguardando Início
                    </span>
                  )}
                  {phase === 'COUNTDOWN' && (
                    <span className="text-[10px] font-black uppercase bg-blue-500/20 text-blue-300 border border-blue-500/40 px-2.5 py-0.5 rounded-full animate-pulse">
                      ● Preparando Alunos...
                    </span>
                  )}
                  {phase === 'RUNNING' && (
                    <span className="text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 rounded-full">
                      ● Monitoramento ao Vivo
                    </span>
                  )}
                  <span className="text-xs text-slate-400 font-bold">• {totalQuestions} questões</span>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-white mt-0.5 truncate uppercase tracking-wide">
                  {examTitle}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* BOTÃO DE ACESSO RÁPIDO AO QR CODE PARA ALUNOS ATRASADOS */}
              {qrCodeImage && phase !== 'COUNTDOWN' && (
                <button
                  type="button"
                  onClick={() => setIsQrOverlayOpen(true)}
                  className="flex items-center gap-2 bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/40 px-3.5 py-2 rounded-2xl text-xs font-black transition-all cursor-pointer shadow-sm active:scale-95"
                  title="Projetar QR Code e PIN para entrada de alunos atrasados sem sair desta tela"
                >
                  <QrCode className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="hidden sm:inline">QR Code (Atrasados)</span>
                </button>
              )}

              {phase === 'RUNNING' && (
                <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 px-3.5 py-2 rounded-2xl font-mono font-black text-amber-300 shadow-inner">
                  <Clock className="w-4 h-4 text-amber-400" />
                  <span className="text-base sm:text-lg">{formatTime(timeLeft)}</span>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
                title={phase === 'RUNNING' ? 'Minimizar monitor (prova continua ativa)' : 'Fechar Monitor'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* FASE 1: SALA DE ESPERA */}
          {phase === 'WAITING' && (
            <div className="p-8 sm:p-12 flex-1 flex flex-col items-center justify-center text-center space-y-6 bg-slate-900/60">
              <div className="p-5 bg-emerald-500/10 border border-emerald-500/30 rounded-3xl text-emerald-400 shadow-inner">
                <FileCheck2 className="w-14 h-14" />
              </div>

              <div className="space-y-2 max-w-xl">
                <span className="text-xs font-black uppercase tracking-widest text-emerald-400">
                  Avaliação Formal Pronta para Aplicação
                </span>
                <h3 className="text-2xl sm:text-3xl font-black text-white uppercase tracking-tight">
                  {examTitle}
                </h3>
                <p className="text-xs sm:text-sm text-slate-400">
                  Total de <strong>{totalQuestions} questões</strong> • Duração prevista de <strong>{durationMinutes} minutos</strong>.
                </p>
              </div>

              <div className="bg-slate-950/90 border border-slate-800 px-6 py-4 rounded-2xl flex items-center gap-3">
                <Users className="w-5 h-5 text-blue-400" />
                <span className="text-sm text-slate-300 font-medium">
                  Alunos conectados na sala: <strong className="text-white font-black text-base">{totalConnected}</strong>
                </span>
              </div>

              <button
                type="button"
                onClick={handleTriggerStart}
                className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-sm sm:text-base font-black px-8 py-4 rounded-2xl shadow-xl shadow-emerald-600/30 flex items-center gap-3 cursor-pointer transition-all hover:scale-105 active:scale-95 uppercase tracking-wider"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Iniciar Avaliação</span>
              </button>
            </div>
          )}

          {/* FASE 2: CRONÔMETRO DE PREPARAÇÃO DE 8 SEGUNDOS */}
          {phase === 'COUNTDOWN' && (
            <div className="p-8 sm:p-12 flex-1 flex flex-col items-center justify-center text-center space-y-6 bg-gradient-to-b from-slate-950 via-blue-950/20 to-slate-950">
              <div className="inline-flex items-center gap-2 bg-blue-500/20 border border-blue-500/40 text-blue-300 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-widest animate-pulse">
                <Timer className="w-4 h-4" />
                <span>Atenção Alunos! Preparem-se para começar</span>
              </div>

              <h3 className="text-2xl sm:text-4xl font-black text-white uppercase tracking-wide max-w-2xl leading-tight">
                {examTitle}
              </h3>

              <div className="relative flex items-center justify-center my-4">
                <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full border-8 border-blue-500/30 flex items-center justify-center bg-slate-900 shadow-[0_0_50px_rgba(59,130,246,0.35)]">
                  <span className="text-6xl sm:text-7xl font-black font-mono text-amber-400 drop-shadow-md">
                    {prepCountdown}
                  </span>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-400 max-w-md">
                As questões serão liberadas automaticamente nos dispositivos assim que a contagem regressiva encerrar.
              </p>
            </div>
          )}

          {/* FASE 3: MONITORAMENTO EM TEMPO REAL */}
          {phase === 'RUNNING' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-5 bg-slate-950/60 border-b border-slate-800">
                <div className="bg-slate-900/90 border border-slate-800 p-3.5 rounded-2xl flex items-center gap-3 shadow-md">
                  <Users className="w-6 h-6 text-blue-400 shrink-0" />
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Conectados</span>
                    <p className="text-xl font-black text-white">{totalConnected}</p>
                  </div>
                </div>

                <div className="bg-slate-900/90 border border-slate-800 p-3.5 rounded-2xl flex items-center gap-3 shadow-md">
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Entregues</span>
                    <p className="text-xl font-black text-emerald-400">
                      {deliveredCount} <span className="text-xs text-slate-500">/ {totalConnected}</span>
                    </p>
                  </div>
                </div>

                <div className="bg-slate-900/90 border border-slate-800 p-3.5 rounded-2xl flex items-center gap-3 shadow-md">
                  <Award className="w-6 h-6 text-amber-400 shrink-0" />
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Média da Turma</span>
                    <p className="text-xl font-black text-amber-300">
                      {deliveredCount > 0 ? averageGrade : '--'} <span className="text-xs text-slate-500">/ 10</span>
                    </p>
                  </div>
                </div>

                <div className="bg-slate-900/90 border border-slate-800 p-3.5 rounded-2xl flex items-center gap-3 shadow-md">
                  <TrendingUp className="w-6 h-6 text-teal-400 shrink-0" />
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Aprovação (≥ 7,0)</span>
                    <p className="text-xl font-black text-teal-300">
                      {deliveredCount > 0 ? `${approvalRate}%` : '--'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-6 flex-1 overflow-y-auto space-y-2.5">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>Status Individual dos Alunos</span>
                  </h3>
                  <span className="text-[11px] text-slate-500 font-bold">
                    Atualização automática via WebSocket
                  </span>
                </div>

                {onlineStudents.length === 0 ? (
                  <div className="p-8 text-center space-y-2 bg-slate-950/40 rounded-2xl border border-slate-800/80">
                    <Users className="w-8 h-8 text-slate-600 mx-auto" />
                    <p className="text-xs text-slate-400 font-bold">Aguardando entrada dos alunos na sala...</p>
                    <p className="text-[11px] text-slate-500">
                      Use o botão <strong>"QR Code (Atrasados)"</strong> no topo para projetar o acesso.
                    </p>
                  </div>
                ) : (
                  onlineStudents.map((st, idx) => {
                    const submission = getStudentSubmission(st);
                    const hasDelivered = Boolean(submission);
                    const isApproved = submission ? Boolean(submission.isApproved) : false;
                    const displayGrade = submission ? Number(submission.finalGrade ?? submission.totalScore ?? 0).toFixed(1) : '0.0';

                    return (
                      <div
                        key={st.userId || st.id || idx}
                        className={`p-3.5 rounded-2xl border flex items-center justify-between transition-all ${
                          hasDelivered
                            ? isApproved
                              ? 'bg-emerald-950/30 border-emerald-500/50 shadow-sm shadow-emerald-950/30'
                              : 'bg-amber-950/20 border-amber-500/40'
                            : 'bg-slate-950/70 border-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              hasDelivered ? 'bg-emerald-400' : 'bg-amber-400 animate-ping'
                            }`}
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-white uppercase tracking-wide">
                                {st.userName || st.name || 'Aluno'}
                              </span>
                              {st.nickname && st.nickname !== st.userName && (
                                <span className="text-xs text-slate-400 font-medium">({st.nickname})</span>
                              )}
                              {st.teamName && (
                                <span
                                  className="text-[9px] font-black px-2 py-0.5 rounded text-white uppercase"
                                  style={{ backgroundColor: st.teamColor || '#6366f1' }}
                                >
                                  {st.teamName}
                                </span>
                              )}
                            </div>
                            {st.document && (
                              <span className="text-[10px] text-slate-500 font-mono block">
                                Doc: {st.document}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {hasDelivered ? (
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-xs font-black px-3 py-1 rounded-xl border flex items-center gap-1.5 uppercase font-mono ${
                                  isApproved
                                    ? 'text-emerald-300 bg-emerald-500/20 border-emerald-500/40'
                                    : 'text-amber-300 bg-amber-500/20 border-amber-500/40'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Nota: {displayGrade}</span>
                              </span>
                              <span className="text-[10px] text-slate-400 hidden sm:inline-block font-bold">
                                ({submission.totalCorrect}/{submission.totalQuestions} acertos)
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-xl flex items-center gap-1.5 animate-pulse font-bold">
                              <Clock className="w-3.5 h-3.5 text-amber-400" />
                              <span>Respondendo prova...</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 rounded-xl transition-colors cursor-pointer border border-slate-700"
                >
                  Fechar Monitor (Manter Prova Aberta)
                </button>

                <button
                  type="button"
                  onClick={onFinishExam}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl shadow-lg shadow-emerald-600/30 flex items-center gap-2 cursor-pointer transition-transform active:scale-95 uppercase tracking-wider"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Encerrar e Abrir Relatório Pedagógico</span>
                </button>
              </div>
            </>
          )}

        </div>
      </div>

      {/* OVERLAY DO QR CODE PARA ALUNOS ATRASADOS (SOBREPOSTO SEM FECHAR O MONITOR) */}
      {isQrOverlayOpen && qrCodeImage && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-xl animate-fade-in font-sans"
          onClick={() => setIsQrOverlayOpen(false)}
        >
          <div
            className="bg-slate-900 border-2 border-blue-500/40 rounded-3xl p-6 sm:p-8 max-w-md w-full flex flex-col items-center text-center shadow-[0_0_50px_rgba(59,130,246,0.3)] relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsQrOverlayOpen(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
              title="Voltar ao Monitoramento (Esc)"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs font-black uppercase text-blue-400 tracking-wider mb-1">
              <QrCode className="w-4 h-4" />
              <span>Acesso à Avaliação em Andamento</span>
            </div>

            <h3 className="text-lg sm:text-xl font-black text-white leading-tight uppercase">
              {examTitle}
            </h3>

            {phase === 'RUNNING' && (
              <span className="mt-2 text-xs font-mono font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-0.5 rounded-full">
                Tempo restante: {formatTime(timeLeft)}
              </span>
            )}

            <div className="bg-white p-4 rounded-3xl my-5 shadow-2xl border-4 border-slate-800">
              <img
                src={qrCodeImage}
                alt="QR Code da Turma"
                className="w-60 h-60 sm:w-72 sm:h-72 object-contain"
              />
            </div>

            {classCode && (
              <div className="w-full bg-slate-950 border border-slate-800 p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                  Código / PIN Manual:
                </span>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-2xl font-mono font-black text-white tracking-widest">
                    {classCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors cursor-pointer"
                    title="Copiar código"
                  >
                    {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                {joinUrl && (
                  <p className="text-[11px] text-slate-400 mt-1.5 flex items-center justify-center gap-1 break-all">
                    <Globe className="w-3 h-3 text-indigo-400 shrink-0" />
                    <strong className="text-slate-200">{joinUrl}</strong>
                  </p>
                )}
              </div>
            )}

            <p className="text-xs text-slate-400 mt-4 flex items-center justify-center gap-1.5">
              <Smartphone className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Escaneie para entrar diretamente na avaliação</span>
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export default ExamMonitorModal;