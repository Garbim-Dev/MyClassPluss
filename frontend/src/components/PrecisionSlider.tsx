import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Minus, Plus } from 'lucide-react';

interface PrecisionSliderProps {
  min: number;
  max: number;
  step?: number;
  unit?: string;
  value: number;
  onChange: (nextValue: number) => void;
  disabled?: boolean;
}

const getDecimalPlaces = (num: number): number => {
  const str = String(num);
  if (!str.includes('.')) return 0;
  return str.split('.')[1].length;
};

export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  min,
  max,
  step = 1,
  unit = '',
  value,
  onChange,
  disabled = false,
}) => {
  const safeStep = step > 0 ? step : 1;
  const decimals = getDecimalPlaces(safeStep);

  const clampAndRound = useCallback(
    (raw: number): number => {
      if (Number.isNaN(raw)) return min;
      const clamped = Math.min(max, Math.max(min, raw));
      const rounded = Number(clamped.toFixed(decimals));
      return Math.min(max, Math.max(min, rounded));
    },
    [min, max, decimals],
  );

  const [inputText, setInputText] = useState<string>(String(value));
  const [isEditingText, setIsEditingText] = useState<boolean>(false);

  const latestValueRef = useRef<number>(value);
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    latestValueRef.current = value;
    if (!isEditingText) {
      setInputText(String(value));
    }
  }, [value, isEditingText]);

  const stopHold = useCallback(() => {
    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  }, []);

  useEffect(() => stopHold, [stopHold]);

  const stepBy = useCallback(
    (direction: -1 | 1) => {
      if (disabled) return;
      const next = clampAndRound(latestValueRef.current + direction * safeStep);
      latestValueRef.current = next;
      setInputText(String(next));
      onChange(next);
    },
    [disabled, clampAndRound, safeStep, onChange],
  );

  const startHold = (direction: -1 | 1) => {
    if (disabled) return;
    stopHold();
    stepBy(direction);

    // Pausa curta antes de repetir continuamente ao segurar o botão
    holdTimeoutRef.current = setTimeout(() => {
      holdIntervalRef.current = setInterval(() => {
        stepBy(direction);
      }, 65);
    }, 350);
  };

  const handleTextChange = (raw: string) => {
    // Permite digitar sinais, vírgula ou ponto temporariamente durante a edição
    const sanitized = raw.replace(/[^\d.,-]/g, '');
    setInputText(sanitized);

    const normalized = sanitized.replace(',', '.');
    if (normalized === '' || normalized === '-' || normalized === '.' || normalized.endsWith('.')) {
      return;
    }

    const parsed = Number(normalized);
    if (!Number.isNaN(parsed)) {
      const clamped = clampAndRound(parsed);
      latestValueRef.current = clamped;
      onChange(clamped);
    }
  };

  const handleTextBlur = () => {
    setIsEditingText(false);
    const parsed = Number(inputText.replace(',', '.'));
    const finalVal = clampAndRound(Number.isNaN(parsed) ? latestValueRef.current : parsed);
    latestValueRef.current = finalVal;
    setInputText(String(finalVal));
    onChange(finalVal);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      stepBy(1);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      stepBy(-1);
    } else if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  const progressPercent =
    max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;

  const stepLabel = String(safeStep).replace('.', ',');

  return (
    <div className="w-full bg-[#16152b] border border-indigo-500/20 rounded-3xl p-5 sm:p-7 shadow-2xl space-y-6 select-none">
      {/* TÍTULO DA FAIXA */}
      <p className="text-xs sm:text-sm font-semibold text-slate-300 text-center">
        Escolha um número de{' '}
        <span className="text-white font-bold">
          {min}
          {unit ? ` ${unit}` : ''}
        </span>{' '}
        a{' '}
        <span className="text-white font-bold">
          {max}
          {unit ? ` ${unit}` : ''}
        </span>
      </p>

      {/* VALOR CENTRAL EDITÁVEL */}
      <div className="flex items-baseline justify-center gap-2">
        <input
          type="text"
          inputMode={decimals > 0 ? 'decimal' : 'numeric'}
          disabled={disabled}
          value={inputText}
          onFocus={(e) => {
            setIsEditingText(true);
            e.target.select();
          }}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={handleTextBlur}
          onKeyDown={handleKeyDown}
          aria-label="Valor numérico selecionado"
          style={{ width: `${Math.max(3, inputText.length + 1)}ch` }}
          className="bg-transparent text-center text-5xl sm:text-6xl font-black text-indigo-300 focus:text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/50 rounded-2xl px-2 py-1 font-mono transition-colors max-w-full"
        />
        {unit && (
          <span className="text-xl sm:text-2xl font-black text-indigo-400/90 font-mono">
            {unit}
          </span>
        )}
      </div>

      {/* CONTROLES: BOTÃO (-) + BARRA DESLIZANTE + BOTÃO (+) */}
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          disabled={disabled || value <= min}
          onPointerDown={(e) => {
            e.preventDefault();
            startHold(-1);
          }}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={`Diminuir ${stepLabel}`}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#242244] hover:bg-[#312e5c] active:scale-95 border border-indigo-400/20 text-indigo-300 flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-35 touch-none shadow-lg"
        >
          <Minus className="w-5 h-5 stroke-[3]" />
        </button>

        <div className="flex-1 space-y-2 pt-3">
          <input
            type="range"
            disabled={disabled}
            min={min}
            max={max}
            step={safeStep}
            value={value}
            onChange={(e) => {
              const next = clampAndRound(Number(e.target.value));
              latestValueRef.current = next;
              setInputText(String(next));
              onChange(next);
            }}
            style={{
              background: `linear-gradient(to right, #a78bfa 0%, #a78bfa ${progressPercent}%, #363459 ${progressPercent}%, #363459 100%)`,
            }}
            className="w-full h-2.5 rounded-full appearance-none cursor-pointer accent-violet-400 disabled:opacity-50"
          />

          <div className="flex justify-between text-[11px] font-bold text-slate-400 font-mono px-0.5">
            <span>
              {min}
              {unit ? ` ${unit}` : ''}
            </span>
            <span>
              {max}
              {unit ? ` ${unit}` : ''}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={disabled || value >= max}
          onPointerDown={(e) => {
            e.preventDefault();
            startHold(1);
          }}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={`Aumentar ${stepLabel}`}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#242244] hover:bg-[#312e5c] active:scale-95 border border-indigo-400/20 text-indigo-300 flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-35 touch-none shadow-lg"
        >
          <Plus className="w-5 h-5 stroke-[3]" />
        </button>
      </div>

      {/* DICA DE USO */}
      <p className="text-[11px] sm:text-xs text-slate-400 text-center leading-relaxed max-w-md mx-auto">
        Use <strong className="text-slate-200">−</strong> e{' '}
        <strong className="text-slate-200">+</strong> para ajustar de {stepLabel} em {stepLabel}{' '}
        (segure para repetir). Também dá para tocar no número para digitar ou usar as setas do
        teclado.
      </p>
    </div>
  );
};

export default PrecisionSlider;