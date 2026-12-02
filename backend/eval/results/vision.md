# Vision benchmark (measured 2026-12-02T12:18:46Z)

5 synthetic images (4 records + 1 scanned letter) x 3 repeats, same prompts as production (app/vision.py), cache off. Transcription accuracy = character similarity to the exact text drawn. A third-party name counts as fully hidden when the model's boxes cover >= 98% of its true pixel box; overshoot = box area outside the true names / true name area (blacked-out innocent text). Small sample: read it as a sanity check, not a leaderboard.

| Model | Transcription accuracy | Names fully hidden | Mean coverage | Overshoot | Median s (read / locate) | $ / image |
|---|---|---|---|---|---|---|
| Nemotron 3.5 Super VL | 0.998 | 14/18 | 0.965 | 1.05 | 1.4 / 2.9 | 0.00056 |
| Claude Haiku 5.5 | 0.999 | 1/18 | 0.191 | 2.72 | 1.6 / 3.5 | 0.00037 |
| Claude Sonnet 5.5 | 0.999 | 18/18 | 1.000 | 1.05 | 2.1 / 4.5 | 0.00716 |
| gpt-5.4-mini | 0.998 | 3/18 | 0.396 | 2.35 | 1.6 / 3.3 | 0.00195 |
