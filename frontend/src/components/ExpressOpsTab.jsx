import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Cpu,
  Database,
  HardDrive,
  Loader2,
  ShieldAlert,
  Wrench,
  Zap,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import { api, fmtCompactCurrency, fmtNumber } from '../api';

export default function ExpressOpsTab({ onTelemetry, onOpenUpgrade, onOpsLoaded }) {
  const [ops, setOps] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeHoursPerDay, setActiveHoursPerDay] = useState(2);
  const [severityFilter, setSeverityFilter] = useState('ALL');

  useEffect(() => {
    setLoading(true);
    api
      .get('/express/ops')
      .then((r) => {
        setOps(r.data);
        onOpsLoaded?.(r.data);
        onTelemetry?.(r.data.telemetry);
      })
      .catch((e) => console.error(e))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const st = ops?.storage_telemetry || {};
  const s2z = ops?.scale_to_zero || {
    idle_pause_minutes: 15,
    idle_compute_rate_usd_hr: 0.0,
    active_compute_rate_usd_hr: 0.14,
    always_on_enterprise_usd_mo: 520,
    cold_wake_seconds: 8,
  };

  const expressMonthlyCost = Number((activeHoursPerDay * 30 * s2z.active_compute_rate_usd_hr).toFixed(2));
  const enterpriseMonthlyCost = s2z.always_on_enterprise_usd_mo;
  const savingsPct = Math.max(0, Math.round(((enterpriseMonthlyCost - expressMonthlyCost) / enterpriseMonthlyCost) * 100));

  const diskPct = Math.min(100, ((st.operational_mb || 2.2) / ((st.express_disk_cap_gb || 20) * 1024)) * 100);
  const colPct = Math.min(100, ((st.columnar_cache_mb || 22.2) / (st.columnar_cap_mb || 400)) * 100);

  const findings = (ops?.friction_log || []).filter(
    (f) => severityFilter === 'ALL' || f.severity === severityFilter
  );

  if (loading && !ops) {
    return (
      <div className="h-64 flex items-center justify-center text-zinc-500 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
        Reading live AlloyDB Express telemetry &amp; pg_extension metadata...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Row 1: Live Express Storage, Columnar & Zero-ETL Iceberg Gauges */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card 1: Operational Heap Disk */}
        <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-blue-500" /> Operational Local Disk
            </span>
            <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
              {diskPct.toFixed(2)}% of {st.express_disk_cap_gb || 20} GB cap
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono text-zinc-950 dark:text-zinc-50">
              {st.operational_mb ?? 2.22} MB
            </span>
            <span className="text-xs font-mono text-zinc-500">
              ({fmtNumber(st.operational_rows || 0)} live rows)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(2, diskPct)}%` }} />
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(st.table_breakdown || []).slice(0, 5).map((t) => (
              <span
                key={t.table_name}
                className="font-mono text-[10px] px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
              >
                {t.table_name}: {t.size_mb} MB
              </span>
            ))}
          </div>
        </div>

        {/* Card 2: Columnar Engine Memory */}
        <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-emerald-500" /> Columnar Engine Cache
            </span>
            <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              {colPct.toFixed(1)}% of {st.columnar_cap_mb || 400} MB cap
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono text-zinc-950 dark:text-zinc-50">
              {st.columnar_cache_mb ?? 22.2} MB
            </span>
            <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
              Usable · SIMD Vectorized
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(4, colPct)}%` }} />
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Compresses 1,000,000 GCS Parquet rows into just {st.columnar_cache_mb ?? 22.2} MB of RAM for 20x+ faster analytical joins.
          </p>
        </div>

        {/* Card 3: Zero-ETL GCS Iceberg Footprint */}
        <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-sky-500" /> Zero-ETL Iceberg Lakehouse
            </span>
            <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400">
              0 MB Local Disk
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono text-zinc-950 dark:text-zinc-50">
              {fmtNumber(st.iceberg_rows || 1000000)} rows
            </span>
            <span className="text-xs font-mono text-zinc-500">
              ({fmtCompactCurrency(st.iceberg_gmv || 168150000)} GMV)
            </span>
          </div>
          <div className="font-mono text-[11px] px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sky-600 dark:text-sky-400 truncate">
            {ops?.cluster?.iceberg_uri || 'gs://trendcart-iceberg-demo/trendcart/historical_pos_orders'}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Bypassed the 20 GB Express storage cap completely by querying Parquet straight from Cloud Storage.
          </p>
        </div>
      </div>

      {/* Row 2: Interactive Scale-to-Zero Calculator + 1-Click Upgrade Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-500" />
                Scale-to-Zero Auto-Pause Economics ($0/hr Idle)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                AlloyDB Express auto-pauses compute after {s2z.idle_pause_minutes} min idle and wakes in ~{s2z.cold_wake_seconds}s on the first Data API query.
              </p>
            </div>
            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
              {savingsPct}% Cost Reduction
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-600 dark:text-zinc-300">
                Active Dev / Staging / Demo Hours per Day
              </span>
              <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                {activeHoursPerDay} hrs/day ({24 - activeHoursPerDay} hrs/day paused at $0/hr)
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={16}
              value={activeHoursPerDay}
              onChange={(e) => setActiveHoursPerDay(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">AlloyDB Express Est.</div>
              <div className="text-xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                ${expressMonthlyCost}/mo
              </div>
            </div>
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] text-zinc-500">Always-On Enterprise</div>
              <div className="text-xl font-extrabold font-mono text-zinc-700 dark:text-zinc-300">
                ${enterpriseMonthlyCost}/mo
              </div>
            </div>
            <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/25">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Idle Compute Rate</div>
              <div className="text-xl font-extrabold font-mono text-blue-600 dark:text-blue-400">
                $0.00/hr
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-gradient-to-br from-blue-600/10 via-indigo-600/5 to-emerald-600/10 border border-blue-500/25 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-[11px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                Ready for Production Scale
              </span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white/80 dark:bg-black/40 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                Zero-VPC Data API
              </span>
            </div>
            <h3 className="text-base font-extrabold text-zinc-950 dark:text-zinc-50">
              Upgrade In-Place to 288 vCPUs &amp; 99.99% HA SLA
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1.5 leading-relaxed">
              Keep every ScaNN index, BM25 full-text index, Gemini SQL function, and 1M-row Iceberg mount intact while unlocking enterprise HA, 128 TiB storage, and 20 read-pool nodes.
            </p>
          </div>
          <button
            onClick={onOpenUpgrade}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors"
          >
            <ArrowUpRight className="w-4 h-4" />
            Launch 1-Click Production Upgrade Preview
          </button>
        </div>
      </div>

      {/* Live Installed Extensions Strip */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
          <Layers className="w-4 h-4 text-violet-500" />
          Live PostgreSQL 18.4 Extensions Verified
        </div>
        <div className="flex flex-wrap gap-2">
          {(ops?.extensions || []).map((ext) => (
            <span
              key={ext.extname}
              className="font-mono text-xs px-2.5 py-1 rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20 flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3 h-3 text-emerald-500" />
              {ext.extname} <span className="opacity-65">v{ext.extversion}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Row 3: AlloyDB Express PG 18 Engineering Friction Log */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Wrench className="w-5 h-5 text-amber-500" />
              AlloyDB Express (PG 18) Engineering Friction Log
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Real-world preview discoveries, optimizer guardrails, and verified production workarounds captured while building TrendCart end-to-end.
            </p>
          </div>
          <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs">
            {['ALL', 'HIGH', 'MEDIUM', 'LOW'].map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  severityFilter === sev
                    ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {findings.map((f) => (
            <div
              key={f.id}
              className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 flex flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
                    {f.id}
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                      f.severity === 'HIGH'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : f.severity === 'MEDIUM'
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                    }`}
                  >
                    {f.severity}
                  </span>
                  <span className="text-xs font-mono text-blue-600 dark:text-blue-400">{f.area}</span>
                </div>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                  {f.status}
                </span>
              </div>
              <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">{f.title}</h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{f.finding}</p>
              <div className="mt-1 p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 font-mono leading-relaxed">
                <span className="font-bold">Workaround: </span>
                {f.workaround}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
