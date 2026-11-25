import React, { useState, useEffect, useMemo, useRef } from 'react';
import { api } from '../../services/api';
import { AiImportModal } from './AiImportModal';
import { ExamPrintModal } from './ExamPrintModal';
import { PersonalQuestionBankModal } from './PersonalQuestionBankModal';
import { ActivitySavedModal } from '../../components/modals/ActivitySavedModal';
import {
  BookmarkCheck,
  BookmarkPlus,
  FileCheck2,
  PlusCircle,
  Trash2,
  Sparkles,
  Layers,
  AlertCircle,
  Image as ImageIcon,
  X,
  Plus,
  Check,
  X as XIcon,
  Sliders,
  FileText,
  Edit3,
  RotateCcw,
  Award,
  HelpCircle,
  Clock,
  Globe,
  Tag,
  Printer,
  Filter,
  BookOpen,
  CheckSquare,
  ArrowRightLeft,
  Wand2,
  Loader2,
  RefreshCw,
} from 'lucide-react';

type QuestionType =
  | 'MULTIPLE_CHOICE'
  | 'TRUE_FALSE'
  | 'FAST_ANSWER'
  | 'SLIDER'
  | 'PUZZLE'
  | 'MULTI_SELECT'
  | 'MATCHING';

interface MatchingPairItem {
  id: string;
  left: string;
  right: string;
}

interface QuestionDraft {
  id: string;
  title: string;
  imageUrl?: string;
  needsImage?: boolean;
  imagePrompt?: string;
  type: QuestionType;
  weight: number;
  justification: string;
  options: { text: string; color: string; isCorrect: boolean; correctOrder?: number }[];
  tfCorrectIndex: number;
  shortAnswerKeywords: string[];
  sliderConfig: {
    min: number;
    max: number;
    target: number;
    tolerance: number;
    unit: string;
  };
  matchingPairs: MatchingPairItem[];
}

const DRAFT_KEY = '@MyClassPluss:draft_eval';
const EDITING_ID_KEY = '@MyClassPluss:editing_eval_id';

const createInitialQuestion = (id: string): QuestionDraft => ({
  id,
  title: '',
  imageUrl: '',
  needsImage: false,
  imagePrompt: '',
  type: 'MULTIPLE_CHOICE',
  weight: 2.5,
  justification: '',
  options: [
    { text: '', color: 'red', isCorrect: true, correctOrder: 0 },
    { text: '', color: 'blue', isCorrect: false, correctOrder: 1 },
    { text: '', color: 'yellow', isCorrect: false, correctOrder: 2 },
    { text: '', color: 'green', isCorrect: false, correctOrder: 3 },
  ],
  tfCorrectIndex: 1,
  shortAnswerKeywords: ['', '', ''],
  sliderConfig: { min: 0, max: 100, target: 50, tolerance: 0, unit: 'bar' },
  matchingPairs: [
    { id: '1', left: '', right: '' },
    { id: '2', left: '', right: '' },
    { id: '3', left: '', right: '' },
    { id: '4', left: '', right: '' },
  ],
});

