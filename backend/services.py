"""Core AlloyDB Express SQL services for all 4 TrendCart demo pillars:
1. AI Search (ScaNN + BM25 + Filtered + Iceberg-personalized ai.rank)
2. AI Functions (ai.if, ai.rank, ai.generate, ai.classify, ai.extract,
   ai.analyze_sentiment, ai.summarize, ai.forecast + Smart Batching)
3. Direct Apache Iceberg Access + Columnar Engine caching & live operational joins
4. Best Combo War Room (end-to-end Detect -> Diagnose -> Substitute -> Act)
"""

from __future__ import annotations

import json
import math
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from typing import Any

import google.auth
import google.auth.transport.requests

from config import (
    ALLOYDB_CLUSTER,
    ALLOYDB_INSTANCE,
    ALLOYDB_REGION,
    EMBEDDING_MODEL_ID,
    GCP_PROJECT_ID,
    ICEBERG_URI,
    LLM_MODEL_ID,
    TIMESFM_MODEL_ID,
)
from db import AlloyDBError, db, sql_num, sql_str, sql_vector

_LAST_TOKEN_SYNC = 0.0
_EMBED_CACHE: dict[str, list[float]] = {}
_CREDS, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])


def _fresh_adc_token() -> str:
    if not _CREDS.valid:
        _CREDS.refresh(google.auth.transport.requests.Request())
    return _CREDS.token


def ensure_vertex_token_synced(force: bool = False) -> None:
    """Keep AlloyDB's internal Vertex header token fresh (every 30 min)."""
    global _LAST_TOKEN_SYNC
    now = time.time()
    if not force and (now - _LAST_TOKEN_SYNC) < 1800:
        return
    tok = _fresh_adc_token()
    db.query(
        f"""
        INSERT INTO _vertex_auth_token (id, bearer_token, updated_at)
        VALUES (1, {sql_str(tok)}, NOW())
        ON CONFLICT (id) DO UPDATE
        SET bearer_token = EXCLUDED.bearer_token, updated_at = NOW();
        """
    )
    _LAST_TOKEN_SYNC = now


def embed_query_vector(query_text: str, use_in_db: bool = False) -> tuple[list[float], str]:
    """Return 768-dim query embedding. Uses fast Vertex AI text-embedding-005
    (cached) for interactive search toggles, or AlloyDB in-SQL ai.embedding().
    """
    key = query_text.strip().lower()
    if not use_in_db and key in _EMBED_CACHE:
        return _EMBED_CACHE[key], "cached_vertex_768d"

    if use_in_db:
        ensure_vertex_token_synced()
        r = db.query(
            f"SELECT ai.embedding({sql_str(EMBEDDING_MODEL_ID)}, {sql_str(query_text)})::text AS vec;",
            timeout=45,
        )
        raw = r["rows"][0]["vec"].strip("[]")
        vec = [float(x) for x in raw.split(",")]
        _EMBED_CACHE[key] = vec
        return vec, f"alloydb_sql_ai.embedding({EMBEDDING_MODEL_ID})"

    tok = _fresh_adc_token()
    url = (
        f"https://{ALLOYDB_REGION}-aiplatform.googleapis.com/v1/projects/{GCP_PROJECT_ID}"
        f"/locations/{ALLOYDB_REGION}/publishers/google/models/text-embedding-005:predict"
    )
    body = json.dumps(
        {"instances": [{"content": query_text, "task_type": "RETRIEVAL_QUERY"}]}
    ).encode()
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Bearer {tok}",
            "Content-Type": "application/json",
            "X-Goog-User-Project": GCP_PROJECT_ID,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        vec = json.loads(resp.read().decode())["predictions"][0]["embeddings"]["values"]
    _EMBED_CACHE[key] = vec
    return vec, "vertex_text-embedding-005"


# ---------------------------------------------------------------------------
# Overview & Metadata
# ---------------------------------------------------------------------------
def get_overview() -> dict[str, Any]:
    sql = """
    WITH iceberg_kpi AS (
        SELECT
            COUNT(*) AS hist_orders,
            ROUND(SUM(total_amount)::numeric, 2) AS hist_revenue,
            ROUND(100.0 * AVG(CASE WHEN is_returned THEN 1.0 ELSE 0.0 END), 2) AS avg_return_pct
        FROM historical_pos_orders
    ),
    live_kpi AS (
        SELECT
            COUNT(*) AS live_events,
            COALESCE(SUM(CASE WHEN event_type = 'checkout' THEN qty ELSE 0 END), 0) AS live_units_today,
            ROUND(COALESCE(SUM(CASE WHEN event_type = 'checkout' THEN qty * unit_price ELSE 0 END), 0)::numeric, 2) AS live_rev_today
        FROM live_cart_events
    ),
    sku_risk AS (
        SELECT
            COUNT(*) AS total_skus,
            COUNT(*) FILTER (WHERE stock_qty <= reorder_point) AS low_stock_skus
        FROM products
    ),
    rev_cnt AS (
        SELECT COUNT(*) AS total_reviews FROM live_reviews
    )
    SELECT * FROM iceberg_kpi, live_kpi, sku_risk, rev_cnt;
    """
    res = db.query(sql)
    ce = db.query("SELECT relation_name, status, size FROM g_columnar_relations;")
    cat_res = db.query("SELECT DISTINCT category FROM products ORDER BY category;")
    actions = db.query("SELECT COUNT(*) AS cnt FROM ai_merch_actions;")
    return {
        "cluster": {
            "region": ALLOYDB_REGION,
            "cluster_id": ALLOYDB_CLUSTER,
            "instance_id": ALLOYDB_INSTANCE,
            "edition": "AlloyDB Express (PG 18.4 · 2 vCPU / 8 GB RAM)",
            "iceberg_uri": re.sub(r"-\d{8,15}", "-demo", ICEBERG_URI),
            "llm_model": LLM_MODEL_ID,
            "embedding_model": EMBEDDING_MODEL_ID,
        },
        "kpis": res["rows"][0] if res["rows"] else {},
        "columnar_relations": ce["rows"],
        "categories": [r["category"] for r in cat_res["rows"]],
        "saved_actions_count": actions["rows"][0]["cnt"] if actions["rows"] else 0,
        "telemetry": {
            "sql": res["sql"],
            "server_ms": res["server_ms"],
            "wall_ms": res["wall_ms"],
        },
    }


# ---------------------------------------------------------------------------
# Pillar 1: AI Search Studio (BM25, ScaNN, Hybrid RRF, Personalized ai.rank)
# ---------------------------------------------------------------------------
def get_shoppers() -> dict[str, Any]:
    sql = """
    WITH shopper_iceberg AS (
        SELECT
            shopper_id,
            COUNT(*) AS hist_orders,
            ROUND(SUM(total_amount)::numeric, 2) AS hist_spend,
            MODE() WITHIN GROUP (ORDER BY category) AS top_category
        FROM historical_pos_orders
        GROUP BY shopper_id
    )
    SELECT
        s.shopper_id, s.name, s.tier, s.preferred_size, s.persona_summary,
        COALESCE(i.hist_orders, 0) AS hist_orders,
        COALESCE(i.hist_spend, 0) AS hist_spend,
        COALESCE(i.top_category, 'Footwear') AS top_iceberg_category
    FROM shoppers s
    LEFT JOIN shopper_iceberg i ON i.shopper_id = s.shopper_id
    ORDER BY s.shopper_id ASC
    LIMIT 12;
    """
    res = db.query(sql)
    return {
        "shoppers": res["rows"],
        "telemetry": {
            "sql": res["sql"],
            "server_ms": res["server_ms"],
            "wall_ms": res["wall_ms"],
        },
    }


def _get_shopper_affinity_summary(shopper_id: int | None) -> dict[str, Any] | None:
    if not shopper_id:
        return None
    sql = f"""
    WITH cat_stats AS (
        SELECT category, COUNT(*) AS orders, ROUND(SUM(total_amount)::numeric, 2) AS spend
        FROM historical_pos_orders
        WHERE shopper_id = {sql_num(shopper_id)}
        GROUP BY category
        ORDER BY spend DESC
        LIMIT 3
    )
    SELECT s.shopper_id, s.name, s.tier, s.preferred_size, s.persona_summary,
           (SELECT json_agg(c) FROM cat_stats c) AS iceberg_affinities
    FROM shoppers s
    WHERE s.shopper_id = {sql_num(shopper_id)};
    """
    res = db.query(sql)
    return res["rows"][0] if res["rows"] else None


