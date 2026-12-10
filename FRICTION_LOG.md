# AlloyDB Express (PostgreSQL 18.4) Engineering Friction Log

While building **TrendCart** end-to-end on **AlloyDB Express (PG 18.4, 2 vCPU / 8 GB RAM)** with **ScaNN + BM25 Hybrid Search**, **9 in-SQL Gemini AI Functions**, **Direct GCS Apache Iceberg (1,000,000 Parquet rows)**, and **Zero-VPC Cloud Run via AlloyDB Data API**, we documented five real-world engineering nuances and verified workarounds.

> All snippets below are sanitized and reproducible on any Google Cloud project running AlloyDB Express (PostgreSQL 18).

---

## Summary Table

| ID | Area | Severity | Summary | Status |
| :--- | :--- | :---: | :--- | :--- |
| **F-01** | Direct Iceberg & Columnar Engine | `HIGH` | Multi-file GCS Iceberg population requires `max_parallel_workers_per_job = 0` on 2-vCPU Express + `metadata/version-hint.text` | Verified Workaround |
| **F-02** | PG 18 Smart Batching (`AIFunctionApply`) | `MEDIUM` | Optimizer requires `>= 6` candidate rows and `enable_ai_function_acceleration = on` to compile `Custom Scan (AIFunctionApply)` | Verified Behavior |
| **F-03** | Aggregate AI (`ai.agg_summarize`) | `MEDIUM` | PostgreSQL aggregates disallow named arguments (`=>`); Vertex AI Global endpoint + `thinkingBudget: 0` eliminates regional 429 spikes & cuts latency ~4x | Resolved in Production |
| **F-04** | Zero-VPC Data API (`:executeSql`) | `LOW` | HTTPS Data API eliminates VPC connectors / Auth Proxy sidecars for Cloud Run; keep query durations well under the 60s HTTP gateway ceiling | Best Practice |
| **F-05** | ScaNN on Compact Seed Catalogs | `LOW` | `CREATE INDEX ... USING scann` enforces minimum training rows; small demo catalogs need `scann.enable_index_with_insufficient_data = on` | Verified Workaround |

---

## Detailed Findings & Verified Workarounds

### F-01 — Parallel Columnar Population & Catalog-less Iceberg Metadata Hint
- **Observed**: Loading a 10-file, 1,000,000-row GCS Apache Iceberg v2 table into AlloyDB's Columnar Engine on a 2 vCPU / 8 GB Express instance can experience worker memory contention during parallel population. Additionally, catalog-less `CREATE TABLE ... USING iceberg WITH (uri = 'gs://...')` expects `metadata/version-hint.text` pointing to the active metadata JSON filename.
- **Verified Workaround**:
  1. Write `metadata/version-hint.text` after `PyIceberg` table appends.
  2. Disable parallel background workers during initial columnar load:
     ```sql
     SET google_job_scheduler.max_parallel_workers_per_job = 0;
     SELECT google_columnar_engine_add('historical_pos_orders');
     ```
- **Result**: All **1,000,000 Parquet rows** (`$168.15M` GMV) compressed into **22.2 MB** of the `400 MB` Columnar cache (`0 MB` local Express disk), delivering a **20x+ live speedup** (`~53 ms` vs. `~1,210 ms`) on filtered operational joins.

---

### F-02 — Smart Batching (`Custom Scan (AIFunctionApply)`) Row Threshold
- **Observed**: On slices of `<= 4` candidate rows, PostgreSQL 18's cost model intentionally executes a scalar `Index Scan` even when `google_ml_integration.enable_ai_function_acceleration = on`.
- **Verified Workaround**:
  - Benchmark Smart Batching ON vs. OFF on `>= 6` candidate rows and inspect `EXPLAIN` directly to confirm `Custom Scan (AIFunctionApply)` is chosen.
  - Pair `trendcart-gemini-fast` (`thinkingBudget: 0`) with `AIFunctionApply` to avoid multi-row chain-of-thought latency amplification during batched inference.

---

### F-03 — Positional Aggregate Syntax & Global Vertex AI Endpoint for `ai.agg_summarize()`
- **Observed**: Calling `ai.agg_summarize(column_name => r.review_text, ...)` raises PostgreSQL error `aggregates cannot use named arguments`. Furthermore, running bursty `GROUP BY` summarization against a single regional Vertex AI endpoint with default Gemini 2.5 Flash thinking tokens can trigger transient HTTP `429` backoffs.
- **Verified Workaround**:
  - Pass positional arguments: `ai.agg_summarize(r.review_text, '<instructions>', 'trendcart-gemini-fast')`.
  - Point the registered AlloyDB custom LLM endpoint to Vertex AI's **Global Endpoint** (`https://aiplatform.googleapis.com/v1/projects/<PROJECT_ID>/locations/global/publishers/google/models/gemini-2.5-flash:generateContent`) and inject `{"thinkingConfig": {"thinkingBudget": 0}}` via a lightweight PL/pgSQL input transform.

---

### F-04 — Zero-VPC Cloud Run Connectivity via AlloyDB Data API
- **Observed**: Traditional PostgreSQL wire-protocol deployments require Private Services Access peering, Serverless VPC Access connectors, or Auth Proxy sidecars.
- **Verified Best Practice**: Use AlloyDB Express's HTTPS **Data API** (`POST https://alloydb.googleapis.com/v1beta/{instance}:executeSql`) with Cloud IAM ADC (`roles/alloydb.databaseUser` + `ALLOYDB_IAM_USER` in PostgreSQL). Cloud Run connects directly with **zero VPC setup**. Keep long-running AI SQL queries parallelized so every individual HTTP call finishes well under the 60-second proxy ceiling.

---

### F-05 — ScaNN Index Build on Compact Demo Catalogs
- **Observed**: `CREATE INDEX ... USING scann` rejects compact 122-SKU development catalogs by default because of minimum quantization training-row guardrails.
- **Verified Workaround**:
  ```sql
  SET scann.enable_index_with_insufficient_data = on;
  CREATE INDEX idx_products_scann
    ON products USING scann (embedding cosine)
    WITH (num_leaves = 10);
  ```
  `EXPLAIN` immediately confirms `Index Scan using idx_products_scann on products`.
