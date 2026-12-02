# Sherlock benchmark (measured 2026-12-02T12:36:35Z)

Dataset: 12 synthetic requesters, 654 records, 136 gold items, 197 labelled third-party spans (seed 42). Metrics: PRD §13.2, micro-averaged.

| System | Item recall | Item precision | Different-person items | Redaction recall | Redaction F1 | Leaks | Over-redactions | Median s/request | $ / request | Image records |
|---|---|---|---|---|---|---|---|---|---|---|
| Sherlock (Nemotron 3.5 Lightning) | 0.993 | 1.000 | 0 | 1.000 | 0.925 | 0 | 0 | 31.2 | 0.0040 | 3/3 |
| Sherlock without search agent | 0.904 | 1.000 | 0 | 1.000 | 0.879 | 0 | 0 | 15.5 | 0.0016 | 2/3 |
| Keyword search + Presidio | 0.765 | 0.897 | 12 | 0.351 | 0.312 | 113 | 123 | 0.2 | 0.0000 | 0/3 |
| Same pipeline on Claude Haiku 5.5 | 1.000 | 1.000 | 0 | 1.000 | 0.992 | 0 | 0 | 37.0 | 0.0145 | 3/3 |
| Same pipeline on gpt-5.4-mini | 1.000 | 1.000 | 0 | 1.000 | 0.970 | 0 | 0 | 29.4 | 0.0487 | 3/3 |
| Same pipeline on gpt-oss-120b | 1.000 | 0.715 | 8 | 1.000 | 0.997 | 0 | 0 | 47.2 | 0.0215 | n/a |
| Same pipeline on Nemotron 3 Super 120B | 1.000 | 1.000 | 0 | 1.000 | 1.000 | 0 | 0 | 31.2 | 0.0197 | 3/3 |
| Same pipeline on Claude Sonnet 5.5 | 1.000 | 1.000 | 0 | 1.000 | 1.000 | 0 | 0 | 45.7 | 0.3126 | 3/3 |

Latency is wall time per request with the LLM cache off; cost is the ledger cost (tokens x Nebius list price). Keyword baseline runs locally (no model cost).
