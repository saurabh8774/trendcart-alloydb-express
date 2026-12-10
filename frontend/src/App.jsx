import React, { useEffect, useState } from 'react';
import {
  Sun,
  Moon,
  Search,
  Sparkles,
  Database,
  Rocket,
  Terminal,
  Bot,
  TrendingUp,
  AlertTriangle,
  Package,
  Layers,
  Wrench,
  ArrowUpRight,
} from 'lucide-react';
import { api, fmtCompactCurrency, fmtNumber } from './api';
import SearchStudioTab from './components/SearchStudioTab';
import AiFunctionsTab from './components/AiFunctionsTab';
import IcebergForecastTab from './components/IcebergForecastTab';
import WarRoomTab from './components/WarRoomTab';
import ExpressOpsTab from './components/ExpressOpsTab';
import UpgradeModal from './components/UpgradeModal';
import SqlInspectorDrawer from './components/SqlInspectorDrawer';
import ChatPanel from './components/ChatPanel';
import ProductDetailDrawer from './components/ProductDetailDrawer';

const TABS = [
  { id: 'search', label: '1. AI Search Studio', icon: Search, sub: 'ScaNN + BM25 + ai.rank()' },
  { id: 'ai_functions', label: '2. AI Functions & Batching', icon: Sparkles, sub: 'Gemini in SQL + Smart Batching' },
  { id: 'iceberg', label: '3. Direct Iceberg & Forecast', icon: Database, sub: '1M GCS Parquet + Columnar' },
  { id: 'warroom', label: '4. TrendCart War Room', icon: Rocket, sub: 'Best Combo · End-to-End' },
  { id: 'express_ops', label: '5. Express Ops & Friction', icon: Wrench, sub: 'Scale-to-Zero · Upgrade · Log' },
];

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState('search');
  const [overview, setOverview] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [focusedSkuId, setFocusedSkuId] = useState(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [opsData, setOpsData] = useState(null);

  useEffect(() => {
    const html = document.documentElement;
    if (darkMode) html.classList.add('dark');
    else html.classList.remove('dark');
  }, [darkMode]);

  const loadOverview = () => {
    api
      .get('/overview')
      .then((r) => {
        setOverview(r.data);
        if (!telemetry) setTelemetry(r.data.telemetry);
      })
      .catch((e) => console.error(e));
  };

  useEffect(() => {
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenInTab = (tabId, pid) => {
    setSelectedProductId(null);
    setFocusedSkuId(pid);
    setActiveTab(tabId);
  };

  const kpis = overview?.kpis || {};
  const ceStatus = overview?.columnar_relations?.[0]?.status || 'Usable';

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b] text-zinc-950 dark:text-zinc-50 transition-colors pb-20">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-[#09090b]/90 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-extrabold text-lg shadow-sm">
              T
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-extrabold tracking-tight text-zinc-950 dark:text-zinc-50">
                  TrendCart
                </h1>
                <span className="font-mono text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  AlloyDB Express · PG 18.4 · {overview?.cluster?.region || 'asia-southeast1'}
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Agentic Retail Merchandising &amp; Hyper-Personalization — AI Search · AI Functions · Direct Apache Iceberg
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setUpgradeOpen(true);
                if (!opsData) {
                  api.get('/express/ops').then((r) => setOpsData(r.data)).catch(() => {});
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 transition-colors"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              1-Click Upgrade
            </button>

            <button
              onClick={() => setInspectorOpen((o) => !o)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                inspectorOpen
                  ? 'bg-zinc-900 text-white border-zinc-700 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-blue-500" />
              SQL &amp; EXPLAIN
            </button>

            <button
              onClick={() => setChatOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors"
            >
              <Bot className="w-4 h-4" />
              Ask Gemini Copilot
            </button>

            <button
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle dark mode"
              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-zinc-700" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-6 py-6 flex flex-col gap-6">
        {/* KPI Row */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>18-Mo Iceberg Lakehouse GMV</span>
              <Database className="w-4 h-4 text-sky-500" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-extrabold font-mono text-zinc-950 dark:text-zinc-50">
                {kpis.hist_revenue ? fmtCompactCurrency(kpis.hist_revenue) : '—'}
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                Columnar: {ceStatus}
              </span>
            </div>
            <div className="text-[11px] font-mono text-zinc-500 mt-1.5">
              {fmtNumber(kpis.hist_orders || 1000000)} GCS Parquet rows · 0 MB local disk
            </div>
          </div>

          <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Today&apos;s Live Checkouts (AlloyDB)</span>
              <TrendingUp className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-extrabold font-mono text-zinc-950 dark:text-zinc-50">
                {kpis.live_rev_today ? fmtCompactCurrency(kpis.live_rev_today) : '—'}
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                +{fmtNumber(kpis.live_units_today || 0)} units
              </span>
            </div>
            <div className="text-[11px] font-mono text-zinc-500 mt-1.5">
              {fmtNumber(kpis.live_events || 0)} live operational cart events
            </div>
          </div>

          <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Stockout &amp; Return Alerts</span>
              <AlertTriangle className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-extrabold font-mono text-zinc-950 dark:text-zinc-50">
                {fmtNumber(kpis.low_stock_skus || 0)} SKUs
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400">
                {kpis.avg_return_pct || 7.5}% Avg Ret
              </span>
            </div>
            <div className="text-[11px] font-mono text-zinc-500 mt-1.5">
              TRL-GTX-400 (23% ret) · BAG-TSA-40L (critical)
            </div>
          </div>

          <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Indexed AI Catalog &amp; Reviews</span>
              <Layers className="w-4 h-4 text-violet-500" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-extrabold font-mono text-zinc-950 dark:text-zinc-50">
                {fmtNumber(kpis.total_skus || 122)} SKUs
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400">
                ScaNN + BM25
              </span>
            </div>
            <div className="text-[11px] font-mono text-zinc-500 mt-1.5">
              {fmtNumber(kpis.total_reviews || 213)} live reviews · 9 AI SQL functions
            </div>
          </div>
        </section>

        {/* Underline Pillar Navigation Tabs */}
        <nav className="border-b border-zinc-200 dark:border-zinc-800 grid grid-cols-2 lg:grid-cols-5 gap-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex flex-col items-start gap-0.5 px-3.5 py-2.5 text-left border-b-2 transition-colors ${
                  isActive
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50/40 dark:bg-blue-950/20 rounded-t-lg'
                    : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <span>{t.label}</span>
                </span>
                <span className="text-[11px] font-mono font-normal opacity-65 pl-6 truncate w-full">
                  {t.sub}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Active Pillar Content */}
        <section>
          {activeTab === 'search' && (
            <SearchStudioTab
              categories={overview?.categories}
              onTelemetry={setTelemetry}
              onSelectProduct={setSelectedProductId}
            />
          )}
          {activeTab === 'ai_functions' && (
            <AiFunctionsTab
              categories={overview?.categories}
              darkMode={darkMode}
              initialProductId={focusedSkuId}
              onTelemetry={setTelemetry}
              onSelectProduct={setSelectedProductId}
            />
          )}
          {activeTab === 'iceberg' && (
            <IcebergForecastTab
              darkMode={darkMode}
              initialProductId={focusedSkuId}
              onTelemetry={setTelemetry}
              onSelectProduct={setSelectedProductId}
              onDataMutated={loadOverview}
            />
          )}
          {activeTab === 'warroom' && (
            <WarRoomTab
              initialProductId={focusedSkuId}
              onTelemetry={setTelemetry}
              onActionSaved={loadOverview}
            />
          )}
          {activeTab === 'express_ops' && (
            <ExpressOpsTab
              onTelemetry={setTelemetry}
              onOpenUpgrade={() => setUpgradeOpen(true)}
              onOpsLoaded={setOpsData}
            />
          )}
        </section>
      </main>

      {/* 1-Click Express -> Production HA Upgrade Modal */}
      <UpgradeModal
        isOpen={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        opsData={opsData}
      />

      {/* Slide-Over Product Detail Drawer */}
      <ProductDetailDrawer
        productId={selectedProductId}
        onClose={() => setSelectedProductId(null)}
        darkMode={darkMode}
        onOpenInTab={handleOpenInTab}
      />

      {/* Slide-Over Gemini Agent Chat Drawer */}
      <ChatPanel
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        contextText={TABS.find((t) => t.id === activeTab)?.label}
      />

      {/* Bottom Live SQL & EXPLAIN Inspector */}
      <SqlInspectorDrawer
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        telemetry={telemetry}
      />
    </div>
  );
}
