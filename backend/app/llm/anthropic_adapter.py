"""EVAL BASELINES ONLY (synthetic data): run Claude through the official Anthropic SDK behind our OpenAI-shaped
interface, so the pipeline, cache and cost ledger stay unchanged. Never used in the product path (PRD rule 3)."""

import json
import time

from openai.types.chat import ChatCompletion

from app.config import settings

_client = None


def _anthropic():
    global _client
    if _client is None:
        import anthropic  # dev dependency: not installed in the product image

        _client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key or None, max_retries=3, timeout=120)
    return _client


def _strict(schema: dict) -> dict:
    """Structured outputs need additionalProperties:false on every object and no numeric/length constraints."""
    if isinstance(schema, dict):
        out = {k: _strict(v) for k, v in schema.items()
               if k not in ("minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength",
                            "multipleOf", "minItems", "maxItems", "default")}
        if out.get("type") == "object":
            out["additionalProperties"] = False
        return out
    if isinstance(schema, list):
        return [_strict(x) for x in schema]
    return schema


def _content(c) -> list[dict]:
    if isinstance(c, str):
        return [{"type": "text", "text": c}] if c.strip() else []
    blocks = []
    for part in c or []:
        if part.get("type") == "text" and part["text"].strip():
            blocks.append({"type": "text", "text": part["text"]})
        elif part.get("type") == "image_url":
            head, data = part["image_url"]["url"].split(",", 1)  # data:image/png;base64,....
            blocks.append({"type": "image", "source": {"type": "base64", "media_type": head[5:].split(";")[0], "data": data}})
    return blocks


def to_request(p: dict) -> dict:
    system = "\n\n".join(m["content"] for m in p["messages"] if m["role"] == "system")
    msgs: list[dict] = []
    for m in p["messages"]:
        if m["role"] == "system":
            continue
        if m["role"] == "tool":
            msgs.append({"role": "user", "content": [{"type": "tool_result", "tool_use_id": m["tool_call_id"],
                                                       "content": m["content"] or "{}"}]})
            continue
        blocks = _content(m.get("content"))
        for tc in m.get("tool_calls") or []:
            blocks.append({"type": "tool_use", "id": tc["id"], "name": tc["function"]["name"],
                           "input": json.loads(tc["function"]["arguments"] or "{}")})
        if blocks:  # an empty assistant turn is dropped; consecutive user turns are merged by the API
            msgs.append({"role": m["role"], "content": blocks})
    req: dict = {"model": p["model"], "max_tokens": p.get("max_tokens", 1024), "messages": msgs}
    if system:
        req["system"] = system
    # Same footing as Nemotron (thinking off): Haiku 5.5 allows disabled at effort <= high; Sonnet 5.5 rejects
    # "disabled", its closest setting is "between_tools". Sampling params are not sent (non-default -> 400).
    req["thinking"] = {"type": "between_tools"} if p["model"].startswith("claude-sonnet-5-5") else {"type": "disabled"}
    if p.get("tools"):
        req["tools"] = [{"name": t["function"]["name"], "description": t["function"].get("description", ""),
                         "input_schema": t["function"]["parameters"]} for t in p["tools"]]
        req["tool_choice"] = {"type": "auto"}
    rf = p.get("response_format") or {}
    if rf.get("type") == "json_schema":
        req["output_config"] = {"format": {"type": "json_schema", "schema": _strict(rf["json_schema"]["schema"])}}
    return req


def to_completion(r) -> ChatCompletion:
    text = "".join(b.text for b in r.content if b.type == "text")
    calls = [{"id": b.id, "type": "function", "function": {"name": b.name, "arguments": json.dumps(b.input, ensure_ascii=False)}}
             for b in r.content if b.type == "tool_use"]
    finish = {"tool_use": "tool_calls", "max_tokens": "length", "refusal": "content_filter"}.get(r.stop_reason, "stop")
    u = r.usage
    tin = u.input_tokens + (u.cache_read_input_tokens or 0) + (u.cache_creation_input_tokens or 0)
    return ChatCompletion.model_validate({
        "id": r.id, "object": "chat.completion", "created": int(time.time()), "model": r.model,
        "choices": [{"index": 0, "finish_reason": finish,
                     "message": {"role": "assistant", "content": text or None, "tool_calls": calls or None}}],
        "usage": {"prompt_tokens": tin, "completion_tokens": u.output_tokens, "total_tokens": tin + u.output_tokens}})


async def create(p: dict) -> ChatCompletion:
    return to_completion(await _anthropic().messages.create(**to_request(p)))


if __name__ == "__main__":  # offline self-check of the translation (no API call)
    req = to_request({"model": "claude-haiku-5-5", "max_tokens": 50, "temperature": 0,
                      "messages": [{"role": "system", "content": "S"}, {"role": "user", "content": "hi"},
                                   {"role": "assistant", "content": "", "tool_calls": [
                                       {"id": "t1", "type": "function", "function": {"name": "f", "arguments": "{\"a\": 1}"}}]},
                                   {"role": "tool", "tool_call_id": "t1", "content": "[]"},
                                   {"role": "assistant", "content": ""}],
                      "tools": [{"type": "function", "function": {"name": "f", "parameters": {"type": "object"}}}],
                      "response_format": {"type": "json_schema", "json_schema": {"schema": {
                          "type": "object", "properties": {"c": {"type": "number", "minimum": 0}}}}}})
    assert req["system"] == "S" and "temperature" not in req and req["thinking"] == {"type": "disabled"}
    assert [m["role"] for m in req["messages"]] == ["user", "assistant", "user"]
    assert req["messages"][1]["content"][0] == {"type": "tool_use", "id": "t1", "name": "f", "input": {"a": 1}}
    sch = req["output_config"]["format"]["schema"]
    assert sch["additionalProperties"] is False and "minimum" not in sch["properties"]["c"]
    print("anthropic adapter self-check ok")
