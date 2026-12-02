"""Export a completed run as a GoldenRun for replay mode (PRD §10.2, A11).

Run: uv run python -m scripts.export_golden --case <case_id>   (latest run of that case)
"""

import argparse
import json

from app.api.routes import export_run, get_case
from app.config import BACKEND_DIR
from app.schemas import GoldenRun

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", required=True)
    case = get_case(ap.parse_args().case)
    g = GoldenRun.model_validate(export_run(case.latest_run_id))
    out = BACKEND_DIR / "eval" / "results" / "golden_run.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(g.model_dump(mode="json", by_alias=True), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {out} · {len(g.events)} events · {len(g.items)} items · run {g.run.id}")
