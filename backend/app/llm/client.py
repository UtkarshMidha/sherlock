"""LLM client (PRD §9.9): Nebius via the OpenAI SDK, JSON validation + one repair retry, retries,
ledger (llm_calls rows + per-run totals) and an optional file cache."""

import asyncio
import hashlib
import json
import re
import time
from collections import defaultdict
from collections.abc import Callable
from contextvars import ContextVar
from pathlib import Path
from typing import Any, TypeVar

import openai
from openai import AsyncOpenAI
from openai.types import CreateEmbeddingResponse
from openai.types.chat import ChatCompletion
from pydantic import BaseModel, ValidationError
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from app.config import BACKEND_DIR, settings

T = TypeVar("T", bound=BaseModel)
CACHE_DIR = BACKEND_DIR / ".cache" / "llm"
current_run: ContextVar[str | None] = ContextVar("current_run", default=None)
# Eval systems swap the agent model per run (e.g. closed_model, open_large).
agent_model_override: ContextVar[str | None] = ContextVar("agent_model_override", default=None)


class LLMError(Exception):
    pass


def agent_model() -> str:
    return agent_model_override.get() or settings.model_agent


# ---- pricing + ledger --------------------------------------------------------
def cost_usd(model: str, tokens_in: int, tokens_out: int) -> float:
    p_in, p_out = (settings.pricing.get(model) or [0.0, 0.0])[:2]
    return (tokens_in * p_in + tokens_out * p_out) / 1_000_000


class RunUsage:
    def __init__(self):
        self.llm_calls = self.tokens_in = self.tokens_out = 0
        self.cost_usd = 0.0
        self.models: list[str] = []


usage_by_run: dict[str, RunUsage] = defaultdict(RunUsage)


def _db_sink(row: dict) -> None:
    from app.db import session
    from app.models import LLMCall
    with session() as s:
        s.add(LLMCall(**row))
        s.commit()


ledger_sink: Callable[[dict], None] = _db_sink


async def record(step: str, model: str, tokens_in: int, tokens_out: int, latency_ms: int, cached: bool) -> None:
    from app.db import now_iso
    run_id = current_run.get()
    c = cost_usd(model, tokens_in, tokens_out)
    if run_id:
        u = usage_by_run[run_id]
        u.llm_calls += 1
        u.tokens_in += tokens_in
        u.tokens_out += tokens_out
        u.cost_usd += c
        if model not in u.models:
            u.models.append(model)
    row = dict(run_id=run_id, step=step, model=model, tokens_in=tokens_in, tokens_out=tokens_out,
               latency_ms=latency_ms, cost_usd=c, cached=cached, ts=now_iso())
    try:
        await asyncio.to_thread(ledger_sink, row)
    except Exception:  # noqa: BLE001  ledger must never break a run
        pass


# ---- cache -------------------------------------------------------------------
def _cache_key(kind: str, params: dict) -> Path:
    h = hashlib.sha256(json.dumps([kind, params], sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    return CACHE_DIR / f"{h}.json"


def _cache_get(path: Path) -> dict | None:
    if settings.llm_cache in ("read", "readwrite") and path.exists():
        return json.loads(path.read_text())
    return None


def _cache_put(path: Path, data: dict) -> None:
    if settings.llm_cache == "readwrite":
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data))


# ---- transport ---------------------------------------------------------------
_clients: dict[str, AsyncOpenAI] = {}
_sem: asyncio.Semaphore | None = None


def is_openai(model: str) -> bool:
    """Nebius ids are org/model ("openai/gpt-oss-120b" is Nebius); a bare id that is not Claude is OpenAI (eval only)."""
    return "/" not in model and not model.startswith("claude-")


def client_for(model: str, backup: bool = False) -> AsyncOpenAI:
    if not settings.llm_enabled:
        raise LLMError("model calls are disabled; set LLM_ENABLED=true")
    closed = bool(settings.baseline_model and model == settings.baseline_model)
    key = ("baseline" if closed else "openai" if is_openai(model) else "nebius") + ("_b" if backup else "")
    if key not in _clients:
        url, api_key = {"baseline": (settings.baseline_base_url, settings.baseline_api_key),
                        "openai": ("https://api.openai.com/v1/", settings.openai_api_key),
                        "openai_b": ("https://api.openai.com/v1/", settings.openai_api_key_secondary),
                        "nebius": (settings.nebius_base_url, settings.nebius_api_key),
                        "nebius_b": (settings.nebius_base_url, settings.nebius_api_key_backup)}[key]
        _clients[key] = AsyncOpenAI(base_url=url, api_key=api_key or "missing", timeout=120, max_retries=0)
    return _clients[key]


def _sema() -> asyncio.Semaphore:
    global _sem
    if _sem is None:
        _sem = asyncio.Semaphore(settings.llm_concurrency)
    return _sem


RETRYABLE = (openai.RateLimitError, openai.APITimeoutError, openai.APIConnectionError, openai.InternalServerError)


