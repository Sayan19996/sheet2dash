import { useEffect, useRef, useState } from 'react';
import type { Dispatch, FormEvent, SetStateAction } from 'react';
import type { AllStates } from '../dashboards/state';
import { buildAssistantContext, parseAssistantPlan, applyAssistantPlan } from '../lib/assistant';
import type { AssistantTurn } from '../lib/assistant';
import type { Dataset, DashboardType } from '../lib/types';
import type { ThemeName } from '../lib/theme';
import { Icon } from './ui';

interface DashboardAssistantProps {
  ds: Dataset;
  dashboardType: DashboardType;
  setDashboardType: Dispatch<SetStateAction<DashboardType>>;
  states: AllStates;
  setStates: (states: AllStates) => void;
  theme: ThemeName;
  setTheme: (theme: ThemeName) => void;
  assistantReady?: boolean;
}

interface ChatMessage extends AssistantTurn {}

export function DashboardAssistant({
  ds,
  dashboardType,
  setDashboardType,
  states,
  setStates,
  theme,
  setTheme,
  assistantReady,
}: DashboardAssistantProps) {
  const [open, setOpen] = useState(false);
  const [consented, setConsented] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ ds, dashboardType, states, theme });
  latest.current = { ds, dashboardType, states, theme };

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, loading]);

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = input.trim();
    if (!message || loading || !consented) return;
    setInput('');
    setError('');
    setLoading(true);
    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message,
          history: messages.slice(-6),
          context: buildAssistantContext(latest.current.ds, latest.current.dashboardType, latest.current.states),
        }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; plan?: unknown };
      if (!response.ok) throw new Error(result.error || `Assistant request failed (${response.status}).`);
      const plan = parseAssistantPlan(result.plan);
      if (!plan) throw new Error('The assistant returned an invalid response. Please try a different request.');

      const current = latest.current;
      const applied = applyAssistantPlan(current.ds, current.dashboardType, current.states, current.theme, plan);
      setDashboardType(applied.dashboardType);
      setStates(applied.states);
      setTheme(applied.theme);
      const responseText = applied.errors.length
        ? `${plan.reply}\n\nSome changes were skipped: ${applied.errors.join(' ')}`
        : plan.reply;
      setMessages((current) => [...current, { role: 'user', content: message }, { role: 'assistant', content: responseText }]);
    } catch (e) {
      setMessages((current) => [...current, { role: 'user', content: message }]);
      setError(e instanceof Error ? e.message : 'Could not reach the assistant. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 no-print">
      {open && (
        <section
          aria-label="Dashboard AI assistant"
          className="mb-3 flex h-[min(70vh,620px)] w-[min(92vw,400px)] flex-col overflow-hidden rounded-2xl border border-black/10 bg-white shadow-2xl dark:border-white/15 dark:bg-[#171b20]"
        >
          <header className="flex items-center justify-between border-b border-black/10 bg-[#fff4ec] px-4 py-3 dark:border-white/10 dark:bg-[#202a34]">
            <div>
              <h2 className="text-sm font-semibold text-ink dark:text-white">Dashboard assistant</h2>
              <p className="text-xs text-ink2 dark:text-[#b6c0ca]">Describe the changes you want</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" className="rounded-lg p-2 text-ink2 hover:bg-black/5 dark:text-white dark:hover:bg-white/10">
              <Icon name="x" />
            </button>
          </header>

          {!consented ? (
            <div className="flex flex-1 flex-col justify-center gap-3 overflow-y-auto p-5 text-sm">
              <h3 className="font-semibold text-ink dark:text-white">Before you chat</h3>
              <p className="text-ink2 dark:text-[#b6c0ca]">
                Your prompt, spreadsheet column names and types, and dashboard settings will be sent to Google Gemini to create changes. Spreadsheet rows and cell values are not sent unless you include them in your prompt.
              </p>
              <p className="text-xs text-ink2 dark:text-[#9ca8b3]">
                Google’s Gemini API free tier may use prompts to improve Google products. Do not include sensitive information.
              </p>
              {assistantReady === false && (
                <p role="status" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
                  The assistant is not configured yet. The site owner must add <code>GEMINI_API_KEY</code> as a Cloudflare Pages secret.
                </p>
              )}
              <div className="flex gap-2">
                <button type="button" onClick={() => setOpen(false)} className="flex-1 rounded-lg border border-black/15 px-3 py-2.5 text-sm font-medium text-ink hover:bg-black/5 dark:border-white/15 dark:text-white dark:hover:bg-white/10">
                  Not now
                </button>
                <button type="button" disabled={assistantReady === false} onClick={() => setConsented(true)} className="flex-1 rounded-lg bg-brand-700 px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">
                  I understand — continue
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
                {assistantReady === false && (
                  <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
                    Gemini is not configured yet. The site owner must add <code>GEMINI_API_KEY</code> as a Cloudflare Pages secret.
                  </p>
                )}
                {messages.length === 0 && (
                  <p className="rounded-xl bg-[#f7f5f2] p-3 text-sm text-ink2 dark:bg-white/5 dark:text-[#b6c0ca]">
                    Try “Use Revenue as the measure, show a monthly trend, and break it down by Region.”
                  </p>
                )}
                {messages.map((item, index) => (
                  <div key={`${item.role}-${index}`} className={`max-w-[90%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm ${item.role === 'user' ? 'ml-auto bg-brand-700 text-white' : 'bg-[#f7f5f2] text-ink dark:bg-white/10 dark:text-[#efefef]'}`}>
                    {item.content}
                  </div>
                ))}
                {loading && <p className="text-sm text-ink2 dark:text-[#b6c0ca]">Updating your dashboard…</p>}
                {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">{error}</p>}
                <div ref={endRef} />
              </div>
              <form onSubmit={send} className="border-t border-black/10 p-3 dark:border-white/10">
                <label htmlFor="dashboard-assistant-prompt" className="sr-only">Ask for a dashboard change</label>
                <div className="flex items-end gap-2">
                  <textarea
                    id="dashboard-assistant-prompt"
                    rows={2}
                    maxLength={1000}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    disabled={loading || assistantReady === false}
                    placeholder="Ask for a change…"
                    className="min-h-10 flex-1 resize-none rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand-500 dark:border-white/15 dark:bg-[#222] dark:text-white"
                  />
                  <button type="submit" disabled={loading || assistantReady === false || !input.trim()} aria-label="Send request" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-white hover:bg-brand-600 disabled:opacity-50">
                    <Icon name="arrowUp" />
                  </button>
                </div>
                <p className="mt-2 text-[10px] leading-4 text-ink2 dark:text-[#9ca8b3]">AI suggestions can be wrong. Check the dashboard after each change.</p>
              </form>
            </>
          )}
        </section>
      )}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="ml-auto flex items-center gap-2 rounded-full bg-brand-700 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-brand-600"
      >
        <Icon name="spark" />
        Ask AI
      </button>
    </div>
  );
}
