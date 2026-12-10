#!/usr/bin/env python3
"""Initialize TrendCart operational schema, load synthetic data, generate 768-dim
Vertex AI embeddings, build ScaNN + BM25 + RUM indexes, and verify Direct Iceberg
Access + Columnar Engine caching on AlloyDB Express (PG 18).
"""

from __future__ import annotations

import json
import sys
import time
import urllib.request
from pathlib import Path

import google.auth
import google.auth.transport.requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from config import GCP_PROJECT_ID, ICEBERG_URI  # noqa: E402
from db import AlloyDBError, db, sql_num, sql_str, sql_text_array, sql_vector  # noqa: E402

DATA_DIR = ROOT / "data"


def get_vertex_embeddings(texts: list[str], location: str = "asia-southeast1") -> list[list[float]]:
    """Batch-generate 768-dim embeddings via Vertex AI text-embedding-005."""
    creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    creds.refresh(google.auth.transport.requests.Request())
    url = (
        f"https://{location}-aiplatform.googleapis.com/v1/projects/{GCP_PROJECT_ID}"
        f"/locations/{location}/publishers/google/models/text-embedding-005:predict"
    )
    headers = {
        "Authorization": f"Bearer {creds.token}",
        "Content-Type": "application/json",
        "X-Goog-User-Project": GCP_PROJECT_ID,
    }
    all_vecs: list[list[float]] = []
    batch_size = 25
    for i in range(0, len(texts), batch_size):
        chunk = texts[i : i + batch_size]
        body = json.dumps(
            {"instances": [{"content": t, "task_type": "RETRIEVAL_DOCUMENT"} for t in chunk]}
        ).encode()
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode())
            for pred in data["predictions"]:
                all_vecs.append(pred["embeddings"]["values"])
    return all_vecs


def create_schema() -> None:
    print("1. Creating operational tables & extensions...")
    ddl = """
    CREATE EXTENSION IF NOT EXISTS alloydb_scann CASCADE;
    CREATE EXTENSION IF NOT EXISTS pg_textsearch;
    CREATE EXTENSION IF NOT EXISTS rum;
    CREATE EXTENSION IF NOT EXISTS google_ml_integration CASCADE;

    DROP TABLE IF EXISTS ai_merch_actions CASCADE;
    DROP TABLE IF EXISTS live_cart_events CASCADE;
    DROP TABLE IF EXISTS live_reviews CASCADE;
    DROP TABLE IF EXISTS shoppers CASCADE;
    DROP TABLE IF EXISTS products CASCADE;

    CREATE TABLE products (
        product_id INT PRIMARY KEY,
        sku_code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        brand TEXT NOT NULL,
        category TEXT NOT NULL,
        subcategory TEXT NOT NULL,
        price NUMERIC(10,2) NOT NULL,
        stock_qty INT NOT NULL,
        reorder_point INT NOT NULL,
        tags TEXT[] NOT NULL DEFAULT '{}',
        description TEXT NOT NULL,
        specs_text TEXT NOT NULL,
        search_text TEXT NOT NULL,
        search_tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', search_text)) STORED,
        image_emoji TEXT NOT NULL DEFAULT '📦',
        embedding vector(768)
    );

    CREATE TABLE shoppers (
        shopper_id INT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        tier TEXT NOT NULL,
        preferred_size TEXT NOT NULL,
        persona_summary TEXT NOT NULL,
        affinity_categories TEXT[] NOT NULL DEFAULT '{}'
    );

    CREATE TABLE live_reviews (
        review_id SERIAL PRIMARY KEY,
        product_id INT NOT NULL REFERENCES products(product_id),
        shopper_id INT NOT NULL REFERENCES shoppers(shopper_id),
        rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
        review_text TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ai_sentiment TEXT,
        ai_category TEXT,
        ai_extracted JSONB
    );

    CREATE TABLE live_cart_events (
        event_id SERIAL PRIMARY KEY,
        product_id INT NOT NULL REFERENCES products(product_id),
        shopper_id INT NOT NULL REFERENCES shoppers(shopper_id),
        qty INT NOT NULL DEFAULT 1,
        unit_price NUMERIC(10,2) NOT NULL,
        event_type TEXT NOT NULL DEFAULT 'checkout',
        event_ts TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE ai_merch_actions (
        action_id SERIAL PRIMARY KEY,
        product_id INT REFERENCES products(product_id),
        action_type TEXT NOT NULL,
        title TEXT NOT NULL,
        generated_copy TEXT NOT NULL,
        substitute_sku TEXT,
        status TEXT NOT NULL DEFAULT 'APPROVED',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    """
    res = db.query(ddl)
    print(f"   Schema created in {res['server_ms']} ms")


