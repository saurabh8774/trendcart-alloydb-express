import React, { useState, useRef, useEffect, Component } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send,
  Bot,
  User,
  Loader2,
  BrainCircuit,
  ChevronDown,
  ChevronRight,
  X,
  Sparkles,
} from 'lucide-react';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="text-rose-500 text-xs p-2">
          Markdown render note: {this.state.error?.message}
        </div>
      );
    }
    return this.props.children;
  }
}

const STARTER_PROMPTS = [
  'Which SKUs are at highest stockout or return risk right now across Iceberg + live orders?',
  'Find carry-on backpacks with a 16-inch laptop sleeve TSA-40L under $150',
  'Analyze live customer reviews for TRL-GTX-400 (product_id=1) and suggest an in-stock substitute',
];

export default function ChatPanel({ isOpen, onClose, contextText }) {
  const [messages, setMessages] = useState([
    {
      role: 'model',
      content:
        "Hi! I'm the **TrendCart Copilot**, wired directly to your live **AlloyDB Express (PG 18)** database.\n\nAsk me anything across **ScaNN + BM25 Hybrid Search**, **in-SQL Gemini AI Functions**, and the **1,000,000-row GCS Apache Iceberg** lakehouse!",
      suggestions: STARTER_PROMPTS,
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [expandedThoughts, setExpandedThoughts] = useState({});
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = Math.min(scrollHeight, 120) + 'px';
      textareaRef.current.style.overflowY = scrollHeight > 120 ? 'auto' : 'hidden';
    }
  }, [input]);

  const toggleThought = (idx) => {
    setExpandedThoughts((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend(e);
    }
  };

  const handleSend = async (e, overrideText = null) => {
    e?.preventDefault();
    const textToSend = overrideText || input;
    if (!textToSend.trim() || isLoading) return;

    if (!overrideText) setInput('');
    setIsLoading(true);

    const currentMessages = [...messages, { role: 'user', content: textToSend.trim() }];
    const nextIdx = currentMessages.length;
    let thinking = '';
    let reply = '';
    let suggestions = [];

    setMessages([
      ...currentMessages,
      { role: 'model', content: '', thoughts: '', suggestions: [] },
    ]);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: contextText
            ? `[Active View: ${contextText}] ${textToSend.trim()}`
            : textToSend.trim(),
          history: currentMessages.slice(0, -1).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.replace('data: ', '').trim();
            if (dataStr === '[DONE]') break;
            if (dataStr) {
              try {
                const parsed = JSON.parse(dataStr);
                if (parsed.type === 'THOUGHT') {
                  thinking += parsed.content + '\n';
                } else if (parsed.type === 'SUGGESTION') {
                  suggestions = [...suggestions, parsed.content];
                } else {
                  reply += parsed.content;
                }

                setMessages((prev) => {
                  const updated = [...prev];
                  updated[nextIdx] = {
                    role: 'model',
                    content: reply,
                    thoughts: thinking,
                    suggestions,
                  };
                  return updated;
                });
              } catch (err) {
                console.error('SSE JSON parse error:', err);
              }
            }
          }
        }
      }
    } catch (error) {
      console.error('Chat error:', error);
      setMessages([
        ...currentMessages,
        {
          role: 'model',
          content: `Unable to reach the TrendCart Copilot backend (${error.message}). Please check that FastAPI is running on port 8000.`,
          suggestions: STARTER_PROMPTS,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className={`fixed top-0 right-0 z-50 h-full w-full sm:w-[440px] bg-white dark:bg-[#0c0c0f] border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col transition-transform duration-300 ${
        isOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600/15 border border-blue-500/30 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              TrendCart Gemini Copilot
            </div>
            <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
              Live AlloyDB AI + Iceberg Tools
            </div>
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close Copilot"
          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex gap-2.5 ${m.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
          >
            <div
              className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
                m.role === 'user'
                  ? 'bg-blue-600 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700'
              }`}
            >
              {m.role === 'user' ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
            </div>

            <div className="max-w-[86%] flex flex-col gap-2">
              {/* 1. Streamed Thoughts Box */}
              {m.role === 'model' && m.thoughts && m.thoughts.trim().length > 0 && (
                <div className="bg-zinc-50 dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-sm">
                  <button
                    onClick={() => toggleThought(i)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 transition-colors"
                  >
                    {expandedThoughts[i] ? (
                      <ChevronDown className="w-3.5 h-3.5 flex-shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" />
                    )}
                    <BrainCircuit className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                    <span className="truncate text-left font-mono text-[11px]">
                      {(() => {
                        if (m.content && m.content.length > 0) return 'View AlloyDB SQL tool steps';
                        const lines = m.thoughts
                          .split('\n')
                          .filter((l) => l.trim().length > 0);
                        return lines.length > 0 ? lines[lines.length - 1] : 'Reasoning...';
                      })()}
                    </span>
                  </button>
                  {expandedThoughts[i] && (
                    <div className="px-3 py-2.5 border-t border-zinc-200 dark:border-zinc-800 max-h-52 overflow-y-auto bg-zinc-100/70 dark:bg-black/30 text-[11px] font-mono leading-relaxed text-zinc-600 dark:text-zinc-400 flex flex-col gap-1.5">
                      {m.thoughts
                        .split('\n')
                        .filter((l) => l.trim().length > 0)
                        .map((line, idx) => (
                          <div key={idx} className="flex gap-2 items-start">
                            <span className="text-blue-500">›</span>
                            <span className="break-words whitespace-pre-wrap">{line}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* 2. Loading Wait State */}
              {m.role === 'model' && !m.content && isLoading && i === messages.length - 1 && (
                <div className="flex items-center gap-2 text-xs text-zinc-500 italic ml-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                  {m.thoughts ? 'Synthesizing answer...' : 'Querying AlloyDB Express...'}
                </div>
              )}

              {/* 3. Final Markdown Response */}
              {m.content && (
                <div
                  className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-blue-600 text-white rounded-tr-sm'
                      : 'bg-zinc-100 dark:bg-[#16161b] text-zinc-900 dark:text-zinc-100 rounded-tl-sm border border-zinc-200 dark:border-zinc-800 shadow-sm'
                  }`}
                >
                  {m.role === 'model' ? (
                    <ErrorBoundary>
                      <div className="[&>p]:mb-2 [&>p:last-child]:mb-0 [&>ul]:list-disc [&>ul]:ml-4 [&>ul]:mb-2 [&>ol]:list-decimal [&>ol]:ml-4 [&>h3]:font-semibold [&>h3]:text-zinc-900 dark:[&>h3]:text-zinc-50 [&>h3]:mt-2.5 [&>h3]:mb-1 [&_code]:font-mono [&_code]:text-xs [&_code]:bg-black/10 dark:[&_code]:bg-white/10 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_table]:w-full [&_table]:text-xs [&_table]:my-2 [&_th]:text-left [&_th]:pb-1 [&_th]:border-b [&_th]:border-zinc-300 dark:[&_th]:border-zinc-700 [&_td]:py-1 [&_td]:pr-2">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                      </div>
                    </ErrorBoundary>
                  ) : (
                    <div className="whitespace-pre-wrap">{m.content}</div>
                  )}
                </div>
              )}

              {/* 4. Clickable Follow-up Suggestions */}
              {m.role === 'model' && m.suggestions && m.suggestions.length > 0 && (
                <div className="flex flex-col gap-1.5 mt-1">
                  {m.suggestions.slice(0, 3).map((s, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSend(null, s)}
                      disabled={isLoading}
                      className="text-left text-xs bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800/40 transition-colors disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Multiline Auto-Resizing Input */}
      <form
        onSubmit={handleSend}
        className="p-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090b] flex items-end gap-2"
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isLoading}
          placeholder="Ask TrendCart Copilot (Shift+Enter for newline)..."
          rows={1}
          className="flex-1 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-950 dark:text-zinc-50 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 resize-none transition-all disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          aria-label="Send message"
          className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex-shrink-0"
        >
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
}