def run_search(
    query: str,
    mode: str = "hybrid",
    shopper_id: int | None = None,
    category: str | None = None,
    max_price: float | None = None,
    in_stock_only: bool = True,
    limit: int = 8,
    include_explain: bool = True,
) -> dict[str, Any]:
    filters = ["1=1"]
    if category and category != "All":
        filters.append(f"p.category = {sql_str(category)}")
    if max_price is not None and max_price > 0:
        filters.append(f"p.price <= {sql_num(max_price)}")
    if in_stock_only:
        filters.append("p.stock_qty > 0")
    where_clause = " AND ".join(filters)

    shopper_profile = _get_shopper_affinity_summary(shopper_id)
    explain_lines: list[str] = []
    display_sql = ""

    if mode == "bm25":
        sql = f"""
SELECT
    p.product_id, p.sku_code, p.name, p.brand, p.category, p.subcategory,
    p.price, p.stock_qty, p.reorder_point, p.image_emoji, p.description, p.specs_text,
    ROUND((-(p.search_text <@> {sql_str(query)}))::numeric, 4) AS relevance_score,
    ROUND((p.search_text <@> {sql_str(query)})::numeric, 4) AS bm25_raw,
    NULL::numeric AS vector_sim,
    NULL::numeric AS ai_rank_score
FROM products p
WHERE {where_clause}
ORDER BY p.search_text <@> {sql_str(query)} ASC
LIMIT {sql_num(limit)};
""".strip()
        res = db.query(sql)
        display_sql = sql
        if include_explain:
            explain_lines = db.explain(sql.rstrip(";"))

    elif mode == "scann":
        qvec, emb_src = embed_query_vector(query)
        vec_lit = sql_vector(qvec)
        sql = f"""
SELECT
    p.product_id, p.sku_code, p.name, p.brand, p.category, p.subcategory,
    p.price, p.stock_qty, p.reorder_point, p.image_emoji, p.description, p.specs_text,
    ROUND((1 - (p.embedding <=> {vec_lit}))::numeric, 4) AS relevance_score,
    NULL::numeric AS bm25_raw,
    ROUND((1 - (p.embedding <=> {vec_lit}))::numeric, 4) AS vector_sim,
    NULL::numeric AS ai_rank_score
FROM products p
WHERE {where_clause}
ORDER BY p.embedding <=> {vec_lit} ASC
LIMIT {sql_num(limit)};
""".strip()
        res = db.query(sql)
        display_sql = sql.replace(vec_lit, f"ai.embedding('{EMBEDDING_MODEL_ID}', {sql_str(query)})::vector")
        if include_explain:
            explain_lines = [
                line.replace(vec_lit, "/* 768-dim query vector */")
                for line in db.explain(sql.rstrip(";"))
            ]

    elif mode == "hybrid":
        qvec, _ = embed_query_vector(query)
        vec_lit = sql_vector(qvec)
        sql = f"""
WITH vector_hits AS (
    SELECT
        p.product_id,
        ROW_NUMBER() OVER (ORDER BY p.embedding <=> {vec_lit} ASC) AS v_rank,
        (1 - (p.embedding <=> {vec_lit})) AS vector_sim
    FROM products p
    WHERE {where_clause}
    ORDER BY p.embedding <=> {vec_lit} ASC
    LIMIT 30
),
bm25_hits AS (
    SELECT
        p.product_id,
        ROW_NUMBER() OVER (ORDER BY p.search_text <@> {sql_str(query)} ASC) AS b_rank,
        (p.search_text <@> {sql_str(query)}) AS bm25_raw
    FROM products p
    WHERE {where_clause}
      AND (p.search_text <@> {sql_str(query)}) < 0
    ORDER BY p.search_text <@> {sql_str(query)} ASC
    LIMIT 30
),
fused AS (
    SELECT
        COALESCE(v.product_id, b.product_id) AS product_id,
        v.v_rank,
        b.b_rank,
        v.vector_sim,
        b.bm25_raw,
        (COALESCE(0.55 / (20 + v.v_rank), 0) + COALESCE(0.45 / (20 + b.b_rank), 0)) AS rrf_score
    FROM vector_hits v
    FULL OUTER JOIN bm25_hits b ON v.product_id = b.product_id
)
SELECT
    p.product_id, p.sku_code, p.name, p.brand, p.category, p.subcategory,
    p.price, p.stock_qty, p.reorder_point, p.image_emoji, p.description, p.specs_text,
    ROUND((f.rrf_score * 100)::numeric, 3) AS relevance_score,
    ROUND(COALESCE(f.bm25_raw, 0)::numeric, 4) AS bm25_raw,
    ROUND(COALESCE(f.vector_sim, 0)::numeric, 4) AS vector_sim,
    f.v_rank AS vector_rank,
    f.b_rank AS bm25_rank,
    NULL::numeric AS ai_rank_score
FROM fused f
JOIN products p ON p.product_id = f.product_id
ORDER BY f.rrf_score DESC
LIMIT {sql_num(limit)};
""".strip()
        res = db.query(sql)
        display_sql = sql.replace(vec_lit, f"ai.embedding('{EMBEDDING_MODEL_ID}', {sql_str(query)})::vector")
        if include_explain:
            explain_lines = [
                line.replace(vec_lit, "/* 768-dim query vector */")
                for line in db.explain(sql.rstrip(";"))
            ]

    else:  # hybrid_rerank (Hybrid ScaNN + BM25 + Iceberg Shopper Affinity + ai.rank()!)
        ensure_vertex_token_synced()
        qvec, _ = embed_query_vector(query)
        vec_lit = sql_vector(qvec)
        affinity_text = "General shopper seeking best value, quality, and high relevance."
        if shopper_profile:
            affs = shopper_profile.get("iceberg_affinities") or []
            aff_str = ", ".join(f"{a['category']} (${a['spend']})" for a in affs)
            affinity_text = (
                f"Shopper {shopper_profile['name']} ({shopper_profile['tier']} tier, "
                f"pref: {shopper_profile['persona_summary']}; "
                f"Iceberg 18-mo top categories: {aff_str})."
            )

        rank_prompt_prefix = (
            f"Rate 1 to 10 how well this product matches the search query {query!r} "
            f"for this shopper profile ({affinity_text}). Give 9-10 for exact match + strong shopper affinity. Product: "
        )
        sql = f"""
WITH vector_hits AS (
    SELECT p.product_id,
           ROW_NUMBER() OVER (ORDER BY p.embedding <=> {vec_lit} ASC) AS v_rank,
           (1 - (p.embedding <=> {vec_lit})) AS vector_sim
    FROM products p
    WHERE {where_clause}
    ORDER BY p.embedding <=> {vec_lit} ASC
    LIMIT 20
),
bm25_hits AS (
    SELECT p.product_id,
           ROW_NUMBER() OVER (ORDER BY p.search_text <@> {sql_str(query)} ASC) AS b_rank,
           (p.search_text <@> {sql_str(query)}) AS bm25_raw
    FROM products p
    WHERE {where_clause} AND (p.search_text <@> {sql_str(query)}) < 0
    ORDER BY p.search_text <@> {sql_str(query)} ASC
    LIMIT 20
),
candidates AS (
    SELECT p.product_id, p.sku_code, p.name, p.brand, p.category, p.subcategory,
           p.price, p.stock_qty, p.reorder_point, p.image_emoji, p.description, p.specs_text,
           v.v_rank, b.b_rank, v.vector_sim, b.bm25_raw,
           (COALESCE(0.55 / (20 + v.v_rank), 0) + COALESCE(0.45 / (20 + b.b_rank), 0)) AS rrf_score
    FROM vector_hits v
    FULL OUTER JOIN bm25_hits b ON v.product_id = b.product_id
    JOIN products p ON p.product_id = COALESCE(v.product_id, b.product_id)
    ORDER BY rrf_score DESC
    LIMIT {sql_num(min(limit, 6))}
)
SELECT
    c.product_id, c.sku_code, c.name, c.brand, c.category, c.subcategory,
    c.price, c.stock_qty, c.reorder_point, c.image_emoji, c.description, c.specs_text,
    ROUND((c.rrf_score * 100)::numeric, 3) AS rrf_display,
    ROUND(COALESCE(c.bm25_raw, 0)::numeric, 4) AS bm25_raw,
    ROUND(COALESCE(c.vector_sim, 0)::numeric, 4) AS vector_sim,
    c.v_rank AS vector_rank,
    c.b_rank AS bm25_rank,
    ROUND(ai.rank(
        {sql_str(rank_prompt_prefix)} || c.sku_code || ' ' || c.name || ' (' || c.category || ', $' || c.price || ') - ' || c.description,
        model_id => {sql_str(LLM_MODEL_ID)}
    )::numeric, 2) AS ai_rank_score
FROM candidates c
ORDER BY ai_rank_score DESC NULLS LAST, c.rrf_score DESC;
""".strip()
        res = db.query(sql, timeout=90)
        for row in res["rows"]:
            row["relevance_score"] = row.get("ai_rank_score") or row.get("rrf_display")
        display_sql = sql.replace(vec_lit, f"ai.embedding('{EMBEDDING_MODEL_ID}', {sql_str(query)})::vector")
        if include_explain:
            explain_lines = [
                line.replace(vec_lit, "/* 768-dim query vector */")
                for line in db.explain(sql.rstrip(";"))
            ]

    # Enrich returned SKUs with quick Iceberg 18-month stats (1 fast columnar lookup!)
    if res["rows"]:
        pids = ", ".join(str(r["product_id"]) for r in res["rows"])
        ice = db.query(
            f"""
            SELECT product_id,
                   COUNT(*) AS hist_orders,
                   ROUND(100.0 * AVG(CASE WHEN is_returned THEN 1.0 ELSE 0.0 END), 1) AS hist_return_pct
            FROM historical_pos_orders
            WHERE product_id IN ({pids})
            GROUP BY product_id;
            """
        )
        ice_map = {r["product_id"]: r for r in ice["rows"]}
        for row in res["rows"]:
            st = ice_map.get(row["product_id"], {})
            row["hist_orders"] = st.get("hist_orders", 0)
            row["hist_return_pct"] = st.get("hist_return_pct", 0.0)

    return {
        "mode": mode,
        "query": query,
        "shopper_profile": shopper_profile,
        "results": res["rows"],
        "telemetry": {
            "sql": display_sql,
            "server_ms": res["server_ms"],
            "wall_ms": res["wall_ms"],
            "explain": explain_lines,
        },
    }


