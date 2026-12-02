"""Create tables, load items (+ embeddings), seed the inbox (PRD §10.6).

Run: uv run python -m scripts.seed_db [--reset] [--no-embed]
"""

import argparse
import asyncio

from sqlalchemy import delete, func
from sqlmodel import select

from app import models as m
from app.cases import seed_inbox
from app.db import init_db, session
from app.llm.client import embed
from app.sources.directory import directory


def wipe_cases() -> None:
    with session() as db:
        for t in (m.RunEvent, m.Finding, m.Span, m.PackageRow, m.AuditEvent, m.Run, m.Case):
            db.exec(delete(t))
        db.commit()


async def load_items(do_embed: bool) -> None:
    items = list(directory().items.values())
    with session() as db:
        have = {r[0]: r[1] for r in db.exec(select(m.Item.item_id, m.Item.embedding.is_not(None)))}
    todo = [it for it in items if it["item_id"] not in have or (do_embed and not have[it["item_id"]])]
    vecs = [None] * len(todo)
    if do_embed and todo:
        print(f"embedding {len(todo)} items")
        vecs = await embed([f"{it['title']}\n{it['text']}"[:8000] for it in todo], step="seed_embed")
    with session() as db:  # one bulk write; row-by-row over the pooler is minutes
        for it, v in zip(todo, vecs, strict=True):
            db.merge(m.Item(item_id=it["item_id"], source=it["source"], external_id=it["external_id"],
                            timestamp=it["timestamp"], title=it["title"], text=it["text"], meta=it["metadata"],
                            embedding=v))
        db.commit()


async def main(reset: bool, do_embed: bool) -> None:
    init_db(reset=reset)
    await load_items(do_embed)
    with session() as db:
        n_cases = db.exec(select(func.count()).select_from(m.Case).where(m.Case.is_eval.is_(False))).one()
    if reset or n_cases == 0:
        wipe_cases()
        await seed_inbox()
    with session() as db:
        print("items:", db.exec(select(func.count()).select_from(m.Item)).one(),
              "| embedded:", db.exec(select(func.count()).select_from(m.Item).where(m.Item.embedding.is_not(None))).one(),
              "| cases:", db.exec(select(func.count()).select_from(m.Case)).one())


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true")
    ap.add_argument("--no-embed", action="store_true")
    a = ap.parse_args()
    asyncio.run(main(a.reset, not a.no_embed))
