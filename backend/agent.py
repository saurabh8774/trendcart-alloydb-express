"""TrendCart Gemini Merchandising & Shopper Copilot Agent (SSE Streaming).

Orchestrates live AlloyDB Express capabilities via Gemini function calling:
- Hybrid AI Search (ScaNN + BM25 + SQL Filters)
- In-SQL AI Functions (ai.if Smart Batching, ai.analyze_sentiment, ai.classify, ai.extract, ai.summarize)
- Direct Apache Iceberg Access (1M-row GCS lakehouse joined with live AlloyDB operational tables)
- Unified Iceberg + Live Demand Forecasting
"""

from __future__ import annotations

import json
from typing import Any, Generator

from google import genai
from google.genai import types

from config import ALLOYDB_REGION, GCP_PROJECT_ID, GEMINI_AGENT_MODEL
import services

_CLIENT = genai.Client(
    vertexai=True,
    project=GCP_PROJECT_ID,
    location="global",
)

SYSTEM_INSTRUCTION = """You are the TrendCart Copilot, an expert retail merchandising and shopping AI agent connected directly to an AlloyDB Express (PostgreSQL 18) database with:
1. AI Search: Google ScaNN vector search + BM25 full-text search (pg_textsearch) + structured filters + ai.rank().
2. AI Functions: In-SQL Gemini calls (ai.if with Smart Batching, ai.analyze_sentiment, ai.classify, ai.extract, ai.summarize, ai.agg_summarize, ai.generate).
3. Direct Apache Iceberg Access: 1,000,000 rows of 18-month historical POS orders & returns read zero-ETL from Cloud Storage via AlloyDB's Columnar Engine, joined live with operational inventory & today's cart events.

Rules:
- ALWAYS call the appropriate database tool(s) before answering data questions — never guess SKU codes, prices, stock levels, return rates, or forecast figures.
- Combine multiple tools when a question spans historical lakehouse data, live reviews, and product search (for example, checking stockout/return alerts in Iceberg, inspecting reviews via AI Functions, and recommending an in-stock substitute via Hybrid Search).
- Format answers cleanly in Markdown with concise tables or bullet points, exact SKU codes in backticks, dollar figures, and clear next actions.
- At the very end of your response, include a block starting with `SUGGESTIONS:` followed by exactly 3 concise follow-up questions (one per line, starting with `- `)."""


def _tool_hybrid_search(
    query: str,
    category: str = "All",
    max_price: float = 0.0,
    in_stock_only: bool = True,
    limit: int = 5,
) -> dict[str, Any]:
    """Search TrendCart products using Hybrid AI Search (ScaNN vector + BM25 full-text + SQL filters) in AlloyDB Express."""
    res = services.run_search(
        query=query,
        mode="hybrid",
        category=category if category and category != "All" else None,
        max_price=max_price if max_price and max_price > 0 else None,
        in_stock_only=in_stock_only,
        limit=min(limit, 8),
        include_explain=False,
    )
    return {
        "server_ms": res["telemetry"]["server_ms"],
        "results": [
            {
                "product_id": r["product_id"],
                "sku_code": r["sku_code"],
                "name": r["name"],
                "brand": r["brand"],
                "category": r["category"],
                "price": r["price"],
                "stock_qty": r["stock_qty"],
                "hist_orders": r.get("hist_orders", 0),
                "hist_return_pct": r.get("hist_return_pct", 0),
                "vector_sim": r.get("vector_sim"),
                "bm25_raw": r.get("bm25_raw"),
            }
            for r in res["results"]
        ],
    }


def _tool_iceberg_lakehouse_radar() -> dict[str, Any]:
    """Query the 1,000,000-row GCS Apache Iceberg table joined live with AlloyDB operational inventory and today's cart checkouts to identify top categories, stockout risks, and return-rate anomalies."""
    data = services.get_iceberg_overview()
    return {
        "server_ms": data["telemetry"]["server_ms"],
        "columnar_status": data["columnar_status"],
        "category_performance": data["category_performance"],
        "top_risk_skus": data["unified_sku_radar"][:10],
    }


def _tool_sku_forecast(product_id: int, horizon: int = 14) -> dict[str, Any]:
    """Forecast next-N-day demand for a product_id by unifying GCS Iceberg historical orders with today's live AlloyDB cart events."""
    fc = services.get_sku_forecast(product_id=product_id, horizon=min(max(horizon, 7), 21))
    return {
        "server_ms": fc["telemetry"]["server_ms"],
        "product": fc["product"],
        "forecast_mode": fc["forecast_mode"],
        "total_predicted_units": fc["total_14d_predicted_units"],
        "stockout_day": fc["stockout_day"],
        "days_until_stockout": fc["days_until_stockout"],
        "next_7_days": fc["forecast"][:7],
    }