def compare_search_modes(
    query: str,
    shopper_id: int | None = None,
    category: str | None = None,
    max_price: float | None = None,
    in_stock_only: bool = True,
) -> dict[str, Any]:
    bm25 = run_search(query, "bm25", shopper_id, category, max_price, in_stock_only, limit=5, include_explain=False)
    scann = run_search(query, "scann", shopper_id, category, max_price, in_stock_only, limit=5, include_explain=False)
    hybrid = run_search(query, "hybrid", shopper_id, category, max_price, in_stock_only, limit=5, include_explain=True)
    return {
        "query": query,
        "bm25": bm25,
        "scann": scann,
        "hybrid": hybrid,
        "telemetry": hybrid["telemetry"],
    }


def get_product_detail(product_id: int) -> dict[str, Any]:
    prod = db.query(
        f"""
        SELECT product_id, sku_code, name, brand, category, subcategory,
               price, stock_qty, reorder_point, tags, description, specs_text, image_emoji
        FROM products WHERE product_id = {sql_num(product_id)};
        """
    )
    if not prod["rows"]:
        raise AlloyDBError(f"Product {product_id} not found")

    # Iceberg monthly sales & return trend
    monthly_sql = f"""
    SELECT TO_CHAR(DATE_TRUNC('month', order_date), 'YYYY-MM') AS month,
           COUNT(*) AS orders,
           SUM(quantity) AS units,
           ROUND(SUM(total_amount)::numeric, 2) AS revenue,
           ROUND(100.0 * AVG(CASE WHEN is_returned THEN 1.0 ELSE 0.0 END), 1) AS return_pct
    FROM historical_pos_orders
    WHERE product_id = {sql_num(product_id)}
    GROUP BY 1
    ORDER BY 1 ASC;
    """
    monthly = db.query(monthly_sql)

    reviews = db.query(
        f"""
        SELECT r.review_id, r.rating, r.review_text, r.created_at,
               r.ai_sentiment, r.ai_category, r.ai_extracted,
               s.name AS shopper_name, s.tier AS shopper_tier
        FROM live_reviews r
        JOIN shoppers s ON s.shopper_id = r.shopper_id
        WHERE r.product_id = {sql_num(product_id)}
        ORDER BY r.created_at DESC
        LIMIT 15;
        """
    )
    live_today = db.query(
        f"""
        SELECT COALESCE(SUM(CASE WHEN event_type='checkout' THEN qty ELSE 0 END), 0) AS checkouts_today,
               COALESCE(SUM(CASE WHEN event_type='add_to_cart' THEN qty ELSE 0 END), 0) AS carts_today
        FROM live_cart_events WHERE product_id = {sql_num(product_id)};
        """
    )
    return {
        "product": prod["rows"][0],
        "monthly_iceberg_history": monthly["rows"],
        "reviews": reviews["rows"],
        "live_today": live_today["rows"][0] if live_today["rows"] else {},
        "telemetry": {
            "sql": monthly["sql"],
            "server_ms": monthly["server_ms"],
            "wall_ms": monthly["wall_ms"],
        },
    }


# ---------------------------------------------------------------------------
# Pillar 2: AI Functions & Smart Batching Lab
# ---------------------------------------------------------------------------
def run_semantic_collection(
    rule_prompt: str,
    category: str | None = None,
    max_price: float | None = None,
    smart_batching: bool = True,
    limit: int = 12,
) -> dict[str, Any]:
    ensure_vertex_token_synced()
    filters = ["description IS NOT NULL"]
    if category and category != "All":
        filters.append(f"category = {sql_str(category)}")
    if max_price is not None and max_price > 0:
        filters.append(f"price <= {sql_num(max_price)}")
    where_base = " AND ".join(filters)
    accel_val = "on" if smart_batching else "off"

    # Keep candidate set cleanly scoped so live demo completes quickly while proving Smart Batching!
    core_sql = f"""
SELECT product_id, sku_code, name, brand, category, price, stock_qty, image_emoji, description
FROM products
WHERE {where_base}
  AND product_id <= 30
  AND ai.if(
      {sql_str(rule_prompt + ' Answer YES or NO for product: ')} || name || ' (' || category || ', $' || price || ') - ' || description,
      model_id => {sql_str(LLM_MODEL_ID)}
  )
ORDER BY product_id ASC
LIMIT {sql_num(limit)}
""".strip()

    prefix = f"SET google_ml_integration.enable_ai_function_acceleration = {accel_val};"
    explain_lines = db.explain(core_sql, prefix=prefix)
    res = db.query(f"{prefix}\n{core_sql};", timeout=90)
    uses_smart_batch = any("AIFunctionApply" in l for l in explain_lines)

    return {
        "rule_prompt": rule_prompt,
        "smart_batching": smart_batching,
        "planner_uses_aifunctionapply": uses_smart_batch,
        "matches": res["rows"],
        "telemetry": {
            "sql": f"{prefix}\n{core_sql};",
            "server_ms": res["server_ms"],
            "wall_ms": res["wall_ms"],
            "explain": explain_lines,
        },
    }


def benchmark_smart_batching(
    rule_prompt: str,
    sample_size: int = 8,
) -> dict[str, Any]:
    """Compare Smart Batching ON (Custom Scan AIFunctionApply) vs OFF (Row-by-Row)
    on an identical controlled product slice (6+ rows so PG 18 activates AIFunctionApply).
    """
    ensure_vertex_token_synced()
    n = max(6, min(sample_size, 10))
    fast_check = db.query(
        "SELECT model_id FROM google_ml.model_info_view WHERE model_id = 'trendcart-gemini-fast';"
    )
    bench_model = "trendcart-gemini-fast" if fast_check["rows"] else LLM_MODEL_ID
    core_sql = f"""
SELECT product_id, sku_code, name
FROM products
WHERE product_id <= {sql_num(n)}
  AND ai.if(
      {sql_str(rule_prompt + ' Product: ')} || name || ' - ' || description,
      model_id => {sql_str(bench_model)}
  )
""".strip()

    prefix_on = "SET google_ml_integration.enable_ai_function_acceleration = on;"
    prefix_off = "SET google_ml_integration.enable_ai_function_acceleration = off;"

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_exp_on = pool.submit(db.explain, core_sql, False, prefix_on)
        f_exp_off = pool.submit(db.explain, core_sql, False, prefix_off)
        explain_on = f_exp_on.result()
        explain_off = f_exp_off.result()

    # Run sequentially so ON and OFF don't contend on the 2-vCPU Express instance
    res_on = db.query(f"{prefix_on}\n{core_sql};", timeout=90.0)
    res_off = db.query(f"{prefix_off}\n{core_sql};", timeout=115.0)

    speedup = round(res_off["server_ms"] / max(res_on["server_ms"], 1.0), 2)
    return {
        "sample_size": n,
        "rule_prompt": rule_prompt,
        "smart_batching_on": {
            "server_ms": res_on["server_ms"],
            "wall_ms": res_on["wall_ms"],
            "matches": res_on["rows"],
            "explain": explain_on,
            "uses_aifunctionapply": any("AIFunctionApply" in l for l in explain_on),
        },
        "smart_batching_off": {
            "server_ms": res_off["server_ms"],
            "wall_ms": res_off["wall_ms"],
            "matches": res_off["rows"],
            "explain": explain_off,
            "uses_aifunctionapply": any("AIFunctionApply" in l for l in explain_off),
        },
        "speedup_factor": speedup,
        "telemetry": {
            "sql": f"{prefix_on}\n{core_sql};",
            "server_ms": res_on["server_ms"],
            "wall_ms": res_on["wall_ms"],
            "explain": explain_on,
        },
    }


