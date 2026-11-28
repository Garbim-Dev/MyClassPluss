import React, { useState } from 'react';
import { api } from '../../services/api';
import { formatPersonName } from '../../utils/formatters';
import { KeyRound, User, Mail, Loader2, CheckCircle2, AlertCircle, X } from 'lucide-react';

interface JoinByCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (classId: string) => void;
}

export const JoinByCodeModal: React.FC<JoinByCodeModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [classCode, setClassCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen) return null;

  const handleClose = () => {
    setError('');
    setSuccessMsg('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setError('');
    setSuccessMsg('');

    const cleanCode = classCode.trim().toUpperCase();
    const cleanName = formatPersonName(name);
    const cleanEmail = email.trim().toLowerCase();

    setName(cleanName);

    if (!cleanCode) {
      setError('Informe o código da turma.');
      return;
    }

    if (!cleanName || cleanName.split(' ').length < 2) {
      setError('Informe seu nome completo (nome e sobrenome).');
      return;
    }

    setLoading(true);

    try {
      const res = await api.post('/academic/join-by-code', {
        classCode: cleanCode,
        name: cleanName,
        email: cleanEmail,
      });

      setSuccessMsg(
        res.data?.message || 'Matrícula realizada com sucesso! Entrando na turma...',
      );
      setTimeout(() => {
        setSuccessMsg('');
        setClassCode('');
        setName('');
        setEmail('');
        onSuccess(res.data.classId);
        onClose();
      }, 1500);
    } catch (err: any) {
      const rawMsg = err?.response?.data?.message;
      const message = Array.isArray(rawMsg)
        ? rawMsg.join(' ')
        : rawMsg || 'Erro ao entrar na turma. Verifique o código e tente novamente.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fade-in font-sans">
      <div className="bg-[#0b1120] border border-slate-800 rounded-3xl w-full max-w-md p-6 sm:p-8 shadow-2xl relative text-slate-100 space-y-6">
        <button
          type="button"
          onClick={handleClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="space-y-1 text-center">
          <div className="w-12 h-12 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-lg">
            <KeyRound className="w-6 h-6" />
          </div>
          <h3 className="text-xl font-black text-white">Entrar com Código da Turma</h3>
          <p className="text-xs text-slate-400">
            Caso não consiga ler o QR Code, digite o código fornecido pelo professor abaixo.
          </p>
        </div>

        {successMsg && (
          <div className="p-3 bg-emerald-950/50 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-300 text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        {error && (
          <div className="p-3.5 bg-red-950/60 border border-red-700/80 rounded-2xl flex items-center gap-2.5 text-red-200 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Código da Turma
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                placeholder="Ex: APB-MMI-2026.01"
                value={classCode}
                onChange={(e) => {
                  setClassCode(e.target.value.toUpperCase());
                  if (error) setError('');
                }}
                className="w-full bg-[#0f172a] border border-slate-800 focus:border-blue-500 rounded-xl pl-10 pr-4 py-3 text-sm text-white font-mono uppercase tracking-wider focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Seu Nome Completo
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                placeholder="Digite seu nome completo"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                onBlur={() => setName((prev) => formatPersonName(prev))}
                className="w-full bg-[#0f172a] border border-slate-800 focus:border-blue-500 rounded-xl pl-10 pr-4 py-3 text-xs text-white focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Seu E-mail
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
              <input
                type="email"
                required
                placeholder="seu.email@exemplo.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError('');
                }}
                className="w-full bg-[#0f172a] border border-slate-800 focus:border-blue-500 rounded-xl pl-10 pr-4 py-3 text-xs text-white focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded-xl text-xs transition-all shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Entrar na Turma</span>}
          </button>
        </form>
      </div>
    </div>
  );
};