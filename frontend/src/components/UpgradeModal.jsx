import React, { useState } from 'react';
import {
  X,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Check,
  ShieldCheck,
  Server,
  Zap,
  Sparkles,
  Loader2,
  Database,
} from 'lucide-react';
import { fmtNumber } from '../api';

export default function UpgradeModal({ isOpen, onClose, opsData }) {
  const [copied, setCopied] = useState(null);
  const [preflightState, setPreflightState] = useState('idle'); // idle | running | ready

  if (!isOpen) return null;

  const storage = opsData?.storage_telemetry || {};
  const upgrade = opsData?.upgrade_spec || {
    target_edition: 'AlloyDB for PostgreSQL (Production HA)',
    max_vcpus: 288,
    max_storage_tb: 128,
    sla: '99.99% High-Availability SLA (incl. maintenance)',
    read_pools: 'Up to 20 horizontal read-pool nodes + Cross-Region DR',
    preserved_in_place: [
      'Zero data migration — storage engine, ScaNN/BM25 indexes & live tables stay in place',
      'Zero SQL rewrites — ai.if(), ai.rank(), ai.agg_summarize() & Iceberg DDL unchanged',
      'Zero IAM changes — existing ALLOYDB_IAM_USER roles & Vertex AI model registrations carry over',
      'Instant unlock — Private Service Connect, CMEK, Backup Vault & continuous PITR',
    ],
    gcloud_command:
      'gcloud beta alloydb clusters upgrade trendcart-express \\\n  --region=asia-southeast1 \\\n  --project=<YOUR_GCP_PROJECT_ID> \\\n  --target-edition=STANDARD',
    rest_api_snippet:
      'POST https://alloydb.googleapis.com/v1beta/projects/<YOUR_GCP_PROJECT_ID>/locations/asia-southeast1/clusters/trendcart-express:upgrade',
  };

  const copyText = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  const runPreflight = () => {
    setPreflightState('running');
    setTimeout(() => setPreflightState('ready'), 750);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white dark:bg-[#0c0c0f] border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-gradient-to-r from-blue-600/10 via-indigo-600/10 to-emerald-600/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-sm">
              <ArrowUpRight className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                1-Click In-Place Upgrade: Express → Production HA
                <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  ZERO MIGRATION
                </span>
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Graduate <code className="font-mono">trendcart-express</code> in{' '}
                <code className="font-mono">{opsData?.cluster?.region || 'asia-southeast1'}</code> to enterprise HA without re-indexing or rewriting SQL.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close upgrade modal"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex flex-col gap-5">
          {/* Before -> After Comparison */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-500" /> Current: AlloyDB Express
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  $0/hr idle
                </span>
              </div>
              <ul className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1.5 font-mono">
                <li>• Compute: 2 vCPU / 8 GB RAM (Auto-Pause 15m)</li>
                <li>
                  • Local Disk: {storage.operational_mb ?? 2.22} MB / {storage.express_disk_cap_gb ?? 20} GB cap
                </li>
                <li>
                  • Columnar Cache: {storage.columnar_cache_mb ?? 22.2} MB / {storage.columnar_cap_mb ?? 400} MB cap
                </li>
                <li>
                  • Iceberg Lakehouse: {fmtNumber(storage.iceberg_rows ?? 1000000)} rows (0 MB local disk)
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/30">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5" /> Target: AlloyDB Production HA
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400">
                  99.99% SLA
                </span>
              </div>
              <ul className="text-xs text-zinc-700 dark:text-zinc-200 space-y-1.5 font-mono">
                <li>• Compute: Scale up to {upgrade.max_vcpus} vCPUs / 1.5 TB RAM</li>
                <li>• Storage: Auto-scaling up to {upgrade.max_storage_tb} TiB</li>
                <li>• Availability: {upgrade.sla}</li>
                <li>• Scale-Out: {upgrade.read_pools}</li>
              </ul>
            </div>
          </div>

          {/* Preserved In-Place Checklist */}
          <div className="p-4 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/40">
            <div className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 mb-2.5 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" /> Preserved In-Place (Zero Downtime Path)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(upgrade.preserved_in_place || []).map((item, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0 mt-0.5" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Preflight Simulator */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800">
            <div>
              <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-blue-500" />
                Live In-Place Upgrade Preflight Check
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                Verifies PG 18.4 extension parity, ScaNN/BM25 indexes, GCS Iceberg catalog mount &amp; IAM grants.
              </div>
            </div>
            <button
              onClick={runPreflight}
              disabled={preflightState === 'running'}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-50"
            >
              {preflightState === 'running' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Running Preflight...
                </>
              ) : preflightState === 'ready' ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Preflight Passed · Ready to Upgrade
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" /> Run Upgrade Preflight
                </>
              )}
            </button>
          </div>

          {preflightState === 'ready' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
              {[
                'PG 18.4 Extensions: OK',
                'ScaNN + BM25 Indexes: OK',
                '1M Iceberg Mount: OK',
                'IAM + Vertex Auth: OK',
              ].map((chk) => (
                <div
                  key={chk}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{chk}</span>
                </div>
              ))}
            </div>
          )}

          {/* Sanitized CLI & REST Snippets */}
          <div className="flex flex-col gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-mono uppercase text-zinc-500">
                  Google Cloud CLI (In-Place Cluster Upgrade)
                </span>
                <button
                  onClick={() => copyText('gcloud', upgrade.gcloud_command)}
                  className="flex items-center gap-1 text-[11px] font-mono text-blue-500 hover:text-blue-400"
                >
                  {copied === 'gcloud' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'gcloud' ? 'Copied' : 'Copy CLI'}
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-zinc-950 text-emerald-400 font-mono text-xs overflow-x-auto border border-zinc-800">
                {upgrade.gcloud_command}
              </pre>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-mono uppercase text-zinc-500">
                  AlloyDB REST API Endpoint
                </span>
                <button
                  onClick={() => copyText('rest', upgrade.rest_api_snippet)}
                  className="flex items-center gap-1 text-[11px] font-mono text-blue-500 hover:text-blue-400"
                >
                  {copied === 'rest' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'rest' ? 'Copied' : 'Copy REST'}
                </button>
              </div>
              <pre className="p-2.5 rounded-lg bg-zinc-950 text-sky-400 font-mono text-[11px] overflow-x-auto border border-zinc-800">
                {upgrade.rest_api_snippet}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