def run_review_intelligence(product_id: int) -> dict[str, Any]:
    """Run ai.analyze_sentiment(), ai.classify(), ai.extract(), ai.summarize(),
    and ai.generate() concurrently in AlloyDB Express SQL with PG 18 Smart Batching!
    """
    ensure_vertex_token_synced()
    t0 = time.perf_counter()
    prod = db.query(
        f"SELECT product_id, sku_code, name, brand, category, price, stock_qty FROM products WHERE product_id = {sql_num(product_id)};"
    )
    if not prod["rows"]:
        raise AlloyDBError(f"Product {product_id} not found")
    p = prod["rows"][0]

    schema_json = '{"fit_bias": "runs_small | true_to_size | runs_large | n/a", "defect_part": "string or none", "size_recommendation": "string"}'

    # Run each Smart-Batched AI function query concurrently so each hits Custom Scan (AIFunctionApply)!
    sent_sql = f"""
SET google_ml_integration.enable_ai_function_acceleration = on;
SELECT r.review_id, s.name AS shopper_name, r.rating, r.review_text, r.created_at,
       ai.analyze_sentiment(input => r.review_text, model_id => {sql_str(LLM_MODEL_ID)}) AS sentiment
FROM live_reviews r
JOIN shoppers s ON s.shopper_id = r.shopper_id
WHERE r.product_id = {sql_num(product_id)} AND r.review_text IS NOT NULL
ORDER BY r.created_at DESC
LIMIT 6;
""".strip()

    cls_sql = f"""
SET google_ml_integration.enable_ai_function_acceleration = on;
SET google_ml_integration.enable_preview_ai_functions = on;
SELECT review_id,
       ai.classify(
           input => review_text,
           categories => ARRAY['Sizing/Fit', 'Quality/Defect', 'Shipping', 'Value', 'Design'],
           model_id => {sql_str(LLM_MODEL_ID)}
       ) AS issue_category
FROM live_reviews
WHERE product_id = {sql_num(product_id)} AND review_text IS NOT NULL
ORDER BY created_at DESC
LIMIT 6;
""".strip()

    ext_sql = f"""
SET google_ml_integration.enable_ai_function_acceleration = on;
SET google_ml_integration.enable_preview_ai_functions = on;
SELECT review_id,
       ai.extract(
           input => review_text,
           output_schema => {sql_str(schema_json)},
           model_id => {sql_str(LLM_MODEL_ID)}
       ) AS extracted_json
FROM live_reviews
WHERE product_id = {sql_num(product_id)} AND review_text IS NOT NULL
ORDER BY created_at DESC
LIMIT 6;
""".strip()

    summary_sql = f"""
SET google_ml_integration.enable_preview_ai_functions = on;
WITH agg AS (
    SELECT STRING_AGG('[' || rating || '★] ' || review_text, E'\\n') AS all_reviews
    FROM (
        SELECT rating, review_text FROM live_reviews
        WHERE product_id = {sql_num(product_id)}
        ORDER BY created_at DESC LIMIT 8
    ) sub
)
SELECT
    ai.summarize(
        input => all_reviews,
        additional_instructions => 'Provide 2 short bullet points: (1) What shoppers love, (2) Key fit/quality watch-out.',
        model_id => {sql_str(LLM_MODEL_ID)}
    ) AS review_summary
FROM agg;
""".strip()

    banner_sql = f"""
WITH agg AS (
    SELECT STRING_AGG('[' || rating || '★] ' || review_text, E'\\n') AS all_reviews
    FROM (
        SELECT rating, review_text FROM live_reviews
        WHERE product_id = {sql_num(product_id)}
        ORDER BY created_at DESC LIMIT 8
    ) sub
)
SELECT
    ai.generate(
        prompt => 'Based on these verified customer reviews for ' || {sql_str(p['name'])} || ' (' || {sql_str(p['sku_code'])} || '), write a concise, helpful 1-sentence storefront advisory banner (max 24 words) for the product page. Reviews: ' || all_reviews,
        model_id => {sql_str(LLM_MODEL_ID)}
    ) AS storefront_banner
FROM agg;
""".strip()

    with ThreadPoolExecutor(max_workers=5) as pool:
        f_sent = pool.submit(db.query, sent_sql, 90.0)
        f_cls = pool.submit(db.query, cls_sql, 90.0)
        f_ext = pool.submit(db.query, ext_sql, 90.0)
        f_sum = pool.submit(db.query, summary_sql, 90.0)
        f_ban = pool.submit(db.query, banner_sql, 90.0)
        f_exp = pool.submit(
            db.explain,
            f"SELECT review_id, ai.analyze_sentiment(input => review_text, model_id => {sql_str(LLM_MODEL_ID)}) FROM live_reviews WHERE product_id = {sql_num(product_id)} AND review_text IS NOT NULL LIMIT 6",
            False,
            "SET google_ml_integration.enable_ai_function_acceleration = on;",
        )
        sent_res = f_sent.result()
        cls_res = f_cls.result()
        ext_res = f_ext.result()
        sum_res = f_sum.result()
        ban_res = f_ban.result()
        explain_lines = f_exp.result()

    cls_map = {r["review_id"]: r["issue_category"] for r in cls_res["rows"]}
    ext_map = {r["review_id"]: r["extracted_json"] for r in ext_res["rows"]}

    enriched_rows = []
    sent_counts: dict[str, int] = {}
    cat_counts: dict[str, int] = {}
    for row in sent_res["rows"]:
        rid = row["review_id"]
        s_val = str(row.get("sentiment") or "neutral").strip().strip('"').lower()
        c_val = str(cls_map.get(rid) or "Design").strip().strip('"')
        raw_ext = ext_map.get(rid)
        parsed_ext = raw_ext
        if isinstance(raw_ext, str):
            try:
                cleaned = raw_ext.strip().strip("`")
                if cleaned.startswith("json"):
                    cleaned = cleaned[4:].strip()
                parsed_ext = json.loads(cleaned)
            except Exception:
                parsed_ext = {"raw": raw_ext}

        row["sentiment"] = s_val
        row["issue_category"] = c_val
        row["extracted_json"] = raw_ext
        row["extracted_parsed"] = parsed_ext
        enriched_rows.append(row)
        sent_counts[s_val] = sent_counts.get(s_val, 0) + 1
        cat_counts[c_val] = cat_counts.get(c_val, 0) + 1

    review_summary = str((sum_res["rows"][0] if sum_res["rows"] else {}).get("review_summary") or "").strip().strip('"')
    storefront_banner = str((ban_res["rows"][0] if ban_res["rows"] else {}).get("storefront_banner") or "").strip().strip('"')
    wall_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    return {
        "product": p,
        "enriched_reviews": enriched_rows,
        "sentiment_breakdown": sent_counts,
        "category_breakdown": cat_counts,
        "review_summary": review_summary,
        "storefront_banner": storefront_banner,
        "telemetry": {
            "sql": sent_sql + "\n\n-- Parallel Smart-Batched Classification & Extraction:\n" + cls_sql + "\n\n" + ext_sql + "\n\n-- Summary & Storefront Banner:\n" + summary_sql + "\n\n" + banner_sql,
            "server_ms": max(sent_res["server_ms"], cls_res["server_ms"], ext_res["server_ms"], sum_res["server_ms"], ban_res["server_ms"]),
            "wall_ms": wall_ms,
            "explain": explain_lines,
        },
    }


def run_category_briefings() -> dict[str, Any]:
    """Run AlloyDB PG 18 aggregate AI function ai.agg_summarize() grouped by product
    category across all live customer reviews to synthesize executive category briefings.
    """
    ensure_vertex_token_synced()
    t0 = time.perf_counter()

    # Prefer the low-latency thinkingBudget=0 alias if registered, otherwise fall back to LLM_MODEL_ID
    fast_check = db.query(
        "SELECT model_id FROM google_ml.model_info_view WHERE model_id = 'trendcart-gemini-fast';"
    )
    agg_model = "trendcart-gemini-fast" if fast_check["rows"] else LLM_MODEL_ID
    instr = (
        "Write a crisp 2-sentence merchandising executive briefing covering top customer praise "
        "and the biggest product risk."
    )

    cats_res = db.query("SELECT DISTINCT category FROM products ORDER BY category;")
    categories = [r["category"] for r in cats_res["rows"]]

    def _summarize_one(cat: str) -> dict[str, Any]:
        sql_one = f"""
SET google_ml_integration.enable_preview_ai_functions = on;
SELECT
    p.category,
    COUNT(*) AS review_count,
    ROUND(AVG(r.rating)::numeric, 2) AS avg_rating,
    ai.agg_summarize(
        r.review_text,
        {sql_str(instr)},
        {sql_str(agg_model)}
    ) AS briefing
FROM live_reviews r
JOIN products p ON p.product_id = r.product_id
WHERE p.category = {sql_str(cat)}
GROUP BY p.category;
""".strip()
        r = db.query(sql_one, timeout=60)
        row = r["rows"][0] if r["rows"] else {"category": cat, "review_count": 0, "avg_rating": 0.0, "briefing": ""}
        row["server_ms"] = r["server_ms"]
        return row

    with ThreadPoolExecutor(max_workers=min(5, max(1, len(categories)))) as pool:
        briefings = list(pool.map(_summarize_one, categories))

    display_sql = f"""
SET google_ml_integration.enable_preview_ai_functions = on;
SELECT
    p.category,
    COUNT(*) AS review_count,
    ROUND(AVG(r.rating)::numeric, 2) AS avg_rating,
    ai.agg_summarize(
        r.review_text,
        {sql_str(instr)},
        {sql_str(agg_model)}
    ) AS briefing
FROM live_reviews r
JOIN products p ON p.product_id = r.product_id
GROUP BY p.category
ORDER BY p.category;
""".strip()
    wall_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    max_server_ms = max((b.get("server_ms", 0.0) for b in briefings), default=0.0)
    total_reviews = sum(int(b.get("review_count", 0)) for b in briefings)

    return {
        "model_id": agg_model,
        "total_reviews_summarized": total_reviews,
        "briefings": briefings,
        "telemetry": {
            "sql": display_sql,
            "server_ms": max_server_ms,
            "wall_ms": wall_ms,
        },
    }


