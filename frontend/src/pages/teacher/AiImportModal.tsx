import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Sparkles, Copy, Check, X, AlertCircle, FileCode, ChevronDown, ChevronUp, Wand2 } from 'lucide-react';

interface AiImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  activityType?: 'QUIZ_INTERATIVO' | 'AVALIACAO' | 'ATIVIDADE';
  onImportData: (imported: {
    title?: string;
    description?: string;
    durationMinutes?: number;
    type?: 'QUIZ_INTERATIVO' | 'AVALIACAO' | 'ATIVIDADE';
    questions: any[];
  }) => void;
}

const IMAGE_RULES_BLOCK = `REGRAS OBRIGATÓRIAS PARA IMAGENS DIDÁTICAS:
Para cada questão no array "questions", inclua sempre os campos "needsImage" (boolean) e "imagePrompt" (string):
1. Defina "needsImage": true APENAS nas questões em que uma imagem agregue valor didático real (ex.: equipamentos, cenários industriais, EPIs, etapas de processo ou situações-problema). Marque aproximadamente 30% a 50% das questões com "needsImage": true e deixe as demais com "needsImage": false e "imagePrompt": "".
2. Quando "needsImage" for true, escreva o "imagePrompt" em INGLÊS, descrevendo a cena técnica/educativa de forma clara e realista, SEM entregar a resposta correta desenhada na imagem.
3. Todo "imagePrompt" preenchido DEVE terminar obrigatoriamente com: ", clean educational visual, no text, no labels, no letters, no numbers, no watermark".`;

