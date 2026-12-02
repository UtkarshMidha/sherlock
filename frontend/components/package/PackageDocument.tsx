import type { LetterContent, Package } from "@/lib/types";
import { fmtDate, fmtDateDe } from "@/lib/format";

const T = {
  de: {
    sections: "Angaben nach Art. 15 Abs. 1 DSGVO",
    a: "(a) Verarbeitungszwecke und Rechtsgrundlagen", b: "(b) Kategorien personenbezogener Daten", c: "(c) Empfänger",
    d: "(d) Speicherdauer", e: "(e) Ihre Rechte", f: "(f) Beschwerderecht", g: "(g) Herkunft der Daten", h: "(h) Automatisierte Entscheidungsfindung",
    transfers: "Übermittlung in Drittländer (Art. 15 Abs. 2)", copy: "Kopie Ihrer Daten (Art. 15 Abs. 3)", records: "Datensätze",
    notice: "Hinweis: Zum Schutz der Rechte und Freiheiten anderer Personen (Art. 15 Abs. 4 DSGVO) wurden personenbezogene Daten Dritter geschwärzt. Geschwärzte Stellen sind in eckigen Klammern gekennzeichnet, z. B. [Person 1] oder [Adresse].",
    confirmation: "Bestätigung",
  },
  en: {
    sections: "Information under Art. 15(1) GDPR",
    a: "(a) Purposes and legal bases", b: "(b) Categories of personal data", c: "(c) Recipients",
    d: "(d) Retention period", e: "(e) Your rights", f: "(f) Right to lodge a complaint", g: "(g) Source of the data", h: "(h) Automated decision-making",
    transfers: "Transfers to third countries (Art. 15(2))", copy: "Copy of your data (Art. 15(3))", records: "records",
    notice: "Note: to protect the rights and freedoms of others (Art. 15(4) GDPR), other people's personal data has been redacted. Redacted passages are marked in square brackets, e.g. [Person 1] or [Address].",
    confirmation: "Confirmation",
  },
};

/** A4-style rendering of the Art. 15 package. Shared by the Package tab and the print route. */
export function PackageDocument({ pkg, lang, collapsible = true }: { pkg: Package; lang: "de" | "en"; collapsible?: boolean }) {
  const t = T[lang];
  const letter: LetterContent = lang === "en" && pkg.letter_en ? pkg.letter_en : pkg.letter;
  const a = pkg.art15;
  const date = lang === "de" ? fmtDateDe(pkg.generated_at) : fmtDate(pkg.generated_at);

  return (
    <article className="space-y-6 text-[13px] leading-relaxed text-foreground">
      <header className="flex items-start justify-between border-b pb-4">
        <div>
          <p className="text-base font-semibold">Kesselberg Home GmbH</p>
          <p className="text-xs text-muted-foreground">Beispielallee 1, 22765 Hamburg · datenschutz@kesselberg-home.example</p>
        </div>
        <p className="text-xs text-muted-foreground">{date}</p>
      </header>

      <section className="space-y-3">
        <h3 className="text-base font-semibold">{letter.subject}</h3>
        <p>{letter.salutation}</p>
        {letter.body_markdown.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-wrap">{p}</p>)}
        <p className="whitespace-pre-line">{letter.closing}</p>
      </section>

      <section className="space-y-3 break-before-page">
        <h3 className="text-sm font-semibold">{t.sections}</h3>
        <dl className="space-y-3">
          <Item term={t.confirmation}>{a.confirmation}</Item>
          <Item term={t.a}>
            <ul className="space-y-1">{a.purposes.map((p) => <li key={p.activity_id}><span className="font-medium">{p.name}</span>: {p.purpose} <span className="text-muted-foreground">({p.legal_basis})</span></li>)}</ul>
          </Item>
          <Item term={t.b}>{a.categories.map((c) => `${c.label} (${c.item_count})`).join(" · ")}</Item>
          <Item term={t.c}>
            <ul className="space-y-1">{a.recipients.map((r) => <li key={r.name}><span className="font-medium">{r.name}</span> · {r.role} · {r.country}{r.safeguard ? ` · ${r.safeguard}` : ""}</li>)}</ul>
          </Item>
          <Item term={t.d}>
            <ul className="space-y-1">{a.retention.map((r) => <li key={r.activity_id}><span className="font-medium">{r.name}</span>: {r.period}</li>)}</ul>
          </Item>
          <Item term={t.e}>{a.rights}</Item>
          <Item term={t.f}>{a.complaint}</Item>
          <Item term={t.g}>{a.sources.join(" · ")}</Item>
          <Item term={t.h}>{a.automated_decisions}</Item>
          {a.transfers && <Item term={t.transfers}>{a.transfers}</Item>}
        </dl>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">{t.copy}</h3>
        {pkg.data_copy.map((sec) => (
          <details key={sec.category} open={!collapsible} className="group rounded-lg border">
            <summary className="flex cursor-pointer items-center justify-between px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              {sec.label}
              <span className="text-xs font-normal text-muted-foreground">{sec.entries.length} {t.records}</span>
            </summary>
            <div className="space-y-3 border-t px-3 py-3">
              {sec.entries.map((e) => (
                <div key={e.item_id} className="break-inside-avoid">
                  <p className="text-xs text-muted-foreground">{e.title} · {lang === "de" ? fmtDateDe(e.timestamp) : fmtDate(e.timestamp)} · <span className="font-mono">{e.item_id}</span></p>
                  <pre className="mt-1 font-mono text-[11px] leading-5 whitespace-pre-wrap">{e.excerpt_redacted}</pre>
                </div>
              ))}
            </div>
          </details>
        ))}
        <p className="rounded-lg bg-surface p-3 text-xs">{t.notice}</p>
      </section>
    </article>
  );
}

function Item({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[220px_1fr]">
      <dt className="font-medium text-muted-foreground">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