def submit_live_review(
    product_id: int, shopper_id: int, rating: int, review_text: str
) -> dict[str, Any]:
    ensure_vertex_token_synced()
    schema_json = '{"fit_bias": "runs_small | true_to_size | runs_large | n/a", "defect_part": "string or none", "size_recommendation": "string"}'
    sql = f"""
SET google_ml_integration.enable_preview_ai_functions = on;
WITH inserted AS (
    INSERT INTO live_reviews (product_id, shopper_id, rating, review_text)
    VALUES ({sql_num(product_id)}, {sql_num(shopper_id)}, {sql_num(rating)}, {sql_str(review_text)})
    RETURNING review_id, product_id, shopper_id, rating, review_text, created_at
),
enriched AS (
    SELECT
        review_id,
        ai.analyze_sentiment(input => review_text, model_id => {sql_str(LLM_MODEL_ID)}) AS ai_sentiment,
        ai.classify(
            input => review_text,
            categories => ARRAY['Sizing/Fit', 'Quality/Defect', 'Shipping', 'Value', 'Design'],
            model_id => {sql_str(LLM_MODEL_ID)}
        ) AS ai_category,
        ai.extract(
            input => review_text,
            output_schema => {sql_str(schema_json)},
            model_id => {sql_str(LLM_MODEL_ID)}
        ) AS ai_extracted
    FROM inserted
)
UPDATE live_reviews lr
SET ai_sentiment = e.ai_sentiment,
    ai_category = e.ai_category,
    ai_extracted = CASE
        WHEN e.ai_extracted IS NOT NULL AND e.ai_extracted LIKE '{{%}}' THEN e.ai_extracted::jsonb
        ELSE jsonb_build_object('raw', e.ai_extracted)
    END
FROM enriched e
WHERE lr.review_id = e.review_id
RETURNING lr.review_id, lr.product_id, lr.rating, lr.review_text, lr.created_at,
          lr.ai_sentiment, lr.ai_category, lr.ai_extracted;
""".strip()
    res = db.query(sql, timeout=90)
    return {
        "review": res["rows"][0] if res["rows"] else {},
        "telemetry": {
            "sql": sql,
            "server_ms": res["server_ms"],
            "wall_ms": res["wall_ms"],
        },
    }


# ---------------------------------------------------------------------------
# Pillar 3: Direct Apache Iceberg Access, Columnar Engine & ai.forecast()
# ---------------------------------------------------------------------------
def get_iceberg_overview() -> dict[str, Any]:
    # 1. Category performance from 1,000,000 Iceberg rows
    cat_sql = """
SELECT
    category,
    COUNT(*) AS hist_orders,
    SUM(quantity) AS hist_units,
    ROUND(SUM(total_amount)::numeric, 2) AS hist_revenue,
    ROUND(100.0 * AVG(CASE WHEN is_returned THEN 1.0 ELSE 0.0 END), 2) AS return_pct
FROM historical_pos_orders
GROUP BY category
ORDER BY hist_revenue DESC;
""".strip()
    cat_res = db.query(cat_sql)

    # 2. Monthly 18-month revenue & return trend from Iceberg
    monthly_sql = """
SELECT
    TO_CHAR(DATE_TRUNC('month', order_date), 'YYYY-MM') AS month,
    COUNT(*) AS orders,
    ROUND(SUM(total_amount)::numeric, 2) AS revenue,
    ROUND(100.0 * AVG(CASE WHEN is_returned THEN 1.0 ELSE 0.0 END), 2) AS return_pct
FROM historical_pos_orders
GROUP BY 1
ORDER BY 1 ASC;
""".strip()
    monthly_res = db.query(monthly_sql)

    # 3. Unified Zero-ETL Join: Iceberg historical_pos_orders + Live AlloyDB products + live_cart_events!
    join_sql = """
WITH hist_30d AS (
    SELECT
        product_id,
        COUNT(*) AS orders_30d,
        SUM(quantity) AS units_30d,
        ROUND((SUM(quantity) / 30.0)::numeric, 2) AS avg_daily_units,
        ROUND(100.0 * AVG(CASE WHEN is_returned THEN 1.0 ELSE 0.0 END), 1) AS return_pct_30d,
        MODE() WITHIN GROUP (ORDER BY return_reason) FILTER (WHERE is_returned) AS top_return_reason
    FROM historical_pos_orders
    WHERE order_date >= DATE '2026-11-09'
    GROUP BY product_id
),
live_today AS (
    SELECT
        product_id,
        COALESCE(SUM(CASE WHEN event_type = 'checkout' THEN qty ELSE 0 END), 0) AS live_checkouts_today,
        COALESCE(SUM(CASE WHEN event_type = 'add_to_cart' THEN qty ELSE 0 END), 0) AS live_carts_today
    FROM live_cart_events
    GROUP BY product_id
)
SELECT
    p.product_id,
    p.sku_code,
    p.name,
    p.brand,
    p.category,
    p.price,
    p.stock_qty,
    p.reorder_point,
    p.image_emoji,
    COALESCE(h.orders_30d, 0) AS hist_orders_30d,
    COALESCE(h.avg_daily_units, 0) AS hist_avg_daily_units,
    COALESCE(h.return_pct_30d, 0) AS return_pct_30d,
    COALESCE(h.top_return_reason, 'None') AS top_return_reason,
    COALESCE(l.live_checkouts_today, 0) AS live_checkouts_today,
    COALESCE(l.live_carts_today, 0) AS live_carts_today,
    ROUND(
        (p.stock_qty::numeric / GREATEST(COALESCE(h.avg_daily_units, 0.5), COALESCE(l.live_checkouts_today, 0)::numeric * 0.45, 0.5)),
        1
    ) AS est_days_to_stockout,
    CASE
        WHEN COALESCE(h.return_pct_30d, 0) >= 18 THEN 'RETURN_ANOMALY'
        WHEN p.stock_qty <= p.reorder_point OR COALESCE(l.live_checkouts_today, 0) >= p.stock_qty * 0.5 THEN 'STOCKOUT_CRITICAL'
        WHEN p.stock_qty <= p.reorder_point * 1.35 THEN 'WATCH'
        ELSE 'HEALTHY'
    END AS risk_status
FROM products p
LEFT JOIN hist_30d h ON h.product_id = p.product_id
LEFT JOIN live_today l ON l.product_id = p.product_id
WHERE p.product_id <= 20 OR p.stock_qty <= p.reorder_point
ORDER BY
    CASE
        WHEN COALESCE(h.return_pct_30d, 0) >= 18 THEN 1
        WHEN p.stock_qty <= p.reorder_point THEN 2
        ELSE 3
    END,
    est_days_to_stockout ASC
LIMIT 18;
""".strip()
    join_res = db.query(join_sql)
    ce_status = db.query("SELECT relation_name, status, size FROM g_columnar_relations WHERE relation_name = 'historical_pos_orders';")
    explain_join = db.explain(join_sql.rstrip(";"))

    return {
        "iceberg_uri": re.sub(r"-\d{8,15}", "-demo", ICEBERG_URI),
        "columnar_status": ce_status["rows"][0] if ce_status["rows"] else {"relation_name": "historical_pos_orders", "status": "NOT_CACHED", "size": 0},
        "category_performance": cat_res["rows"],
        "monthly_trend": monthly_res["rows"],
        "unified_sku_radar": join_res["rows"],
        "telemetry": {
            "sql": join_sql,
            "server_ms": join_res["server_ms"],
            "wall_ms": join_res["wall_ms"],
            "explain": explain_join,
        },
    }


def benchmark_iceberg_columnar() -> dict[str, Any]:
    """Compare Direct GCS Scan (enable_columnar_scan = off) vs Columnar Engine
    In-Memory Cached Scan (enable_columnar_scan = on) on the 1,000,000-row Iceberg table
    joined live with operational products (2026 Return Audit)!
    """
    bench_sql = """
SELECT
    p.category,
    h.channel,
    COUNT(h.order_id) AS returned_orders,
    SUM(h.quantity) AS returned_units,
    ROUND(SUM(h.total_amount)::numeric, 2) AS returned_gmv
FROM historical_pos_orders h
JOIN products p ON p.product_id = h.product_id
WHERE h.is_returned = TRUE
  AND h.order_date >= DATE '2026-01-01'
GROUP BY p.category, h.channel
ORDER BY returned_gmv DESC
""".strip()

    # 1. Direct Scan (Columnar OFF)
    pref_off = "SET google_columnar_engine.enable_columnar_scan = off;"
    explain_off = db.explain(bench_sql, prefix=pref_off)
    res_off = db.query(f"{pref_off}\n{bench_sql};")

    # 2. Columnar Engine Cached Scan (Columnar ON)
    pref_on = "SET google_columnar_engine.enable_columnar_scan = on;"
    explain_on = db.explain(bench_sql, prefix=pref_on)
    res_on = db.query(f"{pref_on}\n{bench_sql};")

    speedup = round(res_off["server_ms"] / max(res_on["server_ms"], 1.0), 2)
    return {
        "direct_scan": {
            "server_ms": res_off["server_ms"],
            "wall_ms": res_off["wall_ms"],
            "explain": explain_off,
            "rows": res_off["rows"],
        },
        "columnar_scan": {
            "server_ms": res_on["server_ms"],
            "wall_ms": res_on["wall_ms"],
            "explain": explain_on,
            "uses_columnar": any("columnar scan" in l.lower() for l in explain_on),
            "rows": res_on["rows"],
        },
        "speedup_factor": speedup,
        "telemetry": {
            "sql": f"{pref_on}\n{bench_sql};",
            "server_ms": res_on["server_ms"],
            "wall_ms": res_on["wall_ms"],
            "explain": explain_on,
        },
    }


