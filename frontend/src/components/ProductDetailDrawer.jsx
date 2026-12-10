import React, { useEffect, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import { format } from 'date-fns';
import { X, Package, TrendingUp, MessageSquare, Loader2, ArrowUpRight } from 'lucide-react';
import { api, fmtCurrency, fmtNumber } from '../api';

export default function ProductDetailDrawer({ productId, onClose, darkMode, onOpenInTab }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!productId) return;
    setLoading(true);
    api
      .get(`/products/${productId}`)
      .then((r) => setData(r.data))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [productId]);

  if (!productId) return null;

  const p = data?.product;
  const hist = data?.monthly_iceberg_history || [];

  const chartOption = {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(255,255,255,0.96)',
      borderColor: '#e4e4e7',
      textStyle: { color: '#09090b', fontFamily: 'DM Sans, sans-serif', fontSize: 12 },
    },
    grid: { left: 42, right: 38, top: 20, bottom: 26 },
    xAxis: {
      type: 'category',
      data: hist.map((h) => h.month),
      axisLabel: { color: darkMode ? '#a1a1aa' : '#71717a', fontSize: 10 },
    },
    yAxis: [
      {
        type: 'value',
        axisLabel: { color: darkMode ? '#a1a1aa' : '#71717a', fontSize: 10 },
        splitLine: { lineStyle: { color: darkMode ? '#27272a' : '#f4f4f5' } },
      },
      {
        type: 'value',
        max: 40,
        axisLabel: { color: '#f43f5e', fontSize: 10, formatter: '{value}%' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'Units Sold (Iceberg)',
        type: 'bar',
        data: hist.map((h) => h.units),
        itemStyle: { color: '#3b82f6', borderRadius: [3, 3, 0, 0] },
      },
      {
        name: 'Return %',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        data: hist.map((h) => h.return_pct),
        itemStyle: { color: '#f43f5e' },
        lineStyle: { width: 2 },
      },
    ],
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-zinc-950/50 backdrop-blur-sm">
      <div className="w-full max-w-lg h-full bg-white dark:bg-[#0c0c0f] border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-2xl">{p?.image_emoji || '📦'}</span>
            <div className="min-w-0">
              <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
                {p?.sku_code || `SKU #${productId}`}
              </div>
              <h3 className="text-base font-bold text-zinc-950 dark:text-zinc-50 truncate">
                {p?.name || 'Loading SKU...'}
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5">
          {loading ? (
            <div className="flex items-center justify-center py-20 text-zinc-500 gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
              Fetching operational + GCS Iceberg details...
            </div>
          ) : p ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-3">
                  <div className="text-xs text-zinc-500">Price</div>
                  <div className="text-lg font-bold font-mono text-zinc-950 dark:text-zinc-50 mt-0.5">
                    {fmtCurrency(p.price)}
                  </div>
                </div>
                <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-3">
                  <div className="text-xs text-zinc-500">Live Stock</div>
                  <div
                    className={`text-lg font-bold font-mono mt-0.5 ${
                      p.stock_qty <= p.reorder_point ? 'text-rose-500' : 'text-emerald-500'
                    }`}
                  >
                    {fmtNumber(p.stock_qty)}
                  </div>
                </div>
                <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-3">
                  <div className="text-xs text-zinc-500">Checkouts Today</div>
                  <div className="text-lg font-bold font-mono text-blue-500 mt-0.5">
                    {fmtNumber(data?.live_today?.checkouts_today || 0)}
                  </div>
                </div>
              </div>

              <div className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {p.description}
              </div>
              <div className="font-mono text-xs bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-2.5 text-zinc-600 dark:text-zinc-400">
                {p.specs_text}
              </div>

              {/* Action shortcuts into other pillars */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => onOpenInTab('ai_functions', p.product_id)}
                  className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                >
                  Run In-SQL Review AI <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onOpenInTab('iceberg', p.product_id)}
                  className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Forecast Demand <TrendingUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onOpenInTab('warroom', p.product_id)}
                  className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                >
                  Open in War Room <Package className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Iceberg 18-Month Sales + Return Chart */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5 bg-zinc-50/50 dark:bg-zinc-900/40">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    18-Month GCS Iceberg Sales &amp; Return %
                  </div>
                  <span className="font-mono text-[11px] text-sky-500">Zero-ETL Columnar</span>
                </div>
                <ReactECharts option={chartOption} style={{ height: 185 }} />
              </div>

              {/* Live Customer Reviews */}
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                  Live Operational Reviews ({data?.reviews?.length || 0})
                </div>
                <div className="flex flex-col gap-2.5">
                  {(data?.reviews || []).slice(0, 6).map((rev) => (
                    <div
                      key={rev.review_id}
                      className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">
                          {rev.shopper_name}{' '}
                          <span className="text-amber-500 font-mono">
                            {'★'.repeat(rev.rating)}
                          </span>
                        </span>
                        <span className="text-zinc-500 font-mono text-[11px]">
                          {rev.created_at ? format(new Date(rev.created_at), 'MMM dd, yyyy') : ''}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {rev.review_text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
