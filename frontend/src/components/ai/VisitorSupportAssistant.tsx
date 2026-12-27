import React, { useState } from 'react';
import { Bot, Loader2, Send, Sparkles } from 'lucide-react';
import { aiService } from '../../services/aiService';
import { AIChatMessage, AIChatResponse } from '../../types';

interface VisitorSupportAssistantProps {
  venueId: string;
  venueName: string;
  tokenId?: string;
}

interface ThreadEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  meta?: AIChatResponse;
}

const DEFAULT_PROMPTS = [
  'Which service category is fastest right now?',
  'Is the waiting lobby crowded right now?',
  'How does Priority Service work?',
];

export const VisitorSupportAssistant: React.FC<VisitorSupportAssistantProps> = ({
  venueId,
  venueName,
  tokenId,
}) => {
  const [messages, setMessages] = useState<ThreadEntry[]>([]);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [suggested, setSuggested] = useState<string[]>(() =>
    tokenId
      ? [`What should I know right now about my token ${tokenId}?`, ...DEFAULT_PROMPTS.slice(0, 2)]
      : DEFAULT_PROMPTS
  );

  const sendQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || asking) return;
    setErrorText(null);

    const historyPayload: AIChatMessage[] = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMsg: ThreadEntry = {
      id: `v-u-${Date.now()}`,
      role: 'user',
      content: q,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setAsking(true);

    try {
      const reply = await aiService.askVisitorSupport(venueId, {
        question: q,
        tokenId,
        history: historyPayload,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `v-a-${Date.now()}`,
          role: 'assistant',
          content: reply.answer,
          meta: reply,
        },
      ]);
      if (reply.suggestedPrompts.length > 0) {
        setSuggested(reply.suggestedPrompts);
      }
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Unable to reach SmartQ Visitor Support API.'
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="no-print rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy-900 text-sky-300">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-navy-900">SmartQ Visitor Support AI</h3>
            <p className="text-[11px] text-slate-500">
              Live wait &amp; queue guidance for {venueName}
              {tokenId ? ` • Linked to ${tokenId}` : ''}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200">
          <Sparkles className="h-3 w-3" />
          Gemini / Live Concierge
        </span>
      </div>

      {/* Quick Prompt Chips */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {suggested.slice(0, 3).map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={asking}
            onClick={() => void sendQuestion(prompt)}
            className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-navy-900 transition hover:border-sky-300 hover:bg-sky-50 disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Message Feed */}
      {messages.length > 0 && (
        <div className="mt-3 max-h-64 space-y-2.5 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/75 p-3">
          {messages.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-xl px-3.5 py-2.5 text-xs ${
                entry.role === 'user'
                  ? 'ml-auto max-w-[85%] bg-navy-900 font-medium text-white'
                  : 'mr-auto max-w-[92%] border border-slate-200/80 bg-white text-slate-700'
              }`}
            >
              <p className="whitespace-pre-line leading-relaxed">{entry.content}</p>
              {entry.meta && (
                <p className="mt-1.5 text-[10px] font-medium text-slate-400">
                  {entry.meta.provider === 'gemini'
                    ? `Gemini API (${entry.meta.model})`
                    : 'Deterministic Live Concierge Fallback'}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {errorText && (
        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {errorText}
        </p>
      )}

      {/* Ask Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="mt-3 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            tokenId
              ? `Ask about wait time, counters, or token ${tokenId}...`
              : 'Ask which queue is fastest or check waiting room load...'
          }
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white"
        />
        <button
          type="submit"
          disabled={asking || input.trim().length < 2}
          className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Ask
        </button>
      </form>
    </div>
  );
};