export const AvalManager: React.FC = () => {
  const savedDraft = React.useMemo(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }, []);

  const [subjects, setSubjects] = useState<any[]>([]);
  const [evaluations, setEvaluations] = useState<any[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(() => {
    return savedDraft?.selectedSubjectId || '';
  });

  const [filterSubjectId, setFilterSubjectId] = useState<string>('ALL');
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [editingEvalId, setEditingEvalId] = useState<string | null>(() => {
    return localStorage.getItem(EDITING_ID_KEY) || null;
  });

  const [isQuestionBankOpen, setIsQuestionBankOpen] = useState(false);
  const [printExamData, setPrintExamData] = useState<any | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [quizToPublish, setQuizToPublish] = useState<any>(null);
  const [knowledgeArea, setKnowledgeArea] = useState('Segurança do Trabalho');
  const [tagsInput, setTagsInput] = useState('');
  const [publishing, setPublishing] = useState(false);

  const [title, setTitle] = useState<string>(() => savedDraft?.title || '');
  const [description, setDescription] = useState<string>(() => savedDraft?.description || '');
  const [durationMinutes, setDurationMinutes] = useState<number>(() => {
    return Number(savedDraft?.durationMinutes) || 45;
  });

  const [questions, setQuestions] = useState<QuestionDraft[]>(() => {
    if (savedDraft?.questions && Array.isArray(savedDraft.questions) && savedDraft.questions.length > 0) {
      return savedDraft.questions.map((q: any) => ({
        ...q,
        needsImage: q.needsImage !== undefined ? Boolean(q.needsImage) : Boolean(q.imageUrl || q.imagePrompt),
        imagePrompt: q.imagePrompt || '',
        matchingPairs: q.matchingPairs || [
          { id: '1', left: '', right: '' },
          { id: '2', left: '', right: '' },
          { id: '3', left: '', right: '' },
          { id: '4', left: '', right: '' },
        ],
      }));
    }
    return [createInitialQuestion('1')];
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // ⚡ Estados para geração automatizada de imagens com IA
  const [generatingMap, setGeneratingMap] = useState<Record<string, boolean>>({});
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const cancelBatchRef = useRef(false);

  const [savedModalData, setSavedModalData] = useState<{
    isOpen: boolean;
    title: string;
    type: string;
    questionsCount: number;
    durationMinutes: number;
    quizId?: string;
  }>({
    isOpen: false,
    title: '',
    type: 'AVALIACAO',
    questionsCount: 0,
    durationMinutes: 45,
  });

  const saveStateToStorage = () => {
    try {
      const payload = {
        title,
        description,
        selectedSubjectId,
        durationMinutes,
        questions,
      };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
      if (editingEvalId) {
        localStorage.setItem(EDITING_ID_KEY, editingEvalId);
      } else {
        localStorage.removeItem(EDITING_ID_KEY);
      }
    } catch (e) {}
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      saveStateToStorage();
    }, 400);
    return () => clearTimeout(timer);
  }, [title, description, selectedSubjectId, durationMinutes, questions, editingEvalId]);

  const clearFormDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
      localStorage.removeItem(EDITING_ID_KEY);
    } catch (e) {}
  };

  const formatImageUrl = (url?: string | null): string => {
    if (!url) return '';
    let target = url.trim();

    if (target.startsWith('http://') || target.startsWith('https://')) {
      try {
        const parsed = new URL(target);
        return encodeURI(`${window.location.protocol}//${window.location.hostname}:3000${parsed.pathname}${parsed.search}`);
      } catch (e) {
        return encodeURI(target);
      }
    }

    const slash = target.startsWith('/') ? '' : '/';
    return encodeURI(`${window.location.protocol}//${window.location.hostname}:3000${slash}${target}`);
  };

  const fetchData = async () => {
    try {
      const [subRes, quizRes] = await Promise.all([
        api.get('/academic/subjects'),
        api.get('/quizzes'),
      ]);
      setSubjects(subRes.data || []);
      const allQuizzes = quizRes.data || [];

      setEvaluations(
        allQuizzes.filter(
          (q: any) =>
            q.type === 'AVALIAÇAO' ||
            q.type === 'AVALIACAO' ||
            String(q.type)
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '') === 'AVALIACAO'
        )
      );

      if (subRes.data?.length > 0 && !selectedSubjectId) {
        setSelectedSubjectId(subRes.data[0].id);
      }
    } catch (e) {
      console.error('Erro ao buscar disciplinas/avaliações:', e);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filteredEvaluations = useMemo(() => {
    if (filterSubjectId === 'ALL') {
      return evaluations;
    }
    return evaluations.filter(
      (ev) => ev.subjectId === filterSubjectId || ev.subject?.id === filterSubjectId
    );
  }, [evaluations, filterSubjectId]);

  const selectedFilterSubjectName = useMemo(() => {
    if (filterSubjectId === 'ALL') return 'Todas as Disciplinas';
    const found = subjects.find((s) => s.id === filterSubjectId);
    return found?.name || 'Disciplina Selecionada';
  }, [subjects, filterSubjectId]);

  // Quantidade de questões marcadas com needsImage = true que ainda não possuem imagem
  const pendingAiImagesCount = useMemo(
    () => questions.filter((q) => q.needsImage && !q.imageUrl).length,
    [questions]
  );

  const handleAddQuestion = () => {
    setQuestions([...questions, createInitialQuestion(Date.now().toString())]);
  };

  const handleRemoveQuestion = (index: number) => {
    if (questions.length === 1) {
      alert('A avaliação precisa ter pelo menos 1 questão cadastrada.');
      return;
    }
    setQuestions(questions.filter((_, idx) => idx !== index));
  };

  const handleUpdateQuestion = (index: number, field: keyof QuestionDraft, value: any) => {
    const updated = [...questions];
    (updated[index] as any)[field] = value;
    setQuestions(updated);
  };

  const handleUpdateOptionText = (qIndex: number, optIndex: number, text: string) => {
    const updated = [...questions];
    updated[qIndex].options[optIndex].text = text;
    setQuestions(updated);
  };

  const handleSetCorrectOption = (qIndex: number, optIndex: number) => {
    const updated = [...questions];
    updated[qIndex].options.forEach((opt, idx) => {
      opt.isCorrect = idx === optIndex;
    });
    setQuestions(updated);
  };

  const handleToggleMultiSelectOption = (qIndex: number, optIndex: number) => {
    const updated = [...questions];
    updated[qIndex].options[optIndex].isCorrect = !updated[qIndex].options[optIndex].isCorrect;
    setQuestions(updated);
  };

  const handleUpdateMatchingPair = (
    qIndex: number,
    pairIndex: number,
    side: 'left' | 'right',
    value: string
  ) => {
    const updated = [...questions];
    if (!updated[qIndex].matchingPairs) {
      updated[qIndex].matchingPairs = [];
    }
    updated[qIndex].matchingPairs[pairIndex][side] = value;
    setQuestions(updated);
  };

  const handleAddMatchingPair = (qIndex: number) => {
    const updated = [...questions];
    if (!updated[qIndex].matchingPairs) {
      updated[qIndex].matchingPairs = [];
    }
    if (updated[qIndex].matchingPairs.length >= 6) {
      alert('Máximo de 6 pares por questão de associação.');
      return;
    }
    updated[qIndex].matchingPairs.push({
      id: Date.now().toString(),
      left: '',
      right: '',
    });
    setQuestions(updated);
  };

  const handleRemoveMatchingPair = (qIndex: number, pairIndex: number) => {
    const updated = [...questions];
    if (updated[qIndex].matchingPairs.length <= 2) {
      alert('Uma questão de associação deve ter no mínimo 2 pares.');
      return;
    }
    updated[qIndex].matchingPairs = updated[qIndex].matchingPairs.filter((_, idx) => idx !== pairIndex);
    setQuestions(updated);
  };

  const handleUpdateShortKeyword = (qIndex: number, keywordIndex: number, value: string) => {
    const updated = [...questions];
    updated[qIndex].shortAnswerKeywords[keywordIndex] = value;
    setQuestions(updated);
  };

  const handleUpdateSliderConfig = (qIndex: number, field: string, value: any) => {
    const updated = [...questions];
    (updated[qIndex].sliderConfig as any)[field] = value;
    setQuestions(updated);
  };

  const handleImageUpload = async (qIndex: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await api.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data) {
        const savedUrl = res.data.url || res.data.fileUrl || `/uploads/${res.data.filename}`;
        handleUpdateQuestion(qIndex, 'imageUrl', savedUrl);
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao realizar upload da imagem.');
    }
  };

  // ⚡ Geração individual de imagem por IA para uma questão da avaliação
  const handleGenerateSingleAiImage = async (questionId: string) => {
    const targetQ = questions.find((q) => q.id === questionId);
    if (!targetQ) return;

    if (!targetQ.imagePrompt?.trim() && !targetQ.title?.trim()) {
      alert('Preencha o enunciado ou o prompt visual da questão antes de gerar a imagem.');
      return;
    }

    setGeneratingMap((prev) => ({ ...prev, [questionId]: true }));
    setError('');

    try {
      const res = await api.post('/upload/generate-ai', {
        prompt: targetQ.imagePrompt?.trim() || undefined,
        questionTitle: targetQ.title?.trim() || undefined,
      });

      const savedUrl =
        res.data?.url ||
        res.data?.fileUrl ||
        (res.data?.filename ? `/uploads/${res.data.filename}` : '');

      if (savedUrl) {
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === questionId ? { ...q, imageUrl: savedUrl, needsImage: true } : q
          )
        );
      }
    } catch (err: any) {
      console.error('Erro ao gerar imagem por IA:', err);
      alert(
        err.response?.data?.message ||
          'Erro ao gerar imagem com IA. Verifique a conexão e a chave configurada no backend.'
      );
    } finally {
      setGeneratingMap((prev) => ({ ...prev, [questionId]: false }));
    }
  };

  // ⚡ Geração em lote controlada (fila sequencial) para questões marcadas com needsImage === true
  const handleGenerateBatchAiImages = async () => {
    const targets = questions.filter((q) => q.needsImage && !q.imageUrl);
    if (targets.length === 0) return;

    cancelBatchRef.current = false;
    setIsBatchGenerating(true);
    setBatchProgress({ current: 0, total: targets.length });
    setError('');

    let failures = 0;

    for (let i = 0; i < targets.length; i++) {
      if (cancelBatchRef.current) break;

      const item = targets[i];
      setBatchProgress({ current: i + 1, total: targets.length });
      setGeneratingMap((prev) => ({ ...prev, [item.id]: true }));

      try {
        const res = await api.post('/upload/generate-ai', {
          prompt: item.imagePrompt?.trim() || undefined,
          questionTitle: item.title?.trim() || undefined,
        });

        const savedUrl =
          res.data?.url ||
          res.data?.fileUrl ||
          (res.data?.filename ? `/uploads/${res.data.filename}` : '');

        if (savedUrl) {
          setQuestions((prev) =>
            prev.map((q) =>
              q.id === item.id ? { ...q, imageUrl: savedUrl, needsImage: true } : q
            )
          );
        }
      } catch (err) {
        failures++;
        console.error(`Falha ao gerar imagem IA da questão ${item.id}:`, err);
      } finally {
        setGeneratingMap((prev) => ({ ...prev, [item.id]: false }));
      }
    }

    setIsBatchGenerating(false);
    setBatchProgress(null);

    if (failures > 0 && !cancelBatchRef.current) {
      setError(
        `${failures} imagem(ns) não puderam ser geradas no lote. Você pode clicar em "Gerar com IA" individualmente nos itens pendentes.`
      );
    }
  };

  const handleImportFromPersonalBank = (savedQ: any) => {
    const newQuestion: QuestionDraft = {
      id: Date.now().toString(),
      title: savedQ.title,
      imageUrl: savedQ.imageUrl || '',
      needsImage: Boolean(savedQ.needsImage || savedQ.imageUrl),
      imagePrompt: savedQ.imagePrompt || '',
      type: savedQ.type || 'MULTIPLE_CHOICE',
      weight: Number(savedQ.weight) || 2.5,
      justification: savedQ.justification || '',
      options: savedQ.options && savedQ.options.length > 0 ? savedQ.options : [
        { text: '', color: 'red', isCorrect: true, correctOrder: 0 },
        { text: '', color: 'blue', isCorrect: false, correctOrder: 1 },
        { text: '', color: 'yellow', isCorrect: false, correctOrder: 2 },
        { text: '', color: 'green', isCorrect: false, correctOrder: 3 },
      ],
      tfCorrectIndex: savedQ.tfCorrectIndex ?? 1,
      shortAnswerKeywords: savedQ.shortAnswerKeywords || ['', '', ''],
      sliderConfig: savedQ.sliderConfig || { min: 0, max: 100, target: 50, tolerance: 0, unit: 'bar' },
      matchingPairs: savedQ.matchingPairs || [
        { id: '1', left: '', right: '' },
        { id: '2', left: '', right: '' },
        { id: '3', left: '', right: '' },
        { id: '4', left: '', right: '' },
      ],
    };
    setQuestions((prev) => [...prev, newQuestion]);
  };

  const handleSaveToPersonalBank = async (q: QuestionDraft) => {
    const tagInput = window.prompt(
      'Digite tags para catalogar esta questão no seu acervo (separadas por vírgula):',
      'Segurança, NR-12'
    );
    if (tagInput === null) return;

    try {
      const tags = tagInput.split(',').map((t) => t.trim().toLowerCase());
      await api.post('/academic/personal-questions', {
        title: q.title,
        type: q.type,
        weight: q.weight,
        justification: q.justification,
        imageUrl: q.imageUrl,
        options: q.options,
        sliderConfig: q.sliderConfig,
        matchingPairs: q.matchingPairs,
        tags,
        isFavorite: true,
      });
      alert('Questão adicionada ao seu Banco Pessoal com sucesso!');
    } catch (err) {
      alert('Erro ao salvar no banco pessoal.');
    }
  };

  const handleOpenPrintPreview = async (ev: any) => {
    try {
      const res = await api.get(`/quizzes/${ev.id}`);
      const fullExam = res.data || ev;
      if (!fullExam.subjectName && fullExam.subject?.name) {
        fullExam.subjectName = fullExam.subject.name;
      }
      setPrintExamData(fullExam);
      setIsPrintModalOpen(true);
    } catch (err) {
      setPrintExamData(ev);
      setIsPrintModalOpen(true);
    }
  };

  const handleOpenPublishModal = (ev: any) => {
    setQuizToPublish(ev);
    setKnowledgeArea(ev.knowledgeArea || 'Segurança do Trabalho');
    setTagsInput(ev.tags ? ev.tags.join(', ') : '');
    setIsPublishModalOpen(true);
  };

  const handleConfirmPublish = async () => {
    if (!quizToPublish) return;
    setPublishing(true);

    try {
      const tagsArray = tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0);

      const newPublicState = !quizToPublish.isPublic;

      await api.put(`/quizzes/${quizToPublish.id}/publish`, {
        isPublic: newPublicState,
        knowledgeArea,
        tags: tagsArray,
      });

      alert(newPublicState ? 'Avaliação publicada com sucesso!' : 'Avaliação retirada do Repositório Global.');
      setIsPublishModalOpen(false);
      fetchData();
    } catch (err) {
      alert('Erro ao atualizar status de publicação.');
    } finally {
      setPublishing(false);
    }
  };

  // ⚡ IMPORTAÇÃO RESILIENTE DA IA PARA AS 7 MODALIDADES + METADADOS VISUAIS
  const handleImportFromAi = (data: any) => {
    if (data.title) setTitle(data.title);
    if (data.description) setDescription(data.description);
    if (data.durationMinutes) setDurationMinutes(Number(data.durationMinutes));

    if (data.questions && data.questions.length > 0) {
      const mapped: QuestionDraft[] = data.questions.map((q: any, qIdx: number) => {
        const qType: QuestionType = q.type || 'MULTIPLE_CHOICE';

        let sliderParsed = { min: 0, max: 100, target: 50, tolerance: 0, unit: 'bar' };
        if (q.sliderConfig) {
          sliderParsed = {
            min: Number(q.sliderConfig.min || 0),
            max: Number(q.sliderConfig.max || 100),
            target: Number(q.sliderConfig.target || 50),
            tolerance: Number(q.sliderConfig.tolerance || 0),
            unit: q.sliderConfig.unit || '',
          };
        }

        const keywords = ['', '', ''];
        if (qType === 'FAST_ANSWER' && q.options) {
          q.options.forEach((opt: any, idx: number) => {
            if (idx < 3) keywords[idx] = opt.text || '';
          });
        }

        let tfIdx = 1;
        if (qType === 'TRUE_FALSE' && q.options) {
          const correctOpt = q.options.find((opt: any) => opt.isCorrect);
          tfIdx = correctOpt?.text?.toLowerCase() === 'falso' ? 0 : 1;
        }

        const defaultOpts = [
          { text: '', color: 'red', isCorrect: true, correctOrder: 0 },
          { text: '', color: 'blue', isCorrect: false, correctOrder: 1 },
          { text: '', color: 'yellow', isCorrect: false, correctOrder: 2 },
          { text: '', color: 'green', isCorrect: false, correctOrder: 3 },
        ];

        if (q.options && q.options.length > 0) {
          q.options.forEach((opt: any, idx: number) => {
            if (idx < 4) {
              defaultOpts[idx] = {
                text: opt.text || '',
                color: opt.color || defaultOpts[idx].color,
                isCorrect: Boolean(opt.isCorrect),
                correctOrder: opt.correctOrder ?? idx,
              };
            }
          });
        }

        let parsedMatching: MatchingPairItem[] = [
          { id: '1', left: '', right: '' },
          { id: '2', left: '', right: '' },
          { id: '3', left: '', right: '' },
          { id: '4', left: '', right: '' },
        ];

        if (q.matchingPairs && Array.isArray(q.matchingPairs)) {
          parsedMatching = q.matchingPairs.map((p: any, pIdx: number) => ({
            id: String(p.id || pIdx + 1),
            left: String(p.left || p.termo || '').trim(),
            right: String(p.right || p.definicao || '').trim(),
          }));
        } else if (q.matchingPairs && typeof q.matchingPairs === 'string') {
          try {
            const parsed = JSON.parse(q.matchingPairs);
            if (Array.isArray(parsed)) {
              parsedMatching = parsed.map((p: any, pIdx: number) => ({
                id: String(p.id || pIdx + 1),
                left: String(p.left || p.termo || '').trim(),
                right: String(p.right || p.definicao || '').trim(),
              }));
            }
          } catch (e) {}
        }

        const parsedImagePrompt = typeof q.imagePrompt === 'string' ? q.imagePrompt.trim() : '';
        const parsedNeedsImage =
          q.needsImage !== undefined ? Boolean(q.needsImage) : Boolean(parsedImagePrompt);

        return {
          id: (Date.now() + qIdx).toString(),
          title: q.title || '',
          imageUrl: q.imageUrl || '',
          needsImage: parsedNeedsImage,
          imagePrompt: parsedImagePrompt,
          type: qType,
          weight: q.weight !== undefined ? Number(q.weight) : 2.5,
          justification: q.justification || '',
          options: defaultOpts,
          tfCorrectIndex: tfIdx,
          shortAnswerKeywords: keywords,
          sliderConfig: sliderParsed,
          matchingPairs: parsedMatching,
        };
      });

      setQuestions(mapped);
    }
  };

  const handleEditEval = (ev: any) => {
    setEditingEvalId(ev.id);
    localStorage.setItem(EDITING_ID_KEY, ev.id);

    setTitle(ev.title);
    setDescription(ev.description || '');
    setDurationMinutes(Number(ev.durationMinutes) || 45);
    setSelectedSubjectId(ev.subjectId || '');

    if (ev.questions && ev.questions.length > 0) {
      const loaded: QuestionDraft[] = ev.questions.map((q: any) => {
        let sliderParsed = { min: 0, max: 100, target: 50, tolerance: 0, unit: 'bar' };
        if (q.sliderConfig) {
          try {
            sliderParsed =
              typeof q.sliderConfig === 'string'
                ? JSON.parse(q.sliderConfig)
                : q.sliderConfig;
          } catch (e) {}
        }

        const keywords = ['', '', ''];
        if (q.type === 'FAST_ANSWER' && q.options) {
          q.options.forEach((opt: any, idx: number) => {
            if (idx < 3) keywords[idx] = opt.text;
          });
        }

        let tfIdx = 1;
        if (q.type === 'TRUE_FALSE' && q.options) {
          const correctOpt = q.options.find((opt: any) => opt.isCorrect);
          tfIdx = correctOpt?.text === 'Verdadeiro' ? 1 : 0;
        }

        const defaultOpts = [
          { text: '', color: 'red', isCorrect: true, correctOrder: 0 },
          { text: '', color: 'blue', isCorrect: false, correctOrder: 1 },
          { text: '', color: 'yellow', isCorrect: false, correctOrder: 2 },
          { text: '', color: 'green', isCorrect: false, correctOrder: 3 },
        ];

        if (q.options && q.options.length > 0) {
          const sortedOptions = [...q.options].sort(
            (a: any, b: any) => (a.correctOrder ?? 0) - (b.correctOrder ?? 0)
          );
          sortedOptions.forEach((opt: any, idx: number) => {
            if (idx < 4) {
              defaultOpts[idx] = {
                text: opt.text,
                color: opt.color || defaultOpts[idx].color,
                isCorrect: Boolean(opt.isCorrect),
                correctOrder: opt.correctOrder ?? idx,
              };
            }
          });
        }

        let parsedMatching: MatchingPairItem[] = [
          { id: '1', left: '', right: '' },
          { id: '2', left: '', right: '' },
          { id: '3', left: '', right: '' },
          { id: '4', left: '', right: '' },
        ];

        if (q.matchingPairs) {
          try {
            const rawM = typeof q.matchingPairs === 'string' ? JSON.parse(q.matchingPairs) : q.matchingPairs;
            if (Array.isArray(rawM) && rawM.length > 0) {
              parsedMatching = rawM.map((p: any, idx: number) => ({
                id: String(p.id || idx + 1),
                left: String(p.left || p.termo || '').trim(),
                right: String(p.right || p.definicao || '').trim(),
              }));
            }
          } catch (e) {}
        }

        return {
          id: q.id || Date.now().toString(),
          title: q.title,
          imageUrl: q.imageUrl || '',
          needsImage: Boolean(q.imageUrl),
          imagePrompt: '',
          type: (q.type as QuestionType) || 'MULTIPLE_CHOICE',
          weight: q.weight !== undefined ? Number(q.weight) : 2.5,
          justification: q.justification || '',
          options: defaultOpts,
          tfCorrectIndex: tfIdx,
          shortAnswerKeywords: keywords,
          sliderConfig: sliderParsed,
          matchingPairs: parsedMatching,
        };
      });

      setQuestions(loaded);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    clearFormDraft();
    setEditingEvalId(null);
    setTitle('');
    setDescription('');
    setDurationMinutes(45);
    setQuestions([createInitialQuestion('1')]);
    setError('');
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!selectedSubjectId) {
      setError('Selecione uma disciplina vinculada antes de salvar.');
      return;
    }

    if (!title.trim()) {
      setError('Informe o título da avaliação formal.');
      return;
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.title.trim()) {
        setError(`Preencha o enunciado da Questão ${i + 1}.`);
        return;
      }

      if (q.type === 'MULTI_SELECT') {
        const correctCount = q.options.filter((o) => o.isCorrect).length;
        if (correctCount === 0) {
          setError(`Na Questão ${i + 1} (Múltipla Seleção), marque pelo menos 1 alternativa correta.`);
          return;
        }
      }

      if (q.type === 'MATCHING') {
        const hasEmpty = q.matchingPairs.some((p) => !p.left.trim() || !p.right.trim());
        if (hasEmpty) {
          setError(`Na Questão ${i + 1} (Associação de Pares), preencha ambos os lados de todas as colunas.`);
          return;
        }
      }
    }

    setLoading(true);

    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        type: 'AVALIACAO',
        durationMinutes: Number(durationMinutes) || 45,
        subjectId: selectedSubjectId,
        questions: questions.map((q, idx) => {
          let formattedOptions: any[] = [];

          if (q.type === 'MULTIPLE_CHOICE' || q.type === 'MULTI_SELECT') {
            formattedOptions = q.options.map((opt, oIdx) => ({
              text: opt.text || `Opção ${oIdx + 1}`,
              color: opt.color || (['red', 'blue', 'yellow', 'green'][oIdx] as string),
              isCorrect: Boolean(opt.isCorrect),
              correctOrder: oIdx,
            }));
          } else if (q.type === 'TRUE_FALSE') {
            formattedOptions = [
              { text: 'Verdadeiro', color: 'blue', isCorrect: q.tfCorrectIndex === 1, correctOrder: 0 },
              { text: 'Falso', color: 'red', isCorrect: q.tfCorrectIndex === 0, correctOrder: 1 },
            ];
          } else if (q.type === 'FAST_ANSWER') {
            formattedOptions = q.shortAnswerKeywords
              .filter((k) => k && k.trim().length > 0)
              .map((keyword, kIdx) => ({
                text: keyword.trim(),
                color: 'emerald',
                isCorrect: true,
                correctOrder: kIdx,
              }));
          } else if (q.type === 'PUZZLE') {
            formattedOptions = q.options.map((opt, oIdx) => ({
              text: opt.text || `Etapa ${oIdx + 1}`,
              color: 'purple',
              isCorrect: true,
              correctOrder: oIdx,
            }));
          }

          return {
            title: q.title.trim(),
            imageUrl: q.imageUrl || undefined,
            type: q.type,
            timeLimitSeconds: (Number(durationMinutes) || 45) * 60,
            weight: Number(q.weight) || 1.0,
            justification: q.justification?.trim() || undefined,
            points: 1000,
            order: idx + 1,
            sliderConfig:
              q.type === 'SLIDER' && q.sliderConfig
                ? {
                    min: Number(q.sliderConfig.min || 0),
                    max: Number(q.sliderConfig.max || 100),
                    target: Number(q.sliderConfig.target || 50),
                    tolerance: Number(q.sliderConfig.tolerance || 0),
                    unit: q.sliderConfig.unit || '',
                    step: 1,
                  }
                : undefined,
            matchingPairs:
              q.type === 'MATCHING'
                ? q.matchingPairs.map((p, pIdx) => ({
                    id: p.id || String(pIdx + 1),
                    left: p.left.trim(),
                    right: p.right.trim(),
                  }))
                : undefined,
            options: formattedOptions,
          };
        }),
      };

      let savedId = editingEvalId;

      if (editingEvalId) {
        await api.put(`/quizzes/${editingEvalId}`, payload);
      } else {
        const res = await api.post('/quizzes', payload);
        savedId = res.data?.id;
      }

      setSavedModalData({
        isOpen: true,
        title: title.trim(),
        type: 'AVALIACAO',
        questionsCount: questions.length,
        durationMinutes: Number(durationMinutes) || 45,
        quizId: savedId || undefined,
      });

      clearFormDraft();
      handleCancelEdit();
      await fetchData();
    } catch (err: any) {
      console.error('Erro ao salvar avaliação:', err);
      const serverMsg = err.response?.data?.message || 'Erro de comunicação ao salvar a avaliação.';
      setError(serverMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteEval = async (id: string) => {
    if (!confirm('Deseja realmente excluir esta avaliação formal?')) return;
    try {
      await api.delete('/quizzes/' + id);
      fetchData();
    } catch (e) {
      alert('Erro ao excluir avaliação.');
    }
  };

  const totalWeight = questions.reduce((acc, q) => acc + (Number(q.weight) || 0), 0);

  return (
    <div className="space-y-8 font-sans">
      <div className="bg-slate-900/60 border border-slate-800/90 p-6 md:p-8 rounded-3xl shadow-xl backdrop-blur-md space-y-6">
        {/* CABEÇALHO */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <div
              className={
                'p-3 rounded-2xl ' +
                (editingEvalId
                  ? 'bg-amber-600/20 text-amber-400'
                  : 'bg-emerald-600/20 text-emerald-400')
              }
            >
              {editingEvalId ? <Edit3 className="w-6 h-6"/> : <FileCheck2 className="w-6 h-6"/>}
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">
                {editingEvalId ? 'Editando Avaliação Formal' : 'Gestor de Avaliações Formais'}
              </h2>
              <p className="text-xs text-slate-400">
                Provas individuais com tempo global em minutos, pesos ponderados (soma 10,0) e justificativas.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsQuestionBankOpen(true)}
              className="bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <BookmarkCheck className="w-4 h-4 text-amber-400"/>
              <span>Meu Banco de Questões</span>
            </button>
            <button
              type="button"
              onClick={() => setIsAiModalOpen(true)}
              className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition-transform active:scale-95 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-300 animate-spin"/>
              <span>Gerar Prova com IA</span>
            </button>

            {editingEvalId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5"/>
                <span>Cancelar</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-950/50 border border-red-800 rounded-xl text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0"/>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSaveEvaluation} className="space-y-6">
          {/* DADOS GERAIS DA PROVA */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-bold text-slate-400">Título da Prova</label>
              <input
                required
                placeholder="Ex: Avaliação Oficial de Noções de Mineração"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full mt-1 bg-slate-950 border border-slate-800 focus:border-emerald-500 p-2.5 rounded-xl text-white text-sm font-semibold focus:outline-none uppercase"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-400">Disciplina Vinculada</label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full mt-1 bg-slate-950 border border-slate-800 focus:border-emerald-500 p-2.5 rounded-xl text-white text-sm focus:outline-none font-medium"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-emerald-400"/>
                <span>Duração Total da Prova (Minutos)</span>
              </label>
              <input
                type="number"
                required
                min={5}
                max={240}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full mt-1 bg-slate-950 border border-slate-800 focus:border-emerald-500 p-2.5 rounded-xl text-white text-sm font-mono font-bold focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="text-xs font-bold text-slate-400">Instruções aos Alunos</label>
              <textarea
                rows={2}
                placeholder="Orientações, critérios de aprovação (média mínima 7,0), etc..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full mt-1 bg-slate-950 border border-slate-800 focus:border-emerald-500 p-2.5 rounded-xl text-white text-xs focus:outline-none"
              />
            </div>
          </div>

          {/* PAINEL DE DISTRIBUIÇÃO DE PESOS */}
          <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Award className="w-6 h-6 text-emerald-400 shrink-0"/>
              <div>
                <span className="text-xs font-black text-white block uppercase tracking-wider">Distribuição de Pesos das Questões</span>
                <span className="text-[11px] text-slate-400">
                  Defina o peso de cada questão para balancear o exame em 10,0 pontos.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-slate-950 px-4 py-2 rounded-xl border border-slate-800">
              <span className="text-xs text-slate-400 font-bold">Total Acumulado:</span>
              <span
                className={`text-base font-black ${
                  totalWeight === 10 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {totalWeight.toFixed(1)} / 10,0 pts
              </span>
            </div>
          </div>

          {/* ⚡ BARRA DE GERAÇÃO DE IMAGENS EM LOTE POR IA */}
          {(pendingAiImagesCount > 0 || isBatchGenerating) && (
            <div className="p-4 bg-gradient-to-r from-emerald-950/70 via-teal-950/50 to-slate-950 border border-emerald-500/40 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/20 text-emerald-300 rounded-xl border border-emerald-500/30 shrink-0">
                  {isBatchGenerating ? (
                    <Loader2 className="w-5 h-5 animate-spin text-amber-300"/>
                  ) : (
                    <Wand2 className="w-5 h-5 text-amber-300"/>
                  )}
                </div>
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-white">
                    {isBatchGenerating && batchProgress
                      ? `Gerando imagem ${batchProgress.current} de ${batchProgress.total} com IA...`
                      : `${pendingAiImagesCount} questão(ões) marcada(s) para ilustração por IA`}
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    As ilustrações são geradas sem texto interno e salvas localmente no servidor para uso em sala.
                  </p>
                </div>
              </div>

              {isBatchGenerating ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelBatchRef.current = true;
                  }}
                  className="bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/40 text-xs font-bold px-4 py-2 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  Cancelar Lote
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleGenerateBatchAiImages}
                  className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-md shadow-emerald-600/30 transition-all active:scale-95 cursor-pointer shrink-0"
                >
                  <Wand2 className="w-4 h-4 text-amber-300"/>
                  <span>Gerar Imagens com IA ({pendingAiImagesCount} pendentes)</span>
                </button>
              )}
            </div>
          )}

          {/* LISTA DE QUESTÕES */}
          <div className="space-y-6 pt-2">
            {questions.map((q, qIdx) => {
              const isGeneratingThis = Boolean(generatingMap[q.id]);

              return (
                <div
                  key={q.id}
                  className="p-5 bg-slate-950/80 border border-slate-800 rounded-3xl space-y-4 shadow-lg hover:border-slate-700 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-800/80 pb-3 gap-3">
                    <span className="text-xs font-black uppercase text-emerald-400 tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-400"/>
                      <span>Questão {qIdx + 1} de {questions.length}</span>
                    </span>

                    <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <label className="text-xs font-bold text-slate-400">Tipo:</label>
                        <select
                          value={q.type}
                          onChange={(e) =>
                            handleUpdateQuestion(qIdx, 'type', e.target.value as QuestionType)
                          }
                          className="bg-slate-900 border border-emerald-500/40 text-emerald-300 text-xs px-2.5 py-1.5 rounded-xl font-bold focus:outline-none cursor-pointer"
                        >
                          <option value="MULTIPLE_CHOICE">▲ Múltipla Escolha (1 Correta)</option>
                          <option value="MULTI_SELECT">☑ Múltipla Escolha (Várias Corretas)</option>
                          <option value="MATCHING">⇄ Associação de Colunas / Pares</option>
                          <option value="TRUE_FALSE">✓/✗ Verdadeiro ou Falso</option>
                          <option value="FAST_ANSWER">✎ Resposta Curta</option>
                          <option value="SLIDER">⎚ Slider Numérico</option>
                          <option value="PUZZLE">🧩 Puzzle / Ordenação</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-xl">
                        <span className="text-[10px] text-slate-400 font-bold">Peso:</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="10"
                          value={q.weight}
                          onChange={(e) =>
                            handleUpdateQuestion(qIdx, 'weight', Number(e.target.value))
                          }
                          className="w-12 bg-transparent text-emerald-400 font-black text-xs focus:outline-none"
                        />
                        <span className="text-[10px] text-slate-400">pts</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSaveToPersonalBank(q)}
                        className="text-slate-500 hover:text-amber-400 p-1.5 rounded-lg transition-colors cursor-pointer"
                        title="Salvar no Banco Pessoal"
                      >
                        <BookmarkPlus className="w-4 h-4"/>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(qIdx)}
                        className="text-slate-500 hover:text-red-400 p-1.5 rounded-lg transition-colors cursor-pointer"
                        title="Remover questão"
                      >
                        <Trash2 className="w-4 h-4"/>
                      </button>
                    </div>
                  </div>

                  <input
                    required
                    placeholder={`Enunciado da Questão ${qIdx + 1}...`}
                    value={q.title}
                    onChange={(e) => handleUpdateQuestion(qIdx, 'title', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500 p-3 rounded-xl text-white text-sm font-black focus:outline-none uppercase tracking-wide"
                  />

                  {/* IMAGEM COM PREVIEW, UPLOAD MANUAL E GERAÇÃO POR IA */}
                  <div className="p-3 bg-slate-900/60 border border-slate-800 border-dashed rounded-2xl space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex items-center gap-2">
                          <ImageIcon className="w-4 h-4 text-emerald-400"/>
                          <span className="text-xs text-slate-300 font-medium">
                            Foto / Esquema ilustrativo (opcional)
                          </span>
                        </div>

                        <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(q.needsImage)}
                            onChange={(e) => handleUpdateQuestion(qIdx, 'needsImage', e.target.checked)}
                            className="w-3.5 h-3.5 accent-emerald-500 cursor-pointer"
                          />
                          <span>Ilustrar com IA</span>
                        </label>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap justify-end">
                        {q.imageUrl ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isGeneratingThis || isBatchGenerating}
                              onClick={() => handleGenerateSingleAiImage(q.id)}
                              className="bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                              title="Gerar uma nova variação desta imagem com IA"
                            >
                              {isGeneratingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin"/>
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5"/>
                              )}
                              <span>{isGeneratingThis ? 'Gerando...' : 'Regenerar IA'}</span>
                            </button>

                            <div className="relative">
                              <img
                                src={formatImageUrl(q.imageUrl)}
                                alt="Preview da Questão"
                                onError={(e) => {
                                  (e.target as HTMLImageElement).style.display = 'none';
                                }}
                                className="h-14 w-24 object-contain rounded-lg border border-slate-700 bg-slate-950 p-1"
                              />
                              <button
                                type="button"
                                onClick={() => handleUpdateQuestion(qIdx, 'imageUrl', '')}
                                className="absolute -top-1.5 -right-1.5 bg-red-600 text-white p-0.5 rounded-full cursor-pointer hover:bg-red-500 shadow-md"
                                title="Remover imagem"
                              >
                                <X className="w-3 h-3"/>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isGeneratingThis || isBatchGenerating}
                              onClick={() => handleGenerateSingleAiImage(q.id)}
                              className="bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border border-emerald-500/40 text-[11px] font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                              title="Gerar imagem didática automaticamente com IA (sem texto interno)"
                            >
                              {isGeneratingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300"/>
                              ) : (
                                <Wand2 className="w-3.5 h-3.5 text-amber-300"/>
                              )}
                              <span>{isGeneratingThis ? 'Gerando...' : 'Gerar com IA'}</span>
                            </button>

                            <label className="cursor-pointer bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 transition-colors">
                              <span>Anexar Imagem</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handleImageUpload(qIdx, e)}
                                className="hidden"
                              />
                            </label>
                          </>
                        )}
                      </div>
                    </div>

                    {(q.needsImage || q.imagePrompt) && (
                      <div className="pt-1">
                        <input
                          type="text"
                          placeholder="Descrição visual em inglês para a IA (opcional — se vazio, usa o enunciado)..."
                          value={q.imagePrompt || ''}
                          onChange={(e) => handleUpdateQuestion(qIdx, 'imagePrompt', e.target.value)}
                          className="w-full bg-slate-950/90 border border-slate-800 focus:border-emerald-500/70 px-3 py-1.5 rounded-xl text-[11px] text-slate-300 placeholder:text-slate-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  {/* 1. MÚLTIPLA ESCOLHA TRADICIONAL (1 CORRETA) */}
                  {q.type === 'MULTIPLE_CHOICE' && (
                    <div className="space-y-2 pt-1">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Digite as 4 alternativas e marque a opção correta:
                      </span>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {[0, 1, 2, 3].map((optIdx) => (
                          <div
                            key={optIdx}
                            className="p-2.5 bg-slate-900/80 border border-slate-800 rounded-xl flex items-center gap-2"
                          >
                            <span className="w-5 h-5 rounded-md bg-slate-800 flex items-center justify-center font-black text-[10px] text-slate-300 border border-slate-700">
                              {String.fromCharCode(65 + optIdx)}
                            </span>
                            <input
                              required
                              placeholder={`Alternativa ${String.fromCharCode(65 + optIdx)}`}
                              value={q.options[optIdx]?.text || ''}
                              onChange={(e) => handleUpdateOptionText(qIdx, optIdx, e.target.value)}
                              className="w-full bg-transparent text-xs text-white focus:outline-none uppercase font-bold"
                            />
                            <input
                              type="radio"
                              name={`correct_${qIdx}`}
                              checked={q.options[optIdx]?.isCorrect}
                              onChange={() => handleSetCorrectOption(qIdx, optIdx)}
                              className="w-4 h-4 accent-emerald-500 cursor-pointer"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 2. MULTI_SELECT (MÚLTIPLA SELEÇÃO COM CHECKBOXES) */}
                  {q.type === 'MULTI_SELECT' && (
                    <div className="space-y-2 pt-1 animate-fade-in">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1">
                          <CheckSquare className="w-3.5 h-3.5"/>
                          <span>Marque TODAS as alternativas corretas (Checkboxes):</span>
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {q.options.filter((o) => o.isCorrect).length} marcada(s) como correta(s)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {[0, 1, 2, 3].map((optIdx) => (
                          <div
                            key={optIdx}
                            className={`p-2.5 rounded-xl border flex items-center gap-2 transition-all ${
                              q.options[optIdx]?.isCorrect
                                ? 'bg-indigo-950/40 border-indigo-500 ring-1 ring-indigo-500/50'
                                : 'bg-slate-900/80 border-slate-800'
                            }`}
                          >
                            <span className="w-5 h-5 rounded-md bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 flex items-center justify-center font-black text-[10px]">
                              {String.fromCharCode(65 + optIdx)}
                            </span>
                            <input
                              required
                              placeholder={`Alternativa ${String.fromCharCode(65 + optIdx)}`}
                              value={q.options[optIdx]?.text || ''}
                              onChange={(e) => handleUpdateOptionText(qIdx, optIdx, e.target.value)}
                              className="w-full bg-transparent text-xs text-white focus:outline-none font-bold"
                            />
                            <label className="flex items-center gap-1 shrink-0 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(q.options[optIdx]?.isCorrect)}
                                onChange={() => handleToggleMultiSelectOption(qIdx, optIdx)}
                                className="w-4 h-4 rounded accent-indigo-500 cursor-pointer"
                              />
                              <span className="text-[10px] font-bold text-slate-300">Correta</span>
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 3. MATCHING (ASSOCIAÇÃO DE COLUNAS/PARES) */}
                  {q.type === 'MATCHING' && (
                    <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl space-y-3 animate-fade-in">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                          <ArrowRightLeft className="w-3.5 h-3.5"/>
                          <span>Defina os Pares Correspondentes (Coluna Esquerda ⇄ Coluna Direita):</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddMatchingPair(qIdx)}
                          className="text-[11px] bg-teal-600/20 hover:bg-teal-600/30 text-teal-300 border border-teal-500/30 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Plus className="w-3 h-3"/> Adicionar Par
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {(q.matchingPairs || []).map((pair, pIdx) => (
                          <div
                            key={pair.id || pIdx}
                            className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center bg-slate-950 p-2.5 rounded-xl border border-slate-800"
                          >
                            <div className="sm:col-span-5">
                              <label className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">
                                Termo / Conceito {pIdx + 1} (Coluna A)
                              </label>
                              <input
                                required
                                placeholder="Ex: NR-12 ou Tacômetro"
                                value={pair.left}
                                onChange={(e) => handleUpdateMatchingPair(qIdx, pIdx, 'left', e.target.value)}
                                className="w-full bg-slate-900 border border-slate-700 focus:border-teal-500 p-2 rounded-lg text-xs text-white font-bold focus:outline-none"
                              />
                            </div>

                            <div className="sm:col-span-1 flex justify-center py-1 sm:py-0">
                              <span className="w-6 h-6 rounded-full bg-teal-500/10 text-teal-400 flex items-center justify-center font-bold text-xs">
                                ⇄
                              </span>
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">
                                Definição / Relação (Coluna B)
                              </label>
                              <input
                                required
                                placeholder="Ex: Segurança em Máquinas ou Mede RPM"
                                value={pair.right}
                                onChange={(e) => handleUpdateMatchingPair(qIdx, pIdx, 'right', e.target.value)}
                                className="w-full bg-slate-900 border border-slate-700 focus:border-teal-500 p-2 rounded-lg text-xs text-white font-medium focus:outline-none"
                              />
                            </div>

                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleRemoveMatchingPair(qIdx, pIdx)}
                                className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-950/30 rounded-lg transition-colors cursor-pointer"
                                title="Remover par"
                              >
                                <Trash2 className="w-3.5 h-3.5"/>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 4. VERDADEIRO OU FALSO */}
                  {q.type === 'TRUE_FALSE' && (
                    <div className="space-y-2 pt-1">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        Defina o gabarito desta afirmação:
                      </span>
                      <div className="grid grid-cols-2 gap-3">
                        <div
                          onClick={() => handleUpdateQuestion(qIdx, 'tfCorrectIndex', 1)}
                          className={`p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer transition-all bg-blue-950/40 ${
                            q.tfCorrectIndex === 1
                              ? 'border-emerald-400 ring-2 ring-emerald-500/40'
                              : 'border-blue-900/60'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Check className="w-5 h-5 text-emerald-400"/>
                            <span className="text-sm font-black text-white tracking-wider">VERDADEIRO</span>
                          </div>
                          <input
                            type="radio"
                            name={`tf_correct_${qIdx}`}
                            checked={q.tfCorrectIndex === 1}
                            onChange={() => handleUpdateQuestion(qIdx, 'tfCorrectIndex', 1)}
                            className="w-4 h-4 accent-emerald-500"
                          />
                        </div>

                        <div
                          onClick={() => handleUpdateQuestion(qIdx, 'tfCorrectIndex', 0)}
                          className={`p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer transition-all bg-red-950/40 ${
                            q.tfCorrectIndex === 0
                              ? 'border-red-400 ring-2 ring-red-500/40'
                              : 'border-red-900/60'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <XIcon className="w-5 h-5 text-red-400"/>
                            <span className="text-sm font-black text-white tracking-wider">FALSO</span>
                          </div>
                          <input
                            type="radio"
                            name={`tf_correct_${qIdx}`}
                            checked={q.tfCorrectIndex === 0}
                            onChange={() => handleUpdateQuestion(qIdx, 'tfCorrectIndex', 0)}
                            className="w-4 h-4 accent-red-500"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 5. RESPOSTA CURTA */}
                  {q.type === 'FAST_ANSWER' && (
                    <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl space-y-3">
                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                        <FileText className="w-4 h-4"/>
                        <span>Termos técnicos aceitos:</span>
                      </span>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[10px] font-bold text-slate-400">Resposta Principal *</label>
                          <input
                            required
                            placeholder="Termo exato"
                            value={q.shortAnswerKeywords[0] || ''}
                            onChange={(e) => handleUpdateShortKeyword(qIdx, 0, e.target.value)}
                            className="w-full mt-1 bg-slate-950 border border-emerald-600/50 p-2.5 rounded-xl text-white text-xs font-bold focus:outline-none uppercase"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400">Sinônimo 2</label>
                          <input
                            placeholder="Variação aceita"
                            value={q.shortAnswerKeywords[1] || ''}
                            onChange={(e) => handleUpdateShortKeyword(qIdx, 1, e.target.value)}
                            className="w-full mt-1 bg-slate-950 border border-slate-700 p-2.5 rounded-xl text-white text-xs font-medium focus:outline-none uppercase"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400">Sinônimo 3</label>
                          <input
                            placeholder="Variação aceita"
                            value={q.shortAnswerKeywords[2] || ''}
                            onChange={(e) => handleUpdateShortKeyword(qIdx, 2, e.target.value)}
                            className="w-full mt-1 bg-slate-950 border border-slate-700 p-2.5 rounded-xl text-white text-xs font-medium focus:outline-none uppercase"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 6. SLIDER NUMÉRICO */}
                  {q.type === 'SLIDER' && (
                    <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl space-y-3">
                      <span className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Sliders className="w-4 h-4"/>
                        <span>Parâmetros do Slider Numérico:</span>
                      </span>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Mínimo</label>
                          <input
                            type="number"
                            value={q.sliderConfig.min}
                            onChange={(e) => handleUpdateSliderConfig(qIdx, 'min', Number(e.target.value))}
                            className="w-full mt-1 bg-slate-950 border border-slate-700 p-2 rounded-xl text-white text-xs font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Máximo</label>
                          <input
                            type="number"
                            value={q.sliderConfig.max}
                            onChange={(e) => handleUpdateSliderConfig(qIdx, 'max', Number(e.target.value))}
                            className="w-full mt-1 bg-slate-950 border border-slate-700 p-2 rounded-xl text-white text-xs font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Unidade</label>
                          <input
                            type="text"
                            placeholder="bar, ton, °C, %"
                            value={q.sliderConfig.unit}
                            onChange={(e) => handleUpdateSliderConfig(qIdx, 'unit', e.target.value)}
                            className="w-full mt-1 bg-slate-950 border border-slate-700 p-2 rounded-xl text-white text-xs uppercase"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-emerald-400 uppercase">Gabarito Alvo *</label>
                          <input
                            type="number"
                            value={q.sliderConfig.target}
                            onChange={(e) => handleUpdateSliderConfig(qIdx, 'target', Number(e.target.value))}
                            className="w-full mt-1 bg-slate-950 border border-emerald-500/70 p-2 rounded-xl text-white text-xs font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Tolerância (±)</label>
                          <input
                            type="number"
                            value={q.sliderConfig.tolerance}
                            onChange={(e) => handleUpdateSliderConfig(qIdx, 'tolerance', Number(e.target.value))}
                            className="w-full mt-1 bg-slate-950 border border-slate-700 p-2 rounded-xl text-white text-xs font-mono font-bold"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 7. PUZZLE / ORDENAÇÃO */}
                  {q.type === 'PUZZLE' && (
                    <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-2xl space-y-3">
                      <span className="text-xs font-bold text-purple-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Layers className="w-4 h-4"/>
                        <span>Cadastre as 4 etapas na sequência correta:</span>
                      </span>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {[0, 1, 2, 3].map((stepIdx) => (
                          <div key={stepIdx} className="p-2.5 bg-slate-950 border border-slate-700 rounded-xl flex items-center gap-2">
                            <span className="w-6 h-6 rounded-lg bg-purple-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                              {stepIdx + 1}º
                            </span>
                            <input
                              required
                              placeholder={`${stepIdx + 1}ª Etapa...`}
                              value={q.options[stepIdx]?.text || ''}
                              onChange={(e) => handleUpdateOptionText(qIdx, stepIdx, e.target.value)}
                              className="w-full bg-transparent text-xs text-white focus:outline-none font-bold uppercase"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* JUSTIFICATIVA DO GABARITO */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                    <label className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5"/>
                      <span>Justificativa / Comentário do Gabarito (Aparecerá para o aluno pós-prova)</span>
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Explicação técnica do gabarito oficial..."
                      value={q.justification}
                      onChange={(e) => handleUpdateQuestion(qIdx, 'justification', e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 p-2.5 rounded-xl text-white text-xs focus:outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* BOTÕES DE AÇÃO */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={handleAddQuestion}
              className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-3 rounded-2xl transition-colors flex items-center justify-center gap-2 border border-slate-700 cursor-pointer text-xs"
            >
              <Plus className="w-4 h-4 text-emerald-400"/>
              <span>Adicionar Mais uma Questão</span>
            </button>

            <button
              type="submit"
              disabled={loading || isBatchGenerating}
              className={
                'flex-1 font-black py-3.5 rounded-2xl text-white shadow-lg transition-all cursor-pointer disabled:opacity-50 text-xs uppercase tracking-wider ' +
                (editingEvalId
                  ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30'
                  : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20')
              }
            >
              {loading
                ? 'Salvando...'
                : editingEvalId
                ? `Atualizar Avaliação (${questions.length} questões)`
                : `Salvar Avaliação Formal (${questions.length} questões)`}
            </button>
          </div>
        </form>
      </div>

      {/* BANCO DE AVALIAÇÕES FORMAIS CADASTRADAS */}
      <div className="bg-slate-900/60 border border-slate-800/90 p-6 rounded-3xl space-y-4 shadow-xl backdrop-blur-md">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Layers className="text-emerald-400 w-5 h-5"/>
              <span>Banco de Avaliações Formais Cadastradas</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Exibindo {filteredEvaluations.length} de {evaluations.length} avaliações formais cadastradas
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="w-4 h-4 text-emerald-400 shrink-0"/>
            <select
              value={filterSubjectId}
              onChange={(e) => setFilterSubjectId(e.target.value)}
              className="bg-slate-950 border border-slate-800 focus:border-emerald-500 text-xs text-slate-200 font-bold px-3 py-2 rounded-xl focus:outline-none w-full sm:w-64 cursor-pointer"
            >
              <option value="ALL">Todas as Disciplinas ({evaluations.length})</option>
              {subjects.map((sub) => {
                const count = evaluations.filter(
                  (ev) => ev.subjectId === sub.id || ev.subject?.id === sub.id
                ).length;
                return (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({count})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {filteredEvaluations.length === 0 ? (
          <div className="p-8 border border-dashed border-slate-800 rounded-3xl text-center space-y-2.5 bg-slate-950/40">
            <BookOpen className="w-8 h-8 text-slate-600 mx-auto"/>
            <h4 className="text-sm font-bold text-slate-300">
              Nenhuma Avaliação Formal cadastrada para {selectedFilterSubjectName}
            </h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Crie uma avaliação formal com pesos e gabarito preenchendo o formulário acima e selecionando esta disciplina vinculada.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredEvaluations.map((ev) => (
              <div
                key={ev.id}
                className={
                  'border p-4 rounded-2xl flex flex-col justify-between transition-all ' +
                  (editingEvalId === ev.id
                    ? 'bg-amber-950/30 border-amber-500/80 ring-2 ring-amber-500/30'
                    : 'bg-slate-950/70 border-slate-800/80 hover:border-slate-700')
                }
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full border bg-emerald-500/10 text-emerald-300 border-emerald-500/30 flex items-center gap-1">
                      <FileCheck2 className="w-3 h-3"/>
                      <span>{ev.durationMinutes || 45} min</span>
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenPublishModal(ev)}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-slate-800 ${
                          ev.isPublic ? 'text-teal-400 bg-teal-500/10' : 'text-slate-400 hover:text-teal-400'
                        }`}
                        title={ev.isPublic ? 'Remover do Repositório Global' : 'Publicar no Repositório Global'}
                      >
                        <Globe className="w-4 h-4"/>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenPrintPreview(ev);
                        }}
                        className="p-1.5 text-slate-400 hover:text-blue-400 rounded-lg transition-colors cursor-pointer hover:bg-slate-800"
                        title="Imprimir Avaliação / Salvar em PDF"
                      >
                        <Printer className="w-4 h-4"/>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleEditEval(ev)}
                        className="text-slate-400 hover:text-amber-400 p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-slate-800"
                        title="Editar avaliação"
                      >
                        <Edit3 className="w-4 h-4"/>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteEval(ev.id)}
                        className="text-slate-500 hover:text-red-400 p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-slate-800"
                        title="Excluir avaliação"
                      >
                        <Trash2 className="w-4 h-4"/>
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="font-bold text-white text-sm uppercase">{ev.title}</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      <span className="text-emerald-300 font-bold">{ev.subject?.name || 'Geral'}</span> •{' '}
                      <strong className="text-emerald-400">{ev.questions?.length || 0} questões</strong>
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ActivitySavedModal
        isOpen={savedModalData.isOpen}
        onClose={() => setSavedModalData((prev) => ({ ...prev, isOpen: false }))}
        title={savedModalData.title}
        type={savedModalData.type}
        questionsCount={savedModalData.questionsCount}
        totalTimeMinutes={savedModalData.durationMinutes}
      />

      <AiImportModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        activityType="AVALIACAO"
        onImportData={handleImportFromAi}
      />

      <ExamPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        exam={printExamData}
      />

      <PersonalQuestionBankModal
        isOpen={isQuestionBankOpen}
        onClose={() => setIsQuestionBankOpen(false)}
        onSelectQuestion={handleImportFromPersonalBank}
      />
    </div>
  );
};

export default AvalManager;