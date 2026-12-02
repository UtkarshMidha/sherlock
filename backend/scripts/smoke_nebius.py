"""A0 Nebius capability check. Run: uv run python -m scripts.smoke_nebius"""

import json
import sys
import time

from openai import OpenAI

from app.config import settings

client = OpenAI(base_url=settings.nebius_base_url, api_key=settings.nebius_api_key, timeout=60)
results: list[tuple[str, bool, str]] = []


def check(name, fn):
    t = time.perf_counter()
    try:
        info = fn()
        ok = True
    except Exception as e:  # noqa: BLE001
        info, ok = f"{type(e).__name__}: {str(e)[:200]}", False
    results.append((name, ok, f"{(time.perf_counter() - t) * 1000:.0f}ms {info}"))


def usage(r):
    u = r.usage
    return f"in={u.prompt_tokens} out={u.completion_tokens}" if u else ""


def models():
    ids = [m.id for m in client.models.list().data]
    hits = [i for i in ids if any(k in i.lower() for k in ("nemotron", "gpt-oss", "embedding"))]
    return ", ".join(hits)


def chat(**kw):
    kw.setdefault("extra_body", {"chat_template_kwargs": {"enable_thinking": False}})
    return client.chat.completions.create(
        model=settings.model_agent, temperature=0, max_tokens=300,
        messages=[{"role": "user", "content": kw.pop("prompt", "Say hello in German, one word.")}], **kw)


def plain():
    r = chat(extra_body=None)  # thinking on (model default)
    m = r.choices[0].message
    rc = getattr(m, "reasoning_content", None)
    return f"{usage(r)} content={m.content!r:.80} reasoning={'yes' if rc else 'no'}"


SCHEMA = {"type": "object", "properties": {"city": {"type": "string"}}, "required": ["city"],
          "additionalProperties": False}


def json_schema():
    r = chat(prompt="Return the capital of Germany as JSON.",
             response_format={"type": "json_schema", "json_schema": {"name": "x", "schema": SCHEMA, "strict": True}})
    return f"{usage(r)} {json.loads(r.choices[0].message.content)}"


def json_object():
    r = chat(prompt="Return the capital of Germany as JSON {\"city\": ...}.", response_format={"type": "json_object"})
    return f"{usage(r)} {json.loads(r.choices[0].message.content)}"


def tools():
    r = chat(prompt="What's the weather in Hamburg? Use the tool.", tools=[{"type": "function", "function": {
        "name": "get_weather", "description": "Get weather", "parameters": {
            "type": "object", "properties": {"city": {"type": "string"}}, "required": ["city"]}}}])
    tc = r.choices[0].message.tool_calls
    if not tc:
        raise RuntimeError(f"no tool_calls; content={r.choices[0].message.content!r:.100}")
    return f"{usage(r)} {tc[0].function.name}({tc[0].function.arguments})"


def no_thinking():
    r = chat(extra_body={"chat_template_kwargs": {"enable_thinking": False}})
    m = r.choices[0].message
    return f"{usage(r)} content={m.content!r:.80} reasoning={'yes' if getattr(m, 'reasoning_content', None) else 'no'}"


def embed():
    r = client.embeddings.create(model=settings.model_embed, input=["Blender-Dame aus Altona"])
    return f"dims={len(r.data[0].embedding)} in={r.usage.prompt_tokens if r.usage else '?'}"


def judge():
    r = client.chat.completions.create(model=settings.model_judge, max_tokens=200, temperature=0,
                                       messages=[{"role": "user", "content": "Say ok."}])
    return f"{usage(r)} content={r.choices[0].message.content!r:.40}"


if __name__ == "__main__":
    for n, f in [("a models", models), ("b plain chat", plain), ("c json_schema", json_schema),
                 ("d json_object", json_object), ("e native tools", tools), ("f thinking off", no_thinking),
                 ("g embeddings", embed), ("h judge", judge)]:
        check(n, f)
    for n, ok, info in results:
        print(f"{'OK  ' if ok else 'FAIL'} {n:16} {info}")
    ok = dict((n, o) for n, o, _ in results)
    sys.exit(0 if ok["b plain chat"] and ok["g embeddings"] else 1)
