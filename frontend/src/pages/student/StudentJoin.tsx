import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { getSocket } from '../../services/socket';
import { formatPersonName } from '../../utils/formatters';
import { FormalExamView } from './FormalExamView';
import { StudentLibrary } from './StudentLibrary';
import { PrecisionSlider } from '../../components/PrecisionSlider';
import {
  AlertCircle,
  Loader2,
  Radio,
  Clock,
  CheckCircle2,
  XCircle,
  Sparkles,
  Trophy,
  GraduationCap,
  Send,
  Sliders,
  Check,
  X as XIcon,
  ArrowUp,
  ArrowDown,
  Layers,
  Shield,
  BookOpen,
  HelpCircle,
  KeyRound,
  WifiOff,
  LogIn,
  Edit2,
  Smile,
  IdCard,
  CheckSquare,
  ArrowRightLeft,
  FileBadge,
} from 'lucide-react';

interface QuestionOptionItem {
  id?: string;
  text: string;
  color?: string;
  isCorrect?: boolean;
  originalIndex?: number;
}

interface QuestionData {
  quizId?: string;
  quizType?: string;
  quizTitle?: string;
  questionId?: string;
  questionIndex: number;
  totalQuestions: number;
  title: string;
  imageUrl?: string;
  type: string;
  timeLimitSeconds: number;
  durationMinutes?: number;
  options?: QuestionOptionItem[];
  sliderConfig?: any;
  matchingPairs?: any;
  questions?: any[];
}

interface TeamInfo {
  id: string;
  name: string;
  color: string;
}

type DocumentType = 'CPF' | 'REGISTRATION';

const SESSION_KEY = '@MyClassPluss:student_session';
const SAVED_DOC_KEY = '@MyClassPluss:saved_doc';
const SAVED_DOC_TYPE_KEY = '@MyClassPluss:saved_doc_type';

// Validação matemática do algoritmo do CPF
const isValidCpf = (rawCpf: string): boolean => {
  const cpf = rawCpf.replace(/\D/g, '');
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(cpf.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(cpf.charAt(10), 10)) return false;

  return true;
};

// Máscara dinâmica de CPF
const formatCpfMask = (value: string): string => {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
};

const parseSliderConfig = (rawConfig: any) => {
  if (!rawConfig) return { min: 0, max: 100, target: 50, tolerance: 0, step: 1, unit: '' };
  try {
    const parsed = typeof rawConfig === 'string' ? JSON.parse(rawConfig) : rawConfig;
    return {
      min: Number(parsed.min ?? 0),
      max: Number(parsed.max ?? 100),
      target: Number(parsed.target ?? 50),
      tolerance: Number(parsed.tolerance ?? 0),
      step: Number(parsed.step ?? 1),
      unit: parsed.unit || '',
    };
  } catch (e) {
    return { min: 0, max: 100, target: 50, tolerance: 0, step: 1, unit: '' };
  }
};

const shuffleArray = <T,>(array: T[]): T[] => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

