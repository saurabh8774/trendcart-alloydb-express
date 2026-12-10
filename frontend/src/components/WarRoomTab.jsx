import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import {
  Sparkles,
  Database,
  Search,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Rocket,
  AlertTriangle,
} from 'lucide-react';
import { api, fmtCurrency, fmtNumber } from '../api';

const ALERT_CASES = [
  {
    id: 1,
    sku: 'TRL-GTX-400',
    title: 'AeroTrail GTX-400 Stability Runner',
    tag: '23% Return Spike + Low Stock',
    tone: 'rose',
    desc: 'High Iceberg return rate ("Too Small") + surging live velocity with only 38 units left.',
  },
  {
    id: 3,
    sku: 'BAG-TSA-40L',
    title: 'NomadPack TSA-40L Carry-On Pro',
    tag: 'Viral Stockout Critical',
    tone: 'amber',
    desc: 'TikTok demand surge with only 24 units left — needs immediate substitute promotion.',
  },
  {
    id: 6,
    sku: 'COF-BAR-15',
    title: 'Monolith BAR-15 Espresso Press',
    tag: '28% Quality Defect Surge',
    tone: 'rose',
    desc: 'Recent Iceberg return jump ("Leaking Gasket") — diagnose reviews & pivot to reliable substitute.',
  },
];