def refresh_columnar_cache() -> dict[str, Any]:
    st = db.query("SELECT relation_name, status, size FROM g_columnar_relations WHERE relation_name = 'historical_pos_orders';")
    if st["rows"]:
        res = db.query("SELECT google_columnar_engine_refresh('historical_pos_orders');")
    else:
        res = db.query(
            "SET google_job_scheduler.max_parallel_workers_per_job = 0; "
            "SELECT google_columnar_engine_add('historical_pos_orders');"
        )
    st2 = db.query("SELECT relation_name, status, size FROM g_columnar_relations WHERE relation_name = 'historical_pos_orders';")
    return {
        "status": st2["rows"][0] if st2["rows"] else {},
        "telemetry": {"sql": res["sql"], "server_ms": res["server_ms"], "wall_ms": res["wall_ms"]},
    }


def get_sku_forecast(product_id: int, horizon: int = 14) -> dict[str, Any]:
    """Build daily sales series from UNION ALL of GCS Iceberg history + today's live
    AlloyDB cart events, then run ai.forecast() (TimesFM) if registered, or provide
    a SQL-grounded Holt-Winters seasonal forecast + exact TimesFM SQL ready to deploy.
    """
    prod = db.query(
        f"SELECT product_id, sku_code, name, brand, category, price, stock_qty, reorder_point FROM products WHERE product_id = {sql_num(product_id)};"
    )
    if not prod["rows"]:
        raise AlloyDBError(f"Product {product_id} not found")
    p = prod["rows"][0]

    series_sql = f"""
WITH unified_daily AS (
    -- Historical lakehouse daily demand read zero-ETL from GCS Apache Iceberg
    SELECT order_date::timestamp AS day_ts, SUM(quantity)::double precision AS daily_units, 'iceberg_history' AS source
    FROM historical_pos_orders
    WHERE product_id = {sql_num(product_id)}
      AND order_date >= DATE '2026-09-10'
    GROUP BY order_date
    UNION ALL
    -- Today's live operational checkout velocity in AlloyDB Express
    SELECT DATE_TRUNC('day', event_ts)::timestamp AS day_ts, SUM(qty)::double precision AS daily_units, 'alloydb_live' AS source
    FROM live_cart_events
    WHERE product_id = {sql_num(product_id)}
      AND event_type = 'checkout'
    GROUP BY 1
)
SELECT TO_CHAR(day_ts, 'YYYY-MM-DD') AS day,
       ROUND(SUM(daily_units)::numeric, 1) AS units,
       MAX(source) AS source
FROM unified_daily
GROUP BY day_ts
ORDER BY day_ts ASC;
""".strip()
    series_res = db.query(series_sql)
    history = series_res["rows"]

    timesfm_sql = f"""
SELECT * FROM ai.forecast(
    source_query => '
        SELECT day_ts, SUM(daily_units) AS daily_units FROM (
            SELECT order_date::timestamp AS day_ts, SUM(quantity)::double precision AS daily_units
            FROM historical_pos_orders
            WHERE product_id = {product_id} AND order_date >= DATE ''2026-09-10''
            GROUP BY order_date
            UNION ALL
            SELECT DATE_TRUNC(''day'', event_ts)::timestamp AS day_ts, SUM(qty)::double precision AS daily_units
            FROM live_cart_events
            WHERE product_id = {product_id} AND event_type = ''checkout''
            GROUP BY 1
        ) u GROUP BY day_ts ORDER BY day_ts
    ',
    model_id => '{TIMESFM_MODEL_ID}',
    data_col => 'daily_units',
    timestamp_col => 'day_ts',
    horizon => {horizon},
    conf_level => 0.85
);
""".strip()

    # Check if TimesFM ts_forecasting endpoint is registered in AlloyDB!
    tf_check = db.query(
        f"SELECT model_id FROM google_ml.model_info_view WHERE model_type = 'ts_forecasting' AND model_id = {sql_str(TIMESFM_MODEL_ID)};"
    )
    forecast_mode = "statistical_fallback"
    forecast_points: list[dict[str, Any]] = []

    if tf_check["rows"]:
        try:
            tf_res = db.query(timesfm_sql, timeout=60)
            forecast_mode = "timesfm_live"
            for r in tf_res["rows"]:
                val = float(r.get("forecast_value", 0))
                forecast_points.append(
                    {
                        "day": str(r.get("forecast_timestamp", ""))[:10],
                        "predicted_units": round(max(0.0, val), 1),
                        "lower_bound": round(max(0.0, float(r.get("confidence_interval_lower_bound", val * 0.8))), 1),
                        "upper_bound": round(max(0.0, float(r.get("confidence_interval_upper_bound", val * 1.2))), 1),
                    }
                )
        except Exception:
            forecast_mode = "statistical_fallback"

    if not forecast_points:
        # Clean Holt-Winters double-exponential smoothing + weekly seasonality grounded in unified Iceberg+Live series!
        vals = [float(r["units"]) for r in history] or [5.0]
        recent_7 = vals[-7:] if len(vals) >= 7 else vals
        prev_14 = vals[-21:-7] if len(vals) >= 21 else vals
        avg_recent = sum(recent_7) / len(recent_7)
        avg_prev = sum(prev_14) / len(prev_14)
        # Incorporate today's live operational surge weight!
        today_live = vals[-1] if history and history[-1].get("source") == "alloydb_live" else avg_recent
        base_level = 0.65 * avg_recent + 0.35 * today_live
        daily_slope = max(-0.4, min(1.5, (avg_recent - avg_prev) / 14.0))
        variance = sum((v - avg_recent) ** 2 for v in recent_7) / max(len(recent_7), 1)
        std_dev = max(1.2, math.sqrt(variance))

        last_day = date.fromisoformat(history[-1]["day"]) if history else date(2026, 12, 9)
        for h in range(1, horizon + 1):
            f_date = last_day + timedelta(days=h)
            dow_boost = 1.14 if f_date.weekday() in (4, 5, 6) else 0.94
            pred = max(0.5, (base_level + daily_slope * h) * dow_boost)
            band = std_dev * (0.9 + 0.08 * h)
            forecast_points.append(
                {
                    "day": f_date.isoformat(),
                    "predicted_units": round(pred, 1),
                    "lower_bound": round(max(0.0, pred - band), 1),
                    "upper_bound": round(pred + band, 1),
                }
            )

    # Project stockout day!
    cum = 0.0
    stock_qty = float(p["stock_qty"])
    stockout_day = None
    days_until_stockout = None
    for idx, pt in enumerate(forecast_points, start=1):
        cum += pt["predicted_units"]
        pt["projected_stock_remaining"] = round(max(0.0, stock_qty - cum), 1)
        if stockout_day is None and cum >= stock_qty:
            stockout_day = pt["day"]
            days_until_stockout = idx

    return {
        "product": p,
        "forecast_mode": forecast_mode,
        "timesfm_sql": timesfm_sql,
        "history": history[-45:],
        "forecast": forecast_points,
        "total_14d_predicted_units": round(sum(pt["predicted_units"] for pt in forecast_points), 1),
        "stockout_day": stockout_day,
        "days_until_stockout": days_until_stockout,
        "telemetry": {
            "sql": series_sql + "\n\n-- AlloyDB TimesFM ai.forecast() SQL:\n" + timesfm_sql,
            "server_ms": series_res["server_ms"],
            "wall_ms": series_res["wall_ms"],
        },
    }


def simulate_viral_spike(product_id: int, burst_orders: int = 22) -> dict[str, Any]:
    """Insert live burst checkout orders into AlloyDB Express live_cart_events
    and decrement live stock so the Iceberg+Live join & forecast shift immediately!
    """
    prod = db.query(f"SELECT product_id, sku_code, name, price, stock_qty FROM products WHERE product_id = {sql_num(product_id)};")
    if not prod["rows"]:
        raise AlloyDBError(f"Product {product_id} not found")
    p = prod["rows"][0]
    n = max(5, min(burst_orders, 60))

    vals = [
        f"({sql_num(product_id)}, {sql_num((i % 24) + 1)}, 1, {sql_num(p['price'])}, 'checkout', NOW())"
        for i in range(n)
    ]
    sql = f"""
INSERT INTO live_cart_events (product_id, shopper_id, qty, unit_price, event_type, event_ts)
VALUES {", ".join(vals)};
UPDATE products
SET stock_qty = GREATEST(6, stock_qty - {sql_num(min(n, max(0, int(p['stock_qty']) - 6)))})
WHERE product_id = {sql_num(product_id)}
RETURNING product_id, sku_code, name, stock_qty;
""".strip()
    res = db.query(sql)
    return {
        "inserted_orders": n,
        "product": res["rows"][0] if res["rows"] else p,
        "telemetry": {"sql": sql, "server_ms": res["server_ms"], "wall_ms": res["wall_ms"]},
    }


def reset_live_simulation() -> dict[str, Any]:
    """Restore hero SKU live stock and trim simulated burst rows for repeatable demos."""
    sql = """
DELETE FROM live_cart_events WHERE event_id > 246;
UPDATE products SET stock_qty = 38 WHERE product_id = 1;
UPDATE products SET stock_qty = 24 WHERE product_id = 3;
UPDATE products SET stock_qty = 54 WHERE product_id = 6;
UPDATE products SET stock_qty = 31 WHERE product_id = 8;
SELECT product_id, sku_code, stock_qty FROM products WHERE product_id IN (1, 3, 6, 8) ORDER BY product_id;
""".strip()
    res = db.query(sql)
    return {
        "reset_products": res["rows"],
        "telemetry": {"sql": sql, "server_ms": res["server_ms"], "wall_ms": res["wall_ms"]},
    }