def load_operational_data() -> None:
    products = json.loads((DATA_DIR / "products.json").read_text())
    shoppers = json.loads((DATA_DIR / "shoppers.json").read_text())
    reviews = json.loads((DATA_DIR / "reviews.json").read_text())
    events = json.loads((DATA_DIR / "live_cart_events.json").read_text())

    print(f"2. Generating 768-dim embeddings for {len(products)} products...")
    t0 = time.perf_counter()
    vecs = get_vertex_embeddings([p["search_text"] for p in products])
    print(f"   Generated {len(vecs)} embeddings ({len(vecs[0])}d) in {time.perf_counter() - t0:.2f}s")

    print("3. Inserting products into AlloyDB Express...")
    batch_size = 15
    for i in range(0, len(products), batch_size):
        rows_sql = []
        for p, v in zip(products[i : i + batch_size], vecs[i : i + batch_size]):
            rows_sql.append(
                f"({sql_num(p['product_id'])}, {sql_str(p['sku_code'])}, {sql_str(p['name'])}, "
                f"{sql_str(p['brand'])}, {sql_str(p['category'])}, {sql_str(p['subcategory'])}, "
                f"{sql_num(p['price'])}, {sql_num(p['stock_qty'])}, {sql_num(p['reorder_point'])}, "
                f"{sql_text_array(p['tags'])}, {sql_str(p['description'])}, {sql_str(p['specs_text'])}, "
                f"{sql_str(p['search_text'])}, {sql_str(p['image_emoji'])}, {sql_vector(v)})"
            )
        sql = (
            "INSERT INTO products (product_id, sku_code, name, brand, category, subcategory, "
            "price, stock_qty, reorder_point, tags, description, specs_text, search_text, "
            "image_emoji, embedding) VALUES " + ",\n".join(rows_sql) + ";"
        )
        db.query(sql)
    print(f"   Inserted {len(products)} products.")

    print("4. Inserting shoppers, live reviews, and live cart events...")
    shopper_vals = [
        f"({sql_num(s['shopper_id'])}, {sql_str(s['name'])}, {sql_str(s['email'])}, "
        f"{sql_str(s['tier'])}, {sql_str(s['preferred_size'])}, {sql_str(s['persona_summary'])}, "
        f"{sql_text_array(s['affinity_categories'])})"
        for s in shoppers
    ]
    db.query(
        "INSERT INTO shoppers (shopper_id, name, email, tier, preferred_size, persona_summary, affinity_categories) VALUES "
        + ",\n".join(shopper_vals)
        + ";"
    )

    for i in range(0, len(reviews), 50):
        rvals = [
            f"({sql_num(r['product_id'])}, {sql_num(r['shopper_id'])}, {sql_num(r['rating'])}, "
            f"{sql_str(r['review_text'])}, {sql_str(r['created_at'])}::timestamptz)"
            for r in reviews[i : i + 50]
        ]
        db.query(
            "INSERT INTO live_reviews (product_id, shopper_id, rating, review_text, created_at) VALUES "
            + ",\n".join(rvals)
            + ";"
        )

    for i in range(0, len(events), 60):
        evals = [
            f"({sql_num(e['product_id'])}, {sql_num(e['shopper_id'])}, {sql_num(e['qty'])}, "
            f"{sql_num(e['unit_price'])}, {sql_str(e['event_type'])}, {sql_str(e['event_ts'])}::timestamptz)"
            for e in events[i : i + 60]
        ]
        db.query(
            "INSERT INTO live_cart_events (product_id, shopper_id, qty, unit_price, event_type, event_ts) VALUES "
            + ",\n".join(evals)
            + ";"
        )
    print(f"   Inserted {len(shoppers)} shoppers, {len(reviews)} reviews, {len(events)} live cart events.")


