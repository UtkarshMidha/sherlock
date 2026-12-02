import type { Category, LetterContent, Package } from "@/lib/types";
import { CATEGORY_LABEL, fmtDate, fmtDateDe, itemRef } from "@/lib/format";
import { WORKSPACE } from "@/lib/config";
import { CompanyLogo } from "@/components/brand/CompanyLogo";

type Heading = [title: string, ref: string];

const T: Record<"de" | "en", {
  info: string; confirmation: Heading; a: Heading; b: Heading; c: Heading; d: Heading; e: Heading; f: Heading; g: Heading; h: Heading;
  transfers: Heading; copy: Heading; records: string; notice: string; original?: string;
}> = {
  de: {
    info: "Informationen zur Verarbeitung Ihrer Daten",
    confirmation: ["Bestätigung", "Art. 15 Abs. 1"],
    a: ["Warum wir Ihre Daten verarbeiten", "lit. a"], b: ["Welche Daten wir verarbeiten", "lit. b"], c: ["Wer die Daten erhält", "lit. c"],
    d: ["Wie lange wir die Daten speichern", "lit. d"], e: ["Ihre Rechte", "lit. e"], f: ["Wo Sie sich beschweren können", "lit. f"],
    g: ["Woher die Daten stammen", "lit. g"], h: ["Automatisierte Entscheidungen", "lit. h"],
    transfers: ["Übermittlung in Länder außerhalb der EU", "Abs. 2"], copy: ["Kopie Ihrer Daten", "Abs. 3"], records: "Datensätze",
    notice: "Zum Schutz anderer Personen (Art. 15 Abs. 4 DSGVO) haben wir deren personenbezogene Daten geschwärzt. Geschwärzte Stellen stehen in eckigen Klammern, z. B. [Person 1] oder [Adresse].",
  },
  en: {
    info: "About the processing of your data",
    confirmation: ["Confirmation", "Art. 15(1)"],
    a: ["Why we process your data", "(a)"], b: ["What data we hold", "(b)"], c: ["Who receives it", "(c)"],
    d: ["How long we keep it", "(d)"], e: ["Your rights", "(e)"], f: ["Where you can complain", "(f)"],
    g: ["Where the data comes from", "(g)"], h: ["Automated decisions", "(h)"],
    transfers: ["Transfers outside the EU", "Art. 15(2)"], copy: ["Copy of your data", "Art. 15(3)"], records: "records",
    notice: "To protect other people (Art. 15(4) GDPR), their personal data has been blacked out. Blacked-out passages are shown in square brackets, e.g. [Person 1] or [Address].",
    original: "Records are shown as stored, in their original language.",
  },
};

/** "**bold**" in the generated letter becomes real bold text. */
function Inline({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i} className="font-semibold">{p.slice(2, -2)}</strong> : p))}</>;
}

/** A4-style rendering of the access-request package. Shared by the Package tab and the print route. */
export function PackageDocument({ pkg, lang, collapsible = true }: { pkg: Package; lang: "de" | "en"; collapsible?: boolean }) {
  const t = T[lang];
  const letter: LetterContent = lang === "en" && pkg.letter_en ? pkg.letter_en : pkg.letter;
  const a = pkg.art15;
  const date = lang === "de" ? fmtDateDe(pkg.generated_at) : fmtDate(pkg.generated_at);
  const cat = (c: Category, de: string) => (lang === "en" ? CATEGORY_LABEL[c] : de);

  return (
    <article className="space-y-7 text-[13px] leading-relaxed text-foreground">
      <header className="flex flex-col-reverse items-start justify-between gap-3 border-b pb-5 sm:flex-row sm:gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <CompanyLogo size={40} />
          <div>
            <p className="text-base font-semibold">{WORKSPACE.legalName}</p>
            <p className="text-xs break-words text-muted-foreground">{WORKSPACE.address} · {WORKSPACE.privacyEmail}</p>
          </div>
        </div>
        <p className="shrink-0 text-xs text-muted-foreground">{date}</p>
      </header>

      <section className="space-y-3">
        <h3 className="text-base font-semibold">{letter.subject}</h3>
        <p>{letter.salutation}</p>
        {letter.body_markdown.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-wrap"><Inline text={p} /></p>)}
        <p className="whitespace-pre-line">{letter.closing}</p>
      </section>

      <section className="space-y-4 break-before-page">
        <h3 className="text-sm font-semibold">{t.info}</h3>
        <dl className="divide-y rounded-lg border">
          <Item h={t.confirmation}>{a.confirmation}</Item>
          <Item h={t.a}>
            <ul className="space-y-1">{a.purposes.map((p) => <li key={p.activity_id}><span className="font-medium">{p.name}</span>: {p.purpose} <span className="text-muted-foreground">({p.legal_basis})</span></li>)}</ul>
          </Item>
          <Item h={t.b}>
            <div className="flex flex-wrap gap-1.5">{a.categories.map((c) => <span key={c.category} className="rounded-md bg-surface px-1.5 py-0.5">{cat(c.category, c.label)} <span className="text-muted-foreground">{c.item_count}</span></span>)}</div>
          </Item>
          <Item h={t.c}>
            <ul className="space-y-1">{a.recipients.map((r) => <li key={r.name}><span className="font-medium">{r.name}</span> · {r.role} · {r.country}{r.safeguard ? ` · ${r.safeguard}` : ""}</li>)}</ul>
          </Item>
          <Item h={t.d}>
            <ul className="space-y-1">{a.retention.map((r) => <li key={r.activity_id}><span className="font-medium">{r.name}</span>: {r.period}</li>)}</ul>
          </Item>
          <Item h={t.e}>{a.rights}</Item>
          <Item h={t.f}>{a.complaint}</Item>
          <Item h={t.g}>{a.sources.join(" · ")}</Item>
          <Item h={t.h}>{a.automated_decisions}</Item>
          {a.transfers && <Item h={t.transfers}>{a.transfers}</Item>}
        </dl>
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold">{t.copy[0]} <span className="font-normal text-muted-foreground">· {t.copy[1]}</span></h3>
          {t.original && <p className="text-xs text-muted-foreground">{t.original}</p>}
        </div>
        {pkg.data_copy.map((sec) => (
          <details key={sec.category} open={!collapsible} className="group rounded-lg border">
            <summary className="flex cursor-pointer items-center justify-between px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              {cat(sec.category, sec.label)}
              <span className="text-xs font-normal text-muted-foreground">{sec.entries.length} {t.records}</span>
            </summary>
            <div className="space-y-3 border-t px-3 py-3">
              {sec.entries.map((e) => (
                <div key={e.item_id} className="break-inside-avoid">
                  <p className="text-xs text-muted-foreground">{e.title} · {lang === "de" ? fmtDateDe(e.timestamp) : fmtDate(e.timestamp)} · {itemRef(e.item_id)}</p>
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

function Item({ h, children }: { h: Heading; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-3 py-3 sm:grid-cols-[230px_1fr] sm:gap-4 sm:px-4">
      <dt className="font-medium">
        {h[0]} <span className="block text-[11px] font-normal text-muted-foreground">{h[1]}</span>
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
