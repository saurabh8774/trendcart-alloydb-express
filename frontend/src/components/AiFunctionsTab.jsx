import React, { useEffect, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import { format } from 'date-fns';
import {
  Sparkles,
  Zap,
  Gauge,
  MessageSquarePlus,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  Tags,
  Layers,
} from 'lucide-react';
import { api, fmtCurrency } from '../api';

const RULE_PRESETS = [
  { label: 'TSA Carry-On Compliant', rule: 'Is this product suitable for TSA airline carry-on travel?', category: 'Travel & Carry' },
  { label: 'Eco / Organic / Sustainable', rule: 'Is this item marketed as organic, recycled, or eco-friendly sustainable gear?', category: 'All' },
  { label: 'Cold-Weather Trail Ready', rule: 'Is this product designed for wet, rainy, or freezing mountain trail conditions?', category: 'All' },
  { label: 'Minimalist Coffee Gift', rule: 'Would this product make an ideal minimalist gift for a specialty coffee enthusiast?', category: 'Home & Coffee' },
];

const HERO_SKUS = [
  { id: 1, label: 'TRL-GTX-400 — AeroTrail Stability Runner (Sizing Issue!)' },
  { id: 6, label: 'COF-BAR-15 — Monolith Espresso Press (Gasket Leak Defect!)' },
  { id: 3, label: 'BAG-TSA-40L — NomadPack Carry-On Pro (Viral Hit!)' },
  { id: 2, label: 'TRL-WIDE-410 — TerraGlide Wide-Toe Runner (True to Size)' },
  { id: 8, label: 'TCH-IPX7-20 — PulseWave IPX7 Solar Speaker' },
];

export default function AiFunctionsTab({ categories, darkMode, initialProductId, onTelemetry, onSelectProduct }) {
  // Section A: ai.if() + Smart Batching
  const [rulePrompt, setRulePrompt] = useState(RULE_PRESETS[0].rule);
  const [ruleCategory, setRuleCategory] = useState(RULE_PRESETS[0].category);
  const [smartBatching, setSmartBatching] = useState(true);
  const [colLoading, setColLoading] = useState(false);
  const [colData, setColData] = useState(null);
  const [benchLoading, setBenchLoading] = useState(false);
  const [benchData, setBenchData] = useState(null);

  // Section B: Review Intelligence (5 AI Functions in SQL)
  const [selectedSku, setSelectedSku] = useState(initialProductId || 1);
  const [revLoading, setRevLoading] = useState(false);
  const [revData, setRevData] = useState(null);

  // Section C: Category Executive Briefings via ai.agg_summarize() GROUP BY category
  const [aggLoading, setAggLoading] = useState(false);
  const [aggData, setAggData] = useState(null);

  useEffect(() => {
    if (initialProductId) {
      setSelectedSku(initialProductId);
    }
  }, [initialProductId]);

  // Live Review Simulator
  const [newRating, setNewRating] = useState(2);
  const [newReviewText, setNewReviewText] = useState(
    'Love the Vibram grip in rain, but the toe box runs half a size too small and gave me a blister on mile 5.'
  );
  const [submittingRev, setSubmittingRev] = useState(false);
  const [liveSubmitted, setLiveSubmitted] = useState(null);
  const [errMsg, setErrMsg] = useState('');

  const runCollection = async (override = {}) => {
    setColLoading(true);
    setErrMsg('');
    try {
      const res = await api.post('/ai/semantic-collection', {
        rule_prompt: override.rule ?? rulePrompt,
        category: (override.category ?? ruleCategory) === 'All' ? null : (override.category ?? ruleCategory),
        smart_batching: override.smartBatching ?? smartBatching,
        limit: 12,
      });
      setColData(res.data);
      onTelemetry?.(res.data.telemetry);
    } catch (e) {
      setErrMsg(e.response?.data?.detail || e.message);
    } finally {
      setColLoading(false);
    }
  };

  const runBenchmark = async () => {
    setBenchLoading(true);
    setErrMsg('');
    try {
      const res = await api.post('/ai/benchmark-batching', {
        rule_prompt: rulePrompt,
        sample_size: 8,
      });
      setBenchData(res.data);
      onTelemetry?.(res.data.telemetry);
    } catch (e) {
      setErrMsg(e.response?.data?.detail || e.message);
    } finally {
      setBenchLoading(false);
    }
  };

  const runCategoryBriefings = async () => {
    setAggLoading(true);
    setErrMsg('');
    try {
      const res = await api.post('/ai/category-briefings');
      setAggData(res.data);
      onTelemetry?.(res.data.telemetry);
    } catch (e) {
      setErrMsg(e.response?.data?.detail || e.message);
    } finally {
      setAggLoading(false);
    }
  };

  const runReviewIntel = async (pid = selectedSku) => {
    setRevLoading(true);
    setErrMsg('');
    try {
      const res = await api.post('/ai/review-intelligence', { product_id: Number(pid) });
      setRevData(res.data);
      onTelemetry?.(res.data.telemetry);
    } catch (e) {
      setErrMsg(e.response?.data?.detail || e.message);
    } finally {
      setRevLoading(false);
    }
  };

  const handleSubmitLiveReview = async (e) => {
    e.preventDefault();
    if (!newReviewText.trim()) return;
    setSubmittingRev(true);
    setErrMsg('');
    try {
      const res = await api.post('/reviews', {
        product_id: Number(selectedSku),
        shopper_id: 1,
        rating: Number(newRating),
        review_text: newReviewText.trim(),
      });
      setLiveSubmitted(res.data.review);
      onTelemetry?.(res.data.telemetry);
    } catch (err) {
      setErrMsg(err.response?.data?.detail || err.message);
    } finally {
      setSubmittingRev(false);
    }
  };

  const sentimentChartOption = revData
    ? {
        backgroundColor: 'transparent',
        tooltip: {
          trigger: 'axis',
          backgroundColor: 'rgba(255,255,255,0.96)',
          borderColor: '#e4e4e7',
          textStyle: { color: '#09090b', fontFamily: 'DM Sans, sans-serif' },
        },
        grid: { left: 48, right: 24, top: 20, bottom: 32 },
        xAxis: {
          type: 'category',
          data: Object.keys(revData.category_breakdown || {}),
          axisLabel: { color: darkMode ? '#a1a1aa' : '#71717a', fontSize: 12 },
        },
        yAxis: {
          type: 'value',
          minInterval: 1,
          axisLabel: { color: darkMode ? '#a1a1aa' : '#71717a' },
          splitLine: { lineStyle: { color: darkMode ? '#27272a' : '#f4f4f5' } },
        },
        series: [
          {
            name: 'Classified Reviews (ai.classify)',
            type: 'bar',
            barMaxWidth: 46,
            data: Object.values(revData.category_breakdown || {}),
            itemStyle: { color: '#3b82f6', borderRadius: [6, 6, 0, 0] },
          },
        ],
      }
    : null;

  return (
    <div className="flex flex-col gap-6">
      {errMsg && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-300 rounded-xl p-4 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {errMsg}
        </div>
      )}

      {/* SECTION A: Dynamic Semantic Merchandising with ai.if() + Smart Batching */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Zap className="w-5 h-5 text-emerald-500" />
              1. Dynamic Semantic Collection Builder — <code className="text-blue-500">ai.if()</code> + PG 18 Smart Batching
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Filter live catalog tables using any natural-language business rule right in SQL. PG 18 Smart Batching compiles scalar <code>ai.if()</code> into <code>Custom Scan (AIFunctionApply)</code>.
            </p>
          </div>
          <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer">
            <input
              type="checkbox"
              checked={smartBatching}
              onChange={(e) => setSmartBatching(e.target.checked)}
              className="accent-emerald-500"
            />
            Smart Batching (<code className="font-mono">enable_ai_function_acceleration</code>)
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 relative z-20">
          <div className="lg:col-span-6">
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              Natural-Language Merchandising Rule (<code className="font-mono">ai.if()</code> predicate)
            </label>
            <input
              type="text"
              value={rulePrompt}
              onChange={(e) => setRulePrompt(e.target.value)}
              className="w-full bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3.5 py-2 text-sm text-zinc-950 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-zinc-500 mb-1">Category Scope</label>
            <select
              value={ruleCategory}
              onChange={(e) => setRuleCategory(e.target.value)}
              className="w-full bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-950 dark:text-zinc-100"
            >
              <option value="All">All Categories</option>
              {(categories || []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-4 flex items-end gap-2">
            <button
              onClick={() => runCollection()}
              disabled={colLoading || benchLoading}
              className="flex-1 flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              {colLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Run ai.if() Query
            </button>
            <button
              onClick={runBenchmark}
              disabled={colLoading || benchLoading}
              className="flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-white text-xs font-medium px-3.5 py-2.5 rounded-lg border border-zinc-700 transition-colors disabled:opacity-50"
            >
              {benchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gauge className="w-3.5 h-3.5 text-emerald-400" />}
              Benchmark ON vs OFF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">Rules:</span>
          {RULE_PRESETS.map((p, i) => (
            <button
              key={i}
              disabled={colLoading}
              onClick={() => {
                setRulePrompt(p.rule);
                setRuleCategory(p.category);
              }}
              className="text-xs px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Benchmark Comparison Result + Visual Speed Race Bar */}
        {benchData && (() => {
          const onMs = Number(benchData.smart_batching_on.server_ms || 1);
          const offMs = Number(benchData.smart_batching_off.server_ms || 1);
          const maxMs = Math.max(onMs, offMs, 1);
          const onPct = Math.max(12, Math.round((onMs / maxMs) * 100));
          const offPct = Math.max(12, Math.round((offMs / maxMs) * 100));
          return (
            <div className="flex flex-col gap-4 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800">
              {/* Visual Speed Race Bar */}
              <div className="flex flex-col gap-2.5 p-3.5 rounded-lg bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
                    <Gauge className="w-4 h-4 text-emerald-500" />
                    PG 18 Smart Batching Race ({benchData.sample_size} Catalog Rows)
                  </span>
                  <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    {benchData.speedup_factor}x Faster · Custom Scan (AIFunctionApply)
                  </span>
                </div>
                <div className="flex flex-col gap-2 text-xs font-mono">
                  <div className="flex items-center gap-3">
                    <span className="w-40 text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                      Smart Batching ON
                    </span>
                    <div className="flex-1 h-4 rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700"
                        style={{ width: `${onPct}%` }}
                      />
                    </div>
                    <span className="w-16 text-right font-bold text-emerald-600 dark:text-emerald-400">
                      {(onMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-40 text-amber-600 dark:text-amber-400 font-semibold truncate">
                      Row-by-Row OFF
                    </span>
                    <div className="flex-1 h-4 rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-700"
                        style={{ width: `${offPct}%` }}
                      />
                    </div>
                    <span className="w-16 text-right font-bold text-amber-600 dark:text-amber-400">
                      {(offMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <Cpu className="w-4 h-4" /> Smart Batching ON ({benchData.sample_size} rows)
                    </span>
                    <span className="font-mono text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                      {(onMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                  <pre className="mt-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 bg-white/80 dark:bg-black/40 p-2.5 rounded overflow-x-auto">
                    {benchData.smart_batching_on.explain.join('\n')}
                  </pre>
                </div>
                <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      Row-by-Row OFF ({benchData.sample_size} rows) · {benchData.speedup_factor}x slower
                    </span>
                    <span className="font-mono text-sm font-extrabold text-amber-600 dark:text-amber-400">
                      {(offMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                  <pre className="mt-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 bg-white/80 dark:bg-black/40 p-2.5 rounded overflow-x-auto">
                    {benchData.smart_batching_off.explain.join('\n')}
                  </pre>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Semantic Collection Output */}
        {colData && (
          <div className="flex flex-col gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                {colData.matches.length} Matching SKUs Curated in SQL
              </div>
              <div className="flex items-center gap-2 font-mono text-xs">
                {colData.planner_uses_aifunctionapply && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-semibold">
                    EXPLAIN: Custom Scan (AIFunctionApply)
                  </span>
                )}
                <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                  {(colData.telemetry.server_ms / 1000).toFixed(2)}s
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {colData.matches.map((m) => (
                <div
                  key={m.product_id}
                  onClick={() => onSelectProduct(m.product_id)}
                  className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/40 hover:border-blue-500/50 cursor-pointer transition-all"
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">{m.sku_code}</span>
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">{fmtCurrency(m.price)}</span>
                  </div>
                  <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 mt-1">
                    {m.image_emoji} {m.name}
                  </div>
                  <div className="text-xs text-zinc-500 mt-1 line-clamp-2">{m.description}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* SECTION B: Multi-Function In-SQL Review Intelligence */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Tags className="w-5 h-5 text-blue-500" />
              2. In-SQL Review Intelligence Pipeline
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Runs <code>ai.analyze_sentiment()</code>, <code>ai.classify()</code>, <code>ai.extract()</code>, <code>ai.summarize()</code>, and <code>ai.generate()</code> directly on AlloyDB Express tables.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 relative z-20">
            <select
              value={selectedSku}
              onChange={(e) => setSelectedSku(Number(e.target.value))}
              className="bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-2 text-xs font-medium text-zinc-900 dark:text-zinc-100"
            >
              {!HERO_SKUS.some((s) => s.id === Number(selectedSku)) && (
                <option value={selectedSku}>
                  {revData?.product
                    ? `${revData.product.sku_code} — ${revData.product.name}`
                    : `Product #${selectedSku} (Selected)`}
                </option>
              )}
              {HERO_SKUS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <button
              onClick={() => runReviewIntel(selectedSku)}
              disabled={revLoading}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              {revLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {revLoading ? 'Running 5 SQL AI Functions...' : 'Run 5 AI Functions in SQL'}
            </button>
          </div>
        </div>

        {revData && (
          <div className="flex flex-col gap-5">
            {/* Storefront Banner (ai.generate) + Review Summary (ai.summarize) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/40">
                <div className="font-mono text-[11px] font-semibold uppercase text-amber-700 dark:text-amber-400 mb-1.5">
                  ai.generate() · Auto-Generated Storefront Advisory Banner
                </div>
                <p className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 leading-relaxed">
                  &ldquo;{revData.storefront_banner}&rdquo;
                </p>
              </div>
              <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-800/40">
                <div className="font-mono text-[11px] font-semibold uppercase text-blue-700 dark:text-blue-400 mb-1.5">
                  ai.summarize() · Aggregated Shopper Takeaway
                </div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-line leading-relaxed">
                  {revData.review_summary}
                </p>
              </div>
            </div>

            {/* 1 Chart Per Row: Classification Breakdown */}
            {sentimentChartOption && (
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    ai.classify() Issue Topic Distribution · {revData.product.sku_code}
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    {Object.entries(revData.sentiment_breakdown || {}).map(([k, v]) => (
                      <span
                        key={k}
                        className={`px-2 py-0.5 rounded ${
                          k === 'positive'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : k === 'negative'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {k}: {v}
                      </span>
                    ))}
                  </div>
                </div>
                <ReactECharts option={sentimentChartOption} style={{ height: 220 }} />
              </div>
            )}

            {/* Row-by-Row Enriched Reviews Table */}
            <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 text-xs uppercase tracking-wider">
                    <th className="py-2.5 px-4">Shopper &amp; Review</th>
                    <th className="py-2.5 px-3">ai.analyze_sentiment</th>
                    <th className="py-2.5 px-3">ai.classify</th>
                    <th className="py-2.5 px-4">ai.extract (JSON)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {(revData.enriched_reviews || []).map((r) => (
                    <tr key={r.review_id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors">
                      <td className="py-3 px-4 max-w-md">
                        <div className="flex items-center gap-2 text-xs text-zinc-500 mb-0.5">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">{r.shopper_name}</span>
                          <span className="text-amber-500">{'★'.repeat(r.rating)}</span>
                          <span className="font-mono text-[11px]">
                            {r.created_at ? format(new Date(r.created_at), 'MMM dd, yyyy') : ''}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                          {r.review_text}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`font-mono text-xs px-2 py-0.5 rounded font-medium ${
                            r.sentiment === 'positive'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : r.sentiment === 'negative'
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {r.sentiment}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                          {r.issue_category}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-zinc-600 dark:text-zinc-300 max-w-xs">
                        {r.extracted_parsed && typeof r.extracted_parsed === 'object' ? (
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(r.extracted_parsed).map(([k, v]) => (
                              <span
                                key={k}
                                className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700"
                              >
                                <span className="text-zinc-400">{k}:</span> {String(v)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          String(r.extracted_json || '')
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Live Review Simulator */}
        <form
          onSubmit={handleSubmitLiveReview}
          className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 flex flex-col gap-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            <MessageSquarePlus className="w-4 h-4 text-blue-500" />
            Live Review Simulator — Write to AlloyDB &amp; Trigger Instant In-SQL AI Enrichment
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-2">
              <select
                value={newRating}
                onChange={(e) => setNewRating(Number(e.target.value))}
                className="w-full bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm text-amber-500 font-mono"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {'★'.repeat(n)} ({n}/5)
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-8">
              <input
                type="text"
                value={newReviewText}
                onChange={(e) => setNewReviewText(e.target.value)}
                placeholder="Type a new customer review to test live SQL INSERT + ai.analyze_sentiment + ai.classify + ai.extract..."
                className="w-full bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-700 rounded-lg px-3.5 py-2 text-sm text-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={submittingRev}
                className="w-full flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                {submittingRev ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Post & Enrich'}
              </button>
            </div>
          </div>

          {liveSubmitted && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-300 font-mono">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>Saved Review #{liveSubmitted.review_id} →</span>
              <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10">
                sentiment: {liveSubmitted.ai_sentiment}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10">
                category: {liveSubmitted.ai_category}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10">
                extracted: {JSON.stringify(liveSubmitted.ai_extracted)}
              </span>
            </div>
          )}
        </form>
      </div>

      {/* SECTION C: Native Aggregate Summarization via ai.agg_summarize() GROUP BY category */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Layers className="w-5 h-5 text-violet-500" />
              3. Category Executive Briefings — <code className="text-violet-500">ai.agg_summarize()</code> +{' '}
              <code className="text-blue-500">GROUP BY category</code>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Native PostgreSQL aggregate AI function summarizing all 213 live customer reviews grouped by product category — zero application loops or external summarization pipelines.
            </p>
          </div>
          <button
            onClick={runCategoryBriefings}
            disabled={aggLoading}
            className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
          >
            {aggLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {aggLoading ? 'Running ai.agg_summarize()...' : 'Run ai.agg_summarize() Briefings'}
          </button>
        </div>

        {aggData && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-zinc-500">
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                Synthesized {aggData.total_reviews_summarized} live reviews across {aggData.briefings.length} categories in SQL
              </span>
              <span className="px-2 py-0.5 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20">
                Wall: {(aggData.telemetry.wall_ms / 1000).toFixed(2)}s · Model: {aggData.model_id}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(aggData.briefings || []).map((b) => (
                <div
                  key={b.category}
                  className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-zinc-950 dark:text-zinc-50">{b.category}</span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold">
                      ★ {b.avg_rating} ({b.review_count} revs)
                    </span>
                  </div>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">{b.briefing}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
