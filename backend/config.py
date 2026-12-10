"""Central configuration for TrendCart on AlloyDB Express (PG 18)."""

import os
from pathlib import Path


def _load_dotenv() -> None:
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.is_file():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()

GCP_PROJECT_ID = os.environ.get("GCP_PROJECT_ID", "your-gcp-project-id")
GCP_PROJECT_NUMBER = os.environ.get("GCP_PROJECT_NUMBER", "your-gcp-project-number")
ALLOYDB_REGION = os.environ.get("ALLOYDB_REGION", "asia-southeast1")
ALLOYDB_CLUSTER = os.environ.get("ALLOYDB_CLUSTER", "trendcart-express")
ALLOYDB_INSTANCE = os.environ.get("ALLOYDB_INSTANCE", "trendcart-primary")
ALLOYDB_DATABASE = os.environ.get("ALLOYDB_DATABASE", "postgres")
ALLOYDB_PUBLIC_DNS = os.environ.get("ALLOYDB_PUBLIC_DNS", "")

ICEBERG_BUCKET = os.environ.get("ICEBERG_BUCKET", f"trendcart-iceberg-{GCP_PROJECT_NUMBER}")
ICEBERG_URI = os.environ.get(
    "ICEBERG_URI", f"gs://{ICEBERG_BUCKET}/trendcart/historical_pos_orders"
)

ALLOYDB_INSTANCE_RESOURCE = (
    f"projects/{GCP_PROJECT_ID}/locations/{ALLOYDB_REGION}"
    f"/clusters/{ALLOYDB_CLUSTER}/instances/{ALLOYDB_INSTANCE}"
)

# Model IDs configured inside AlloyDB (Vertex AI Gemini & embedding endpoints)
EMBEDDING_MODEL_ID = os.environ.get("EMBEDDING_MODEL_ID", "trendcart-embed")
LLM_MODEL_ID = os.environ.get("LLM_MODEL_ID", "trendcart-gemini")
TIMESFM_MODEL_ID = os.environ.get("TIMESFM_MODEL_ID", "timesfm_v2")
GEMINI_AGENT_MODEL = os.environ.get("GEMINI_AGENT_MODEL", "gemini-2.5-flash")