def _tool_analyze_sku_reviews(product_id: int) -> dict[str, Any]:
    """Run AlloyDB in-SQL AI Functions (ai.analyze_sentiment, ai.classify, ai.extract, ai.summarize, ai.generate) on a product's live customer reviews."""
    intel = services.run_review_intelligence(product_id=product_id)
    return {
        "server_ms": intel["telemetry"]["server_ms"],
        "product": intel["product"],
        "sentiment_breakdown": intel["sentiment_breakdown"],
        "category_breakdown": intel["category_breakdown"],
        "review_summary": intel["review_summary"],
        "storefront_banner": intel["storefront_banner"],
        "sample_extractions": [
            {
                "rating": r["rating"],
                "sentiment": r["sentiment"],
                "category": r["issue_category"],
                "extracted": r["extracted_parsed"],
            }
            for r in intel["enriched_reviews"][:4]
        ],
    }


def _tool_semantic_collection(rule_prompt: str, category: str = "All") -> dict[str, Any]:
    """Curate a dynamic product collection directly in AlloyDB Express SQL using ai.if() with PG 18 Smart Batching."""
    res = services.run_semantic_collection(
        rule_prompt=rule_prompt,
        category=category if category and category != "All" else None,
        smart_batching=True,
        limit=8,
    )
    return {
        "server_ms": res["telemetry"]["server_ms"],
        "smart_batching_active": res["planner_uses_aifunctionapply"],
        "matches": [
            {
                "product_id": m["product_id"],
                "sku_code": m["sku_code"],
                "name": m["name"],
                "price": m["price"],
                "stock_qty": m["stock_qty"],
            }
            for m in res["matches"]
        ],
    }


TOOL_DECLARATIONS = types.Tool(
    function_declarations=[
        types.FunctionDeclaration(
            name="hybrid_search_products",
            description="Search TrendCart retail products using AlloyDB Express Hybrid AI Search (ScaNN vector + BM25 full-text + price/stock SQL filters).",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "query": {"type": "STRING", "description": "Natural language query and/or exact SKU/spec codes like TSA-40L, GTX-400, IPX7."},
                    "category": {"type": "STRING", "description": "Optional category filter: All, Footwear, Travel & Carry, Apparel, Outdoor Tech, Home & Coffee."},
                    "max_price": {"type": "NUMBER", "description": "Optional max price in USD (0 for no limit)."},
                    "in_stock_only": {"type": "BOOLEAN", "description": "Whether to return only in-stock products."},
                    "limit": {"type": "INTEGER", "description": "Number of results (default 5)."},
                },
                "required": ["query"],
            },
        ),
        types.FunctionDeclaration(
            name="query_iceberg_lakehouse_radar",
            description="Query the 1,000,000-row GCS Apache Iceberg table (via AlloyDB Columnar Engine) joined live with operational inventory & today's cart events to get category revenue, return-rate anomalies, and stockout risks.",
            parameters={"type": "OBJECT", "properties": {}},
        ),
        types.FunctionDeclaration(
            name="forecast_sku_demand",
            description="Forecast demand and stockout runway for a specific product_id using GCS Iceberg historical sales UNION ALL today's live AlloyDB checkouts.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "product_id": {"type": "INTEGER", "description": "Numeric product_id (e.g., 1 for TRL-GTX-400, 3 for BAG-TSA-40L, 6 for COF-BAR-15)."},
                    "horizon": {"type": "INTEGER", "description": "Days to forecast (default 14)."},
                },
                "required": ["product_id"],
            },
        ),
        types.FunctionDeclaration(
            name="analyze_sku_reviews",
            description="Run AlloyDB in-SQL AI Functions (ai.analyze_sentiment, ai.classify, ai.extract, ai.summarize, ai.generate) on a product's live reviews to diagnose sizing/defect issues and draft a storefront advisory.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "product_id": {"type": "INTEGER", "description": "Numeric product_id to inspect reviews for."},
                },
                "required": ["product_id"],
            },
        ),
        types.FunctionDeclaration(
            name="semantic_collection_filter",
            description="Use AlloyDB PG 18 ai.if() with Smart Batching to dynamically filter products matching any natural-language merchandising rule.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "rule_prompt": {"type": "STRING", "description": "Plain-English merchandising rule, e.g. 'TSA airline carry-on compliant'."},
                    "category": {"type": "STRING", "description": "Optional category scope (All, Footwear, Travel & Carry, Apparel, Outdoor Tech, Home & Coffee)."},
                },
                "required": ["rule_prompt"],
            },
        ),
    ]
)

