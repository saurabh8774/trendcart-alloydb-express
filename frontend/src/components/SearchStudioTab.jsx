import React, { useEffect, useState } from 'react';
import {
  Search,
  Sparkles,
  UserCheck,
  Columns3,
  LayoutList,
  Loader2,
  SlidersHorizontal,
  Database,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { api, fmtCurrency, fmtNumber } from '../api';

const PRESET_QUERIES = [
  {
    label: 'Hybrid: Exact Code + Constraints',
    query: 'carry-on backpack with 16-inch laptop sleeve TSA-40L',
    category: 'All',
    maxPrice: '150',
  },
  {
    label: 'Hybrid: Trail Shoes GTX-400',
    query: 'lightweight waterproof trail running shoes for flat feet GTX-400',
    category: 'Footwear',
    maxPrice: '160',
  },
  {
    label: 'Vector Vibe: Beach Wedding',
    query: 'breathable eco-friendly outfit for a tropical seaside wedding',
    category: 'All',
    maxPrice: '',
  },
  {
    label: 'BM25 Exact Spec: IPX7 Solar',
    query: 'IPX7 floating solar camping speaker',
    category: 'All',
    maxPrice: '120',
  },
  {
    label: 'Semantic Gift: Minimalist Coffee',
    query: 'minimalist morning caffeine ritual gift for espresso lover',
    category: 'Home & Coffee',
    maxPrice: '200',
  },
];

const SEARCH_MODES = [
  { id: 'bm25', label: 'BM25 Full-Text', badge: '<@> pg_textsearch' },
  { id: 'scann', label: 'ScaNN Vector', badge: '<=> 768d' },
  { id: 'hybrid', label: 'Hybrid (ScaNN + BM25)', badge: 'RRF + Filters' },
  { id: 'hybrid_rerank', label: 'Hybrid + ai.rank()', badge: 'Iceberg Personalized' },
];

export default function SearchStudioTab({ categories, onTelemetry, onSelectProduct }) {
  const [shoppers, setShoppers] = useState([]);
  const [selectedShopper, setSelectedShopper] = useState(2); // Devon Patel (Travel)
  const [query, setQuery] = useState(PRESET_QUERIES[0].query);
  const [mode, setMode] = useState('hybrid');
  const [category, setCategory] = useState('All');
  const [maxPrice, setMaxPrice] = useState('150');
  const [inStockOnly, setInStockOnly] = useState(true);
  const [compareView, setCompareView] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [compareData, setCompareData] = useState(null);

  useEffect(() => {
    api
      .get('/shoppers')
      .then((r) => setShoppers(r.data.shoppers || []))
      .catch(() => {});
  }, []);

  const executeSearch = async (override = {}) => {
    const q = override.query ?? query;
    const m = override.mode ?? mode;
    const cat = override.category ?? category;
    const mp = override.maxPrice !== undefined ? override.maxPrice : maxPrice;
    const isCompare = override.compareView !== undefined ? override.compareView : compareView;
    if (!q.trim()) return;

    setLoading(true);
    setError('');
    try {
      const payload = {
        query: q.trim(),
        mode: m,
        shopper_id: selectedShopper ? Number(selectedShopper) : null,
        category: cat === 'All' ? null : cat,
        max_price: mp ? Number(mp) : null,
        in_stock_only: inStockOnly,
        limit: 8,
      };
      if (isCompare) {
        const res = await api.post('/search/compare', payload);
        setCompareData(res.data);
        onTelemetry?.(res.data.telemetry);
      } else {
        const res = await api.post('/search', payload);
        setResult(res.data);
        onTelemetry?.(res.data.telemetry);
      }
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    executeSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeShopperObj = shoppers.find((s) => s.shopper_id === Number(selectedShopper));

  return (
    <div className="flex flex-col gap-5">
      {/* Control Card */}
      <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Search className="w-5 h-5 text-blue-500" />
              AI Search Studio — ScaNN + BM25 + Filtered + Personalized ai.rank()
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Compare exact lexical BM25, semantic ScaNN vector search, RRF hybrid fusion, and Iceberg-grounded LLM reranking inside one AlloyDB Express database.
            </p>
          </div>
          <div className="flex items-center gap-2 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
            <button
              onClick={() => {
                setCompareView(false);
                executeSearch({ compareView: false });
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                !compareView
                  ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" /> Single Mode
            </button>
            <button
              onClick={() => {
                setCompareView(true);
                executeSearch({ compareView: true });
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                compareView
                  ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" /> 3-Way Showdown
            </button>
          </div>
        </div>

        {/* Shopper Persona Bar (grounded in GCS Iceberg!) */}
        <div className="relative z-30 flex flex-wrap items-center gap-3 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <UserCheck className="w-4 h-4 text-sky-500" />
            Shopper Persona (Iceberg Affinity):
          </div>
          <select
            value={selectedShopper}
            onChange={(e) => setSelectedShopper(Number(e.target.value))}
            className="bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
            {shoppers.map((s) => (
              <option key={s.shopper_id} value={s.shopper_id}>
                {s.name} ({s.tier}) — Top Iceberg: {s.top_iceberg_category}
              </option>
            ))}
          </select>
          {activeShopperObj && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                <Database className="w-3 h-3 inline mr-1" />
                Iceberg 18m: {fmtNumber(activeShopperObj.hist_orders)} orders ·{' '}
                {fmtCurrency(activeShopperObj.hist_spend)}
              </span>
              <span className="hidden xl:inline truncate max-w-md">
                {activeShopperObj.persona_summary}
              </span>
            </div>
          )}
        </div>

        {/* Search Input + Structured SQL Filters */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeSearch();
          }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-3 relative z-20"
        >
          <div className="lg:col-span-6">
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              Natural Language + Exact SKU / Spec Search
            </label>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g., carry-on backpack with 16-inch laptop sleeve TSA-40L..."
              className="w-full bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3.5 py-2 text-sm text-zinc-950 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              <SlidersHorizontal className="w-3 h-3 inline mr-1" />
              Category Filter
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-950 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
              <option value="All">All Categories</option>
              {(categories || []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-zinc-500 mb-1">Max Price ($)</label>
            <input
              type="number"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Any"
              className="w-full bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono text-zinc-950 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <div className="lg:col-span-2 flex items-end gap-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm px-4 py-2 rounded-lg transition-colors shadow-sm disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              {loading ? 'Running...' : 'Search'}
            </button>
          </div>
        </form>

        {/* Mode Selector & Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {!compareView && (
            <div className="flex flex-wrap items-center gap-1.5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
              {SEARCH_MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setMode(m.id);
                    executeSearch({ mode: m.id });
                  }}
                  disabled={loading}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 ${
                    mode === m.id
                      ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-blue-400 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {m.id === 'hybrid_rerank' && <Sparkles className="w-3.5 h-3.5 text-amber-500" />}
                  <span>{m.label}</span>
                  <span className="hidden sm:inline font-mono text-[10px] opacity-70">
                    {m.badge}
                  </span>
                </button>
              ))}
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
              className="accent-blue-500 rounded"
            />
            In-Stock Only (<code className="font-mono text-[11px]">stock_qty &gt; 0</code>)
          </label>
        </div>

        {/* Preset Query Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Demo Presets:
          </span>
          {PRESET_QUERIES.map((p, idx) => (
            <button
              key={idx}
              disabled={loading}
              onClick={() => {
                setQuery(p.query);
                setCategory(p.category);
                setMaxPrice(p.maxPrice);
                executeSearch({ query: p.query, category: p.category, maxPrice: p.maxPrice });
              }}
              className="text-xs px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-zinc-700 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 border border-zinc-200 dark:border-zinc-800 transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-300 rounded-xl p-4 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {/* Results: 3-Way Comparison OR Single Mode Grid */}
      {compareView && compareData ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[
            { key: 'bm25', title: '1. BM25 Full-Text Only', sub: 'pg_textsearch <@> · Exact lexical codes', accent: 'border-t-amber-500' },
            { key: 'scann', title: '2. ScaNN Vector Only', sub: 'alloydb_scann <=> · Pure semantic meaning', accent: 'border-t-violet-500' },
            { key: 'hybrid', title: '3. Hybrid (ScaNN + BM25 RRF)', sub: 'Best of both worlds + SQL Filters', accent: 'border-t-emerald-500' },
          ].map((col) => {
            const block = compareData[col.key];
            return (
              <div
                key={col.key}
                className={`bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 border-t-2 ${col.accent} rounded-xl p-4 shadow-sm flex flex-col gap-3`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">{col.title}</h3>
                    <div className="text-[11px] font-mono text-zinc-500">{col.sub}</div>
                  </div>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-emerald-600 dark:text-emerald-400">
                    {block?.telemetry?.server_ms} ms
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  {(block?.results || []).map((item, rank) => (
                    <div
                      key={item.product_id}
                      onClick={() => onSelectProduct(item.product_id)}
                      className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:border-blue-500/50 hover:bg-zinc-50 dark:hover:bg-zinc-900/70 cursor-pointer transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                          #{rank + 1} · {item.sku_code}
                        </span>
                        <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                          {fmtCurrency(item.price)}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 mt-0.5 line-clamp-1">
                        {item.image_emoji} {item.name}
                      </div>
                      <div className="flex items-center gap-2 mt-1.5 text-[11px] font-mono text-zinc-500">
                        <span>Score: {item.relevance_score}</span>
                        <span>·</span>
                        <span>Stock: {item.stock_qty}</span>
                        {item.hist_return_pct > 15 && (
                          <span className="text-rose-500 font-semibold">
                            · {item.hist_return_pct}% Ret
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Search Results ({result?.results?.length || 0})
              {mode === 'hybrid_rerank' && (
                <span className="ml-2 text-xs font-normal text-amber-600 dark:text-amber-400">
                  Personalized in-SQL via ai.rank() using {activeShopperObj?.name}&apos;s Iceberg affinity
                </span>
              )}
            </div>
            {result?.telemetry && (
              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  AlloyDB SQL: {result.telemetry.server_ms} ms
                </span>
              </div>
            )}
          </div>

          {loading ? (
            <div className="p-12 flex flex-col items-center justify-center gap-3 text-zinc-500">
              <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
              <div className="text-sm">
                {mode === 'hybrid_rerank'
                  ? 'Running ScaNN + BM25 RRF fusion and in-SQL Gemini ai.rank() personalization...'
                  : 'Executing indexed query on AlloyDB Express...'}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5">
              {(result?.results || []).map((item, idx) => (
                <div
                  key={item.product_id}
                  onClick={() => onSelectProduct(item.product_id)}
                  className="group p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/30 hover:border-blue-500/60 hover:bg-white dark:hover:bg-zinc-900/80 cursor-pointer transition-all flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-2xl">{item.image_emoji}</span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                              #{idx + 1} · {item.sku_code}
                            </span>
                            <span className="text-xs text-zinc-500">{item.brand}</span>
                          </div>
                          <h4 className="text-sm font-bold text-zinc-950 dark:text-zinc-50 mt-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {item.name}
                          </h4>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-base font-bold text-zinc-950 dark:text-zinc-50">
                          {fmtCurrency(item.price)}
                        </div>
                        <div
                          className={`font-mono text-[11px] ${
                            item.stock_qty <= item.reorder_point
                              ? 'text-rose-500 font-semibold'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {item.stock_qty} in stock
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-2.5 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                      {item.ai_rank_score !== null && item.ai_rank_score !== undefined && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-semibold">
                          ai.rank: {item.ai_rank_score}/10
                        </span>
                      )}
                      {item.vector_sim !== null && item.vector_sim !== undefined && (
                        <span className="px-2 py-0.5 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400">
                          ScaNN: {item.vector_sim}
                        </span>
                      )}
                      {item.bm25_raw !== null && item.bm25_raw !== undefined && item.bm25_raw !== 0 && (
                        <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400">
                          BM25: {item.bm25_raw}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                        Iceberg: {fmtNumber(item.hist_orders || 0)} sold
                      </span>
                      {Number(item.hist_return_pct) >= 18 && (
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 font-semibold">
                          ⚠ {item.hist_return_pct}% Return Rate
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-blue-600 dark:text-blue-400 font-medium flex items-center gap-1">
                      Inspect <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
