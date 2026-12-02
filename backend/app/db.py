import uuid
from datetime import UTC, datetime

from sqlalchemy import text
from sqlmodel import Session, SQLModel, create_engine

from app import models  # noqa: F401  (register tables)
from app.config import settings

# Supabase session pooler caps clients at 15 per project: 7 per process leaves room for a second process (eval, seed).
engine = create_engine(settings.db_url, pool_pre_ping=True, pool_size=4, max_overflow=3, pool_timeout=60)


def now_iso() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def init_db(reset: bool = False) -> None:
    with engine.begin() as c:
        c.execute(text("create extension if not exists vector"))
    if reset:
        SQLModel.metadata.drop_all(engine)
    SQLModel.metadata.create_all(engine)


def session() -> Session:
    return Session(engine, expire_on_commit=False)
