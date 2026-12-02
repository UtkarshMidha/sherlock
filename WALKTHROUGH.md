# 🔎 Sherlock walkthrough

A tour of one access request from inbox to approved answer, then a letter sent by
post. Clips are sped up from the [demo video](docs/media/sherlock-demo.mp4). All data is synthetic.

[← Back to the README](README.md)

## 1. Inbox and identity check

Anna Schmidt's request arrives with its one-month deadline. The privacy lead opens it and confirms that the sender address matches the customer account. Nothing is searched before this.

![1. Inbox and identity check](docs/media/01-inbox-verify.gif)

## 2. The agent searches

Sherlock excludes look-alikes (an Anna Schmidt in München, an Anna Schmitt in Köln), sweeps every system for known identifiers, then lets the search agent look by meaning. Live counters show records, tokens and cost.

![2. The agent searches](docs/media/02-agent-search.gif)

## 3. Findings with evidence

Every candidate record is marked as the requester, mentions the requester, or a different person, with confidence and an include switch.

![3. Findings with evidence](docs/media/03-findings.gif)

## 4. Response and approval

The draft Art. 15 letter and data copy are shown next to the quality checks. A named person approves, and can then export PDF or JSON.

![4. Response and approval](docs/media/04-approve.gif)

## 5. Benchmark

Sherlock against keyword search with Presidio, and against other models on the same pipeline.

![5. Benchmark](docs/media/05-benchmark.gif)

## 6. A letter by post

A scanned letter is read by the vision model and goes through the same flow.

![6. A letter by post](docs/media/06-letter.gif)

## Pricing (hypothesis)

![Pricing page](docs/media/pricing.png)
