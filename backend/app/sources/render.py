"""Canonical item text (PRD §8.4). Used by the generator and the app."""

from datetime import datetime


def _ts(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%d %H:%M")


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _item(source: str, ext: str, dt: datetime, title: str, text: str, metadata: dict[str, str]) -> dict:
    return {"item_id": f"{source}_{ext}", "source": source, "external_id": ext, "timestamp": _iso(dt),
            "title": title, "text": text, "metadata": metadata}


def render_email(e: dict) -> dict:
    cc = f"Cc: {e['cc']}\n" if e.get("cc") else ""
    text = f"From: {e['from']}\nTo: {e['to']}\n{cc}Date: {_ts(e['date'])}\nSubject: {e['subject']}\n\n{e['body']}"
    return _item("email", e["id"], e["date"], e["subject"], text,
                 {"thread_id": e["thread_id"], "mailbox": e["mailbox"]})


def render_crm(c: dict) -> dict:
    note = f"\nInternal note: {c['note']}" if c.get("note") else ""
    text = (f"Customer record {c['id']}\nName: {c['first']} {c['last']}\nEmail: {c['email']}\nPhone: {c['phone']}\n"
            f"Address: {c['street']}, {c['zip']} {c['city']} ({c['district']})\n"
            f"Customer since: {c['since'].strftime('%Y-%m-%d')}\nNewsletter: {'yes' if c['newsletter'] else 'no'}{note}")
    return _item("crm", c["id"], c["since"], f"Customer record {c['id']}", text, {})


def eur(x: float) -> str:
    return f"{x:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def render_order(o: dict) -> dict:
    lines = "; ".join(f"{q}x {p} ({eur(price)} EUR)" for q, p, price in o["lines"])
    total = sum(q * price for q, _, price in o["lines"])
    iban = f" · IBAN ending {o['iban_last4']}" if o.get("iban_last4") else ""
    text = (f"Order {o['id']} · {o['date'].strftime('%Y-%m-%d')}\nCustomer: {o['customer_id']} ({o['first']} {o['last']})\n"
            f"Items: {lines}\nTotal: {eur(total)} EUR · Payment: {o['method']}{iban}\n"
            f"Shipping address: {o['street']}, {o['zip']} {o['city']}\nStatus: {o['status']}")
    return _item("order", o["id"], o["date"], f"Order {o['id']}", text, {"customer_id": o["customer_id"]})


def render_ticket(t: dict) -> dict:
    msgs = "\n".join(f"[{_ts(dt)}] {author} ({role}): {txt}" for dt, author, role, txt in t["messages"])
    text = (f"Ticket {t['id']} · {t['channel']} · opened {t['date'].strftime('%Y-%m-%d')}\n"
            f"Customer: {t.get('customer_id') or 'unknown'}\nSubject: {t['subject']}\n\n{msgs}")
    return _item("ticket", t["id"], t["date"], t["subject"], text,
                 {"customer_id": t.get("customer_id") or "", "channel": t["channel"]})


def render_chat(m: dict) -> dict:
    text = f"#{m['channel']} · {_ts(m['date'])} · {m['author']}\n{m['text']}"
    return _item("chat", m["id"], m["date"], f"#{m['channel']} message", text,
                 {"channel": m["channel"], "author": m["author"]})


def render_call(k: dict) -> dict:
    text = f"Call note {k['id']} · {_ts(k['date'])} · Agent: {k['agent']}\nCaller: {k['phone']}\n{k['text']}"
    return _item("call", k["id"], k["date"], f"Call note {k['id']}", text, {"agent": k["agent"]})


def render_newsletter(n: dict) -> dict:
    events = "; ".join(f'{_ts(dt)} opened "{c}"' for dt, c in n["events"])
    text = (f"Newsletter subscriber {n['id']}\nEmail: {n['email']}\nOpt-in: {_ts(n['optin'])} from IP {n['ip']}\n"
            f"Double opt-in confirmed: {_ts(n['confirmed'])}\nEvents: {events}")
    return _item("newsletter", n["id"], n["optin"], "Newsletter subscription", text, {})
