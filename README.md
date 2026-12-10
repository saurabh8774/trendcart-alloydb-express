# TrendCart — Real-Time Retail Merchandising & Hyper-Personalization on AlloyDB Express

**TrendCart** is a full-stack agentic retail merchandising war room and hyper-personalized shopping application built on **Google Cloud AlloyDB Express (PostgreSQL 18)**, **Vertex AI (Gemini 2.5 Flash & `text-embedding-005`)**, and **Apache Iceberg on Cloud Storage**.

It demonstrates how **one single AlloyDB Express database** eliminates retail's three-way data silo by bringing together **AI Search**, **in-SQL AI Functions with PG 18 Smart Batching**, **Zero-ETL Direct Apache Iceberg Access with the Columnar Engine**, and an **Autonomous War Room + Streaming Gemini Copilot**.

---

## Watch the 4-Minute Narrated Demo (v3)

> **Full 1080p Narrated Walkthrough (3m 50s · Zero-Overlap Caption Bar · Gemini 3.8 Flash TTS + Ducked Vertex AI Lyria 2 Instrumental Bed + Synced UI Click SFX · `-14.0 LUFS`):**
> - **Video File in Repo:** [`demo_video/trendcart_4min_demo.mp4`](demo_video/trendcart_4min_demo.mp4)
> - **Direct Release Download / Stream:** [Download `trendcart_4min_demo.mp4` (v1.0.0 Release)](https://github.com/saurabh8774/trendcart-alloydb-express/releases/download/v1.0.0/trendcart_4min_demo.mp4)
> - **Subtitles & Transcript:** [`trendcart_4min_demo.srt`](demo_video/trendcart_4min_demo.srt) · [`trendcart_4min_demo_transcript.txt`](demo_video/trendcart_4min_demo_transcript.txt)
> - **Pitch Deck (5-Slide PDF):** [`docs/TrendCart_AlloyDB_Express_Pitch_Deck.pdf`](docs/TrendCart_AlloyDB_Express_Pitch_Deck.pdf) · [Direct Release Download](https://github.com/saurabh8774/trendcart-alloydb-express/releases/download/v1.0.0/TrendCart_AlloyDB_Express_Pitch_Deck.pdf)
> - **Engineering Field Notes:** [`FRICTION_LOG.md`](FRICTION_LOG.md)

| Timestamp | Chapter | Highlighted Capabilities |
| :--- | :--- | :--- |
| **0:00** | **The Business Problem & Live KPIs** | Three-way retail data silo + live KPI overview (**`$168.15M`** 18-mo Iceberg GMV, **`1,000,000`** GCS Parquet rows, **`0 MB`** local disk, 9 AI SQL functions) |
| **0:29** | **1. AI Search Studio** | 3-Way Showdown (BM25 vs. ScaNN vs. Hybrid RRF) → Iceberg-personalized **Hybrid + `ai.rank()`** → Live SQL & `EXPLAIN` drawer |
| **1:09** | **2. AI Functions & PG 18 Smart Batching** | `ai.if()` semantic collection + visual **Smart Batching ON vs. OFF Race Bar** (`EXPLAIN: Custom Scan (AIFunctionApply)`) → Parallel 5-function Review Intelligence → **`ai.agg_summarize()` `GROUP BY category`** across all 213 live reviews |
| **1:54** | **3. 1M-Row Direct Apache Iceberg & Columnar Engine** | Zero-ETL GCS Parquet (`1,000,000` rows · `0 MB` local disk · `22.2 MB` Columnar cache), live **Direct GCS vs. Columnar Engine** benchmark (**`22.3x` faster** · `56.4 ms` vs `1,259 ms`), & **Viral Spike** `UNION ALL` demand forecast |
| **2:33** | **4. Best Combo — War Room & Gemini Copilot** | 1-click 4-stage Autonomous War Room (*Detect → Diagnose → Substitute `TRL-WIDE-410` → Draft & Persist Playbook*) + streaming **Gemini Copilot** |
| **3:07** | **5. Express Ops, Friction Log & 1-Click HA Upgrade** | Live `2.1 MB / 20 GB` disk & `22.2 MB / 400 MB` Columnar gauges, interactive **Scale-to-Zero (`$0/hr` idle)** calculator, 5 PG 18 Engineering Friction Findings, live **1-Click Production HA Upgrade Modal** with Preflight Checks, & **Zero-VPC Cloud Run** |

---

## The Business Problem

Modern e-commerce merchandising and search teams lose millions in stockouts, preventable product returns, and abandoned carts because critical retail intelligence is trapped in a **three-way data silo**:

1. **Historical POS Archive (Cloud Storage Lakehouse):** 18+ months of point-of-sale orders, return rates, and shopper purchase affinity (`1,000,000` Parquet rows, `$168.15M` GMV) sit in cold object storage behind slow batch ETL pipelines.
2. **Live Storefront Operations (Operational Database):** Real-time cart spikes, exact inventory counts, price filters, and incoming customer reviews live in transactional tables—blind to long-term return anomalies and historical buyer behavior.
3. **Disconnected Search & LLM Pipelines (External Compute):** Keyword-only search misses shopper intent while pure vector search misses exact SKU codes (`TSA-40L`, `GTX-400`). Meanwhile, diagnosing why a best-seller suddenly spikes to a **23% return rate** requires exporting tables to external Python LLM jobs and waiting hours or days.

**Result:** When a best-seller goes viral on social media (`BAG-TSA-40L` dropping to 24 units) or suffers a sizing/quality defect wave (`TRL-GTX-400` with a 23% *"Too Small"* return rate), merchandisers discover the crisis days too late—after revenue and customer trust are already lost.

---

## How AlloyDB Express Solves It

**TrendCart collapses all three silos into one AlloyDB Express (PostgreSQL 18) database—with zero ETL pipelines, zero separate vector/search clusters, and zero data exports:**

```mermaid
flowchart TB
    subgraph Client["TrendCart React + Vite + ECharts UI"]
        T1["1. AI Search Studio<br/>ScaNN · BM25 · ai.rank()"]
        T2["2. AI Functions Lab<br/>9 In-SQL Gemini Fns · Smart Batching"]
        T3["3. Iceberg & Forecast<br/>1M GCS Parquet · Columnar · Viral Spike"]
        T4["4. Autonomous War Room<br/>4-Stage Combo + Gemini Copilot"]
        T5["5. Express Ops & Friction<br/>Scale-to-Zero · 1-Click HA Upgrade"]
    end

    subgraph API["Cloud Run (Zero-VPC) · FastAPI + Gemini 2.5 Flash Agent"]
        SVC["SQL Telemetry & EXPLAIN Engine"]
        AGT["SSE Tool-Calling Copilot"]
    end

    subgraph AlloyDB["Google Cloud AlloyDB Express (PostgreSQL 18.4)"]
        OPS[("Live Operational Tables<br/>2.1 MB Local Disk / 20 GB Cap<br/>products · shoppers · live_reviews<br/>live_cart_events · ai_merch_actions")]
        IDX["Hybrid Indexes<br/>alloydb_scann (768d)<br/>pg_textsearch (BM25)<br/>RUM + B-Tree"]
        AIF["AlloyDB AI Query Engine<br/>ai.if · ai.rank · ai.generate<br/>ai.classify · ai.extract · ai.summarize<br/>ai.agg_summarize · ai.analyze_sentiment<br/>ai.forecast · PG 18 Smart Batching"]
        CE["Columnar Engine Cache<br/>22.2 MB / 400 MB Cap (22.3x Faster)"]
        ICE["Direct Apache Iceberg Table<br/>USING iceberg (0 MB local disk)"]
    end

    GCS[("Cloud Storage (GCS)<br/>1,000,000 Parquet Rows<br/>18-Mo POS History ($168.15M)")]
    VAI["Vertex AI (Global Endpoint)<br/>Gemini 2.5 Flash<br/>text-embedding-005"]

    Client <--> API
    API <-->|"AlloyDB Data API (HTTPS + IAM)"| AlloyDB
    OPS --- IDX
    OPS --- AIF
    AIF <--> VAI
    ICE <-->|"Zero-ETL Direct Read"| GCS
    ICE --- CE
    OPS <-->|"Live SQL JOIN & UNION ALL"| ICE
```

### Why One Database Wins
- **Sub-30ms Hybrid Retrieval:** Combine exact lexical SKU matching (`BM25`), semantic meaning (`alloydb_scann`), transactional stock/price filters, and live Iceberg shopper affinity in a single SQL query.
- **In-Database AI Without Data Movement:** Call Gemini directly from SQL with **PG 18 Smart Batching** (`Custom Scan (AIFunctionApply)`), grouping rows into batched inference calls rather than slow row-by-row external loops.
- **Zero-ETL Lakehouse Unification:** Mount `1,000,000` Apache Iceberg Parquet rows (`$168.15M` GMV) directly from Cloud Storage (`0 MB` of Express local disk consumed), compress them into just **`22.2 MB`** of the `400 MB` **Columnar Engine** cache for a **`22.3x` live speedup**, and `UNION ALL` historical orders with live checkouts for real-time stockout forecasting.
- **Closed-Loop Actionability:** Detect risk, diagnose root causes, find the best in-stock substitute, generate operational copy, and persist approved merchandising actions back into PostgreSQL in one workflow.

---

## Features Used Across All 4 Pillars

### 1. AI Search Studio (`ScaNN` + `BM25` + `RUM` + Filtered SQL + `ai.rank()`)

| Feature | Implementation in TrendCart | Verified Performance |
| :--- | :--- | :--- |
| **Vector Search (`alloydb_scann`)** | 768-dim `text-embedding-005` vectors indexed with `USING scann (embedding cosine)` (`<=>`) | **`16.8 ms`** (`Index Scan using idx_products_scann`) |
| **Full-Text Search (`pg_textsearch` BM25 & `rum`)** | Lexical BM25 index (`USING bm25 (search_text)`, `<@>`) + `rum` index for exact SKU & spec tokens (`TSA-40L`, `GTX-400`, `IPX7`) | **`18.6 ms`** |
| **Hybrid RRF + Structured SQL Filters** | Reciprocal Rank Fusion merging ScaNN + BM25 with live `category`, `price <= $150`, and `stock_qty > 0` filters | **`26.0 ms`** |
| **3-Way Showdown** | Side-by-side comparison of BM25-only vs. ScaNN-only vs. Hybrid RRF | Instant visual proof of why Hybrid wins |
| **Iceberg-Personalized `ai.rank()`** | Joins active shopper's 18-month GCS Iceberg category/spend profile directly into an in-SQL `ai.rank()` reranking prompt | Live personalized scores (`BAG-TSA-38L`: `9.5/10`, `BAG-TSA-40L`: `9.0/10`) |

![TrendCart AI Search Studio](docs/screenshots/01_search_studio.png)

<details>
<summary><strong>Sample SQL — Hybrid ScaNN + BM25 RRF + Iceberg-Personalized <code>ai.rank()</code></strong></summary>

```sql
WITH vector_hits AS (
    SELECT product_id,
           ROW_NUMBER() OVER (ORDER BY embedding <=> ai.embedding('trendcart-embed', 'carry-on backpack TSA-40L')::vector ASC) AS v_rank,
           (1 - (embedding <=> ai.embedding('trendcart-embed', 'carry-on backpack TSA-40L')::vector)) AS vector_sim
    FROM products
    WHERE stock_qty > 0 AND price <= 150
    ORDER BY embedding <=> ai.embedding('trendcart-embed', 'carry-on backpack TSA-40L')::vector ASC
    LIMIT 20
),
bm25_hits AS (
    SELECT product_id,
           ROW_NUMBER() OVER (ORDER BY search_text <@> 'carry-on backpack TSA-40L' ASC) AS b_rank,
           (search_text <@> 'carry-on backpack TSA-40L') AS bm25_score
    FROM products
    WHERE stock_qty > 0 AND price <= 150
    ORDER BY search_text <@> 'carry-on backpack TSA-40L' ASC
    LIMIT 20
),
fused AS (
    SELECT p.*, COALESCE(v.vector_sim, 0) AS vector_sim, COALESCE(b.bm25_score, 0) AS bm25_score,
           (COALESCE(0.55 / (15 + v.v_rank), 0) + COALESCE(0.45 / (15 + b.b_rank), 0)) AS rrf_score
    FROM vector_hits v
    FULL OUTER JOIN bm25_hits b ON v.product_id = b.product_id
    JOIN products p ON p.product_id = COALESCE(v.product_id, b.product_id)
    ORDER BY rrf_score DESC
    LIMIT 5
)
SELECT sku_code, name, price, stock_qty,
       ROUND(ai.rank(
           'Score 1-10 how well this product fits a frequent international traveler looking for carry-on TSA-40L under $150: '
           || sku_code || ' ' || name || ' - ' || description,
           model_id => 'trendcart-gemini'
       )::numeric, 2) AS ai_rank_score
FROM fused
ORDER BY ai_rank_score DESC;
```
</details>

---

### 2. AI Functions & PostgreSQL 18 Smart Batching

All **9 Vertex AI / Gemini functions** execute natively inside AlloyDB Express SQL, paired with **PostgreSQL 18 Smart Batching** (`google_ml_integration.enable_ai_function_acceleration = on`):

- **`ai.if()` + Visual Smart Batching Race:** Filters live catalog tables with any plain-English merchandising rule and benchmarks **Smart Batching ON (`Custom Scan (AIFunctionApply)`) vs. Row-by-Row OFF (`Index Scan`)** with a visual horizontal race bar and side-by-side `EXPLAIN` plans.
- **`ai.agg_summarize()` + `GROUP BY category`:** Native PostgreSQL aggregate AI function synthesizing executive merchandising briefings across all **213 live reviews** grouped by all 5 product categories directly inside SQL—zero external summarization loops.
- **`ai.analyze_sentiment()`**: Tags every incoming customer review (`positive` / `negative` / `neutral`).
- **`ai.classify()`**: Categorizes review issues into structured retail taxonomy (`Sizing/Fit`, `Quality/Defect`, `Shipping`, `Value`, `Design`).
- **`ai.extract()`**: Extracts structured JSON fit-bias & defect attributes (`{"fit_bias": "runs_small", "issue": "tight toe box"}`) directly from unstructured review text.
- **`ai.summarize()`**: Synthesizes an executive root-cause summary across all reviews for a SKU.
- **`ai.generate()`**: Drafts an actionable storefront sizing warning banner & merchandising copy.
- **`ai.embedding()` & `ai.rank()`**: Power semantic indexing and LLM reranking.
- **Live Review Simulator:** Insert a brand-new customer review directly into `live_reviews` and watch AlloyDB enrich it with sentiment, category, and JSON extraction in real time.

![TrendCart AI Functions & Smart Batching Race](docs/screenshots/03_ai_functions.png)

![TrendCart ai.agg_summarize Category Executive Briefings](docs/screenshots/03b_agg_summarize.png)

<details>
<summary><strong>Sample SQL — PG 18 Smart-Batched <code>ai.if()</code> & Verified <code>EXPLAIN</code> Plan</strong></summary>

```sql
SET google_ml_integration.enable_ai_function_acceleration = on;

SELECT product_id, sku_code, name, category, price, stock_qty
FROM products
WHERE category = 'Travel & Carry'
  AND ai.if(
      prompt => 'Is this product suitable for TSA airline carry-on travel? Product: ' || name || ' - ' || description,
      model_id => 'trendcart-gemini'
  )
LIMIT 12;

-- Verified EXPLAIN Plan on AlloyDB Express (PG 18.4):
-- Limit
--   -> Custom Scan (AIFunctionApply)
--        -> Seq Scan on products
--             Filter: (category = 'Travel & Carry'::text)
```
</details>

---

### 3. Direct Apache Iceberg Access & Columnar Engine (`USING iceberg` + `ai.forecast()`)

- **Zero-ETL Cloud Storage Mount at Scale:** **`1,000,000` rows** of 18-month historical POS transactions (**`$168.15M` GMV**, `7.52%` avg return rate) stored across 10 Snappy Parquet files in Cloud Storage and mounted directly via `CREATE TABLE historical_pos_orders (...) USING iceberg WITH (uri = 'gs://...');` — consuming **`0 MB` of AlloyDB Express local disk**.
- **Columnar Engine Acceleration:** Populated into AlloyDB's in-memory columnar cache via `SELECT google_columnar_engine_add('historical_pos_orders');` — compressing all `1,000,000` Parquet rows into just **`22.21 MB`** of the `400 MB` Express Columnar cache (`g_columnar_relations.status = 'Usable'`).
- **Live Direct GCS vs. Columnar Benchmark:** Toggles `SET google_columnar_engine.enable_columnar_scan = off` vs `on` across a 1M-row Iceberg + live `products` 2026 return audit join, proving a **`22.3x` live speedup (`56.4 ms` vs `1,259.1 ms`)** with a verified **`Parallel Custom Scan (columnar scan)`** `EXPLAIN` plan.
- **Live Lakehouse + Operational `UNION ALL` Forecasting & Viral Spike Simulator:** Combines 18-month GCS Iceberg daily sales with today's live `live_cart_events` to forecast 14-day demand and exact stockout dates (`ai.forecast()` TimesFM SQL pre-wired with automatic detection + SQL-grounded Holt-Winters seasonal fallback when no Model Garden TimesFM endpoint is deployed). Clicking **Simulate Viral Spike (+22 Live Orders)** inserts real checkout rows into AlloyDB and shifts the forecast chart and stockout countdown immediately.

![TrendCart Direct Iceberg Access & Forecasting](docs/screenshots/02_iceberg_forecast.png)

<details>
<summary><strong>Sample SQL — Direct Apache Iceberg Mount & Columnar Engine Acceleration</strong></summary>

```sql
CREATE TABLE historical_pos_orders (
    order_id       BIGINT           NOT NULL,
    order_date     DATE             NOT NULL,
    product_id     INT              NOT NULL,
    shopper_id     INT              NOT NULL,
    category       TEXT             NOT NULL,
    qty            INT              NOT NULL,
    unit_price     DOUBLE PRECISION NOT NULL,
    total_amount   DOUBLE PRECISION NOT NULL,
    region         TEXT             NOT NULL,
    is_returned    BOOLEAN          NOT NULL,
    return_reason  TEXT             NOT NULL
) USING iceberg
WITH (uri = 'gs://<your-iceberg-bucket>/trendcart/historical_pos_orders');

-- Cache hot Parquet columns in AlloyDB Columnar Engine memory
SELECT google_columnar_engine_add('historical_pos_orders');
```
</details>

---

### 4. Best Combo — Autonomous War Room & Streaming Gemini Copilot

Brings all three pillars together into one closed-loop merchandising agent:

1. **Stage 1 — Detect (Direct Iceberg + Live Orders):** Flags `TRL-GTX-400` with a `23%` historical Iceberg return rate (`"Too Small"`), only `38` units left, and `554` forecasted 14-day demand units (critical stockout imminent).
2. **Stage 2 — Diagnose (5 Parallel In-SQL AI Functions):** Runs `ai.analyze_sentiment`, `ai.classify`, `ai.extract`, `ai.summarize`, and `ai.generate` on live reviews to isolate the exact narrow toe-box defect.
3. **Stage 3 — Substitute (Hybrid ScaNN + BM25 + SQL Stock Filter + `ai.rank()`):** Finds in-stock waterproof trail shoes (`stock_qty >= 80`) and ranks **`TRL-WIDE-410` (TerraGlide Wide-Toe Stability Runner, 245 in stock)** as the `#1` replacement (`ai.rank: 10/10`).
4. **Stage 4 — Act & Persist (`ai.generate()` + Postgres Write):** Generates a 3-part Storefront Sizing Banner, Substitute Cross-Sell Campaign, and Supplier Restock Alert—and persists the approved playbook directly into `ai_merch_actions`.
5. **Streaming Gemini Copilot Drawer:** Slide-over SSE-streaming Gemini 2.5 Flash agent wired directly to AlloyDB Express SQL tools (`query_iceberg_lakehouse_radar`, `hybrid_product_search`, `analyze_product_reviews`, `forecast_sku_demand`) displaying expandable SQL tool execution thoughts, formatted Markdown tables, and clickable follow-up prompts.

![TrendCart Autonomous War Room](docs/screenshots/04_war_room.png)

![TrendCart Streaming Gemini Copilot](docs/screenshots/05_gemini_copilot.png)

---

### 5. AlloyDB Express Ops, Scale-to-Zero, 1-Click Production Upgrade & Friction Log

- **Live Resource Telemetry (`GET /api/express/ops`):** Real-time gauges queried straight from `pg_stat_user_tables`, `g_columnar_relations`, and `pg_extension` — proving operational tables use **`2.12 MB / 20 GB`** local disk, Columnar Engine compresses `1,000,000` Iceberg rows into **`22.21 MB / 400 MB`** RAM, and the GCS lakehouse uses **`0 MB`** local Express disk.
- **Interactive Scale-to-Zero Calculator (`$0/hr` Idle):** Models monthly dev/staging/demo cost savings (up to **98% lower** than always-on enterprise instances) with 15-minute auto-pause and ~8s cold wake.
- **Interactive 1-Click Production HA Upgrade Modal:** Runs live in-place preflight checks (PG 18.4 extension parity, ScaNN + BM25 indexes, 1M Iceberg mount, IAM auth) and provides ready-to-run `gcloud beta alloydb clusters upgrade` and REST API snippets for zero-migration graduation to `288 vCPUs`, `128 TiB`, and `99.99%` HA SLA.
- **Dedicated PG 18 Engineering Friction Log:** Five real-world preview findings (`F-01`–`F-05`) and verified workarounds documented in-app and in [`FRICTION_LOG.md`](FRICTION_LOG.md).

![TrendCart Express Ops & Scale-to-Zero](docs/screenshots/06_express_ops_friction.png)

![TrendCart 1-Click Production HA Upgrade Modal](docs/screenshots/07_one_click_upgrade.png)

---

## Repository Structure

```text
trendcart-alloydb-express/
├── backend/
│   ├── config.py             # Environment & .env configuration loader
│   ├── db.py                 # AlloyDB Data API (HTTPS + IAM) client & EXPLAIN helper
│   ├── services.py           # All 5 views: Hybrid Search, 9 AI Functions, 1M Iceberg/Columnar, War Room, Express Ops
│   ├── agent.py              # SSE-streaming Gemini 2.5 Flash tool-calling Copilot
│   ├── main.py               # FastAPI API + static SPA & demo player mounting
│   ├── requirements.txt      # Full local dev & data-generation dependencies
│   └── requirements-runtime.txt # Slim Cloud Run runtime dependencies
├── frontend/
│   ├── src/
│   │   ├── App.jsx           # Main shell, KPI bar, 5-tab nav, 1-Click Upgrade trigger, Light/Dark theme
│   │   ├── api.js            # Axios client & currency/number formatters
│   │   └── components/
│   │       ├── SearchStudioTab.jsx      # Pillar 1: 3-Way Showdown + Hybrid + ai.rank()
│   │       ├── AiFunctionsTab.jsx       # Pillar 2: Smart Batching Race + 5-Fn Review Intel + ai.agg_summarize()
│   │       ├── IcebergForecastTab.jsx   # Pillar 3: 1M-Row GCS Iceberg + Columnar Benchmark + Forecast
│   │       ├── WarRoomTab.jsx           # Pillar 4: 4-Stage Combo Pipeline + Action Persistence
│   │       ├── ExpressOpsTab.jsx        # Pillar 5: Live Disk/Columnar Gauges + Scale-to-Zero + Friction Log
│   │       ├── UpgradeModal.jsx         # Interactive 1-Click Express -> Production HA Upgrade Modal
│   │       ├── ChatPanel.jsx            # Streaming SSE Gemini Copilot drawer
│   │       ├── SqlInspectorDrawer.jsx   # Live SQL & EXPLAIN telemetry drawer
│   │       └── ProductDetailDrawer.jsx  # Cross-pillar SKU drill-down drawer
│   └── package.json
├── scripts/
│   ├── generate_data.py      # Generates 122 SKUs, 24 personas, 213 reviews, 246 live events, & 1,000,000 Iceberg Parquet rows
│   └── setup_db.py           # Initializes AlloyDB extensions, tables, 768d embeddings, ScaNN/BM25/RUM, & Iceberg cache
├── data/                     # Deterministic synthetic catalog, personas, reviews, & live cart seeds
├── demo_video/
│   ├── trendcart_4min_demo.mp4          # 3m 50s 1080p v3 narrated demo (ducked Lyria 2 bed + UI SFX, -14.0 LUFS)
│   ├── trendcart_4min_demo.srt          # Sidecar subtitles
│   ├── trendcart_4min_demo_transcript.txt
│   └── watch.html                       # Browser player with chapter jump markers
├── docs/
│   ├── TrendCart_AlloyDB_Express_Pitch_Deck.pdf  # 5-slide hackathon pitch deck (problem, architecture, benchmarks, impact)
│   └── screenshots/          # Verified UI screenshots across all 5 tabs, Copilot & Upgrade Modal
├── Dockerfile                # Multi-stage Node 22 + Python 3.12 container for Zero-VPC Cloud Run
├── FRICTION_LOG.md           # 5 verified AlloyDB Express PG 18 engineering findings & workarounds
├── .env.example              # Template configuration file
├── run_demo.sh               # One-command build & launch script
└── LICENSE                   # Apache 2.0
```

---

## Quick Start (Reproduce on Your Own AlloyDB Express Cluster)

### 1. Prerequisites
- A Google Cloud project with **AlloyDB API**, **Vertex AI API**, and **Cloud Storage** enabled.
- An **AlloyDB Express (PostgreSQL 18)** cluster & primary instance (`>= 2 vCPU / 8 GB RAM`) with **Data API enabled** and these database flags set:
  ```text
  alloydb.iam_authentication=on
  google_columnar_engine.enabled=on
  google_columnar_engine.enable_iceberg_reads=on
  google_ml_integration.enable_ai_query_engine=on
  google_ml_integration.enable_preview_ai_functions=on
  google_ml_integration.enable_ai_function_acceleration=on
  ```
- Grant the AlloyDB cluster service account `roles/storage.objectViewer` on your GCS Iceberg bucket and `roles/aiplatform.user` on your GCP project.
- Authenticate locally via Application Default Credentials:
  ```bash
  gcloud auth application-default login
  ```
- Python `3.11+` and Node.js `20+`.

### 2. Configure Environment
```bash
git clone https://github.com/saurabh8774/trendcart-alloydb-express.git
cd trendcart-alloydb-express
cp .env.example .env
# Edit .env with your GCP_PROJECT_ID, GCP_PROJECT_NUMBER, ALLOYDB_REGION, and ICEBERG_BUCKET
```

### 3. Install Dependencies & Seed Data
```bash
# Backend virtual environment
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt

# Generate 1,000,000-row Apache Iceberg Parquet dataset to Cloud Storage
backend/.venv/bin/python scripts/generate_data.py

# Initialize AlloyDB Express schema, 768-dim embeddings, ScaNN/BM25/RUM indexes, & Columnar Engine cache
backend/.venv/bin/python scripts/setup_db.py

# Build React + Vite frontend
(cd frontend && npm install && npm run build)
```

### 4. Run TrendCart
```bash
chmod +x run_demo.sh
./run_demo.sh
```
Open **`http://localhost:8000`** for the live app (or **`http://localhost:8000/demo-video/watch.html`** to play the embedded 4-minute narrated demo).

---

### 5. Deploy Live to Google Cloud Run (Zero VPC Required!)

Because TrendCart connects to AlloyDB Express over the **HTTPS AlloyDB Data API (`:executeSql`)** using Cloud IAM Application Default Credentials, **no VPC connector or AlloyDB Auth Proxy is required**:

```bash
# 1. Create an AlloyDB IAM user for your Cloud Run runtime service account
#    (Note: AlloyDB IAM service account roles omit the .gserviceaccount.com suffix)
gcloud alloydb users create "<YOUR_RUN_SA>@<YOUR_GCP_PROJECT_ID>.iam" \
  --cluster=trendcart-express \
  --region=<YOUR_REGION> \
  --type=IAM_BASED \
  --superuser=true

# 2. Build & deploy directly from the included multi-stage Dockerfile
gcloud run deploy trendcart-demo \
  --source . \
  --region <YOUR_REGION> \
  --service-account "<YOUR_RUN_SA>@<YOUR_GCP_PROJECT_ID>.iam.gserviceaccount.com" \
  --memory 1Gi --cpu 1 --timeout 120s \
  --set-env-vars "GCP_PROJECT_ID=<YOUR_GCP_PROJECT_ID>,GCP_PROJECT_NUMBER=<YOUR_PROJECT_NUMBER>,ALLOYDB_REGION=<YOUR_REGION>,ALLOYDB_CLUSTER=trendcart-express,ALLOYDB_INSTANCE=trendcart-primary,ICEBERG_BUCKET=<YOUR_ICEBERG_BUCKET>"
```

---

## Optional: Live TimesFM `ai.forecast()` Upgrade

TrendCart ships with the full AlloyDB `ai.forecast()` SQL pre-wired in `backend/services.py` and visible in the SQL Inspector. If you deploy a **Vertex AI Model Garden TimesFM 2.0** endpoint in your region and register it as `timesfm_v2` (`model_type => 'ts_forecasting'`), TrendCart automatically detects the registered model and switches from the SQL-grounded Holt-Winters seasonal fallback to live TimesFM inference with zero code changes.

---

## License

Licensed under the [Apache License 2.0](LICENSE).
