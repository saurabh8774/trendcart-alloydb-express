"""FastAPI application for the TrendCart AlloyDB Express Demo."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import agent
import services
from db import AlloyDBError

app = FastAPI(
    title="TrendCart — AlloyDB Express AI & Iceberg Demo API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup() -> None:
    try:
        services.ensure_vertex_token_synced(force=True)
    except Exception as exc:
        print(f"[Startup] Token sync warning: {exc}")


def _handle_err(exc: Exception) -> None:
    if isinstance(exc, AlloyDBError):
        raise HTTPException(status_code=500, detail=str(exc))
    raise HTTPException(status_code=500, detail=f"{type(exc).__name__}: {exc}")


# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------
class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    mode: str = Field(default="hybrid")  # bm25 | scann | hybrid | hybrid_rerank
    shopper_id: int | None = None
    category: str | None = None
    max_price: float | None = None
    in_stock_only: bool = True
    limit: int = 8


class SemanticCollectionRequest(BaseModel):
    rule_prompt: str = Field(..., min_length=3)
    category: str | None = None
    max_price: float | None = None
    smart_batching: bool = True
    limit: int = 12


class BatchBenchmarkRequest(BaseModel):
    rule_prompt: str = Field(default="Is this product suitable for airline carry-on travel?")
    sample_size: int = 6


class ReviewIntelligenceRequest(BaseModel):
    product_id: int


class NewReviewRequest(BaseModel):
    product_id: int
    shopper_id: int = 1
    rating: int = Field(ge=1, le=5)
    review_text: str = Field(..., min_length=5)


class SpikeRequest(BaseModel):
    product_id: int = 3
    burst_orders: int = 22


class WarRoomRequest(BaseModel):
    product_id: int = 1


class SaveActionRequest(BaseModel):
    product_id: int
    action_type: str
    title: str
    generated_copy: str
    substitute_sku: str | None = None


class ChatRequest(BaseModel):
    message: str
    history: list[dict[str, Any]] = []


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "trendcart-alloydb-express"}


@app.get("/api/overview")
def overview() -> dict[str, Any]:
    try:
        return services.get_overview()
    except Exception as exc:
        _handle_err(exc)


@app.get("/api/shoppers")
def shoppers() -> dict[str, Any]:
    try:
        return services.get_shoppers()
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/search")
def search(req: SearchRequest) -> dict[str, Any]:
    try:
        return services.run_search(
            query=req.query,
            mode=req.mode,
            shopper_id=req.shopper_id,
            category=req.category,
            max_price=req.max_price,
            in_stock_only=req.in_stock_only,
            limit=req.limit,
        )
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/search/compare")
def search_compare(req: SearchRequest) -> dict[str, Any]:
    try:
        return services.compare_search_modes(
            query=req.query,
            shopper_id=req.shopper_id,
            category=req.category,
            max_price=req.max_price,
            in_stock_only=req.in_stock_only,
        )
    except Exception as exc:
        _handle_err(exc)


@app.get("/api/products/{product_id}")
def product_detail(product_id: int) -> dict[str, Any]:
    try:
        return services.get_product_detail(product_id)
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/ai/semantic-collection")
def semantic_collection(req: SemanticCollectionRequest) -> dict[str, Any]:
    try:
        return services.run_semantic_collection(
            rule_prompt=req.rule_prompt,
            category=req.category,
            max_price=req.max_price,
            smart_batching=req.smart_batching,
            limit=req.limit,
        )
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/ai/benchmark-batching")
def benchmark_batching(req: BatchBenchmarkRequest) -> dict[str, Any]:
    try:
        return services.benchmark_smart_batching(
            rule_prompt=req.rule_prompt,
            sample_size=req.sample_size,
        )
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/ai/review-intelligence")
def review_intelligence(req: ReviewIntelligenceRequest) -> dict[str, Any]:
    try:
        return services.run_review_intelligence(req.product_id)
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/ai/category-briefings")
def category_briefings() -> dict[str, Any]:
    try:
        return services.run_category_briefings()
    except Exception as exc:
        _handle_err(exc)


@app.get("/api/express/ops")
def express_ops() -> dict[str, Any]:
    try:
        return services.get_express_ops()
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/reviews")
def create_review(req: NewReviewRequest) -> dict[str, Any]:
    try:
        return services.submit_live_review(
            product_id=req.product_id,
            shopper_id=req.shopper_id,
            rating=req.rating,
            review_text=req.review_text,
        )
    except Exception as exc:
        _handle_err(exc)


@app.get("/api/iceberg/overview")
def iceberg_overview() -> dict[str, Any]:
    try:
        return services.get_iceberg_overview()
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/iceberg/benchmark")
def iceberg_benchmark() -> dict[str, Any]:
    try:
        return services.benchmark_iceberg_columnar()
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/iceberg/columnar-refresh")
def iceberg_refresh() -> dict[str, Any]:
    try:
        return services.refresh_columnar_cache()
    except Exception as exc:
        _handle_err(exc)


@app.get("/api/iceberg/forecast/{product_id}")
def iceberg_forecast(product_id: int, horizon: int = 14) -> dict[str, Any]:
    try:
        return services.get_sku_forecast(product_id=product_id, horizon=horizon)
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/iceberg/simulate-spike")
def iceberg_simulate_spike(req: SpikeRequest) -> dict[str, Any]:
    try:
        return services.simulate_viral_spike(
            product_id=req.product_id, burst_orders=req.burst_orders
        )
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/iceberg/reset-simulation")
def iceberg_reset() -> dict[str, Any]:
    try:
        return services.reset_live_simulation()
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/warroom/run")
def warroom_run(req: WarRoomRequest) -> dict[str, Any]:
    try:
        return services.run_war_room(req.product_id)
    except Exception as exc:
        _handle_err(exc)


@app.get("/api/warroom/actions")
def warroom_actions() -> dict[str, Any]:
    try:
        return {"actions": services.list_merch_actions()}
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/warroom/actions")
def warroom_save_action(req: SaveActionRequest) -> dict[str, Any]:
    try:
        return services.save_merch_action(
            product_id=req.product_id,
            action_type=req.action_type,
            title=req.title,
            generated_copy=req.generated_copy,
            substitute_sku=req.substitute_sku,
        )
    except Exception as exc:
        _handle_err(exc)


@app.post("/api/chat")
def chat_endpoint(req: ChatRequest) -> StreamingResponse:
    return StreamingResponse(
        agent.stream_agent_chat(req.message, req.history),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# Optionally serve recorded demo video assets when demo_video exists
_VIDEO_DIR = Path(__file__).resolve().parent.parent / "demo_video"
if _VIDEO_DIR.exists():
    app.mount("/demo-video", StaticFiles(directory=str(_VIDEO_DIR), html=True), name="demo-video")

# Optionally serve built React static bundle when frontend/dist exists
_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _DIST_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(_DIST_DIR / "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> FileResponse:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        target = _DIST_DIR / full_path
        if target.is_file():
            return FileResponse(str(target))
        return FileResponse(str(_DIST_DIR / "index.html"))