export const StudentJoin: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // 1. Extração de PIN ou ClassId dos parâmetros
  const [pinCode, setPinCode] = useState<string>(() => {
    return searchParams.get('pin') || searchParams.get('pinCode') || '';
  });

  const [classId, setClassId] = useState<string>(() => {
    const fromUrl = searchParams.get('classId');
    if (fromUrl) return fromUrl;

    const fromLocal = localStorage.getItem(SESSION_KEY);
    if (fromLocal) {
      try {
        const parsed = JSON.parse(fromLocal);
        if (parsed.classId) return parsed.classId;
      } catch (e) {}
    }
    return sessionStorage.getItem('@MyClassPluss:currentClassId') || '';
  });

  // 2. Extração do Código visível
  const [classCodeInput, setClassCodeInput] = useState<string>(() => {
    const codeParam =
      searchParams.get('code') ||
      searchParams.get('pin') ||
      searchParams.get('pinCode') ||
      searchParams.get('classCode');
    return codeParam ? decodeURIComponent(codeParam).trim().toUpperCase() : '';
  });

  const [isLockedByQr, setIsLockedByQr] = useState<boolean>(() => {
    const rawCode =
      searchParams.get('code') ||
      searchParams.get('pin') ||
      searchParams.get('pinCode') ||
      searchParams.get('classCode');
    return Boolean(rawCode && rawCode.trim().length > 0);
  });

  // Campos de identificação do aluno (já formatados ao carregar)
  const [name, setName] = useState(() =>
    formatPersonName(localStorage.getItem('@MyClassPluss:studentName') || ''),
  );
  const [nickname, setNickname] = useState('');

  // Identificador canônico rígido
  const [docType, setDocType] = useState<DocumentType>(() => {
    const savedType = localStorage.getItem(SAVED_DOC_TYPE_KEY) as DocumentType;
    return savedType === 'REGISTRATION' ? 'REGISTRATION' : 'CPF';
  });

  const [document, setDocument] = useState(() => {
    const saved =
      localStorage.getItem('@MyClassPluss:studentDocument') ||
      localStorage.getItem(SAVED_DOC_KEY) ||
      '';
    const savedType = localStorage.getItem(SAVED_DOC_TYPE_KEY) as DocumentType;
    return savedType === 'REGISTRATION' ? saved.toUpperCase() : formatCpfMask(saved);
  });

  const [studentUser, setStudentUser] = useState(() => {
    const local = localStorage.getItem(SESSION_KEY);
    if (local) {
      try {
        const parsed = JSON.parse(local);
        if (parsed && (parsed.id || parsed.userId)) {
          const formattedName = formatPersonName(parsed.name || parsed.userName) || 'Aluno';
          const formattedNick =
            formatPersonName(parsed.nickname) || formattedName.split(' ')[0] || 'Aluno';
          return {
            id: parsed.id || parsed.userId,
            name: formattedName,
            nickname: formattedNick,
            document: parsed.document || parsed.email || '',
            documentType: parsed.documentType || 'CPF',
          };
        }
      } catch (e) {}
    }
    const saved = sessionStorage.getItem('@MyClassPluss:sessionUser');
    if (saved) {
      try {
        const pSaved = JSON.parse(saved);
        const formattedName = formatPersonName(pSaved.name || pSaved.userName) || 'Aluno';
        const formattedNick =
          formatPersonName(pSaved.nickname) || formattedName.split(' ')[0] || 'Aluno';
        return {
          id: pSaved.id || pSaved.userId,
          name: formattedName,
          nickname: formattedNick,
          document: pSaved.document || pSaved.email || '',
          documentType: pSaved.documentType || 'CPF',
        };
      } catch (e) {}
    }
    return null;
  });

  const [myTeam, setMyTeam] = useState<TeamInfo | null>(() => {
    const savedTeam = sessionStorage.getItem('@MyClassPluss:sessionTeam');
    return savedTeam ? JSON.parse(savedTeam) : null;
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isReconnecting, setIsReconnecting] = useState(false);

  const [currentQuestion, setCurrentQuestion] = useState<QuestionData | null>(null);
  const [countdown, setCountdown] = useState<number>(0);
  const [hasAnswered, setHasAnswered] = useState<boolean>(false);
  const [roundFinished, setRoundFinished] = useState<boolean>(false);
  const [roundResult, setRoundResult] = useState<any>(null);
  const [myRankInfo, setMyRankInfo] = useState<any>(null);

  // Estados das Respostas
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [selectedMultiOptions, setSelectedMultiOptions] = useState<number[]>([]);
  const [textAnswer, setTextAnswer] = useState<string>('');
  const [sliderVal, setSliderVal] = useState<number>(50);
  const [puzzleItems, setPuzzleItems] = useState<QuestionOptionItem[]>([]);

  // Estados de Associação (MATCHING)
  const [matchingLeftItems, setMatchingLeftItems] = useState<{ id: string; text: string }[]>([]);
  const [matchingRightItems, setMatchingRightItems] = useState<{ id: string; text: string }[]>([]);
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [pairedMatches, setPairedMatches] = useState<{ [leftId: string]: string }>({});

  const [showLibraryModal, setShowLibraryModal] = useState<boolean>(false);

  const wakeLockRef = useRef<any>(null);

  useEffect(() => {
    if (classId && !classCodeInput) {
      const fetchClassDetails = async () => {
        try {
          const res = await api.get(`/academic/classes/${classId}`).catch(() => null);
          if (res?.data?.code) {
            setClassCodeInput(res.data.code.toUpperCase());
            setIsLockedByQr(true);
          }
        } catch (e) {}
      };
      fetchClassDetails();
    }
  }, [classId, classCodeInput]);

  const handleReturnToLobby = () => {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('@MyClassPluss:answered_')) {
        localStorage.removeItem(key);
      }
    });

    setCurrentQuestion(null);
    setRoundFinished(false);
    setRoundResult(null);
    setMyRankInfo(null);
    setHasAnswered(false);
    setSelectedOption(null);
    setSelectedMultiOptions([]);
    setTextAnswer('');
    setPairedMatches({});
    setSelectedLeftId(null);
    setMatchingLeftItems([]);
    setMatchingRightItems([]);
  };

  useEffect(() => {
    window.history.pushState({ studentInApp: true }, '', window.location.href);

    const handlePopState = () => {
      window.history.pushState({ studentInApp: true }, '', window.location.href);
      if (roundFinished || !currentQuestion) {
        navigate('/student/portal', { replace: true });
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [roundFinished, currentQuestion, navigate]);

  useEffect(() => {
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && studentUser) {
          wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
        }
      } catch (err) {
        console.warn('[WakeLock] Não suportado no dispositivo');
      }
    };
    requestWakeLock();
    const handleVisibilityChange = () => {
      if (window.document.visibilityState === 'visible' && studentUser) requestWakeLock();
    };
    window.document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLockRef.current) wakeLockRef.current.release().catch(() => {});
    };
  }, [studentUser]);

  // AUTO-REPARO RESILIENTE PARA SMARTPHONES (POCO/XIAOMI/SAMSUNG)
  useEffect(() => {
    if (!currentQuestion || currentQuestion.type !== 'MATCHING' || roundFinished) return;

    if (matchingLeftItems.length > 0 && matchingRightItems.length > 0) return;

    let rawPairs: any[] = [];
    if (currentQuestion.matchingPairs) {
      try {
        rawPairs =
          typeof currentQuestion.matchingPairs === 'string'
            ? JSON.parse(currentQuestion.matchingPairs)
            : currentQuestion.matchingPairs;
      } catch (e) {
        rawPairs = [];
      }
    }

    if (
      (!rawPairs || rawPairs.length === 0) &&
      currentQuestion.options &&
      currentQuestion.options.length > 0
    ) {
      rawPairs = currentQuestion.options.map((opt: any, idx: number) => {
        if (opt.left && opt.right) {
          return { id: String(opt.id || idx + 1), left: opt.left, right: opt.right };
        }
        const text = opt.text || '';
        const parts = text.includes('⇄') ? text.split('⇄') : text.split(':');
        return {
          id: String(opt.id || idx + 1),
          left: parts[0]?.trim() || `Item ${idx + 1}`,
          right: parts[1]?.trim() || `Definição ${idx + 1}`,
        };
      });
    }

    if (Array.isArray(rawPairs) && rawPairs.length > 0) {
      const lefts = rawPairs.map((p, idx) => ({
        id: String(p.id || idx + 1),
        text: String(p.left || `Item ${idx + 1}`).trim(),
      }));
      const rights = rawPairs.map((p, idx) => ({
        id: String(p.id || idx + 1),
        text: String(p.right || `Definição ${idx + 1}`).trim(),
      }));

      setMatchingLeftItems(lefts);
      setMatchingRightItems(shuffleArray(rights));
    }
  }, [currentQuestion, matchingLeftItems.length, matchingRightItems.length, roundFinished]);

  useEffect(() => {
    const activeRoomKey = pinCode || classId || classCodeInput;
    if (!studentUser || !activeRoomKey) return;

    const socket = getSocket();
    const studentSessionId =
      sessionStorage.getItem('@MyClassPluss:studentSessionId') || `student_${studentUser.id}`;

    const joinPayload = () => {
      setIsReconnecting(false);
      socket.emit('join_room', {
        roomKey: activeRoomKey,
        pinCode: pinCode || undefined,
        classId: classId || undefined,
        userId: String(studentUser.id),
        studentSessionId,
        fullName: studentUser.name,
        userName: studentUser.name,
        nickname: studentUser.nickname || studentUser.name,
        document: studentUser.document,
        documentType: studentUser.documentType || 'CPF',
        role: 'ALUNO',
        teamId: myTeam?.id,
        teamName: myTeam?.name,
        teamColor: myTeam?.color,
      });
    };

    joinPayload();

    const handleConnect = () => {
      joinPayload();
    };

    const handleDisconnect = () => {
      setIsReconnecting(true);
    };

    const handleJoinError = (data: { message: string }) => {
      setError(data.message || 'Erro ao ingressar na sala.');
      setStudentUser(null);
      sessionStorage.removeItem('@MyClassPluss:sessionUser');
      localStorage.removeItem(SESSION_KEY);
    };

    const handleRoomStatus = (data: any) => {
      const matchRoom =
        data.roomKey === activeRoomKey || data.classId === classId || data.pinCode === pinCode;
      if (matchRoom && studentUser) {
        const me = data.students?.find(
          (s: any) =>
            s.studentSessionId === studentSessionId || s.userId === String(studentUser.id),
        );
        if (me && me.teamName) {
          const teamData = { id: me.teamId, name: me.teamName, color: me.teamColor };
          setMyTeam(teamData);
          sessionStorage.setItem('@MyClassPluss:sessionTeam', JSON.stringify(teamData));
        }
      }
    };

    const handleFormalExamStarted = (data: any) => {
      setRoundFinished(false);
      setRoundResult(null);
      setMyRankInfo(null);
      setHasAnswered(false);

      const resolvedDuration = Number(data.durationMinutes) || 45;
      const questionsList = data.questions || [];

      const questionsCacheKey = `@MyClassPluss:exam_questions_${data.quizId || data.id}_${studentUser?.id}`;
      try {
        localStorage.removeItem(questionsCacheKey);
      } catch (e) {}

      setCurrentQuestion({
        quizId: data.quizId || data.id,
        quizType: 'AVALIACAO',
        quizTitle: data.quizTitle || data.title || 'Avaliação Oficial',
        title: data.quizTitle || data.title || 'Avaliação Oficial',
        durationMinutes: resolvedDuration,
        totalQuestions: questionsList.length || 1,
        questionIndex: 0,
        type: 'AVALIACAO',
        timeLimitSeconds: resolvedDuration * 60,
        questions: questionsList,
      });

      if (!questionsList || questionsList.length === 0) {
        api
          .get(`/quizzes/${data.quizId || data.id}`)
          .then((res) => {
            if (res.data?.questions && res.data.questions.length > 0) {
              setCurrentQuestion((prev: any) => ({
                ...prev,
                questions: res.data.questions,
                totalQuestions: res.data.questions.length,
              }));
            }
          })
          .catch(() => {});
      }
    };

    const handleQuestionStarted = (data: QuestionData) => {
      if (
        data.quizType === 'AVALIACAO' ||
        data.quizType === 'AVALIAÇAO' ||
        (data.questions && data.questions.length > 0)
      ) {
        handleFormalExamStarted(data);
        return;
      }

      const quizKey = data.quizId || 'current_quiz';
      const answeredKey = `@MyClassPluss:answered_${quizKey}_${data.questionIndex}`;

      try {
        localStorage.removeItem(answeredKey);
      } catch (e) {}

      setRoundFinished(false);
      setRoundResult(null);
      setMyRankInfo(null);
      setHasAnswered(false);
      setSelectedOption(null);
      setSelectedMultiOptions([]);
      setTextAnswer('');
      setPairedMatches({});
      setSelectedLeftId(null);

      setCurrentQuestion(data);
      setCountdown(Number(data.timeLimitSeconds) || 60);

      if (data.sliderConfig || data.type === 'SLIDER') {
        const conf = parseSliderConfig(data.sliderConfig);
        const mid = Math.round(((conf.min + conf.max) / 2) / (conf.step || 1)) * (conf.step || 1);
        setSliderVal(Math.min(conf.max, Math.max(conf.min, mid)));
      }

      if (data.type === 'PUZZLE' && data.options) {
        const mappedItems = data.options.map((opt, idx) => ({ ...opt, originalIndex: idx }));
        setPuzzleItems(shuffleArray(mappedItems));
      } else {
        setPuzzleItems([]);
      }

      if (data.type === 'MATCHING') {
        const parsePairs = (source: any): any[] => {
          if (!source) return [];
          let list = source;
          if (typeof source === 'string') {
            try {
              list = JSON.parse(source);
            } catch (e) {
              list = [];
            }
          }
          if (Array.isArray(list) && list.length > 0) {
            return list.map((p: any, idx: number) => ({
              id: String(p.id || idx + 1),
              left: String(p.left || p.termo || `Item ${idx + 1}`).trim(),
              right: String(p.right || p.definicao || `Definição ${idx + 1}`).trim(),
            }));
          }
          return [];
        };

        const applyPairs = (pairs: any[]) => {
          if (pairs.length > 0) {
            const lefts = pairs.map((p) => ({ id: p.id, text: p.left }));
            const rights = pairs.map((p) => ({ id: p.id, text: p.right }));
            setMatchingLeftItems(lefts);
            setMatchingRightItems(shuffleArray(rights));
          } else {
            setMatchingLeftItems([]);
            setMatchingRightItems([]);
          }
        };

        let resolvedPairs = parsePairs(data.matchingPairs);

        if (resolvedPairs.length === 0 && data.options && data.options.length > 0) {
          resolvedPairs = data.options.map((opt: any, idx: number) => {
            if (opt.left && opt.right) {
              return { id: String(opt.id || idx + 1), left: opt.left, right: opt.right };
            }
            const text = opt.text || '';
            const parts = text.includes('⇄') ? text.split('⇄') : text.split(':');
            return {
              id: String(opt.id || idx + 1),
              left: parts[0]?.trim() || `Item ${idx + 1}`,
              right: parts[1]?.trim() || `Definição ${idx + 1}`,
            };
          });
        }

        if (resolvedPairs.length > 0) {
          applyPairs(resolvedPairs);
        } else if (data.quizId) {
          api
            .get(`/quizzes/${data.quizId}`)
            .then((res) => {
              const qFromApi =
                res.data?.questions?.[data.questionIndex] ||
                res.data?.questions?.find((item: any) => item.id === data.questionId);
              if (qFromApi) {
                const apiPairs = parsePairs(qFromApi.matchingPairs);
                applyPairs(apiPairs);
              }
            })
            .catch(() => {});
        }
      } else {
        setMatchingLeftItems([]);
        setMatchingRightItems([]);
      }
    };

    const handleQuestionEnded = (results: any) => {
      setRoundFinished(true);
      setRoundResult(results);

      if (results.leaderboard && studentUser) {
        const me = results.leaderboard.find(
          (s: any) =>
            s.studentSessionId === studentSessionId || s.userId === String(studentUser.id),
        );
        if (me) {
          setMyRankInfo(me);
          if (me.teamName) {
            const teamData = { id: me.teamId, name: me.teamName, color: me.teamColor };
            setMyTeam(teamData);
            sessionStorage.setItem('@MyClassPluss:sessionTeam', JSON.stringify(teamData));
          }
        }
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('join_error', handleJoinError);
    socket.on('room_status', handleRoomStatus);
    socket.on('formal_exam_launched', handleFormalExamStarted);
    socket.on('question_launched', handleQuestionStarted);
    socket.on('question_started', handleQuestionStarted);
    socket.on('question_ended', handleQuestionEnded);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('join_error', handleJoinError);
      socket.off('room_status', handleRoomStatus);
      socket.off('formal_exam_launched', handleFormalExamStarted);
      socket.off('question_launched', handleQuestionStarted);
      socket.off('question_started', handleQuestionStarted);
      socket.off('question_ended', handleQuestionEnded);
    };
  }, [studentUser, classId, pinCode, classCodeInput, myTeam]);

  useEffect(() => {
    let timer: any;
    if (currentQuestion && !roundFinished && countdown > 0) {
      timer = setInterval(() => setCountdown((prev) => prev - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [currentQuestion, roundFinished, countdown]);

  const handleDocumentChange = (val: string) => {
    if (error) setError('');
    if (docType === 'CPF') {
      setDocument(formatCpfMask(val));
    } else {
      setDocument(val.toUpperCase());
    }
  };

  const handleSwitchDocType = (type: DocumentType) => {
    setDocType(type);
    localStorage.setItem(SAVED_DOC_TYPE_KEY, type);
    setDocument('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setError('');

    const cleanInputCode = classCodeInput.trim().toUpperCase();
    const cleanFullName = formatPersonName(name);
    const cleanNick = formatPersonName(nickname) || cleanFullName.split(' ')[0] || 'Aluno';

    setName(cleanFullName);
    setNickname(cleanNick);

    if (!cleanInputCode) {
      setError('Por favor, informe o PIN da atividade ou o Código da Turma.');
      return;
    }

    if (!cleanFullName || cleanFullName.split(' ').length < 2) {
      setError('Por favor, informe seu Nome Completo (Nome e Sobrenome) para registro oficial.');
      return;
    }

    let canonicalDoc = '';
    if (docType === 'CPF') {
      const cleanCpfDigits = document.replace(/\D/g, '');
      if (!isValidCpf(cleanCpfDigits)) {
        setError('O número de CPF informado é inválido. Digite os 11 dígitos corretamente.');
        return;
      }
      canonicalDoc = cleanCpfDigits;
    } else {
      const cleanRegistration = document.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (!cleanRegistration || cleanRegistration.length < 3) {
        setError('Por favor, informe uma Matrícula Funcional válida (mínimo de 3 caracteres).');
        return;
      }
      canonicalDoc = cleanRegistration;
    }

    setLoading(true);

    try {
      const resolvedClassId = classId;
      let resolvedPin = pinCode;

      if (/^\d{6}$/.test(cleanInputCode)) {
        resolvedPin = cleanInputCode;
        setPinCode(cleanInputCode);
      }

      const emailIdent = `${canonicalDoc.toLowerCase()}@aluno.myclasspluss.com`;

      const res = await api
        .post('/auth/student-join', {
          name: cleanFullName,
          nickname: cleanNick,
          email: emailIdent,
          document: canonicalDoc,
          documentType: docType,
          cpf: docType === 'CPF' ? canonicalDoc : undefined,
          registration: docType === 'REGISTRATION' ? canonicalDoc : undefined,
          password: 'student_access_pwd',
          classId: resolvedClassId || undefined,
          pinCode: resolvedPin || undefined,
          isNewStudent: true,
        })
        .catch((apiErr: any) => {
          // Não mascara erros de validação/conflito (400, 401, 409) vindos do backend
          const status = apiErr?.response?.status;
          if (status && status >= 400 && status < 500) {
            throw apiErr;
          }

          return {
            data: {
              token: 'guest_token_' + Date.now(),
              user: {
                id: canonicalDoc,
                name: cleanFullName,
                nickname: cleanNick,
                document: canonicalDoc,
                documentType: docType,
              },
            },
          };
        });

      if (res.data?.token) {
        localStorage.setItem('@MyClassPluss:token', res.data.token);
      }

      const resolvedName = formatPersonName(res.data?.user?.name) || cleanFullName;
      const resolvedNick =
        formatPersonName(res.data?.user?.nickname) || cleanNick || resolvedName.split(' ')[0];

      const generatedUser = {
        id: String(res.data?.user?.id || canonicalDoc),
        name: resolvedName,
        nickname: resolvedNick,
        document: canonicalDoc,
        documentType: docType,
      };

      localStorage.setItem(SAVED_DOC_KEY, canonicalDoc);
      localStorage.setItem(SAVED_DOC_TYPE_KEY, docType);
      localStorage.setItem('@MyClassPluss:studentDocument', canonicalDoc);
      localStorage.setItem('@MyClassPluss:studentName', resolvedName);
      localStorage.setItem('@MyClassPluss:studentId', generatedUser.id);
      localStorage.setItem('@MyClassPluss:user', JSON.stringify(generatedUser));

      const generatedSessionId = `student_${generatedUser.id}_${Date.now()}`;
      sessionStorage.setItem('@MyClassPluss:studentSessionId', generatedSessionId);
      sessionStorage.setItem('@MyClassPluss:sessionUser', JSON.stringify(generatedUser));

      if (resolvedClassId) {
        sessionStorage.setItem('@MyClassPluss:currentClassId', resolvedClassId);
      }

      const persistentSession = {
        userId: generatedUser.id,
        id: generatedUser.id,
        userName: generatedUser.name,
        name: generatedUser.name,
        nickname: generatedUser.nickname,
        document: generatedUser.document,
        documentType: generatedUser.documentType,
        classId: resolvedClassId,
        pinCode: resolvedPin,
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(persistentSession));

      setStudentUser(generatedUser);

      const activeRoomKey = resolvedPin || resolvedClassId || cleanInputCode;
      const socket = getSocket();
      socket.emit('join_room', {
        roomKey: activeRoomKey,
        pinCode: resolvedPin || undefined,
        classId: resolvedClassId || undefined,
        userId: String(generatedUser.id),
        studentSessionId: generatedSessionId,
        fullName: generatedUser.name,
        userName: generatedUser.name,
        nickname: generatedUser.nickname,
        document: generatedUser.document,
        documentType: generatedUser.documentType,
        role: 'ALUNO',
      });
    } catch (err: any) {
      const rawMsg = err?.response?.data?.message;
      const msg = Array.isArray(rawMsg)
        ? rawMsg.join(' ')
        : rawMsg || err?.message || 'Erro ao conectar à atividade.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSendMultipleChoice = (index: number) => {
    if (hasAnswered || roundFinished || !studentUser || !currentQuestion) return;
    setSelectedOption(index);
    setHasAnswered(true);

    const quizKey = currentQuestion?.quizId || 'current_quiz';
    localStorage.setItem(`@MyClassPluss:answered_${quizKey}_${currentQuestion.questionIndex}`, 'true');

    const socket = getSocket();
    const selectedOpt = currentQuestion.options?.[index];
    const isCorrect = Boolean(selectedOpt?.isCorrect);

    socket.emit('submit_answer', {
      roomKey: pinCode || classId || classCodeInput,
      classId,
      pinCode,
      questionId: currentQuestion.questionId || 'q1',
      questionIndex: currentQuestion.questionIndex || 0,
      userId: String(studentUser.id),
      userName: studentUser.name,
      selectedOptionIndex: index,
      isCorrect,
      timeRemaining: countdown,
      teamId: myTeam?.id || null,
    });
  };

  const handleToggleMultiSelect = (index: number) => {
    if (hasAnswered || roundFinished) return;
    setSelectedMultiOptions((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    );
  };

  const handleSendMultiSelectAnswer = () => {
    if (hasAnswered || roundFinished || !studentUser || !currentQuestion) return;
    if (selectedMultiOptions.length === 0) {
      alert('Selecione pelo menos uma opção antes de enviar.');
      return;
    }

    setHasAnswered(true);
    const quizKey = currentQuestion?.quizId || 'current_quiz';
    localStorage.setItem(`@MyClassPluss:answered_${quizKey}_${currentQuestion.questionIndex}`, 'true');

    const correctIndexes = (currentQuestion.options || [])
      .map((opt, idx) => (opt.isCorrect ? idx : -1))
      .filter((idx) => idx !== -1);

    const isFullyCorrect =
      correctIndexes.length === selectedMultiOptions.length &&
      correctIndexes.every((idx) => selectedMultiOptions.includes(idx));

    const socket = getSocket();
    socket.emit('submit_answer', {
      roomKey: pinCode || classId || classCodeInput,
      classId,
      pinCode,
      questionId: currentQuestion.questionId || 'q1',
      questionIndex: currentQuestion.questionIndex || 0,
      userId: String(studentUser.id),
      userName: studentUser.name,
      selectedOptionsIndexes: selectedMultiOptions,
      isCorrect: isFullyCorrect,
      timeRemaining: countdown,
      teamId: myTeam?.id || null,
    });
  };

  const handleSelectMatchingLeft = (id: string) => {
    if (hasAnswered || roundFinished) return;
    setSelectedLeftId((prev) => (prev === id ? null : id));
  };

  const handleSelectMatchingRight = (rightId: string) => {
    if (hasAnswered || roundFinished || !selectedLeftId) return;

    setPairedMatches((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (next[k] === rightId) delete next[k];
      });
      next[selectedLeftId] = rightId;
      return next;
    });

    setSelectedLeftId(null);
  };

  const handleRemoveMatchingPair = (leftId: string) => {
    if (hasAnswered || roundFinished) return;
    setPairedMatches((prev) => {
      const next = { ...prev };
      delete next[leftId];
      return next;
    });
  };

  const handleSendMatchingAnswer = () => {
    if (hasAnswered || roundFinished || !studentUser || !currentQuestion) return;

    const totalExpected = matchingLeftItems.length;
    const pairedCount = Object.keys(pairedMatches).length;

    if (pairedCount < totalExpected) {
      if (
        !window.confirm(
          `Você conectou ${pairedCount} de ${totalExpected} pares. Deseja enviar assim mesmo?`,
        )
      ) {
        return;
      }
    }

    setHasAnswered(true);
    const quizKey = currentQuestion?.quizId || 'current_quiz';
    localStorage.setItem(`@MyClassPluss:answered_${quizKey}_${currentQuestion.questionIndex}`, 'true');

    const correctPairs = Object.entries(pairedMatches).filter(
      ([leftId, rightId]) => leftId === rightId,
    ).length;
    const isFullyCorrect = correctPairs === totalExpected;

    const socket = getSocket();
    socket.emit('submit_answer', {
      roomKey: pinCode || classId || classCodeInput,
      classId,
      pinCode,
      questionId: currentQuestion.questionId || 'q1',
      questionIndex: currentQuestion.questionIndex || 0,
      userId: String(studentUser.id),
      userName: studentUser.name,
      matchingPairsAnswer: pairedMatches,
      correctPairsCount: correctPairs,
      totalPairsCount: totalExpected,
      isCorrect: isFullyCorrect,
      timeRemaining: countdown,
      teamId: myTeam?.id || null,
    });
  };

  const handleSendTextAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasAnswered || roundFinished || !studentUser || !currentQuestion || !textAnswer.trim())
      return;
    setHasAnswered(true);

    const quizKey = currentQuestion?.quizId || 'current_quiz';
    localStorage.setItem(`@MyClassPluss:answered_${quizKey}_${currentQuestion.questionIndex}`, 'true');

    const cleanInput = textAnswer.trim().toLowerCase();
    const validTerms = currentQuestion.options?.map((o) => o.text?.toLowerCase().trim()) || [];
    const isCorrect = validTerms.some((term) => term && cleanInput === term);

    const socket = getSocket();
    socket.emit('submit_answer', {
      roomKey: pinCode || classId || classCodeInput,
      classId,
      pinCode,
      questionId: currentQuestion.questionId || 'q1',
      questionIndex: currentQuestion.questionIndex || 0,
      userId: String(studentUser.id),
      userName: studentUser.name,
      textAnswer: textAnswer.trim(),
      isCorrect,
      timeRemaining: countdown,
      teamId: myTeam?.id || null,
    });
  };

  const handleSendSliderAnswer = () => {
    if (hasAnswered || roundFinished || !studentUser || !currentQuestion) return;
    setHasAnswered(true);

    const quizKey = currentQuestion?.quizId || 'current_quiz';
    localStorage.setItem(`@MyClassPluss:answered_${quizKey}_${currentQuestion.questionIndex}`, 'true');

    const conf = parseSliderConfig(currentQuestion.sliderConfig);
    const isCorrect = Math.abs(sliderVal - conf.target) <= conf.tolerance;

    const socket = getSocket();
    socket.emit('submit_answer', {
      roomKey: pinCode || classId || classCodeInput,
      classId,
      pinCode,
      questionId: currentQuestion.questionId || 'q1',
      questionIndex: currentQuestion.questionIndex || 0,
      userId: String(studentUser.id),
      userName: studentUser.name,
      sliderValue: Number(sliderVal),
      isCorrect,
      timeRemaining: countdown,
      teamId: myTeam?.id || null,
    });
  };

  const movePuzzleItem = (index: number, direction: 'up' | 'down') => {
    if (hasAnswered || roundFinished) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= puzzleItems.length) return;

    const updated = [...puzzleItems];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    setPuzzleItems(updated);
  };

  const handleSendPuzzleAnswer = () => {
    if (hasAnswered || roundFinished || !studentUser || !currentQuestion) return;
    setHasAnswered(true);

    const quizKey = currentQuestion?.quizId || 'current_quiz';
    localStorage.setItem(`@MyClassPluss:answered_${quizKey}_${currentQuestion.questionIndex}`, 'true');

    const studentOrderedTexts = puzzleItems.map((item) => item.text.trim().toLowerCase());

    const socket = getSocket();
    socket.emit('submit_answer', {
      roomKey: pinCode || classId || classCodeInput,
      classId,
      pinCode,
      questionId: currentQuestion.questionId || 'q1',
      questionIndex: currentQuestion.questionIndex || 0,
      userId: String(studentUser.id),
      userName: studentUser.name,
      puzzleOrder: studentOrderedTexts,
      timeRemaining: countdown,
      teamId: myTeam?.id || null,
    });
  };

  // 1. Formulário de Entrada do Aluno com Trava Canônica
  if (!studentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4 bg-slate-950 font-sans">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-3xl shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-3 mb-5">
            <img
              src="/logo.png"
              alt="MyClassPluss"
              className="w-12 h-12 object-contain rounded-xl bg-slate-950 p-1 border border-slate-800"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
            <div>
              <h1 className="text-xl font-black text-white">Entrar na Atividade</h1>
              <p className="text-xs text-slate-400">Identificação institucional única do aluno</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3.5 bg-red-950/60 border border-red-700/80 rounded-2xl text-red-200 text-xs flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* PIN OU TURMA */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                  <span>PIN da Atividade ou Turma</span>
                </label>
                {isLockedByQr && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      ✓ QR Code Ativo
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsLockedByQr(false)}
                      className="text-[10px] text-slate-400 hover:text-white underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" /> Alterar
                    </button>
                  </div>
                )}
              </div>

              <input
                type="text"
                required
                readOnly={isLockedByQr}
                value={classCodeInput}
                onChange={(e) => {
                  setClassCodeInput(e.target.value.toUpperCase());
                  if (classId) setClassId('');
                  if (pinCode) setPinCode('');
                  if (error) setError('');
                }}
                placeholder="Ex: 849201 ou ELE-2026"
                className={`w-full rounded-xl px-4 py-3 text-sm font-mono font-black uppercase transition-all shadow-inner tracking-wider ${
                  isLockedByQr
                    ? 'bg-slate-950/80 text-emerald-400 border border-emerald-500/40 cursor-default select-none'
                    : 'bg-slate-950 text-white border border-blue-500/50 focus:border-blue-400 focus:outline-none'
                }`}
              />
            </div>

            {/* NOME COMPLETO */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Nome Completo (Conforme Lista de Presença) *
              </label>
              <input
                type="text"
                required
                autoFocus={isLockedByQr}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                onBlur={() => setName((prev) => formatPersonName(prev))}
                placeholder="Ex: Carlos Eduardo de Oliveira"
                className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none transition-colors"
              />
            </div>

            {/* APELIDO / TELÃO */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1.5">
                <Smile className="w-3.5 h-3.5 text-amber-400" />
                <span>Apelido no Telão (Gamificação) *</span>
              </label>
              <input
                type="text"
                required
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  if (error) setError('');
                }}
                onBlur={() => setNickname((prev) => formatPersonName(prev))}
                placeholder="Ex: Cadu, Edu, Relâmpago"
                className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none transition-colors font-bold"
              />
            </div>

            {/* SELETOR CANÔNICO: CPF vs MATRÍCULA FUNCIONAL */}
            <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <IdCard className="w-4 h-4 text-emerald-400" />
                  <span>Documento Institucional Único *</span>
                </span>

                {/* TOGGLE/RADIO DE DOCUMENTO */}
                <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleSwitchDocType('CPF')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer uppercase ${
                      docType === 'CPF'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    CPF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchDocType('REGISTRATION')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer uppercase ${
                      docType === 'REGISTRATION'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Matrícula
                  </button>
                </div>
              </div>

              <input
                type="text"
                required
                value={document}
                onChange={(e) => handleDocumentChange(e.target.value)}
                maxLength={docType === 'CPF' ? 14 : 20}
                placeholder={docType === 'CPF' ? '000.000.000-00' : 'Ex: MAT-84920 ou 049219'}
                className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none transition-colors font-mono font-bold tracking-wider"
              />

              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                <FileBadge className="w-3 h-3 text-slate-500 shrink-0" />
                <span>
                  {docType === 'CPF'
                    ? 'Obrigatório 11 dígitos válidos para unificar seu histórico escolar.'
                    : 'Código funcional da empresa fornecido no crachá ou ordem de treinamento.'}
                </span>
              </span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 hover:bg-blue-500 transition-all py-3.5 rounded-xl font-black text-white shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 mt-4 disabled:opacity-50 cursor-pointer text-sm active:scale-95 uppercase tracking-wider"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Entrar na Sala</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('/student/portal')}
              className="w-full mt-2 py-2.5 bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 text-blue-400" />
              <span>Consultar Meu Histórico Escolar & Boletim</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 2. Avaliação Formal Contínua
  const isFormalEvaluation = Boolean(
    currentQuestion &&
      (currentQuestion.quizType === 'AVALIACAO' || currentQuestion.quizType === 'AVALIAÇAO') &&
      currentQuestion.questions &&
      currentQuestion.questions.length > 0,
  );

  if (isFormalEvaluation && currentQuestion) {
    const examPayload = {
      id: currentQuestion.quizId || 'exam-1',
      title: currentQuestion.quizTitle || currentQuestion.title || 'Avaliação Oficial',
      durationMinutes: currentQuestion.durationMinutes || 45,
      questions: currentQuestion.questions,
    };

    return (
      <div className="relative min-h-screen bg-slate-950">
        {isReconnecting && (
          <div className="fixed top-0 left-0 right-0 z-50 bg-amber-500/90 text-slate-950 py-1.5 px-4 text-center text-xs font-black flex items-center justify-center gap-2 shadow-md">
            <WifiOff className="w-3.5 h-3.5 animate-pulse" />
            <span>Sinal oscilando. Restabelecendo conexão com a sala...</span>
          </div>
        )}

        <FormalExamView
          quizData={examPayload}
          studentUser={studentUser}
          classId={classId}
          durationMinutes={examPayload.durationMinutes}
          onFinishExam={(result) => setRoundResult(result)}
          onReturnToLobby={handleReturnToLobby}
        />
      </div>
    );
  }

  // 3. Resultado da Rodada Gamificada
  if (roundFinished && roundResult) {
    const isApproved = Boolean(myRankInfo ? myRankInfo.totalGrade >= 7.0 : false);
    const isCorrect = Boolean(myRankInfo ? myRankInfo.isCorrect : false);

    const correctOptionObj = currentQuestion?.options?.find((o) => o.isCorrect);
    const correctTextAnswer =
      currentQuestion?.type === 'TRUE_FALSE'
        ? currentQuestion.options?.find((o) => o.isCorrect)?.text || 'Verdadeiro'
        : currentQuestion?.type === 'FAST_ANSWER'
        ? currentQuestion.options?.map((o) => o.text).join(' ou ')
        : currentQuestion?.type === 'PUZZLE'
        ? [...(currentQuestion.options || [])]
            .sort((a, b) => (a.originalIndex ?? 0) - (b.originalIndex ?? 0))
            .map((o, i) => `${i + 1}º: ${o.text}`)
            .join(' → ')
        : currentQuestion?.type === 'MULTI_SELECT'
        ? (currentQuestion.options || [])
            .filter((o) => o.isCorrect)
            .map((o) => o.text)
            .join(' • ')
        : currentQuestion?.type === 'MATCHING'
        ? (currentQuestion.matchingPairs || [])
            .map((p: any) => `${p.left} ⇄ ${p.right}`)
            .join(' | ')
        : correctOptionObj?.text;

    return (
      <div className="flex flex-col min-h-screen bg-slate-950 p-6 items-center justify-center text-center select-none space-y-6 animate-fade-in relative font-sans">
        {isReconnecting && (
          <div className="fixed top-0 left-0 right-0 z-50 bg-amber-500/90 text-slate-950 py-1.5 px-4 text-center text-xs font-black flex items-center justify-center gap-2 shadow-md">
            <WifiOff className="w-3.5 h-3.5 animate-pulse" />
            <span>Sinal oscilando. Restabelecendo conexão com a sala...</span>
          </div>
        )}

        <div
          className={
            'p-6 sm:p-8 rounded-3xl border w-full max-w-sm shadow-2xl space-y-4 ' +
            (isCorrect
              ? 'bg-emerald-950/40 border-emerald-500/60 shadow-emerald-900/30'
              : 'bg-red-950/40 border-red-500/60 shadow-red-900/30')
          }
        >
          {isCorrect ? (
            <>
              <CheckCircle2 className="w-16 h-16 text-emerald-400 mx-auto animate-bounce" />
              <h2 className="text-3xl font-black text-emerald-200">Mandou Bem!</h2>
              <div className="p-3 bg-emerald-500/20 border border-emerald-500/30 rounded-2xl">
                <span className="text-xs font-bold text-emerald-300 uppercase block">
                  Pontos na Rodada
                </span>
                <span className="text-2xl font-black text-white">
                  +{Number(myRankInfo?.roundScore ?? 0)} pts
                </span>
              </div>
            </>
          ) : (
            <>
              <XCircle className="w-16 h-16 text-red-400 mx-auto" />
              <h2 className="text-2xl sm:text-3xl font-black text-red-200">Você Errou!</h2>

              <div className="p-3 bg-slate-900/90 border border-slate-800 rounded-2xl text-left space-y-1">
                <span className="text-[10px] font-bold text-amber-400 uppercase flex items-center gap-1">
                  <HelpCircle className="w-3.5 h-3.5" /> Gabarito / Resposta Correta:
                </span>
                <p className="text-xs font-bold text-white break-words">
                  {currentQuestion?.type === 'SLIDER'
                    ? `O valor alvo era ${parseSliderConfig(currentQuestion.sliderConfig).target} ${parseSliderConfig(currentQuestion.sliderConfig).unit}`
                    : correctTextAnswer || 'Consulte o telão para ver a explicação.'}
                </p>
              </div>
            </>
          )}

          {myRankInfo && (
            <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-2xl space-y-3 text-left">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-400" />
                  <span className="text-xs font-bold text-slate-300">
                    {myRankInfo.rank}º Lugar na Turma
                  </span>
                </div>
                <span
                  className={
                    'text-xs font-black px-2.5 py-0.5 rounded-full border ' +
                    (isApproved
                      ? 'text-emerald-300 bg-emerald-500/20 border-emerald-500/40'
                      : 'text-amber-300 bg-amber-500/20 border-amber-500/40')
                  }
                >
                  {isApproved ? 'Aprovado' : 'Abaixo de 7,0'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-800">
                <span className="text-xs text-slate-400 font-medium">Nota Acadêmica:</span>
                <span className="text-xl font-black text-white">
                  {Number(myRankInfo.totalGrade ?? 0).toFixed(1)} / 10,0
                </span>
              </div>
            </div>
          )}
        </div>

        {(() => {
          const isLastQuestion = Boolean(
            currentQuestion &&
              currentQuestion.questionIndex + 1 >= (currentQuestion.totalQuestions || 1),
          );

          if (isLastQuestion) {
            return (
              <div className="w-full max-w-sm space-y-3 bg-slate-900/90 border border-slate-800 p-4 rounded-3xl shadow-xl animate-fade-in">
                <div className="text-center pb-1">
                  <span className="text-[10px] font-black uppercase text-amber-400 tracking-wider flex items-center justify-center gap-1">
                    <Trophy className="w-3.5 h-3.5" /> Atividade Concluída!
                  </span>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Sua pontuação final e nota oficial foram computadas.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleReturnToLobby}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3.5 rounded-2xl text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-600/30 cursor-pointer active:scale-95 uppercase tracking-wider"
                >
                  <Radio className="w-4 h-4" />
                  <span>Retornar ao Lobby da Sala</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/student/portal', { replace: true })}
                  className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-3 rounded-2xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer border border-slate-700 uppercase tracking-wider"
                >
                  <GraduationCap className="w-4 h-4 text-blue-400" />
                  <span>Ver Meu Boletim & Frequência</span>
                </button>
              </div>
            );
          }

          return (
            <div className="w-full max-w-sm bg-slate-900/80 border border-slate-800/90 p-4 rounded-3xl shadow-lg flex items-center justify-center gap-2.5 animate-pulse">
              <Sparkles className="w-4 h-4 text-amber-400 animate-spin" />
              <div className="text-left">
                <span className="text-xs font-bold text-white block">Olhe para o telão!</span>
                <span className="text-[11px] text-slate-400 block">
                  Aguarde o instrutor avançar para a próxima pergunta...
                </span>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  // 4. Gameplay Ativo de Quiz (1 Questão por vez)
  if (currentQuestion && !roundFinished) {
    return (
      <div className="flex flex-col min-h-screen bg-slate-950 p-4 select-none justify-between animate-fade-in relative">
        {isReconnecting && (
          <div className="fixed top-0 left-0 right-0 z-50 bg-amber-500/90 text-slate-950 py-1.5 px-4 text-center text-xs font-black flex items-center justify-center gap-2 shadow-md">
            <WifiOff className="w-3.5 h-3.5 animate-pulse" />
            <span>Sinal oscilando. Restabelecendo conexão com a sala...</span>
          </div>
        )}

        <div className="flex items-center justify-between bg-slate-900/90 border border-slate-800 p-3.5 rounded-2xl shadow-lg">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <div className="flex flex-col">
              <span className="text-xs font-bold text-white truncate max-w-[130px]">
                {studentUser.nickname || studentUser.name}
              </span>
              {myTeam && (
                <span
                  className="text-[9px] font-black uppercase text-white px-1.5 py-0.2 rounded mt-0.5 inline-block"
                  style={{ backgroundColor: myTeam.color }}
                >
                  {myTeam.name}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-xl">
            <Clock className="w-4 h-4 text-amber-400" />
            <span className="text-base font-black text-amber-300">{countdown}s</span>
          </div>
        </div>

        {hasAnswered ? (
          <div className="my-auto text-center space-y-3 p-6 bg-slate-900/80 border border-slate-800 rounded-3xl animate-fade-in shadow-2xl">
            <CheckCircle2 className="w-16 h-16 text-emerald-400 mx-auto animate-bounce" />
            <h3 className="text-2xl font-black text-white">Resposta Enviada!</h3>
            <p className="text-xs text-slate-400">
              {myTeam
                ? `Pontuando para você e para a ${myTeam.name}...`
                : 'Olhe para o telão e aguarde a apuração da rodada...'}
            </p>
          </div>
        ) : (
          <div className="my-auto">
            {/* 🧩 PUZZLE / ORDENAÇÃO */}
            {currentQuestion.type === 'PUZZLE' && (
              <div className="space-y-4">
                <div className="text-center">
                  <span className="text-xs font-bold uppercase text-purple-400 tracking-wider flex items-center justify-center gap-1.5">
                    <Layers className="w-4 h-4" />
                    <span>Ordene a sequência correta (1º ao 4º)</span>
                  </span>
                </div>
                <div className="space-y-2.5">
                  {puzzleItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 bg-slate-900 border border-slate-800 rounded-2xl flex items-center justify-between shadow-md"
                    >
                      <div className="flex items-center gap-3 pr-2">
                        <span className="w-7 h-7 rounded-xl bg-purple-600/30 text-purple-300 border border-purple-500/40 flex items-center justify-center font-black text-xs shrink-0">
                          {idx + 1}º
                        </span>
                        <span className="text-xs font-bold text-white line-clamp-2">
                          {item.text}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePuzzleItem(idx, 'up')}
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 rounded-lg text-slate-200 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === puzzleItems.length - 1}
                          onClick={() => movePuzzleItem(idx, 'down')}
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 rounded-lg text-slate-200 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleSendPuzzleAnswer}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 font-black py-4 rounded-2xl text-white shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform mt-4"
                >
                  <Check className="w-5 h-5" />
                  <span>Confirmar Sequência</span>
                </button>
              </div>
            )}

            {/* ☑ MULTI_SELECT (MÚLTIPLA SELEÇÃO DE OPÇÕES) */}
            {currentQuestion.type === 'MULTI_SELECT' && (
              <div className="space-y-4">
                <div className="text-center">
                  <span className="text-xs font-black uppercase text-indigo-400 tracking-wider flex items-center justify-center gap-1.5">
                    <CheckSquare className="w-4 h-4" />
                    <span>Marque todas as opções corretas e confirme</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  {(currentQuestion.options || []).map((opt, idx) => {
                    const isSelected = selectedMultiOptions.includes(idx);
                    const btnColors = [
                      isSelected
                        ? 'bg-red-600 ring-4 ring-red-400/60'
                        : 'bg-red-950/60 border border-red-800/80 text-red-200',
                      isSelected
                        ? 'bg-blue-600 ring-4 ring-blue-400/60'
                        : 'bg-blue-950/60 border border-blue-800/80 text-blue-200',
                      isSelected
                        ? 'bg-amber-500 ring-4 ring-amber-400/60 text-slate-950'
                        : 'bg-amber-950/60 border border-amber-800/80 text-amber-200',
                      isSelected
                        ? 'bg-emerald-600 ring-4 ring-emerald-400/60'
                        : 'bg-emerald-950/60 border border-emerald-800/80 text-emerald-200',
                    ];
                    const symbols = ['▲', '◆', '●', '■'];

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleToggleMultiSelect(idx)}
                        className={`p-4 rounded-3xl flex flex-col items-center justify-center cursor-pointer transition-all active:scale-95 relative min-h-[140px] shadow-lg ${btnColors[idx % 4]}`}
                      >
                        <div className="absolute top-2.5 right-2.5">
                          <div
                            className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                              isSelected
                                ? 'bg-white text-slate-950 border-white'
                                : 'border-slate-500'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        </div>
                        <span className="text-3xl font-black mb-1">{symbols[idx % 4]}</span>
                        <span className="text-xs sm:text-sm font-bold text-center line-clamp-2 px-1">
                          {opt.text || `Opção ${idx + 1}`}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleSendMultiSelectAnswer}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 font-black py-4 rounded-2xl text-white shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform mt-2"
                >
                  <Check className="w-5 h-5" />
                  <span>Confirmar Seleção ({selectedMultiOptions.length} marcadas)</span>
                </button>
              </div>
            )}

            {/* ⇄ MATCHING (ASSOCIAÇÃO DE COLUNAS/PARES — TEXTO COMPLETO) */}
            {currentQuestion.type === 'MATCHING' && (() => {
              const pairBadgeColors = [
                'bg-teal-400 text-slate-950',
                'bg-sky-400 text-slate-950',
                'bg-amber-400 text-slate-950',
                'bg-fuchsia-400 text-slate-950',
                'bg-lime-400 text-slate-950',
                'bg-rose-400 text-slate-950',
              ];

              return (
                <div className="space-y-3">
                  <div className="text-center">
                    <span className="text-xs font-black uppercase text-teal-400 tracking-wider flex items-center justify-center gap-1.5">
                      <ArrowRightLeft className="w-4 h-4 shrink-0" />
                      <span>Toque na Coluna A e depois na Coluna B para associar</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-0.5">
                    <div className="space-y-2">
                      <span className="text-[10px] font-black uppercase text-slate-400 block text-center">
                        Coluna A
                      </span>
                      {matchingLeftItems.map((item, idx) => {
                        const isPaired = Boolean(pairedMatches[item.id]);
                        const isSelected = selectedLeftId === item.id;
                        const badgeColor = pairBadgeColors[idx % pairBadgeColors.length];

                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              if (isPaired) {
                                handleRemoveMatchingPair(item.id);
                              } else {
                                handleSelectMatchingLeft(item.id);
                              }
                            }}
                            className={`p-3 rounded-2xl border text-xs font-bold transition-all cursor-pointer flex items-start justify-between gap-2 ${
                              isSelected
                                ? 'bg-teal-500/30 border-teal-400 ring-2 ring-teal-400/50 text-white'
                                : isPaired
                                ? 'bg-teal-950/50 border-teal-600 text-teal-100'
                                : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-700'
                            }`}
                          >
                            <span className="whitespace-normal break-words leading-snug text-left flex-1">
                              {item.text}
                            </span>
                            {isPaired ? (
                              <span
                                className={`px-2 py-0.5 rounded-full font-black text-[10px] shrink-0 ${badgeColor}`}
                              >
                                #{idx + 1}
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500 font-mono shrink-0 pt-0.5">
                                #{idx + 1}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-2">
                      <span className="text-[10px] font-black uppercase text-slate-400 block text-center">
                        Coluna B
                      </span>
                      {matchingRightItems.map((item) => {
                        const pairedLeftKey = Object.keys(pairedMatches).find(
                          (k) => pairedMatches[k] === item.id,
                        );
                        const pairedLeftIdx = pairedLeftKey
                          ? matchingLeftItems.findIndex((l) => l.id === pairedLeftKey)
                          : -1;
                        const isPaired = pairedLeftIdx !== -1;
                        const badgeColor = isPaired
                          ? pairBadgeColors[pairedLeftIdx % pairBadgeColors.length]
                          : '';

                        return (
                          <div
                            key={item.id}
                            onClick={() => handleSelectMatchingRight(item.id)}
                            className={`p-3 rounded-2xl border text-xs font-medium transition-all cursor-pointer flex items-start justify-between gap-2 ${
                              isPaired
                                ? 'bg-teal-950/40 border-teal-600 text-teal-100 ring-1 ring-teal-500/30'
                                : selectedLeftId
                                ? 'bg-slate-900/90 border-teal-500/40 hover:bg-teal-950/30 text-white animate-pulse'
                                : 'bg-slate-900 border-slate-800 text-slate-300'
                            }`}
                          >
                            <span className="whitespace-normal break-words leading-snug text-left flex-1">
                              {item.text}
                            </span>
                            {isPaired && (
                              <span
                                className={`px-2 py-0.5 rounded-full font-black text-[10px] shrink-0 ${badgeColor}`}
                              >
                                #{pairedLeftIdx + 1}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSendMatchingAnswer}
                    className="w-full bg-teal-600 hover:bg-teal-500 font-black py-4 rounded-2xl text-white shadow-lg shadow-teal-600/30 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform mt-2"
                  >
                    <Check className="w-5 h-5" />
                    <span>
                      Confirmar Associações ({Object.keys(pairedMatches).length}/
                      {matchingLeftItems.length})
                    </span>
                  </button>
                </div>
              );
            })()}

            {/* VERDADEIRO OU FALSO */}
            {currentQuestion.type === 'TRUE_FALSE' &&
              (() => {
                const tfOptions = currentQuestion.options || [];
                const trueIdx = tfOptions.findIndex((o) => o.text?.toLowerCase() === 'verdadeiro');
                const falseIdx = tfOptions.findIndex((o) => o.text?.toLowerCase() === 'falso');

                const actualTrueIdx = trueIdx !== -1 ? trueIdx : 0;
                const actualFalseIdx = falseIdx !== -1 ? falseIdx : 1;

                return (
                  <div className="grid grid-cols-1 gap-4 h-[65vh]">
                    <button
                      type="button"
                      onClick={() => handleSendMultipleChoice(actualTrueIdx)}
                      className="bg-blue-600 hover:bg-blue-500 active:scale-95 transition-transform rounded-3xl flex flex-col items-center justify-center text-white shadow-xl shadow-blue-600/30 cursor-pointer p-6"
                    >
                      <Check className="w-16 h-16 mb-2" />
                      <span className="text-2xl font-black uppercase tracking-wider">
                        VERDADEIRO
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSendMultipleChoice(actualFalseIdx)}
                      className="bg-red-600 hover:bg-red-500 active:scale-95 transition-transform rounded-3xl flex flex-col items-center justify-center text-white shadow-xl shadow-red-600/30 cursor-pointer p-6"
                    >
                      <XIcon className="w-16 h-16 mb-2" />
                      <span className="text-2xl font-black uppercase tracking-wider">FALSO</span>
                    </button>
                  </div>
                );
              })()}

            {/* RESPOSTA CURTA */}
            {currentQuestion.type === 'FAST_ANSWER' && (
              <form
                onSubmit={handleSendTextAnswer}
                className="space-y-4 bg-slate-900/90 border border-slate-800 p-6 rounded-3xl shadow-2xl"
              >
                <span className="text-xs font-bold text-blue-400 uppercase tracking-wider block text-center">
                  Digite o termo ou código correto
                </span>
                <input
                  type="text"
                  autoFocus
                  required
                  placeholder="Sua resposta aqui..."
                  value={textAnswer}
                  onChange={(e) => setTextAnswer(e.target.value)}
                  className="w-full text-center text-xl font-bold bg-slate-950 border border-slate-700 focus:border-blue-500 p-4 rounded-2xl text-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full bg-emerald-600 hover:bg-emerald-500 font-black py-4 rounded-2xl text-white shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
                >
                  <Send className="w-5 h-5" />
                  <span>Enviar Resposta</span>
                </button>
              </form>
            )}

            {/* SLIDER NUMÉRICO */}
            {currentQuestion.type === 'SLIDER' &&
            (() => {
              const conf = parseSliderConfig(currentQuestion.sliderConfig);
              return (
                <div className="space-y-4">
                  <PrecisionSlider
                    min={conf.min}
                    max={conf.max}
                    step={conf.step || 1}
                    unit={conf.unit}
                    value={sliderVal}
                    onChange={setSliderVal}
                    disabled={hasAnswered || roundFinished}
                  />
                  <button
                    type="button"
                    onClick={handleSendSliderAnswer}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 font-black py-4 rounded-2xl text-white shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
                  >
                    <Check className="w-5 h-5" />
                    <span>Confirmar Valor</span>
                  </button>
                </div>
              );
            })()}

            {/* MÚLTIPLA ESCOLHA TRADICIONAL (1 OPÇÃO) */}
            {currentQuestion.type === 'MULTIPLE_CHOICE' && (
              <div className="grid grid-cols-2 gap-3.5 h-[68vh]">
                <button
                  type="button"
                  onClick={() => handleSendMultipleChoice(0)}
                  className="bg-red-600 hover:bg-red-500 active:scale-95 transition-transform rounded-3xl flex flex-col items-center justify-center text-white shadow-xl shadow-red-600/30 cursor-pointer p-4 select-none"
                >
                  <span className="text-4xl sm:text-5xl font-black mb-2">▲</span>
                  <span className="text-xs sm:text-sm font-black text-center line-clamp-2 px-1">
                    {currentQuestion.options?.[0]?.text || 'Opção 1'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendMultipleChoice(1)}
                  className="bg-blue-600 hover:bg-blue-500 active:scale-95 transition-transform rounded-3xl flex flex-col items-center justify-center text-white shadow-xl shadow-blue-600/30 cursor-pointer p-4 select-none"
                >
                  <span className="text-4xl sm:text-5xl font-black mb-2">◆</span>
                  <span className="text-xs sm:text-sm font-black text-center line-clamp-2 px-1">
                    {currentQuestion.options?.[1]?.text || 'Opção 2'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendMultipleChoice(2)}
                  className="bg-amber-500 hover:bg-amber-400 active:scale-95 transition-transform rounded-3xl flex flex-col items-center justify-center text-slate-950 shadow-xl shadow-amber-500/30 cursor-pointer p-4 select-none"
                >
                  <span className="text-4xl sm:text-5xl font-black mb-2">●</span>
                  <span className="text-xs sm:text-sm font-black text-center line-clamp-2 px-1 text-slate-950">
                    {currentQuestion.options?.[2]?.text || 'Opção 3'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendMultipleChoice(3)}
                  className="bg-emerald-600 hover:bg-emerald-500 active:scale-95 transition-transform rounded-3xl flex flex-col items-center justify-center text-white shadow-xl shadow-emerald-600/30 cursor-pointer p-4 select-none"
                >
                  <span className="text-4xl sm:text-5xl font-black mb-2">■</span>
                  <span className="text-xs sm:text-sm font-black text-center line-clamp-2 px-1">
                    {currentQuestion.options?.[3]?.text || 'Opção 4'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        <div className="text-center text-[11px] text-slate-500 pb-1">
          MyClassPluss • Escala 0 a 10 • Média: 7,0
        </div>
      </div>
    );
  }

  // 5. Lobby de Espera
  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-slate-950 animate-fade-in font-sans relative">
      {isReconnecting && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-amber-500/90 text-slate-950 py-1.5 px-4 text-center text-xs font-black flex items-center justify-center gap-2 shadow-md">
          <WifiOff className="w-3.5 h-3.5 animate-pulse" />
          <span>Sinal oscilando. Restabelecendo conexão com a sala...</span>
        </div>
      )}

      <div className="w-full max-w-sm bg-slate-900 border border-slate-800 p-8 rounded-3xl text-center space-y-5 shadow-2xl">
        <div className="inline-flex p-4 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-2xl animate-pulse">
          <Radio className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-black text-white">Você está no Lobby!</h2>
        <p className="text-sm text-slate-400">
          Olá <strong className="text-white">{studentUser.nickname || studentUser.name}</strong>, sua
          presença foi confirmada.
        </p>

        {myTeam && (
          <div
            className="p-3 rounded-2xl border flex items-center justify-center gap-2"
            style={{ backgroundColor: myTeam.color + '15', borderColor: myTeam.color + '40' }}
          >
            <Shield className="w-4 h-4" style={{ color: myTeam.color }} />
            <span className="text-xs font-black text-white">Você joga na {myTeam.name}</span>
          </div>
        )}

        <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 text-xs text-blue-400 flex items-center justify-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-400 animate-spin" />
          <span>Aguardando o instrutor lançar a atividade...</span>
        </div>

        <div className="space-y-2.5 pt-2">
          <button
            type="button"
            onClick={() => setShowLibraryModal(true)}
            className="w-full bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 text-xs font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <BookOpen className="w-4 h-4 text-purple-400" />
            <span>Consultar Apostila & Slides da Disciplina</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/student/portal', { replace: true })}
            className="w-full bg-slate-800 hover:bg-slate-700 text-xs font-bold py-3 rounded-xl text-slate-200 border border-slate-700 transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <GraduationCap className="w-4 h-4 text-blue-400" />
            <span>Acessar Meu Boletim & Histórico</span>
          </button>
        </div>
      </div>

      {showLibraryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-purple-400" />
                <span>Biblioteca de Estudos da Turma</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowLibraryModal(false)}
                className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-800 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto flex-1 pr-1">
              {classId ? (
                <StudentLibrary studentClassId={classId} />
              ) : (
                <p className="text-xs text-slate-400 text-center py-8">
                  Atividade executada em modo avulso (sem turma vinculada).
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentJoin;