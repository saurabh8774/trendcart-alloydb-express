import React, { useState } from 'react';
import { Code2, Cpu, Copy, Check, X, Terminal } from 'lucide-react';

export default function SqlInspectorDrawer({ isOpen, onClose, telemetry }) {
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState('sql');

  if (!isOpen) return null;

  const sql = telemetry?.sql || '-- Run any action in TrendCart to inspect the live AlloyDB Express SQL & EXPLAIN plan.';
  const explain = telemetry?.explain || [];
  const serverMs = telemetry?.server_ms ?? telemetry?.total_wall_ms ?? null;
  const wallMs = telemetry?.wall_ms ?? telemetry?.total_wall_ms ?? null;

  const handleCopy = () => {
    navigator.clipboard?.writeText(tab === 'sql' ? sql : explain.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const highlightExplainLine = (line) => {
    const low = line.toLowerCase();
    if (low.includes('aifunctionapply')) {
      return 'text-emerald-400 font-semibold bg-emerald-500/10 px-1.5 py-0.5 rounded';
    }
    if (low.includes('columnar scan') || low.includes('columnarscan')) {
      return 'text-sky-400 font-semibold bg-sky-500/10 px-1.5 py-0.5 rounded';
    }
    if (low.includes('idx_products_scann') || low.includes('idx_products_bm25')) {
      return 'text-violet-400 font-semibold bg-violet-500/10 px-1.5 py-0.5 rounded';
    }
    return 'text-zinc-300';
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0c0c0f] shadow-2xl transition-all">
      <div className="max-w-[1600px] mx-auto px-6 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              <Terminal className="w-4 h-4 text-blue-500" />
              AlloyDB Express SQL &amp; EXPLAIN Inspector
            </div>
            <div className="flex items-center bg-zinc-100 dark:bg-zinc-900 p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <button
                onClick={() => setTab('sql')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  tab === 'sql'
                    ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Code2 className="w-3.5 h-3.5 inline mr-1" />
                Live SQL
              </button>
              <button
                onClick={() => setTab('explain')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  tab === 'explain'
                    ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Cpu className="w-3.5 h-3.5 inline mr-1" />
                EXPLAIN Plan {explain.length > 0 ? `(${explain.length} lines)` : ''}
              </button>
            </div>
            {serverMs !== null && (
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                DB Server: {serverMs} ms
              </span>
            )}
            {wallMs !== null && (
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                End-to-End: {wallMs} ms
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              onClick={onClose}
              aria-label="Close SQL Inspector"
              className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-2.5 max-h-56 overflow-y-auto rounded-lg bg-[#09090b] border border-zinc-800 p-3.5 font-mono text-xs leading-relaxed">
          {tab === 'sql' ? (
            <pre className="text-zinc-200 whitespace-pre-wrap break-words">{sql}</pre>
          ) : explain.length > 0 ? (
            <div className="flex flex-col gap-0.5">
              {explain.map((line, i) => (
                <div key={i} className={`whitespace-pre-wrap ${highlightExplainLine(line)}`}>
                  {line}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-zinc-500 italic">
              No EXPLAIN plan captured for this query yet. Run a Search, Smart Batching, or Iceberg Benchmark query to view live planner nodes.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
