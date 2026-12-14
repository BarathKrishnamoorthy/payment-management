import React, { useState } from 'react';
import { Sparkles, Send, Bot, User, Info, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const QUICK_PROMPTS = [
  'How much did I spend this month?',
  'Which category has the highest expenses?',
  'How much money can I save?',
  'What payments are due next week?',
  'How much did I spend on food?',
  'Compare this month with the previous month.',
];

export const AssistantPage = () => {
  const { t } = useLanguage();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello! I am your My Money Notes Financial Assistant. Ask me anything about your own income, expenses, budgets, savings capacity, or upcoming recurring dues.',
      disclaimer: 'All calculations use only your authenticated My Money Notes ledger records.',
    },
  ]);

  const askQuestion = async (qText) => {
    const clean = String(qText || question).trim();
    if (!clean || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setQuestion('');
    setLoading(true);
    try {
      const res = await api.queryAssistant(clean);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.answer || 'No matching data available.',
          disclaimer: res.disclaimer,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err.message || 'Unable to compute your financial answer right now.',
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-purple-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
              {t('nav.assistant', 'AI Financial Assistant')}
            </h1>
            <p className="text-xs text-slate-500">
              Private ledger insights computed directly from your verified ERM transactions & budgets
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-brand-700 bg-purple-50 px-3 py-1.5 rounded-full border border-purple-100">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>100% Private &bull; User-Isolated</span>
        </div>
      </div>

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => askQuestion(p)}
            disabled={loading}
            className="px-3 py-1.5 rounded-full bg-white border border-purple-200 hover:border-brand-500 hover:bg-purple-50 text-xs font-semibold text-slate-700 transition-colors disabled:opacity-50"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Conversation Window */}
      <div className="bg-white rounded-3xl border border-purple-100 shadow-purple-sm flex flex-col h-[480px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  m.role === 'user'
                    ? 'bg-brand-600 text-white'
                    : 'bg-purple-100 text-brand-700'
                }`}
              >
                {m.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs sm:text-sm whitespace-pre-line leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-brand-600 text-white'
                    : m.isError
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-slate-50 text-slate-800 border border-slate-100'
                }`}
              >
                {m.text}
                {m.disclaimer && (
                  <p className="mt-2 pt-2 border-t border-slate-200/70 text-[10px] text-slate-400">
                    {m.disclaimer}
                  </p>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-brand-700 font-semibold">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Analyzing your financial ledger...</span>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(question);
          }}
          className="p-3 sm:p-4 border-t border-purple-100 bg-slate-50/70 flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question (e.g., How much did I spend on food?)"
            className="flex-1 px-4 py-2.5 rounded-full border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:border-brand-500"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="px-4 py-2.5 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Ask</span>
          </button>
        </form>
      </div>
    </div>
  );
};