const QUIZ_PROMPT_TEMPLATE = `Atue como um especialista pedagógico em treinamento técnico e elabore um questionário em formato JSON estritamente compatível com o sistema MyClassPluss; quando existirem arquivos em anexo, utilize-o(s) como base principal.

Tema desejado: [DIGITE AQUI O SEU TEMA, EX: PROCEDIMENTOS DE OPERAÇÃO SEGURA E MANUTENÇÃO PREVENTIVA]
Quantidade de questões: 7

${IMAGE_RULES_BLOCK}

Gere estritamente um único objeto JSON (sem textos explicativos ou comentários fora do bloco JSON) seguindo este modelo exato com suporte às 7 modalidades do sistema:

{
  "title": "Simulado Técnico de Operação e Segurança",
  "description": "Atividade interativa e formativa em sala de aula",
  "type": "QUIZ_INTERATIVO",
  "questions": [
    {
      "title": "Qual a primeira ação obrigatória antes de dar a partida no equipamento?",
      "type": "MULTIPLE_CHOICE",
      "timeLimitSeconds": 60,
      "needsImage": true,
      "imagePrompt": "Realistic industrial photograph of a mining operator wearing full PPE performing a 360-degree visual pre-use walkaround inspection near a heavy wheel loader in daylight, clean educational visual, no text, no labels, no letters, no numbers, no watermark",
      "options": [
        { "text": "Realizar a inspeção visual 360 graus ao redor (Walkaround)", "isCorrect": true },
        { "text": "Acelerar o motor em rotação máxima imediatamente", "isCorrect": false },
        { "text": "Liberar o freio de estacionamento sem aviso sonoro", "isCorrect": false },
        { "text": "Desativar os alarmes e sensores da cabine", "isCorrect": false }
      ]
    },
    {
      "title": "Quais destes itens são itens obrigatórios de inspeção diária de pré-uso? (Assinale todas as corretas)",
      "type": "MULTI_SELECT",
      "timeLimitSeconds": 60,
      "needsImage": false,
      "imagePrompt": "",
      "options": [
        { "text": "Nível de óleo do motor e fluido hidráulico", "isCorrect": true },
        { "text": "Pressão e estado de conservação dos pneus ou esteiras", "isCorrect": true },
        { "text": "Substituição antecipada de mangueiras sem vazamento", "isCorrect": false },
        { "text": "Teste de funcionamento dos freios de serviço e estacionamento", "isCorrect": true }
      ]
    },
    {
      "title": "Associe cada Norma Regulamentadora ao seu respectivo campo de aplicação:",
      "type": "MATCHING",
      "timeLimitSeconds": 75,
      "needsImage": false,
      "imagePrompt": "",
      "matchingPairs": [
        { "id": "1", "left": "NR-11", "right": "Transporte, Movimentação e Armazenamento de Materiais" },
        { "id": "2", "left": "NR-12", "right": "Segurança no Trabalho em Máquinas e Equipamentos" },
        { "id": "3", "left": "NR-22", "right": "Segurança e Saúde Ocupacional na Mineração" },
        { "id": "4", "left": "NR-35", "right": "Trabalho em Altura" }
      ]
    },
    {
      "title": "O uso de cinto de segurança de três pontos é obrigatório durante 100% da operação do equipamento.",
      "type": "TRUE_FALSE",
      "timeLimitSeconds": 50,
      "needsImage": true,
      "imagePrompt": "Close-up realistic photograph inside a heavy machinery operator cabin showing an operator properly wearing a safety seatbelt and helmet with hands on controls, bright lighting, clean educational visual, no text, no labels, no letters, no numbers, no watermark",
      "options": [
        { "text": "Falso", "isCorrect": false },
        { "text": "Verdadeiro", "isCorrect": true }
      ]
    },
    {
      "title": "Qual o termo técnico internacional para a inspeção visual completa realizada ao redor da máquina?",
      "type": "FAST_ANSWER",
      "timeLimitSeconds": 60,
      "needsImage": false,
      "imagePrompt": "",
      "options": [
        { "text": "Walkaround", "isCorrect": true },
        { "text": "Inspeção visual", "isCorrect": true },
        { "text": "Inspeção 360", "isCorrect": true }
      ]
    },
    {
      "title": "Qual a pressão recomendada de trabalho em operação no circuito hidráulico principal?",
      "type": "SLIDER",
      "timeLimitSeconds": 60,
      "needsImage": true,
      "imagePrompt": "Realistic close-up photograph of heavy industrial hydraulic hoses and high-pressure manifold on an earthmoving machine, sharp focus, clean educational visual, no text, no labels, no letters, no numbers, no watermark",
      "sliderConfig": {
        "min": 0,
        "max": 250,
        "target": 180,
        "tolerance": 5,
        "unit": "bar"
      }
    },
    {
      "title": "Ordene a sequência cronológica correta para partida e início seguro de manobra:",
      "type": "PUZZLE",
      "timeLimitSeconds": 75,
      "needsImage": false,
      "imagePrompt": "",
      "options": [
        { "text": "Inspeção visual externa e checagem de níveis de fluidos", "correctOrder": 0 },
        { "text": "Ajustar assento, espelhos e afivelar o cinto de segurança", "correctOrder": 1 },
        { "text": "Ligar o motor, monitorar o painel e aguardar pressão de ar/óleo", "correctOrder": 2 },
        { "text": "Emitir um toque de buzina e liberar o freio de estacionamento", "correctOrder": 3 }
      ]
    }
  ]
}`;

