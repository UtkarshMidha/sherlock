# Auskunft benchmark (measured 2026-12-02T10:32:26Z)

Dataset: 12 synthetic requesters, 650 records, 133 gold items, 191 labelled third-party spans (seed 42). Metrics: PRD §13.2, micro-averaged.

| System | Item recall | Item precision | Different-person items | Redaction recall | Redaction F1 | Leaks | Over-redactions | Median s/request | $ / request |
|---|---|---|---|---|---|---|---|---|---|
| Auskunft (Nemotron 3.5 Lightning) | 0.98 | 1.00 | 0 | 1.00 | 0.90 | 0 | 0 | 49.6 | 0.0038 |
| Auskunft without search agent | 0.91 | 1.00 | 0 | 1.00 | 0.93 | 0 | 0 | 11.9 | 0.0016 |
| Keyword search + Presidio | 0.78 | 0.90 | 12 | 0.35 | 0.31 | 113 | 123 | 0.3 | 0.0000 |
| Same pipeline on gpt-oss-120b | 1.00 | 0.72 | 8 | 1.00 | 1.00 | 0 | 0 | 47.2 | 0.0215 |

Latency is wall time per request with the LLM cache off; cost is the ledger cost (tokens x Nebius list price). Keyword baseline runs locally (no model cost).
