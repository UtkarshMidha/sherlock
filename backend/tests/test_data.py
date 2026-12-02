import ipaddress
import json
import re

from app.config import DATA_DIR

ITEMS = {json.loads(line)["item_id"]: json.loads(line) for line in open(DATA_DIR / "demo/items.jsonl", encoding="utf-8")}
LABELS = json.loads((DATA_DIR / "eval/labels.json").read_text(encoding="utf-8"))
HEROES = ["email_E0001", "crm_C-10482", "order_A-77812", "order_A-71207", "order_A-65530", "order_A-80114", "chat_M0042",
          "ticket_T-5531", "email_E0101", "email_E0102", "email_E0107", "email_E0115", "newsletter_N0003", "call_K0007",
          "email_E0131", "crm_C-20931", "order_A-77990", "chat_M0057", "email_E0140"]


def test_offsets_align():
    for iid, spans in LABELS["spans"].items():
        for s in spans:
            assert ITEMS[iid]["text"][s["start"]:s["end"]] == s["text"], (iid, s)


def test_h7_spans_match_prd():
    got = [(s["start"], s["end"], s["text"], s["kind"]) for s in LABELS["spans"]["email_E0107"]]
    assert got == [(115, 122, "A-80114", "other_identifier"), (143, 150, "A-80114", "other_identifier"),
                   (171, 183, "Klaus Becker", "third_party_person"), (185, 214, "Beispielweg 14, 22767 Hamburg", "address")]


def test_heroes_exist():
    for h in HEROES:
        assert h in ITEMS, h
    assert "Blender-Dame aus Altona" in ITEMS["chat_M0042"]["text"]
    assert sum("Blender-Dame" in i["text"] for i in ITEMS.values()) == 1
    assert ITEMS["email_E0102"]["metadata"]["thread_id"] == ITEMS["email_E0101"]["metadata"]["thread_id"] == "TH-0088"
    assert ITEMS["email_E0115"]["text"].count(" · ") >= 60  # 20 refund lines
    assert sum("Anna Schmidt" in i["text"] for i in ITEMS.values()
               if "a.schmidt.muc" in i["text"] or "C-20931" in i["text"]) >= 3


def test_bmp_only():
    for i in ITEMS.values():
        assert all(ord(ch) <= 0xFFFF for ch in i["text"] + i["title"]), i["item_id"]


def test_reserved_domains_and_ips():
    ok = ("example.org", "example.net", "example.com", ".example")
    for i in ITEMS.values():
        for dom in (d.rstrip(".") for d in re.findall(r"@([\w.-]+)", i["text"])):
            assert dom.endswith(ok), (i["item_id"], dom)
        for ip in re.findall(r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b", i["text"]):
            a = ipaddress.ip_address(ip)
            assert any(a in ipaddress.ip_network(n) for n in ("192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24"))


def test_subjects():
    subs = LABELS["subjects"]
    assert len(subs) == 12
    for s in subs:
        assert len(s["gold_items"]) >= 8, s["subject_id"]
        assert all(g["item_id"] in ITEMS for g in s["gold_items"])
    s01 = subs[0]
    assert s01["subject_id"] == "S01" and s01["request_item_id"] == "email_E0001"
    for c in ["email_E0131", "crm_C-20931", "order_A-77990", "email_E0140"]:
        assert c in s01["confusable_items"]
    assert sum(1 for s in subs if s["confusable_items"]) >= 6


def test_company_mailboxes_never_redacted():
    from types import SimpleNamespace as P

    from app.pipeline.redact import plausible
    assert not plausible(P(text="logistik@kesselberg-home.example", kind="email"))
    assert plausible(P(text="k.becker@example.net", kind="email"))


def test_abbreviated_third_party_names_redacted():
    from app.pipeline.redact import abbreviations
    t = "Nachbar: Klaus Becker\nUnterschrift: K. Becker"
    out = abbreviations(t, [{"start": 9, "end": 21, "kind": "third_party_person", "origin": "llm"}])
    assert [t[o["start"]:o["end"]] for o in out] == ["K. Becker"]


def test_image_box_anchored_to_line():
    from app.vision import place
    # the model's word box drifted left; its line box is right: the union must still cover the true word (x 191-351)
    b = place("Tim Krause", (74, 283, 300, 322), (40, 290, 560, 334), "Techniker: Tim Krause (Werkstatt Nord)", 820, 464)
    assert b[0] <= 191 and b[2] >= 351 and b[1] <= 302 and b[3] >= 326
    # word box on another line than the line box: trust the line estimate
    b = place("Tim Krause", (74, 100, 300, 130), (40, 290, 560, 334), "Techniker: Tim Krause (Werkstatt Nord)", 820, 464)
    assert b[1] >= 280
