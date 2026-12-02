"""PRD §13.2 metrics. A prediction per subject = {"included": [item_id], "spans": {item_id: [{start, end, action}]}}."""

from statistics import median


def overlap(a: dict, b: dict) -> int:
    return max(0, min(a["end"], b["end"]) - max(a["start"], b["start"]))


def score_subject(subj: dict, label_spans: dict, pred: dict, employee_policy: str = "role") -> dict:
    gold = {g["item_id"] for g in subj["gold_items"]}
    inc = set(pred["included"])
    out = {"tp": len(inc & gold), "fp": len(inc - gold), "fn": len(gold - inc),
           "wrong_person": len(inc & set(subj["confusable_items"])),
           "red_gold": 0, "red_matched": 0, "red_pred": 0, "red_pred_tp": 0, "leaks": 0, "over": 0}
    owners = set(subj["person_ids"])
    for iid in sorted(inc & gold):
        spans = label_spans.get(iid, [])
        third = [s for s in spans if s["owner"] not in owners and (s["kind"] != "employee" or employee_policy != "keep")]
        own = [s for s in spans if s["owner"] in owners]
        preds = [p for p in pred["spans"].get(iid, []) if p["action"] == "redact"]
        out["red_gold"] += len(third)
        out["red_pred"] += len(preds)
        for g in third:
            if any(overlap(p, g) >= 0.5 * (g["end"] - g["start"]) for p in preds):
                out["red_matched"] += 1
            else:
                out["leaks"] += 1
        for p in preds:
            if any(overlap(p, g) >= 0.5 * (g["end"] - g["start"]) for g in third):
                out["red_pred_tp"] += 1
            if any(overlap(p, g) > 0 for g in own):
                out["over"] += 1
    return out


def f1(p: float, r: float) -> float:
    return 2 * p * r / (p + r) if p + r else 0.0


def aggregate(per_subject: list[dict], latencies: list[float], costs: list[float]) -> dict:
    t = {k: sum(s[k] for s in per_subject) for k in per_subject[0]}
    ip = t["tp"] / (t["tp"] + t["fp"]) if t["tp"] + t["fp"] else 0.0
    ir = t["tp"] / (t["tp"] + t["fn"]) if t["tp"] + t["fn"] else 0.0
    rp = t["red_pred_tp"] / t["red_pred"] if t["red_pred"] else 0.0
    rr = t["red_matched"] / t["red_gold"] if t["red_gold"] else 0.0
    return {"item_recall": round(ir, 4), "item_precision": round(ip, 4), "item_f1": round(f1(ip, ir), 4),
            "wrong_person_items": t["wrong_person"], "redaction_recall": round(rr, 4), "redaction_precision": round(rp, 4),
            "redaction_f1": round(f1(rp, rr), 4), "leaks": t["leaks"], "over_redactions": t["over"],
            "latency_p50_s": round(median(latencies), 2) if latencies else 0.0,
            "cost_per_request_usd": round(sum(costs) / len(costs), 6) if costs else 0.0}


if __name__ == "__main__":  # self-check
    subj = {"gold_items": [{"item_id": "a"}, {"item_id": "b"}], "confusable_items": ["c"], "person_ids": ["P-1"]}
    spans = {"a": [{"start": 0, "end": 10, "owner": "P-2", "kind": "third_party_person"},
                   {"start": 20, "end": 30, "owner": "P-1", "kind": "email"}]}
    s = score_subject(subj, spans, {"included": ["a", "c"], "spans": {"a": [{"start": 2, "end": 9, "action": "redact"},
                                                                            {"start": 25, "end": 28, "action": "redact"}]}})
    assert (s["tp"], s["fp"], s["fn"], s["wrong_person"]) == (1, 1, 1, 1), s
    assert (s["red_gold"], s["red_matched"], s["leaks"], s["over"], s["red_pred_tp"]) == (1, 1, 0, 1, 1), s
    a = aggregate([s], [10.0], [0.01])
    assert a["item_recall"] == 0.5 and a["redaction_recall"] == 1.0 and a["redaction_precision"] == 0.5
    print("metrics self-check ok")