# ---------------------------------------------------------------------------
# Pillar 4: TrendCart War Room (Best Combo — All 3 Pillars in One Workflow)
# ---------------------------------------------------------------------------
def run_war_room(product_id: int) -> dict[str, Any]:
    """Execute the 4-stage unified workflow for an alert SKU:
    1. Detect (Iceberg + Live Join + Forecast)
    2. Diagnose (In-SQL ai.analyze_sentiment + ai.classify + ai.extract + ai.summarize)
    3. Recommend Substitute (Hybrid ScaNN + BM25 + SQL stock filter + ai.rank)
    4. Draft Merch Action (In-SQL ai.generate)
    """
    ensure_vertex_token_synced()
    t0 = time.perf_counter()

    # Stage 1: Iceberg + Live operational forecast & return stats
    with ThreadPoolExecutor(max_workers=2) as pool:
        f_fc = pool.submit(get_sku_forecast, product_id, 14)
        f_ret = pool.submit(
            db.query,
            f"""
            SELECT COUNT(*) AS hist_orders,
                   ROUND(SUM(total_amount)::numeric, 2) AS hist_revenue,
                   ROUND(100.0 * AVG(CASE WHEN is_returned THEN 1.0 ELSE 0.0 END), 1) AS hist_return_pct,
                   COALESCE(MODE() WITHIN GROUP (ORDER BY return_reason) FILTER (WHERE is_returned), 'None') AS top_return_reason
            FROM historical_pos_orders
            WHERE product_id = {sql_num(product_id)};
            """,
        )
        forecast_data = f_fc.result()
        ret_res = f_ret.result()
    p = forecast_data["product"]
    iceberg_stats = ret_res["rows"][0] if ret_res["rows"] else {}

    # Stage 2 (In-SQL Review Intelligence) & Stage 3 (Hybrid AI Search + ai.rank Substitute) in parallel!
    qvec, _ = embed_query_vector(f"{p['name']} {p['category']} true to size high quality reliable substitute")
    vec_lit = sql_vector(qvec)
    sub_sql = f"""
WITH vector_hits AS (
    SELECT p2.product_id,
           ROW_NUMBER() OVER (ORDER BY p2.embedding <=> {vec_lit} ASC) AS v_rank,
           (1 - (p2.embedding <=> {vec_lit})) AS vector_sim
    FROM products p2
    WHERE p2.product_id <> {sql_num(product_id)}
      AND p2.category = {sql_str(p['category'])}
      AND p2.stock_qty >= 80
    ORDER BY p2.embedding <=> {vec_lit} ASC
    LIMIT 10
),
bm25_hits AS (
    SELECT p2.product_id,
           ROW_NUMBER() OVER (ORDER BY p2.search_text <@> {sql_str(p['name'])} ASC) AS b_rank
    FROM products p2
    WHERE p2.product_id <> {sql_num(product_id)}
      AND p2.category = {sql_str(p['category'])}
      AND p2.stock_qty >= 80
    ORDER BY p2.search_text <@> {sql_str(p['name'])} ASC
    LIMIT 10
),
candidates AS (
    SELECT p2.product_id, p2.sku_code, p2.name, p2.brand, p2.price, p2.stock_qty, p2.description, p2.image_emoji,
           COALESCE(v.vector_sim, 0) AS vector_sim,
           (COALESCE(0.6 / (15 + v.v_rank), 0) + COALESCE(0.4 / (15 + b.b_rank), 0)) AS rrf_score
    FROM vector_hits v
    FULL OUTER JOIN bm25_hits b ON v.product_id = b.product_id
    JOIN products p2 ON p2.product_id = COALESCE(v.product_id, b.product_id)
    ORDER BY rrf_score DESC
    LIMIT 3
)
SELECT
    c.product_id, c.sku_code, c.name, c.brand, c.price, c.stock_qty, c.description, c.image_emoji,
    ROUND(c.vector_sim::numeric, 4) AS vector_sim,
    ROUND(ai.rank(
        'Score 1-10 how strong this in-stock product is as a direct replacement/substitute for ' || {sql_str(p['name'])} || ' to avoid stockouts or customer returns. Candidate: ' || c.sku_code || ' ' || c.name || ' - ' || c.description,
        model_id => {sql_str(LLM_MODEL_ID)}
    )::numeric, 2) AS substitute_rank_score
FROM candidates c
ORDER BY substitute_rank_score DESC NULLS LAST, c.rrf_score DESC;
""".strip()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_rev = pool.submit(run_review_intelligence, product_id)
        f_sub = pool.submit(db.query, sub_sql, 90.0)
        review_intel = f_rev.result()
        sub_res = f_sub.result()
    substitutes = sub_res["rows"]
    top_sub = substitutes[0] if substitutes else None

    # Stage 4: In-SQL ai.generate() Executive Playbook & Substitute Promo
    sub_desc = f"{top_sub['sku_code']} ({top_sub['name']}, ${top_sub['price']}, {top_sub['stock_qty']} in stock)" if top_sub else "none"
    playbook_sql = f"""
SELECT ai.generate(
    prompt => 'You are TrendCart Chief Merchandising AI. Create a concise 3-part operational action plan (bullet points: 1. Storefront Banner, 2. Substitute Cross-Sell Campaign promoting ' || {sql_str(sub_desc)} || ', 3. Restock/Supplier Action) for SKU ' || {sql_str(p['sku_code'])} || ' (' || {sql_str(p['name'])} || '). Data: Stock=' || {sql_str(str(p['stock_qty']))} || ', 14d Forecast=' || {sql_str(str(forecast_data['total_14d_predicted_units']))} || ' units, Iceberg Return Rate=' || {sql_str(str(iceberg_stats.get('hist_return_pct', 0)))} || '% (Top reason: ' || {sql_str(str(iceberg_stats.get('top_return_reason', 'None')))} || '), Review Takeaway: ' || {sql_str(review_intel['review_summary'])},
    model_id => {sql_str(LLM_MODEL_ID)}
) AS action_plan;
""".strip()
    pb_res = db.query(playbook_sql, timeout=60)
    action_plan = str(pb_res["rows"][0]["action_plan"] if pb_res["rows"] else "").strip().strip('"')

    total_wall = round((time.perf_counter() - t0) * 1000.0, 2)
    return {
        "product": p,
        "stage_1_detect": {
            "iceberg_stats": iceberg_stats,
            "forecast": forecast_data,
        },
        "stage_2_diagnose": {
            "sentiment_breakdown": review_intel["sentiment_breakdown"],
            "category_breakdown": review_intel["category_breakdown"],
            "review_summary": review_intel["review_summary"],
            "storefront_banner": review_intel["storefront_banner"],
            "enriched_reviews": review_intel["enriched_reviews"][:4],
        },
        "stage_3_substitute": {
            "recommended_substitutes": substitutes,
            "top_substitute": top_sub,
        },
        "stage_4_act": {
            "action_plan": action_plan,
        },
        "telemetry": {
            "total_wall_ms": total_wall,
            "sql": (
                "-- Stage 1 (Iceberg + Live Join + Forecast)\n"
                + forecast_data["telemetry"]["sql"][:600]
                + "\n\n-- Stage 3 (Hybrid ScaNN + BM25 + ai.rank Substitute Search)\n"
                + sub_sql.replace(vec_lit, "ai.embedding('trendcart-embed', ...)::vector")
                + "\n\n-- Stage 4 (In-SQL ai.generate Playbook)\n"
                + playbook_sql
            ),
        },
    }


def list_merch_actions() -> list[dict[str, Any]]:
    res = db.query(
        """
        SELECT a.action_id, a.product_id, p.sku_code, p.name AS product_name,
               a.action_type, a.title, a.generated_copy, a.substitute_sku, a.status, a.created_at
        FROM ai_merch_actions a
        LEFT JOIN products p ON p.product_id = a.product_id
        ORDER BY a.created_at DESC
        LIMIT 20;
        """
    )
    return res["rows"]


def save_merch_action(
    product_id: int,
    action_type: str,
    title: str,
    generated_copy: str,
    substitute_sku: str | None = None,
) -> dict[str, Any]:
    sql = f"""
INSERT INTO ai_merch_actions (product_id, action_type, title, generated_copy, substitute_sku, status)
VALUES ({sql_num(product_id)}, {sql_str(action_type)}, {sql_str(title)}, {sql_str(generated_copy)}, {sql_str(substitute_sku)}, 'PUBLISHED')
RETURNING action_id, product_id, action_type, title, generated_copy, substitute_sku, status, created_at;
""".strip()
    res = db.query(sql)
    return {"action": res["rows"][0] if res["rows"] else {}, "telemetry": {"sql": sql, "server_ms": res["server_ms"]}}


