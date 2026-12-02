# Demo voiceover script (about 2 minutes)

Voice: ElevenLabs "Utkarsh1" (own professional clone, voice id VRsky1Co6KQ6CU2WRzQi), model eleven_v4.
Record the screen at https://sherlock-gdpr.vercel.app/ with case Anna (S01). Each paragraph = one screen; pace the recording to the audio.

1. **Inbox (0:00)** — Meet Anna. This morning she emailed a German home-goods shop: "Send me every piece of data you hold about me." Under Article 15 of the GDPR, the company has one month to answer. Her data sits in seven different systems, and if they send even one other customer's details by mistake, that is a data breach.

2. **Open the case (0:20)** — This is Sherlock. The request lands in the inbox, and Sherlock turns the email into a structured profile: her name, email, customer number and what she is asking for.

3. **Verify identity (0:32)** — Before anything runs, a human verifies Anna's identity. Sherlock also spots a second Anna with the same name, a different person, and keeps her records out.

4. **Run tab, live agent (0:45)** — Now we start the run and watch the agent work, live. It runs on NVIDIA Nemotron, an open model served on Nebius Token Factory. It sweeps mailboxes, the CRM, the online shop, support tickets, chat and call notes. Then it goes further: it finds a call note that never mentions her name, only "the blender lady from Altona", and proves it is her.

5. **Findings tab (1:10)** — Every record Sherlock keeps comes with the exact quote that proves it belongs to Anna, one click away. Everyone else is blacked out: other customers' names, emails and phone numbers, even inside scanned letters and screenshots.

6. **Package tab, QA (1:30)** — Next, a second, independent model checks the whole package, and an automated leak check scans every line for anyone else's data. If it finds anything, approval is blocked.

7. **Approve the letter (1:42)** — The answer letter is drafted in German, with an English preview. A human reviews it and approves.

8. **Close (1:50)** — Fifteen of fifteen records found. Zero leaks. Under half a cent in model cost, in about half a minute. Sherlock. Every trace, every case.
