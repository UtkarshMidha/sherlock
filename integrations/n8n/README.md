# n8n workflows

Two workflows connect Auskunft to a mailbox. Both use synthetic data only.

| File | Trigger | What it does |
|---|---|---|
| `dsar-intake.json` | `POST /webhook/dsar-intake` | Maps an inbound email to `CreateCaseRequest` and calls `POST {API}/api/intake/email`. The case appears in the Auskunft inbox within 5 s. |
| `on-approval.json` | `POST /webhook/auskunft-approved` | Receives the backend's `package_approved` event and emails the privacy team (stands in for sending the response). |

## Setup

1. In n8n: **Workflows → Import from file**, import both JSON files.
2. In **Create case in Auskunft**, replace `https://YOUR-AUSKUNFT-BACKEND` with the public backend URL.
3. In **Notify team (mock send)**, pick SMTP credentials (any test SMTP works), or swap the node for Gmail or Slack.
4. Activate both workflows. Copy the production webhook URL of **Package approved** into the backend's `N8N_OUTBOUND_WEBHOOK_URL`.
5. Optional: replace the intake Webhook node with an **Email Trigger (IMAP)** node on the DPO mailbox. The Code node already accepts IMAP fields (`from`, `subject`, `text`, `date`).

### n8n Cloud cannot reach localhost

If the backend runs locally, expose it with a free quick tunnel and use that URL in step 2:

```
cloudflared tunnel --url http://localhost:8000
```

For the stage demo the backend is publicly hosted, so no tunnel is needed.

## Test with curl

```
curl -X POST https://YOUR-N8N/webhook/dsar-intake \
  -H "Content-Type: application/json" \
  -d '{"from":"Anna Schmidt <anna.schmidt@example.org>","to":"datenschutz@kesselberg-home.example","subject":"Auskunftsersuchen nach Art. 15 DSGVO","body":"Sehr geehrte Damen und Herren, hiermit mache ich von meinem Recht auf Auskunft gemäß Art. 15 DSGVO Gebrauch. Meine Kundennummer lautet C-10482. Mit freundlichen Grüßen, Anna Schmidt, Beispielweg 12, 22767 Hamburg"}'
```

Expected response: `{"ok":true,"case_id":"case_...","status":"new",...}`. The case shows up in the inbox.

Approval event (sent by the backend, PRD §9.8):

```json
{"event":"package_approved","case_id":"case_0004","requester_name":"Anna Schmidt","requester_email":"anna.schmidt@example.org","due_at":"2027-01-02T12:58:03Z","export_url":"https://YOUR-AUSKUNFT-BACKEND/api/cases/case_0004/export.json"}
```
