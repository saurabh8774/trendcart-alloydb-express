import React, { useEffect, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import { format } from 'date-fns';
import {
  Database,
  Gauge,
  RefreshCw,
  Flame,
  RotateCcw,
  Loader2,
  TrendingUp,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { api, fmtCompactCurrency, fmtCurrency, fmtNumber } from '../api';

const FORECAST_SKUS = [
  { id: 1, label: 'TRL-GTX-400 · AeroTrail Stability Runner (Stockout + 23% Returns)' },
  { id: 3, label: 'BAG-TSA-40L · NomadPack Carry-On Pro (Viral Spike!)' },
  { id: 8, label: 'TCH-IPX7-20 · PulseWave Solar Speaker (Low Stock)' },
  { id: 6, label: 'COF-BAR-15 · Monolith Espresso Press (Return Spike)' },
  { id: 2, label: 'TRL-WIDE-410 · TerraGlide Wide-Toe (Healthy Benchmark)' },
];

export default function IcebergForecastTab({
  darkMode,
  initialProductId,
  onTelemetry,
  onSelectProduct,
  onDataMutated,
}) {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [benchLoading, setBenchLoading] = useState(false);
  const [benchData, setBenchData] = useState(null);

  const [forecastSku, setForecastSku] = useState(initialProductId || 3);
  const [forecastData, setForecastData] = useState(null);
  const [fcLoading, setFcLoading] = useState(false);
  const [spiking, setSpiking] = useState(false);
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const loadOverview = async () => {
    setLoading(true);
    try {
      const r = await api.get('/iceberg/overview');
      setOverview(r.data);
      onTelemetry?.(r.data.telemetry);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadForecast = async (pid = forecastSku) => {
    setFcLoading(true);
    try {
      const r = await api.get(`/iceberg/forecast/${pid}?horizon=14`);
      setForecastData(r.data);
      onTelemetry?.(r.data.telemetry);
    } catch (e) {
      console.error(e);
    } finally {
      setFcLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
    loadForecast(initialProductId || 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialProductId) {
      setForecastSku(initialProductId);
      loadForecast(initialProductId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProductId]);

  const runColumnarBenchmark = async () => {
    setBenchLoading(true);
    try {
      const r = await api.post('/iceberg/benchmark');
      setBenchData(r.data);
      onTelemetry?.(r.data.telemetry);
    } finally {
      setBenchLoading(false);
    }
  };

  const handleRefreshCache = async () => {
    setBenchLoading(true);
    try {
      const r = await api.post('/iceberg/columnar-refresh');
      onTelemetry?.(r.data.telemetry);
      await loadOverview();
    } finally {
      setBenchLoading(false);
    }
  };

  const handleSimulateSpike = async () => {
    setSpiking(true);
    try {
      await api.post('/iceberg/simulate-spike', { product_id: Number(forecastSku), burst_orders: 22 });
      await Promise.all([loadOverview(), loadForecast(forecastSku)]);
      onDataMutated?.();
    } finally {
      setSpiking(false);
    }
  };

  const handleResetSim = async () => {
    setSpiking(true);
    try {
      await api.post('/iceberg/reset-simulation');
      await Promise.all([loadOverview(), loadForecast(forecastSku)]);
      onDataMutated?.();
    } finally {
      setSpiking(false);
    }
  };

  // Chart 1: 18-Month GCS Iceberg Revenue & Return %
  const monthly = overview?.monthly_trend || [];
  const monthlyChartOption = {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      backgroundColor: darkMode ? 'rgba(24,24,27,0.96)' : 'rgba(255,255,255,0.96)',
      borderColor: darkMode ? '#3f3f46' : '#e4e4e7',
      textStyle: { color: darkMode ? '#f4f4f5' : '#09090b', fontFamily: 'DM Sans, sans-serif' },
    },
    legend: {
      top: 0,
      textStyle: { color: darkMode ? '#a1a1aa' : '#52525b', fontSize: 12 },
    },
    grid: { left: 64, right: 56, top: 38, bottom: 32 },
    xAxis: {
      type: 'category',
      data: monthly.map((m) => m.month),
      axisLabel: { color: darkMode ? '#a1a1aa' : '#71717a', fontSize: 11 },
    },
    yAxis: [
      {
        type: 'value',
        name: 'GMV ($)',
        nameTextStyle: { color: darkMode ? '#a1a1aa' : '#71717a', fontSize: 11 },
        axisLabel: {
          color: darkMode ? '#a1a1aa' : '#71717a',
          formatter: (v) => fmtCompactCurrency(v),
        },
        splitLine: { lineStyle: { color: darkMode ? '#27272a' : '#f4f4f5' } },
      },
      {
        type: 'value',
        name: 'Return %',
        max: 15,
        nameTextStyle: { color: '#f43f5e', fontSize: 11 },
        axisLabel: { color: '#f43f5e', formatter: '{value}%' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'Iceberg Historical GMV ($)',
        type: 'bar',
        data: monthly.map((m) => m.revenue),
        itemStyle: { color: '#3b82f6', borderRadius: [4, 4, 0, 0] },
      },
      {
        name: 'Overall Return Rate (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        data: monthly.map((m) => m.return_pct),
        itemStyle: { color: '#f43f5e' },
        lineStyle: { width: 2.5 },
      },
    ],
  };

  // Chart 2: Unified Iceberg History + Live AlloyDB Orders + 14-Day Demand Forecast
  const histDays = forecastData?.history || [];
  const fcDays = forecastData?.forecast || [];
  const allDays = [...histDays.map((h) => h.day), ...fcDays.map((f) => f.day)];
  const histSeries = [...histDays.map((h) => Number(h.units)), ...fcDays.map(() => null)];
  const fcSeries = [
    ...histDays.slice(0, -1).map(() => null),
    histDays.length ? Number(histDays[histDays.length - 1].units) : null,
    ...fcDays.map((f) => Number(f.predicted_units)),
  ];
  const upperSeries = [...histDays.map(() => null), ...fcDays.map((f) => Number(f.upper_bound))];
  const lowerSeries = [...histDays.map(() => null), ...fcDays.map((f) => Number(f.lower_bound))];

  const forecastChartOption = {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      backgroundColor: darkMode ? 'rgba(24,24,27,0.96)' : 'rgba(255,255,255,0.96)',
      borderColor: darkMode ? '#3f3f46' : '#e4e4e7',
      textStyle: { color: darkMode ? '#f4f4f5' : '#09090b', fontFamily: 'DM Sans, sans-serif' },
    },
    legend: {
      top: 0,
      textStyle: { color: darkMode ? '#a1a1aa' : '#52525b', fontSize: 12 },
    },
    grid: { left: 48, right: 28, top: 38, bottom: 32 },
    xAxis: {
      type: 'category',
      data: allDays.map((d) => {
        try {
          return format(new Date(d + 'T00:00:00'), 'MMM dd');
        } catch {
          return d;
        }
      }),
      axisLabel: { color: darkMode ? '#a1a1aa' : '#71717a', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: 'Daily Units',
      nameTextStyle: { color: darkMode ? '#a1a1aa' : '#71717a', fontSize: 11 },
      axisLabel: { color: darkMode ? '#a1a1aa' : '#71717a' },
      splitLine: { lineStyle: { color: darkMode ? '#27272a' : '#f4f4f5' } },
    },
    series: [
      {
        name: 'Iceberg + Live AlloyDB Daily Units',
        type: 'line',
        smooth: true,
        data: histSeries,
        itemStyle: { color: '#3b82f6' },
        lineStyle: { width: 2.5 },
        areaStyle: { color: 'rgba(59, 130, 246, 0.12)' },
      },
      {
        name: '14-Day Demand Forecast (ai.forecast)',
        type: 'line',
        smooth: true,
        data: fcSeries,
        itemStyle: { color: '#10b981' },
        lineStyle: { width: 2.5, type: 'dashed' },
      },
      {
        name: '85% Upper Bound',
        type: 'line',
        smooth: true,
        symbol: 'none',
        data: upperSeries,
        lineStyle: { width: 1, type: 'dotted', color: '#f59e0b' },
      },
      {
        name: '85% Lower Bound',
        type: 'line',
        smooth: true,
        symbol: 'none',
        data: lowerSeries,
        lineStyle: { width: 1, type: 'dotted', color: '#71717a' },
      },
    ],
  };

  // Filtered Risk Radar rows
  const allRadar = overview?.unified_sku_radar || [];
  const filteredRadar = allRadar.filter((r) => riskFilter === 'ALL' || r.risk_status === riskFilter);
  const totalPages = Math.max(1, Math.ceil(filteredRadar.length / pageSize));
  const pagedRadar = filteredRadar.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="flex flex-col gap-6">
      {/* Top Banner: Zero-ETL Iceberg Status + Columnar Benchmark */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Database className="w-5 h-5 text-sky-500" />
              Direct Apache Iceberg Access + AlloyDB Columnar Engine
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 font-mono text-xs">
              <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                URI: {(overview?.iceberg_uri || 'gs://trendcart-iceberg-demo/trendcart/historical_pos_orders').replace(/-\d{8,15}/g, '-demo')}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-semibold">
                Columnar Cache: {overview?.columnar_status?.status || 'Loading...'}
              </span>
              <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400">
                1,000,000 Parquet Rows · 0 MB of Express 20 GB Local Disk Used
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={runColumnarBenchmark}
              disabled={benchLoading}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium px-3.5 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              {benchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gauge className="w-3.5 h-3.5" />}
              Benchmark Direct GCS vs Columnar Engine
            </button>
            <button
              onClick={handleRefreshCache}
              disabled={benchLoading}
              className="flex items-center gap-1.5 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-medium px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${benchLoading ? 'animate-spin' : ''}`} />
              Refresh Cache
            </button>
          </div>
        </div>

        {/* Benchmark Results Card */}
        {benchData && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800">
            <div className="p-4 rounded-lg bg-sky-500/10 border border-sky-500/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  Columnar Engine Cached (ON) · {benchData.speedup_factor}x Faster
                </span>
                <span className="font-mono text-base font-extrabold text-sky-600 dark:text-sky-400">
                  {benchData.columnar_scan.server_ms} ms
                </span>
              </div>
              <pre className="mt-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 bg-white/80 dark:bg-black/40 p-2.5 rounded overflow-x-auto max-h-36">
                {benchData.columnar_scan.explain.slice(0, 10).join('\n')}
              </pre>
            </div>
            <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Direct GCS Streaming Scan (OFF)
                </span>
                <span className="font-mono text-base font-extrabold text-amber-600 dark:text-amber-400">
                  {benchData.direct_scan.server_ms} ms
                </span>
              </div>
              <pre className="mt-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 bg-white/80 dark:bg-black/40 p-2.5 rounded overflow-x-auto max-h-36">
                {benchData.direct_scan.explain.slice(0, 10).join('\n')}
              </pre>
            </div>
          </div>
        )}
      </div>

      {/* CHART 1 (1 Chart Per Row): 18-Month Lakehouse GMV & Return Trend */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              18-Month Lakehouse Revenue &amp; Return Trend (Direct GCS Apache Iceberg)
            </h3>
            <p className="text-xs text-zinc-500">
              Aggregated live across 1,000,000 Parquet rows in Cloud Storage via AlloyDB Columnar Engine.
            </p>
          </div>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-blue-500" />}
        </div>
        <ReactECharts option={monthlyChartOption} style={{ height: 270 }} />
      </div>

      {/* CHART 2 (1 Chart Per Row): Unified Iceberg + Live Demand Forecast (ai.forecast / TimesFM) */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3 relative z-20">
          <div>
            <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              Zero-ETL Demand Forecast — Iceberg History UNION ALL Live AlloyDB Orders (<code className="text-blue-500">ai.forecast()</code>)
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              {forecastData?.forecast_mode === 'timesfm_live'
                ? 'Powered by live Vertex AI TimesFM endpoint registered in AlloyDB.'
                : 'Runs live UNION ALL across GCS Iceberg + AlloyDB live_cart_events with TimesFM ai.forecast() SQL ready (statistical Holt-Winters fallback active while Model Garden TimesFM endpoint is unprovisioned).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={forecastSku}
              onChange={(e) => {
                const pid = Number(e.target.value);
                setForecastSku(pid);
                loadForecast(pid);
              }}
              className="bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100"
            >
              {!FORECAST_SKUS.some((s) => s.id === Number(forecastSku)) && (
                <option value={forecastSku}>
                  {forecastData?.product
                    ? `${forecastData.product.sku_code} · ${forecastData.product.name}`
                    : `Product #${forecastSku} (Selected)`}
                </option>
              )}
              {FORECAST_SKUS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <button
              onClick={handleSimulateSpike}
              disabled={spiking || fcLoading}
              className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
            >
              {spiking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flame className="w-3.5 h-3.5" />}
              Simulate Viral Spike (+22 Live Orders)
            </button>
            <button
              onClick={handleResetSim}
              disabled={spiking}
              className="flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>

        {/* Forecast Metric Badges */}
        {forecastData && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] text-zinc-500">Current Live Stock</div>
              <div className="text-lg font-bold font-mono text-zinc-950 dark:text-zinc-50">
                {fmtNumber(forecastData.product.stock_qty)} units
              </div>
            </div>
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] text-zinc-500">14-Day Predicted Demand</div>
              <div className="text-lg font-bold font-mono text-emerald-500">
                {fmtNumber(forecastData.total_14d_predicted_units)} units
              </div>
            </div>
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] text-zinc-500">Projected Stockout Date</div>
              <div
                className={`text-lg font-bold font-mono ${
                  forecastData.days_until_stockout && forecastData.days_until_stockout <= 5
                    ? 'text-rose-500'
                    : 'text-emerald-500'
                }`}
              >
                {forecastData.stockout_day
                  ? format(new Date(forecastData.stockout_day + 'T00:00:00'), 'MMM dd, yyyy')
                  : 'Safe (>14d)'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] text-zinc-500">Runway Countdown</div>
              <div className="text-lg font-bold font-mono text-amber-500">
                {forecastData.days_until_stockout
                  ? `${forecastData.days_until_stockout} days left`
                  : 'Healthy'}
              </div>
            </div>
          </div>
        )}

        {fcLoading ? (
          <div className="h-[260px] flex items-center justify-center text-zinc-500 gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
            Computing unified Iceberg + Live forecast...
          </div>
        ) : (
          <ReactECharts option={forecastChartOption} style={{ height: 270 }} />
        )}
      </div>

      {/* Unified Lakehouse + Operational Risk Radar Table */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 relative z-20">
          <div>
            <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Unified Lakehouse + Live Inventory Risk Radar
            </h3>
            <p className="text-xs text-zinc-500">
              Single SQL join across GCS Iceberg 30-day history + AlloyDB live stock + today&apos;s live cart checkouts. Click any SKU to inspect.
            </p>
          </div>
          <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs">
            {['ALL', 'RETURN_ANOMALY', 'STOCKOUT_CRITICAL', 'HEALTHY'].map((f) => (
              <button
                key={f}
                onClick={() => {
                  setRiskFilter(f);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  riskFilter === f
                    ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 bg-zinc-100 dark:bg-zinc-900 z-10 text-zinc-500 dark:text-zinc-400 text-xs uppercase tracking-wider">
              <tr>
                <th className="py-2.5 px-4">SKU &amp; Product</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Live Stock</th>
                <th className="py-2.5 px-3 text-right">Today Checkouts</th>
                <th className="py-2.5 px-3 text-right">Iceberg 30d Orders</th>
                <th className="py-2.5 px-4">Iceberg Return %</th>
                <th className="py-2.5 px-3">Top Return Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {pagedRadar.map((row) => {
                const retPct = Math.min(100, Number(row.return_pct_30d || 0));
                const barColor =
                  retPct >= 18 ? 'bg-rose-500' : retPct >= 10 ? 'bg-amber-400' : 'bg-emerald-500';
                return (
                  <tr
                    key={row.product_id}
                    onClick={() => onSelectProduct(row.product_id)}
                    className="hover:bg-zinc-100/70 dark:hover:bg-zinc-800/60 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs text-blue-600 dark:text-blue-400 font-semibold">
                        {row.sku_code}
                      </div>
                      <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {row.image_emoji} {row.name}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded ${
                          row.risk_status === 'RETURN_ANOMALY'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : row.risk_status === 'STOCKOUT_CRITICAL'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {row.risk_status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {fmtNumber(row.stock_qty)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-blue-600 dark:text-blue-400 font-semibold">
                      +{fmtNumber(row.live_checkouts_today)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-zinc-600 dark:text-zinc-300">
                      {fmtNumber(row.hist_orders_30d)}
                    </td>
                    <td className="py-3 px-4 w-40">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${Math.min(100, retPct * 3)}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs w-11 text-right">{retPct}%</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-zinc-500 dark:text-zinc-400">
                      {row.top_return_reason}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Icon-Only Pagination Controls */}
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30 text-xs text-zinc-500">
          <span className="font-mono">
            Page {page} of {totalPages} ({filteredRadar.length} SKUs)
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage(1)}
              disabled={page === 1}
              aria-label="First page"
              className="p-1.5 rounded border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              aria-label="Previous page"
              className="p-1.5 rounded border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              aria-label="Next page"
              className="p-1.5 rounded border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setPage(totalPages)}
              disabled={page === totalPages}
              aria-label="Last page"
              className="p-1.5 rounded border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