const EXAM_PROMPT_TEMPLATE = `Atue como um especialista pedagógico em treinamento técnico e elabore uma AVALIAÇÃO FORMAL em formato JSON estritamente compatível com o sistema MyClassPluss; quando existirem arquivos em anexo, utilize-o(s) como base principal.

Tema desejado: [DIGITE AQUI O SEU TEMA, EX: OPERAÇÃO SEGURA DE EQUIPAMENTOS MÓVEIS]
Quantidade de questões: 10
Nota total (soma dos pesos "weight"): 10.0
Todas as perguntas terão exatamente o mesmo peso, calculado por: 10.0 / quantidade de questões (ex.: para 10 questões, peso 1.0 cada; para 20 questões, peso 0.5 cada).

${IMAGE_RULES_BLOCK}

Gere estritamente um único objeto JSON (sem textos explicativos ou comentários fora do bloco JSON), atribuindo o mesmo peso ("weight") a todas as questões para que a soma seja 10.0 e incluindo "justification" (comentário técnico do gabarito) em cada questão:

{
  "title": "Avaliação Oficial de Operação Segura e Manutenção",
  "description": "Avaliação individual com média mínima de aprovação 7,0.",
  "type": "AVALIACAO",
  "durationMinutes": 45,
  "questions": [
    {
      "title": "Qual a primeira ação obrigatória antes de dar a partida no equipamento?",
      "type": "MULTIPLE_CHOICE",
      "weight": 1.0,
      "justification": "A inspeção visual 360 graus (Walkaround) identifica vazamentos, avarias estruturais e obstáculos antes da energização da máquina.",
      "needsImage": true,
      "imagePrompt": "Realistic industrial photograph of a mining operator wearing full PPE performing a 360-degree visual pre-use walkaround inspection near a heavy wheel loader in daylight, clean educational visual, no text, no labels, no letters, no numbers, no watermark",
      "options": [
        { "text": "Realizar a inspeção visual 360 graus ao redor (Walkaround)", "isCorrect": true },
        { "text": "Acelerar o motor em rotação máxima imediatamente", "isCorrect": false },
        { "text": "Liberar o freio de estacionamento sem aviso sonoro", "isCorrect": false },
        { "text": "Desativar os alarmes e sensores da cabine", "isCorrect": false }
      ]
    },
    {
      "title": "Quais destes itens são obrigatórios na inspeção diária de pré-uso? (Assinale todas as corretas)",
      "type": "MULTI_SELECT",
      "weight": 1.0,
      "justification": "Níveis de fluidos, condição dos pneus/esteiras e teste de freios são checagens diárias essenciais de segurança operacional.",
      "needsImage": false,
      "imagePrompt": "",
      "options": [
        { "text": "Nível de óleo do motor e fluido hidráulico", "isCorrect": true },
        { "text": "Pressão e estado de conservação dos pneus ou esteiras", "isCorrect": true },
        { "text": "Substituição antecipada de mangueiras sem vazamento", "isCorrect": false },
        { "text": "Teste de funcionamento dos freios de serviço e estacionamento", "isCorrect": true }
      ]
    },
    {
      "title": "Associe cada Norma Regulamentadora ao seu respectivo campo de aplicação:",
      "type": "MATCHING",
      "weight": 1.0,
      "justification": "Cada NR estabelece requisitos mínimos específicos para transporte de materiais, máquinas, mineração e trabalho em altura.",
      "needsImage": false,
      "imagePrompt": "",
      "matchingPairs": [
        { "id": "1", "left": "NR-11", "right": "Transporte, Movimentação e Armazenamento de Materiais" },
        { "id": "2", "left": "NR-12", "right": "Segurança no Trabalho em Máquinas e Equipamentos" },
        { "id": "3", "left": "NR-22", "right": "Segurança e Saúde Ocupacional na Mineração" },
        { "id": "4", "left": "NR-35", "right": "Trabalho em Altura" }
      ]
    },
    {
      "title": "O uso de cinto de segurança é obrigatório durante toda a operação do equipamento.",
      "type": "TRUE_FALSE",
      "weight": 1.0,
      "justification": "O cinto retém o operador na zona de proteção da cabine (ROPS) em caso de tombamento ou frenagem brusca.",
      "needsImage": true,
      "imagePrompt": "Close-up realistic photograph inside a heavy machinery operator cabin showing an operator properly wearing a safety seatbelt and helmet with hands on controls, bright lighting, clean educational visual, no text, no labels, no letters, no numbers, no watermark",
      "options": [
        { "text": "Falso", "isCorrect": false },
        { "text": "Verdadeiro", "isCorrect": true }
      ]
    },
    {
      "title": "Ordene a sequência cronológica correta para partida e início seguro de manobra:",
      "type": "PUZZLE",
      "weight": 1.0,
      "justification": "Seguir a ordem de inspeção, ergonomia, estabilização de pressões e aviso sonoro reduz riscos de incidentes na partida.",
      "needsImage": false,
      "imagePrompt": "",
      "options": [
        { "text": "Inspeção visual externa e checagem de níveis de fluidos", "correctOrder": 0 },
        { "text": "Ajustar assento, espelhos e afivelar o cinto de segurança", "correctOrder": 1 },
        { "text": "Ligar o motor, monitorar o painel e aguardar pressão de ar/óleo", "correctOrder": 2 },
        { "text": "Emitir um toque de buzina e liberar o freio de estacionamento", "correctOrder": 3 }
      ]
    }
  ]
}`;