def create_indexes() -> None:
    print("5. Building ScaNN, BM25, RUM, and B-Tree indexes...")
    idx_sql = """
    CREATE INDEX idx_products_filter ON products (category, price, stock_qty);
    CREATE INDEX idx_reviews_product ON live_reviews (product_id, created_at DESC);
    CREATE INDEX idx_cart_product_ts ON live_cart_events (product_id, event_ts DESC);
    CREATE INDEX idx_products_bm25 ON products USING bm25 (search_text) WITH (text_config = 'english');
    CREATE INDEX idx_products_rum ON products USING rum (search_tsv rum_tsvector_ops);
    ANALYZE products;
    ANALYZE live_reviews;
    ANALYZE live_cart_events;
    """
    res = db.query(idx_sql)
    print(f"   BM25, RUM, and B-Tree indexes created in {res['server_ms']} ms")

    # ScaNN index on 122 rows (use manual num_leaves = 10; fallback to insufficient-data setting if required)
    try:
        r_scann = db.query(
            "CREATE INDEX idx_products_scann ON products USING scann (embedding cosine) WITH (num_leaves = 10);"
        )
        print(f"   ScaNN index created in {r_scann['server_ms']} ms")
    except AlloyDBError as e:
        print(f"   ScaNN manual build note: {e}; enabling insufficient-data mode...")
        r_scann = db.query(
            "SET scann.enable_index_with_insufficient_data = on; "
            "CREATE INDEX idx_products_scann ON products USING scann (embedding cosine) WITH (num_leaves = 10);"
        )
        print(f"   ScaNN index created (insufficient_data=on) in {r_scann['server_ms']} ms")


def setup_iceberg_and_columnar() -> None:
    print("6. Verifying Direct Iceberg table & Columnar Engine cache...")
    ddl = f"""
    CREATE TABLE IF NOT EXISTS historical_pos_orders (
        order_id BIGINT NOT NULL,
        order_date DATE NOT NULL,
        shopper_id INT NOT NULL,
        product_id INT NOT NULL,
        category TEXT NOT NULL,
        quantity INT NOT NULL,
        unit_price DOUBLE PRECISION NOT NULL,
        total_amount DOUBLE PRECISION NOT NULL,
        is_returned BOOLEAN NOT NULL,
        return_reason TEXT NOT NULL,
        channel TEXT NOT NULL
    )
    USING iceberg
    WITH (uri = '{ICEBERG_URI}');
    """
    db.query(ddl)
    st = db.query("SELECT relation_name, status, size FROM g_columnar_relations WHERE relation_name = 'historical_pos_orders';")
    if not st["rows"]:
        db.query("SET google_job_scheduler.max_parallel_workers_per_job = 0; SELECT google_columnar_engine_add('historical_pos_orders');")
        time.sleep(3)
        st = db.query("SELECT relation_name, status, size FROM g_columnar_relations WHERE relation_name = 'historical_pos_orders';")
    print("   Columnar relation status:", st["rows"])

    # Quick verification join between Iceberg history + live operational products + live cart events!
    join_res = db.query("""
    SELECT p.sku_code, p.name, p.stock_qty,
           COUNT(h.order_id) AS hist_orders,
           ROUND(100.0 * AVG(CASE WHEN h.is_returned THEN 1.0 ELSE 0.0 END), 1) AS hist_return_pct,
           COALESCE(l.live_qty, 0) AS today_live_qty
    FROM products p
    JOIN historical_pos_orders h ON h.product_id = p.product_id
    LEFT JOIN (
        SELECT product_id, SUM(qty) AS live_qty
        FROM live_cart_events
        WHERE event_type = 'checkout'
        GROUP BY product_id
    ) l ON l.product_id = p.product_id
    GROUP BY p.product_id, p.sku_code, p.name, p.stock_qty, l.live_qty
    ORDER BY today_live_qty DESC, hist_orders DESC
    LIMIT 6;
    """)
    print(f"   Iceberg + Live AlloyDB Join ({join_res['server_ms']} ms):")
    for r in join_res["rows"]:
        print("    ", r)


if __name__ == "__main__":
    create_schema()
    load_operational_data()
    create_indexes()
    setup_iceberg_and_columnar()
    print("ALL DONE!")