@retry(retry=retry_if_exception_type(RETRYABLE), wait=wait_exponential(min=1, max=8), stop=stop_after_attempt(3), reraise=True)
async def _create(params: dict) -> ChatCompletion:
    async with _sema():
        if params["model"].startswith("claude-"):  # eval baseline via the official Anthropic SDK
            from app.llm import anthropic_adapter
            try:
                return await anthropic_adapter.create(params)
            except Exception as e:  # the adapter's SDK retries itself; surface like any LLM failure
                raise LLMError(f"{type(e).__name__}: {str(e)[:200]}") from e
        if is_openai(params["model"]):  # current OpenAI chat models: max_completion_tokens, default temperature only
            params = {k: v for k, v in params.items() if k != "temperature"}
            params["max_completion_tokens"] = params.pop("max_tokens", 1024)
            params.setdefault("reasoning_effort", "none")  # same footing as Nemotron (thinking off)
        try:
            return await client_for(params["model"]).chat.completions.create(**params)
        except (openai.AuthenticationError, openai.PermissionDeniedError, *RETRYABLE):
            backup = settings.openai_api_key_secondary if is_openai(params["model"]) else settings.nebius_api_key_backup
            if not backup:
                raise
            return await client_for(params["model"], backup=True).chat.completions.create(**params)


async def complete(step: str, params: dict) -> ChatCompletion:
    """One chat completion with cache + ledger."""
    if params["model"].startswith("nvidia/") and settings.llm_disable_thinking:
        params = {**params, "extra_body": {"chat_template_kwargs": {"enable_thinking": False}}}
    path = _cache_key("chat", params)
    t = time.perf_counter()
    hit = _cache_get(path)
    if hit is not None:
        resp = ChatCompletion.model_validate(hit)
    else:
        try:
            resp = await _create(params)
        except openai.OpenAIError as e:
            raise LLMError(f"{type(e).__name__}: {str(e)[:200]}") from e
        _cache_put(path, resp.model_dump(mode="json"))
    u = resp.usage
    await record(step, params["model"], u.prompt_tokens if u else 0, u.completion_tokens if u else 0,
                 int((time.perf_counter() - t) * 1000), hit is not None)
    return resp


# ---- public API --------------------------------------------------------------
THINK = re.compile(r"<think>.*?</think>", re.DOTALL)


def strip_reasoning(text: str | None) -> str:
    text = THINK.sub("", text or "").strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text).strip()
    if not text.startswith("{") and "{" in text:
        text = text[text.index("{"):text.rindex("}") + 1]
    return text


async def chat_json(step: str, messages: list[dict], schema: type[T], *, model: str | None = None,
                    max_tokens: int = 600, extra: dict | None = None) -> T:
    model = model or agent_model()
    params: dict[str, Any] = dict(model=model, messages=messages, temperature=0, max_tokens=max_tokens, **(extra or {}))
    mode = settings.llm_json_mode
    if mode == "json_schema":
        params["response_format"] = {"type": "json_schema", "json_schema": {
            "name": schema.__name__, "schema": schema.model_json_schema()}}
    elif mode == "json_object":
        params["response_format"] = {"type": "json_object"}
    if mode != "json_schema":
        params["messages"] = messages + [{"role": "user", "content": "Answer with JSON only matching this schema: "
                                          + json.dumps(schema.model_json_schema())}]
    resp = await complete(step, params)
    raw = strip_reasoning(resp.choices[0].message.content)
    try:
        return schema.model_validate_json(raw)
    except ValidationError as e:
        repair = dict(params, messages=params["messages"] + [
            {"role": "assistant", "content": raw},
            {"role": "user", "content": f"That JSON was invalid: {str(e)[:500]}. Return corrected JSON only."}])
        resp = await complete(step, repair)
        try:
            return schema.model_validate_json(strip_reasoning(resp.choices[0].message.content))
        except ValidationError as e2:
            raise LLMError(f"invalid JSON after repair: {str(e2)[:200]}") from e2


async def chat_tools(step: str, messages: list[dict], tools: list[dict], *, model: str | None = None,
                     max_tokens: int = 800):
    """Native tool calling (A0: supported). Returns the assistant message."""
    resp = await complete(step, dict(model=model or agent_model(), messages=messages, tools=tools,
                                     tool_choice="auto", temperature=0, max_tokens=max_tokens))
    return resp.choices[0].message


@retry(retry=retry_if_exception_type(RETRYABLE), wait=wait_exponential(min=1, max=8), stop=stop_after_attempt(3), reraise=True)
async def _embed_batch(batch: list[str]) -> CreateEmbeddingResponse:
    async with _sema():
        try:
            return await client_for(settings.model_embed).embeddings.create(model=settings.model_embed, input=batch)
        except (openai.AuthenticationError, openai.PermissionDeniedError, *RETRYABLE):
            if not settings.nebius_api_key_backup:
                raise
            return await client_for(settings.model_embed, backup=True).embeddings.create(model=settings.model_embed, input=batch)


async def embed(texts: list[str], step: str = "embed") -> list[list[float]]:
    out: list[list[float]] = []
    for i in range(0, len(texts), 32):
        batch = texts[i:i + 32]
        path = _cache_key("embed", {"model": settings.model_embed, "input": batch})
        t = time.perf_counter()
        hit = _cache_get(path)
        if hit is None:
            try:
                r = await _embed_batch(batch)
            except openai.OpenAIError as e:
                raise LLMError(f"{type(e).__name__}: {str(e)[:200]}") from e
            hit = {"vectors": [d.embedding for d in r.data], "tokens": r.usage.prompt_tokens if r.usage else 0}
            _cache_put(path, hit)
            cached = False
        else:
            cached = True
        await record(step, settings.model_embed, hit["tokens"], 0, int((time.perf_counter() - t) * 1000), cached)
        out += hit["vectors"]
    return out
