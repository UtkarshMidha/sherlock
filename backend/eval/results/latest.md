# Auskunft benchmark (measured 2026-12-02T10:16:52Z)

Dataset: 12 synthetic requesters, 650 records, 133 gold items, 191 labelled third-party spans (seed 42). Metrics: PRD §13.2, micro-averaged.

| System | Item recall | Item precision | Different-person items | Redaction recall | Redaction F1 | Leaks | Over-redactions | Median s/request | $ / request |
|---|---|---|---|---|---|---|---|---|---|
| Auskunft (Nemotron 3.5 Lightning) | 1.00 | 1.00 | 0 | 1.00 | 0.95 | 0 | 0 | 184.8 | 0.0044 |
| Auskunft without search agent | 0.91 | 1.00 | 0 | 1.00 | 0.90 | 0 | 0 | 25.4 | 0.0015 |
| Keyword search + Presidio | 0.78 | 0.90 | 12 | 0.35 | 0.31 | 113 | 123 | 0.3 | 0.0000 |

Latency is wall time per request with the LLM cache off; cost is the ledger cost (tokens x Nebius list price). Keyword baseline runs locally (no model cost).