export const AiImportModal: React.FC<AiImportModalProps> = ({
  isOpen,
  onClose,
  activityType = 'QUIZ_INTERATIVO',
  onImportData,
}) => {
  const [jsonText, setJsonText] = useState('');
  const [copied, setCopied] = useState(false);
  const [showPromptPreview, setShowPromptPreview] = useState(true);
  const [error, setError] = useState('');
  const [successState, setSuccessState] = useState(false);
  const [importedImagesCount, setImportedImagesCount] = useState(0);
  const promptTextareaRef = useRef<HTMLTextAreaElement>(null);

  const activePromptTemplate = useMemo(
    () => (activityType === 'AVALIACAO' ? EXAM_PROMPT_TEMPLATE : QUIZ_PROMPT_TEMPLATE),
    [activityType]
  );

  // Sincronização com a navegação do browser
  useEffect(() => {
    if (isOpen) {
      window.history.pushState({ modalOpen: true }, '');

      const handlePopState = () => {
        onClose();
      };

      window.addEventListener('popstate', handlePopState);

      return () => {
        window.removeEventListener('popstate', handlePopState);
      };
    }
  }, [isOpen, onClose]);

  const handleSafeClose = () => {
    setSuccessState(false);
    setImportedImagesCount(0);
    if (window.history.state?.modalOpen) {
      window.history.back();
    } else {
      onClose();
    }
  };

  if (!isOpen) return null;

  const copyToClipboard = async (text: string) => {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
        return;
      } catch (err) {}
    }

    if (promptTextareaRef.current) {
      promptTextareaRef.current.select();
      promptTextareaRef.current.setSelectionRange(0, 99999);
      try {
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
        return;
      } catch (e) {}
    }

    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.top = '0';
    textArea.style.left = '0';
    textArea.style.width = '2em';
    textArea.style.height = '2em';
    textArea.style.padding = '0';
    textArea.style.border = 'none';
    textArea.style.outline = 'none';
    textArea.style.boxShadow = 'none';
    textArea.style.background = 'transparent';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    textArea.setSelectionRange(0, 99999);

    try {
      const successful = document.execCommand('copy');
      if (successful) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch (err) {
      console.error('Falha ao copiar:', err);
    } finally {
      document.body.removeChild(textArea);
    }
  };

  const handleProcessImport = () => {
    setError('');
    if (!jsonText.trim()) {
      setError('Cole a resposta JSON gerada pela IA antes de clicar em importar.');
      return;
    }

    try {
      let cleaned = jsonText.trim();
      if (cleaned.includes('```')) {
        const matches = cleaned.match(/```(?:json)?([\s\S]*?)```/i);
        if (matches && matches[1]) {
          cleaned = matches[1].trim();
        } else {
          cleaned = cleaned.replace(/^```json/i, '').replace(/^```/, '');
          cleaned = cleaned.replace(/```$/, '').trim();
        }
      }

      const parsed = JSON.parse(cleaned);

      if (!parsed.questions || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        setError('O JSON importado precisa conter a lista de perguntas ("questions": [...]).');
        return;
      }

      let flaggedImages = 0;
      const isFormalExam = activityType === 'AVALIACAO' || parsed.type === 'AVALIACAO';
      const equalWeight = isFormalExam
        ? Number((10 / parsed.questions.length).toFixed(2))
        : undefined;

      // ⚡ Ajusta tempos, padroniza peso igual em avaliações e normaliza metadados de imagem IA
      parsed.questions = parsed.questions.map((q: any) => {
        const originalTime = Number(q.timeLimitSeconds) || 30;
        const adjustedTime = originalTime <= 45 ? originalTime + 30 : originalTime;
        const cleanImagePrompt = typeof q.imagePrompt === 'string' ? q.imagePrompt.trim() : '';
        const needsImage =
          q.needsImage !== undefined ? Boolean(q.needsImage) : Boolean(cleanImagePrompt);

        if (needsImage && !q.imageUrl) {
          flaggedImages++;
        }

        return {
          ...q,
          ...(equalWeight !== undefined ? { weight: equalWeight } : {}),
          needsImage,
          imagePrompt: cleanImagePrompt,
          timeLimitSeconds: Math.max(adjustedTime, 50),
        };
      });

      setImportedImagesCount(flaggedImages);
      onImportData(parsed);
      setJsonText('');
      setSuccessState(true);
    } catch (e: any) {
      setError('JSON inválido. Certifique-se de que copiou todo o bloco que começa com { e termina com }.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-purple-600/20 text-purple-400 rounded-2xl">
              <Sparkles className="w-6 h-6"/>
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">
                {activityType === 'AVALIACAO'
                  ? 'Gerar Avaliação Formal com IA'
                  : 'Criar Questionário com Inteligência Artificial'}
              </h2>
              <p className="text-xs text-slate-400">
                Suporte às 7 modalidades + marcação automática de ilustrações didáticas (sem texto)
              </p>
            </div>
          </div>

          <button
            onClick={handleSafeClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5"/>
          </button>
        </div>

        {/* Conteúdo condicional */}
        {successState ? (
          <div className="p-12 text-center space-y-6 my-auto animate-fade-in">
            <div className="w-16 h-16 bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 rounded-full flex items-center justify-center mx-auto text-3xl font-black shadow-lg shadow-emerald-500/10">
              ✓
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black text-white">Questões Transferidas com Sucesso</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Todas as questões e modalidades foram aplicadas ao formulário.
              </p>
              {importedImagesCount > 0 && (
                <div className="inline-flex items-center gap-2 bg-purple-500/15 border border-purple-500/40 text-purple-200 text-xs font-bold px-4 py-2 rounded-xl mt-2">
                  <Wand2 className="w-4 h-4 text-amber-300 shrink-0"/>
                  <span>
                    {importedImagesCount} questão(ões) marcada(s) para ilustração — clique em{' '}
                    <strong>"Gerar Imagens com IA"</strong> no formulário.
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleSafeClose}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-black px-10 py-3 rounded-xl text-xs shadow-lg shadow-emerald-600/30 cursor-pointer transition-transform active:scale-95"
            >
              OK
            </button>
          </div>
        ) : (
          <>
            <div className="p-6 space-y-6 overflow-y-auto">
              {/* Passo 1: Copiar Prompt */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-blue-600/20 text-blue-300 flex items-center justify-center text-[10px]">1</span>
                    <span>Copie o Prompt (7 Modalidades + Imagens IA):</span>
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPromptPreview(!showPromptPreview)}
                      className="text-slate-400 hover:text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <span>{showPromptPreview ? 'Ocultar' : 'Ver Texto'}</span>
                      {showPromptPreview ? <ChevronUp className="w-3.5 h-3.5"/> : <ChevronDown className="w-3.5 h-3.5"/>}
                    </button>

                    <button
                      type="button"
                      onClick={() => copyToClipboard(activePromptTemplate)}
                      className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-md shadow-blue-600/30 active:scale-95"
                    >
                      {copied ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-300"/>
                          <span className="text-emerald-200 font-black">Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4"/>
                          <span>Copiar Prompt</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {showPromptPreview && (
                  <div className="relative">
                    <textarea
                      ref={promptTextareaRef}
                      readOnly
                      rows={6}
                      value={activePromptTemplate}
                      onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 font-mono text-[11px] text-slate-300 focus:outline-none focus:border-blue-500 select-all cursor-pointer leading-relaxed"
                    />
                    <span className="text-[10px] text-slate-500 block mt-1">
                      💡 <em>A IA marcará <strong>needsImage: true</strong> apenas onde a imagem tiver valor didático, gerando prompts em inglês sem texto interno.</em>
                    </span>
                  </div>
                )}
              </div>

              {/* Passo 2: Colar Resposta */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-400 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-purple-600/20 text-purple-300 flex items-center justify-center text-[10px]">2</span>
                    <span>Cole a Resposta em JSON gerada pela IA:</span>
                  </span>

                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                    <FileCode className="w-3.5 h-3.5"/> Suporta as 7 modalidades + imagePrompt
                  </span>
                </div>

                <textarea
                  rows={7}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  placeholder='Cole aqui o JSON gerado (ex: { "title": "...", "questions": [...] })'
                  className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-2xl p-4 font-mono text-xs text-slate-200 focus:outline-none leading-relaxed"
                />
              </div>

              {error && (
                <div className="p-3.5 bg-red-950/50 border border-red-800 rounded-xl text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400"/>
                  <span>{error}</span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 italic">
                Você poderá revisar perguntas, gerar as imagens em lote e ajustar detalhes antes de salvar.
              </span>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSafeClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white bg-slate-900 border border-slate-800 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={handleProcessImport}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-500 shadow-lg shadow-purple-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4"/>
                  <span>Preencher Formulário Automaticamente</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AiImportModal;