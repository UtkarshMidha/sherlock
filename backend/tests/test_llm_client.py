import asyncio

from openai.types.chat import ChatCompletion
from pydantic import BaseModel

from app.llm import client as llm


class City(BaseModel):
    city: str


def completion(content: str, tin=10, tout=5) -> ChatCompletion:
    return ChatCompletion.model_validate({
        "id": "x", "object": "chat.completion", "created": 0, "model": "m",
        "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": content}}],
        "usage": {"prompt_tokens": tin, "completion_tokens": tout, "total_tokens": tin + tout}})


def setup(monkeypatch, replies, cache="off", tmp_path=None):
    calls = []

    async def fake_create(params):
        calls.append(params)
        return completion(replies.pop(0))
    monkeypatch.setattr(llm, "_create", fake_create)
    rows = []
    monkeypatch.setattr(llm, "ledger_sink", rows.append)
    monkeypatch.setattr(llm.settings, "llm_cache", cache)
    if tmp_path:
        monkeypatch.setattr(llm, "CACHE_DIR", tmp_path)
    return calls, rows


def test_strips_reasoning(monkeypatch):
    setup(monkeypatch, ['<think>hmm, Berlin?</think>\n```json\n{"city": "Berlin"}\n```'])
    assert asyncio.run(llm.chat_json("t", [{"role": "user", "content": "q"}], City)).city == "Berlin"
    assert llm.strip_reasoning('Sure! {"city": "Hamburg"} done') == '{"city": "Hamburg"}'


def test_repair_retry(monkeypatch):
    calls, _ = setup(monkeypatch, ['{"town": "Berlin"}', '{"city": "Berlin"}'])
    assert asyncio.run(llm.chat_json("t", [{"role": "user", "content": "q"}], City)).city == "Berlin"
    assert len(calls) == 2 and "invalid" in calls[1]["messages"][-1]["content"]


def test_cost_and_ledger(monkeypatch):
    _, rows = setup(monkeypatch, ['{"city": "x"}'])
    token = llm.current_run.set("run_test")
    asyncio.run(llm.chat_json("t", [{"role": "user", "content": "q"}], City, model="nvidia/Nemotron-3_5-Lightning"))
    llm.current_run.reset(token)
    assert abs(llm.cost_usd("nvidia/Nemotron-3_5-Lightning", 1_000_000, 1_000_000) - 0.30) < 1e-9
    assert rows[0]["run_id"] == "run_test" and rows[0]["cost_usd"] == llm.cost_usd("nvidia/Nemotron-3_5-Lightning", 10, 5)
    assert llm.usage_by_run["run_test"].llm_calls == 1


def test_cache_hit(monkeypatch, tmp_path):
    calls, rows = setup(monkeypatch, ['{"city": "Berlin"}'], cache="readwrite", tmp_path=tmp_path)
    for _ in range(2):
        assert asyncio.run(llm.chat_json("t", [{"role": "user", "content": "q"}], City)).city == "Berlin"
    assert len(calls) == 1 and [r["cached"] for r in rows] == [False, True]