export default function WarRoomTab({ initialProductId, onTelemetry, onActionSaved }) {
  const [selectedId, setSelectedId] = useState(initialProductId || 1);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [actions, setActions] = useState([]);
  const [error, setError] = useState('');

  const loadActions = () => {
    api
      .get('/warroom/actions')
      .then((r) => setActions(r.data.actions || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadActions();
  }, []);

  useEffect(() => {
    if (initialProductId) setSelectedId(initialProductId);
  }, [initialProductId]);

  const executePipeline = async (pid = selectedId) => {
    setRunning(true);
    setError('');
    setSavedNotice('');
    try {
      const r = await api.post('/warroom/run', { product_id: Number(pid) });
      setResult(r.data);
      onTelemetry?.(r.data.telemetry);
    } catch (e) {
      setError(e.response?.data?.detail || e.message);
    } finally {
      setRunning(false);
    }
  };

  const handlePublishAction = async () => {
    if (!result) return;
    setSaving(true);
    try {
      const topSub = result.stage_3_substitute?.top_substitute;
      await api.post('/warroom/actions', {
        product_id: result.product.product_id,
        action_type: 'MERCH_WAR_ROOM_PLAYBOOK',
        title: `Mitigation Plan for ${result.product.sku_code} → Promote ${topSub?.sku_code || 'Substitute'}`,
        generated_copy: result.stage_4_act.action_plan,
        substitute_sku: topSub?.sku_code || null,
      });
      setSavedNotice('Published action persisted to AlloyDB Express ai_merch_actions table!');
      loadActions();
      onActionSaved?.();
    } catch (e) {
      setError(e.response?.data?.detail || e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Hero Selector */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Rocket className="w-5 h-5 text-emerald-500" />
              TrendCart Autonomous War Room — Best Combo (Iceberg + AI Functions + Hybrid AI Search)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              One click orchestrates all 3 AlloyDB Express pillars end-to-end: Detect in GCS Iceberg → Diagnose via in-SQL Gemini → Substitute via ScaNN + BM25 + <code>ai.rank()</code> → Act via <code>ai.generate()</code>.
            </p>
          </div>
          <button
            onClick={() => executePipeline(selectedId)}
            disabled={running}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition-colors shadow-sm disabled:opacity-50"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {running ? 'Running All 4 Stages in AlloyDB...' : 'Run 4-Stage Combo Pipeline'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {ALERT_CASES.map((c) => {
            const active = selectedId === c.id;
            return (
              <button
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`text-left p-4 rounded-xl border transition-all ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-blue-500/40'
                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                    {c.sku}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded ${
                      c.tone === 'rose'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {c.tag}
                  </span>
                </div>
                <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50 mt-1">{c.title}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{c.desc}</div>
              </button>
            );
          })}
        </div>

        {!ALERT_CASES.some((c) => c.id === Number(selectedId)) && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-500/30 text-xs text-blue-700 dark:text-blue-300">
            <span>
              Custom SKU selected from catalog: <strong className="font-mono">Product #{selectedId}</strong>
              {result?.product?.product_id === Number(selectedId) ? ` (${result.product.sku_code} — ${result.product.name})` : ''}
            </span>
            <button
              onClick={() => setSelectedId(1)}
              className="underline hover:text-blue-500"
            >
              Reset to hero SKU
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-300 rounded-xl p-4 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {running && (
        <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
          <div className="text-base font-bold text-zinc-950 dark:text-zinc-50">
            Orchestrating 4-Stage AlloyDB Express Pipeline...
          </div>
          <div className="text-xs font-mono text-zinc-500 max-w-xl">
            Stage 1: GCS Iceberg + Live Join Forecast → Stage 2: In-SQL ai.analyze_sentiment / ai.classify / ai.extract / ai.summarize → Stage 3: ScaNN + BM25 + ai.rank() Substitute → Stage 4: ai.generate() Playbook
          </div>
        </div>
      )}

      {/* 4-Stage Result Grid */}
      {result && !running && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Stage 1: Detect (Iceberg + Live Join + Forecast) */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                <Database className="w-4 h-4" /> Stage 1 · Detect (Direct Iceberg + Forecast)
              </span>
              <span className="font-mono text-xs text-zinc-500">{result.product.sku_code}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-[11px] text-zinc-500">Iceberg 18m Revenue</div>
                <div className="text-base font-bold font-mono text-zinc-950 dark:text-zinc-50">
                  {fmtCurrency(result.stage_1_detect.iceberg_stats.hist_revenue)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-[11px] text-zinc-500">Iceberg Return Rate</div>
                <div className="text-base font-bold font-mono text-rose-500">
                  {result.stage_1_detect.iceberg_stats.hist_return_pct}% (
                  {result.stage_1_detect.iceberg_stats.top_return_reason})
                </div>
              </div>
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-[11px] text-zinc-500">Live Stock Remaining</div>
                <div className="text-base font-bold font-mono text-amber-500">
                  {fmtNumber(result.product.stock_qty)} units
                </div>
              </div>
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <div className="text-[11px] text-zinc-500">14d Forecast / Runway</div>
                <div className="text-base font-bold font-mono text-emerald-500">
                  {result.stage_1_detect.forecast.total_14d_predicted_units} u ·{' '}
                  {result.stage_1_detect.forecast.days_until_stockout
                    ? `${result.stage_1_detect.forecast.days_until_stockout}d left`
                    : '>14d'}
                </div>
              </div>
            </div>
          </div>

          {/* Stage 2: Diagnose (In-SQL AI Functions) */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" /> Stage 2 · Diagnose (5 In-SQL AI Functions)
              </span>
              <div className="flex gap-1.5 font-mono text-[11px]">
                {Object.entries(result.stage_2_diagnose.sentiment_breakdown || {}).map(([k, v]) => (
                  <span key={k} className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">
                    {k}: {v}
                  </span>
                ))}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs font-medium text-amber-800 dark:text-amber-300">
              <span className="font-mono uppercase text-[10px] block mb-0.5 opacity-80">
                ai.generate() Storefront Banner
              </span>
              &ldquo;{result.stage_2_diagnose.storefront_banner}&rdquo;
            </div>
            <div className="text-xs text-zinc-600 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
              {result.stage_2_diagnose.review_summary}
            </div>
          </div>

          {/* Stage 3: Recommend Substitute (Hybrid ScaNN + BM25 + ai.rank) */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
              <Search className="w-4 h-4" /> Stage 3 · Substitute Search (ScaNN + BM25 + ai.rank())
            </span>
            <div className="flex flex-col gap-2.5">
              {(result.stage_3_substitute.recommended_substitutes || []).map((sub, i) => (
                <div
                  key={sub.product_id}
                  className={`p-3.5 rounded-lg border ${
                    i === 0
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                      #{i + 1} · {sub.sku_code}
                    </span>
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold">
                        ai.rank: {sub.substitute_rank_score}/10
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {sub.stock_qty} in stock
                      </span>
                    </div>
                  </div>
                  <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50 mt-1">
                    {sub.image_emoji} {sub.name} ({fmtCurrency(sub.price)})
                  </div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 line-clamp-2">
                    {sub.description}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Stage 4: Act (ai.generate Playbook + Operational Write) */}
          <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> Stage 4 · Executive Action Plan (In-SQL ai.generate())
              </span>
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 whitespace-pre-line leading-relaxed">
                {result.stage_4_act.action_plan}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              {savedNotice ? (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> {savedNotice}
                </span>
              ) : (
                <span className="text-xs text-zinc-500">
                  Persists directly to operational AlloyDB table <code>ai_merch_actions</code>.
                </span>
              )}
              <button
                onClick={handlePublishAction}
                disabled={saving}
                className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Approve &amp; Publish to AlloyDB
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Published Operational Actions Log */}
      {actions.length > 0 && (
        <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 mb-3">
            Published Merchandising Actions (<code className="font-mono text-xs text-blue-500">ai_merch_actions</code> in AlloyDB Express)
          </h3>
          <div className="flex flex-col gap-2.5">
            {actions.map((a) => (
              <div
                key={a.action_id}
                className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold">
                      {a.status}
                    </span>
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">{a.title}</span>
                  </div>
                  <span className="font-mono text-zinc-500">
                    {a.created_at ? format(new Date(a.created_at), 'MMM dd, yyyy') : ''}
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5 whitespace-pre-line line-clamp-3">
                  {a.generated_copy}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