TOOL_DISPATCH = {
    "hybrid_search_products": _tool_hybrid_search,
    "query_iceberg_lakehouse_radar": _tool_iceberg_lakehouse_radar,
    "forecast_sku_demand": _tool_sku_forecast,
    "analyze_sku_reviews": _tool_analyze_sku_reviews,
    "semantic_collection_filter": _tool_semantic_collection,
}


def _sse(event_type: str, content: str) -> str:
    return f"data: {json.dumps({'type': event_type, 'content': content})}\n\n"


def stream_agent_chat(
    message: str, history: list[dict[str, Any]]
) -> Generator[str, None, None]:
    """Yield SSE events (THOUGHT, FINAL_RESPONSE, SUGGESTION) using Gemini tool-calling
    over live AlloyDB Express SQL functions.
    """
    try:
        yield _sse("THOUGHT", "Routing request to TrendCart Gemini Agent (AlloyDB Express · PG 18)...")

        contents: list[types.Content] = []
        for msg in history[-8:]:
            role = "user" if msg.get("role") == "user" else "model"
            txt = (msg.get("content") or "").strip()
            if txt:
                contents.append(types.Content(role=role, parts=[types.Part.from_text(text=txt)]))
        contents.append(types.Content(role="user", parts=[types.Part.from_text(text=message)]))

        cfg = types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTION,
            tools=[TOOL_DECLARATIONS],
            temperature=0.2,
        )

        # Agent tool-calling loop (up to 4 tool rounds)
        final_text = ""
        for step in range(4):
            resp = _CLIENT.models.generate_content(
                model=GEMINI_AGENT_MODEL,
                contents=contents,
                config=cfg,
            )
            cand = resp.candidates[0] if resp.candidates else None
            if not cand or not cand.content:
                break

            fn_calls = [p.function_call for p in cand.content.parts if p.function_call]
            if not fn_calls:
                final_text = "".join(p.text for p in cand.content.parts if p.text)
                break

            contents.append(cand.content)
            tool_response_parts = []
            for fc in fn_calls:
                fname = fc.name
                fargs = dict(fc.args or {})
                arg_preview = ", ".join(f"{k}={v!r}" for k, v in fargs.items())
                yield _sse("THOUGHT", f"Executing AlloyDB SQL tool: {fname}({arg_preview})...")
                fn = TOOL_DISPATCH.get(fname)
                if not fn:
                    result = {"error": f"Unknown tool {fname}"}
                else:
                    try:
                        result = fn(**fargs)
                        ms = result.get("server_ms", "?")
                        yield _sse("THOUGHT", f"Completed {fname} in {ms} ms on AlloyDB Express.")
                    except Exception as tool_err:
                        result = {"error": str(tool_err)}
                        yield _sse("THOUGHT", f"Tool {fname} note: {str(tool_err)[:120]}")

                tool_response_parts.append(
                    types.Part.from_function_response(name=fname, response=result)
                )

            contents.append(types.Content(role="user", parts=tool_response_parts))

        if not final_text:
            final_text = "I queried AlloyDB Express, but couldn't synthesize a final summary. Please try rephrasing your question."

        # Split out trailing SUGGESTIONS: block cleanly
        suggestions: list[str] = []
        body_text = final_text
        if "SUGGESTIONS:" in final_text:
            parts = final_text.split("SUGGESTIONS:", 1)
            body_text = parts[0].strip()
            for line in parts[1].strip().splitlines():
                cleaned = line.strip().lstrip("-•*0123456789.) ").strip()
                if cleaned:
                    suggestions.append(cleaned)

        if not suggestions:
            suggestions = [
                "Which SKUs are at highest stockout or return risk right now?",
                "Analyze live reviews for TRL-GTX-400 and recommend an in-stock substitute",
                "Find carry-on backpacks with a 16-inch laptop sleeve under $150",
            ]

        # Stream FINAL_RESPONSE in crisp progressive chunks for smooth UX
        chunk_size = 48
        for i in range(0, len(body_text), chunk_size):
            yield _sse("FINAL_RESPONSE", body_text[i : i + chunk_size])

        for s in suggestions[:3]:
            yield _sse("SUGGESTION", s)

        yield "data: [DONE]\n\n"

    except Exception as e:
        yield _sse("FINAL_RESPONSE", f"\n\n**Agent Error:** {str(e)}")
        yield "data: [DONE]\n\n"