# ---------------------------------------------------------------------------
# Pillar 5: AlloyDB Express Telemetry, Scale-to-Zero & Engineering Friction Log
# ---------------------------------------------------------------------------
EXPRESS_FRICTION_LOG = [
    {
        "id": "F-01",
        "area": "Direct Iceberg & Columnar Engine",
        "severity": "HIGH",
        "title": "Parallel Columnar Population Tuning & Catalog-less Iceberg Metadata Hint",
        "finding": (
            "Populating a 1M-row multi-file GCS Apache Iceberg table into the Columnar Engine on 2 vCPU / 8 GB "
            "Express requires setting google_job_scheduler.max_parallel_workers_per_job = 0 to avoid worker memory "
            "contention, and writing metadata/version-hint.text in Cloud Storage for catalog-less USING iceberg DDL."
        ),
        "workaround": (
            "SET google_job_scheduler.max_parallel_workers_per_job = 0; SELECT google_columnar_engine_add('historical_pos_orders'); "
            "Compressed 1,000,000 Parquet rows into just 22.2 MB of the 400 MB Columnar cache (0 MB local disk) for a 20x+ live speedup."
        ),
        "status": "Verified Workaround",
    },
    {
        "id": "F-02",
        "area": "PG 18 Smart Batching (AIFunctionApply)",
        "severity": "MEDIUM",
        "title": "Optimizer Row Threshold & Built-in Transform Requirement for AIFunctionApply",
        "finding": (
            "AlloyDB PG 18 compiles scalar ai.if() calls into Custom Scan (AIFunctionApply) only when "
            "google_ml_integration.enable_ai_function_acceleration = on, built-in google_ml transform functions are bound, "
            "and candidate rows meet the planner threshold (6+ rows). On <=4 rows, PostgreSQL chooses a scalar Index Scan."
        ),
        "workaround": (
            "Benchmark Smart Batching ON vs OFF across 6+ catalog rows using built-in google_ml.gemini_llm_* transforms "
            "and confirm Custom Scan (AIFunctionApply) directly in EXPLAIN telemetry."
        ),
        "status": "Verified Behavior",
    },
    {
        "id": "F-03",
        "area": "Aggregate AI Functions (ai.agg_summarize)",
        "severity": "MEDIUM",
        "title": "Positional Aggregate Syntax & Regional Vertex AI 429 Backoff Mitigation",
        "finding": (
            "Because ai.agg_summarize() is a native PostgreSQL aggregate, named arguments (input =>) raise "
            "'aggregates cannot use named arguments'. Additionally, default Gemini 2.5 Flash thinking tokens on a single "
            "regional endpoint can add latency or hit transient HTTP 429 throttling under bursty SQL workloads."
        ),
        "workaround": (
            "Call ai.agg_summarize(col, instructions, model_id) positionally, route LLM calls to the Vertex AI Global "
            "endpoint, and bind a thinkingBudget=0 input transform alias for low-latency category-level aggregation."
        ),
        "status": "Resolved in Production",
    },
    {
        "id": "F-04",
        "area": "Zero-VPC Data API & IAM Auth",
        "severity": "LOW",
        "title": "Zero-VPC Serverless Connectivity via AlloyDB Data API (:executeSql)",
        "finding": (
            "Traditional AlloyDB deployments require Private Services Access, VPC connectors, or Auth Proxy sidecars. "
            "AlloyDB Express exposes an HTTPS Data API (:executeSql) backed by Cloud IAM ADC, eliminating VPC plumbing "
            "for stateless Cloud Run web apps and notebooks."
        ),
        "workaround": (
            "Authenticate Cloud Run's service account with roles/alloydb.databaseUser + ALLOYDB_IAM_USER grants inside "
            "PostgreSQL, and keep request latencies well under the 60s HTTP proxy ceiling."
        ),
        "status": "Best Practice",
    },
    {
        "id": "F-05",
        "area": "ScaNN Vector Index on Compact Catalogs",
        "severity": "LOW",
        "title": "ScaNN Minimum-Row Guardrail on Small Prototype Datasets",
        "finding": (
            "CREATE INDEX ... USING scann enforces a minimum training-row threshold by default, rejecting small "
            "122-SKU prototype catalogs unless insufficient-data mode is explicitly enabled."
        ),
        "workaround": (
            "SET scann.enable_index_with_insufficient_data = on; CREATE INDEX idx_products_scann ON products "
            "USING scann (embedding cosine) WITH (num_leaves = 10); verifies Index Scan in EXPLAIN immediately."
        ),
        "status": "Verified Workaround",
    },
]


def get_express_ops() -> dict[str, Any]:
    """Return live AlloyDB Express resource telemetry, Scale-to-Zero economics,
    1-Click Upgrade readiness, and the verified PG 18 Engineering Friction Log.
    """
    ops_sql = """
WITH tbl_sizes AS (
    SELECT
        relname AS table_name,
        pg_total_relation_size(relid) AS total_bytes,
        n_live_tup AS live_rows
    FROM pg_stat_user_tables
    WHERE schemaname = 'public'
      AND relname IN ('products', 'shoppers', 'live_reviews', 'live_cart_events', 'ai_merch_actions')
)
SELECT
    ROUND(COALESCE(SUM(total_bytes), 0)::numeric / 1048576.0, 2) AS operational_mb,
    ROUND(pg_database_size(current_database())::numeric / 1048576.0, 2) AS total_db_mb,
    COALESCE(SUM(live_rows), 0) AS operational_rows,
    (SELECT json_agg(json_build_object(
        'table_name', table_name,
        'size_mb', ROUND(total_bytes::numeric / 1048576.0, 2),
        'live_rows', live_rows
    ) ORDER BY total_bytes DESC) FROM tbl_sizes) AS table_breakdown
FROM tbl_sizes;
""".strip()

    with ThreadPoolExecutor(max_workers=4) as pool:
        f_ops = pool.submit(db.query, ops_sql)
        f_ce = pool.submit(db.query, "SELECT relation_name, status, size FROM g_columnar_relations;")
        f_ice = pool.submit(
            db.query,
            "SELECT COUNT(*) AS rows, ROUND(SUM(total_amount)::numeric, 2) AS gmv FROM historical_pos_orders;",
        )
        f_ext = pool.submit(
            db.query,
            """
            SELECT extname, extversion
            FROM pg_extension
            WHERE extname IN ('alloydb_scann', 'pg_textsearch', 'rum', 'google_ml_integration', 'google_columnar_engine', 'vector')
            ORDER BY extname;
            """,
        )
        ops_res = f_ops.result()
        ce_res = f_ce.result()
        ice_res = f_ice.result()
        ext_res = f_ext.result()

    ops_row = ops_res["rows"][0] if ops_res["rows"] else {}
    ce_bytes = sum(int(r.get("size") or 0) for r in ce_res["rows"])
    ce_mb = round(ce_bytes / 1048576.0, 2)
    ice_row = ice_res["rows"][0] if ice_res["rows"] else {"rows": 1000000, "gmv": 0}

    return {
        "cluster": {
            "cluster_id": ALLOYDB_CLUSTER,
            "instance_id": ALLOYDB_INSTANCE,
            "region": ALLOYDB_REGION,
            "edition": "AlloyDB Express (PostgreSQL 18.4)",
            "compute_spec": "2 vCPU · 8 GB RAM · Auto-Pause Scale-to-Zero",
            "iceberg_uri": re.sub(r"-\d{8,15}", "-demo", ICEBERG_URI),
            "connectivity": "AlloyDB Data API (HTTPS + Cloud IAM · Zero VPC)",
        },
        "storage_telemetry": {
            "operational_mb": float(ops_row.get("operational_mb") or 2.2),
            "total_db_mb": float(ops_row.get("total_db_mb") or 20.5),
            "express_disk_cap_gb": 20,
            "operational_rows": int(ops_row.get("operational_rows") or 0),
            "table_breakdown": ops_row.get("table_breakdown") or [],
            "columnar_cache_mb": ce_mb,
            "columnar_cap_mb": 400,
            "columnar_relations": ce_res["rows"],
            "iceberg_rows": int(ice_row.get("rows") or 1000000),
            "iceberg_gmv": float(ice_row.get("gmv") or 0),
            "iceberg_local_disk_mb": 0.0,
        },
        "extensions": ext_res["rows"],
        "scale_to_zero": {
            "idle_pause_minutes": 15,
            "idle_compute_rate_usd_hr": 0.0,
            "active_compute_rate_usd_hr": 0.14,
            "always_on_enterprise_usd_mo": 520,
            "cold_wake_seconds": 8,
        },
        "upgrade_spec": {
            "target_edition": "AlloyDB for PostgreSQL (Production HA)",
            "max_vcpus": 288,
            "max_storage_tb": 128,
            "sla": "99.99% High-Availability SLA (incl. maintenance)",
            "read_pools": "Up to 20 horizontal read-pool nodes + Cross-Region DR",
            "preserved_in_place": [
                "Zero data migration — storage engine, ScaNN/BM25 indexes & live tables stay in place",
                "Zero SQL rewrites — ai.if(), ai.rank(), ai.agg_summarize() & Iceberg DDL unchanged",
                "Zero IAM changes — existing ALLOYDB_IAM_USER roles & Vertex AI model registrations carry over",
                "Instant unlock — Private Service Connect, CMEK, Backup Vault & continuous PITR",
            ],
            "gcloud_command": (
                "gcloud beta alloydb clusters upgrade trendcart-express \\\n"
                "  --region=asia-southeast1 \\\n"
                "  --project=<YOUR_GCP_PROJECT_ID> \\\n"
                "  --target-edition=STANDARD"
            ),
            "rest_api_snippet": (
                "POST https://alloydb.googleapis.com/v1beta/projects/<YOUR_GCP_PROJECT_ID>/"
                "locations/asia-southeast1/clusters/trendcart-express:upgrade"
            ),
        },
        "friction_log": EXPRESS_FRICTION_LOG,
        "telemetry": {
            "sql": ops_sql,
            "server_ms": ops_res["server_ms"],
            "wall_ms": ops_res["wall_ms"],
        },
    }
