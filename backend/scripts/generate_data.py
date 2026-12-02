"""Synthetic Kesselberg Home world + ground-truth labels (PRD §8).

Run: uv run python -m scripts.generate_data --seed 42
"""

import argparse
import json
import random
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timedelta

from faker import Faker

from app.config import DATA_DIR
from app.sources.render import (
    eur,
    render_call,
    render_chat,
    render_crm,
    render_email,
    render_newsletter,
    render_order,
    render_ticket,
)

CO = "kesselberg-home.example"
DPO = f"datenschutz@{CO}"
KS, LOG, FIN, MKT = f"kundenservice@{CO}", f"logistik@{CO}", f"finanzen@{CO}", f"marketing@{CO}"

PRODUCTS = {
    "BlendPro 900 Standmixer": 129.00, "Ersatzdichtung BlendPro": 9.90, "Wasserkocher Lumo": 39.90,
    "Messerset Kiri": 89.00, "Gusseisentopf Ferro 24": 119.00, "Espressokocher Moka 6": 34.90,
    "Pfannenset Alto": 79.00, "Toaster Duo": 49.90, "Küchenwaage Libra": 24.90, "Salatschleuder Vento": 19.90,
    "Schneidebrett Eiche": 29.00, "Handrührgerät Vita": 59.00, "Vakuumierer Fresko": 89.90,
    "Brotbackautomat Kruste": 149.00, "Teekanne Yuki": 44.00, "Milchaufschäumer Nube": 39.00,
    "Reiskocher Kome": 69.00, "Glasbehälter-Set Clara": 34.00, "Kochlöffel-Set Holm": 14.90,
    "Auflaufform Terra": 32.00, "Thermoskanne Polar": 27.50,
}
BG_ISSUE_PRODUCTS = ["Wasserkocher Lumo", "Messerset Kiri", "Salatschleuder Vento", "Schneidebrett Eiche",
                     "Glasbehälter-Set Clara", "Kochlöffel-Set Holm", "Auflaufform Terra", "Thermoskanne Polar"]
AREA = {"Hamburg": "40", "Berlin": "30", "München": "89", "Köln": "221", "Leipzig": "341", "Stuttgart": "711",
        "Hannover": "511", "Düsseldorf": "211", "Frankfurt am Main": "69", "Bremen": "421", "Dresden": "351",
        "Kiel": "431", "Nürnberg": "911"}
BG_PLACES = [("Hamburg", "Barmbek", "22305"), ("Hamburg", "Winterhude", "22301"), ("Hamburg", "Ottensen", "22763"),
             ("Hamburg", "Harburg", "21073"), ("Berlin", "Friedrichshain", "10245"), ("Berlin", "Neukölln", "12047"),
             ("Berlin", "Charlottenburg", "10585"), ("München", "Haidhausen", "81667"), ("München", "Sendling", "81369"),
             ("Köln", "Nippes", "50733"), ("Köln", "Sülz", "50937"), ("Leipzig", "Connewitz", "04277"),
             ("Stuttgart", "West", "70197"), ("Hannover", "List", "30163"), ("Düsseldorf", "Pempelfort", "40479"),
             ("Frankfurt am Main", "Sachsenhausen", "60594"), ("Bremen", "Schwachhausen", "28209"),
             ("Dresden", "Striesen", "01309"), ("Nürnberg", "Gostenhof", "90443")]
EMPLOYEES = [
    ("E-01", "Jonas Weber", "Kundenservice"), ("E-02", "Lea Hoffmann", "Kundenservice"),
    ("E-03", "Sven Richter", "Kundenservice"), ("E-04", "Mehmet Arslan", "Kundenservice"),
    ("E-05", "Katrin Vogel", "Logistik"), ("E-06", "Dennis Brandt", "Logistik"), ("E-07", "Paula Lange", "Logistik"),
    ("E-08", "Birgit Schuster", "Finanzen"), ("E-09", "Oliver Hahn", "Finanzen"), ("E-10", "Nina Krämer", "Marketing"),
    ("E-11", "Felix Bauer", "Marketing"), ("E-12", "Sarah Koch", "Marketing"), ("E-13", "Martin Seidel", "IT"),
    ("E-14", "Claudia Frank", "Geschäftsführung"), ("E-15", "Tobias Engel", "Datenschutz"),
]
KS_STAFF = ["Jonas Weber", "Lea Hoffmann", "Sven Richter", "Mehmet Arslan"]
CAMPAIGNS = ["Herbst-Sale 2026", "Neu: BlendPro 900", "Winter-Kampagne", "Frühjahrsputz in der Küche", "Black Week"]

# S02-S12: (sid, first, last, gender, city, district, zip, street, lang, defect product, defect phrase, desc text,
#           desc channel, confusable (first, last, city, district, zip) or None)
SUBJECTS = [
    ("S02", "Murat", "Yılmaz", "m", "Berlin", "Kreuzberg", "10997", "Oranienstraße 41", "de", "Gusseisentopf Ferro 24",
     "Der Herr aus Kreuzberg mit dem gesprungenen Gusseisentopf hat schon wieder angerufen. Kann das bitte heute jemand übernehmen?",
     "chat", ("Murat", "Yilmaz", "Hamburg", "Harburg", "21073")),
    ("S03", "Sabine", "Wagner", "f", "Hamburg", "Eimsbüttel", "20257", "Osterstraße 88", "de", "Espressokocher Moka 6",
     "Die Kundin aus Eimsbüttel mit dem undichten Espressokocher wartet seit zwei Wochen auf Rückmeldung - bitte priorisieren.",
     "chat", ("Sabine", "Wagner", "Frankfurt am Main", "Bornheim", "60385")),
    ("S04", "Thomas", "Müller", "m", "Köln", "Ehrenfeld", "50823", "Venloer Straße 210", "de", "Toaster Duo",
     "Kurze Info: Der Toaster-Herr aus Ehrenfeld droht mit einer schlechten Bewertung, wenn bis Freitag nichts passiert.",
     "chat", ("Thomas", "Mueller", "Bremen", "Findorff", "28215")),
    ("S05", "Jana", "Novak", "f", "Leipzig", "Plagwitz", "04229", "Karl-Heine-Straße 55", "de", "Handrührgerät Vita",
     "Die Dame aus Plagwitz mit dem qualmenden Handrührgerät hat sich sehr freundlich bedankt. Bitte Gutschein rausschicken.",
     "chat", None),
    ("S06", "Lukas", "Fischer", "m", "München", "Schwabing", "80799", "Türkenstraße 19", "de", "Vakuumierer Fresko",
     "Wer kümmert sich um den Vakuumierer-Fall aus Schwabing? Der Kunde hat jetzt schon dreimal nachgefragt und klingt langsam sauer.",
     "email", ("Lukas", "Fischer", "Dresden", "Neustadt", "01097")),
    ("S07", "Fatma", "Demir", "f", "Hamburg", "Wilhelmsburg", "21107", "Veringstraße 33", "de", "Brotbackautomat Kruste",
     "Die Brotbackautomat-Kundin aus Wilhelmsburg hat Fotos geschickt, die Knethaken sind abgebrochen. Ersatz freigeben?",
     "chat", None),
    ("S08", "Peter", "Schulz", "m", "Berlin", "Prenzlauer Berg", "10437", "Kastanienallee 12", "de", "Reiskocher Kome",
     "Der Herr aus dem Prenzlauer Berg mit dem Reiskocher, der nicht abschaltet - Teamleitung bitte einmal draufschauen.",
     "chat", ("Petra", "Schulz", "Berlin", "Neukölln", "12043")),
    ("S09", "Emily", "Carter", "f", "Hamburg", "St. Pauli", "20359", "Hein-Hoyer-Straße 7", "en", "Milchaufschäumer Nube",
     "Die englischsprachige Kundin aus St. Pauli mit dem Milchaufschäumer braucht die Antwort bitte auf Englisch.",
     "chat", None),
    ("S10", "Klara", "Zimmermann", "f", "Stuttgart", "Bad Cannstatt", "70372", "Marktstraße 21", "de", "Küchenwaage Libra",
     "Die Dame aus Bad Cannstatt, deren Küchenwaage falsch wiegt, hat den Kassenbon nachgereicht. Bitte Gutschrift prüfen.",
     "email", None),
    ("S11", "Jörg", "Krüger", "m", "Hannover", "Linden", "30449", "Limmerstraße 64", "de", "Pfannenset Alto",
     "Der Kunde aus Linden mit dem verzogenen Pfannenset möchte lieber das Geld zurück statt Ersatz.",
     "chat", ("Joerg", "Krueger", "Kiel", "Gaarden", "24143")),
    ("S12", "Mia", "Wolff", "f", "Düsseldorf", "Bilk", "40223", "Bilker Allee 90", "en", "Teekanne Yuki",
     "Die Kundin aus Bilk mit der gesprungenen Teekanne schreibt auf Englisch, bitte die Vorlage EN-Reklamation nehmen.",
     "chat", None),
]

DE_CUSTOMER_TEMPLATES = [
    ("Frage zu Bestellung {order}", "Hallo,\nwann wird meine Bestellung {order} geliefert? Ich habe noch keine Versandbestätigung erhalten."),
    ("Lieferverzögerung {order}", "Guten Tag,\nmeine Bestellung {order} ist seit einer Woche unterwegs. Können Sie bitte nachsehen?"),
    ("Rücksendung {product}", "Hallo,\nich möchte den {product} aus Bestellung {order} zurückschicken. Wie gehe ich vor?"),
    ("Rechnung benötigt", "Guten Tag,\nkönnten Sie mir bitte die Rechnung zu Bestellung {order} als PDF schicken?"),
    ("Adressänderung", "Hallo,\nich bin umgezogen. Meine neue Adresse lautet {address}. Bitte für künftige Bestellungen ändern."),
    ("Frage zum {product}", "Hallo,\nist der {product} spülmaschinenfest? Ich finde dazu keine Angabe."),
    ("Reklamation {product}", "Guten Tag,\nder {product} aus Bestellung {order} kam beschädigt an. Ich bitte um Ersatz."),
    ("Lob", "Hallo,\nich wollte nur sagen, dass ich mit dem {product} sehr zufrieden bin. Schnelle Lieferung, danke!"),
    ("Stornierung {order}", "Guten Tag,\nbitte stornieren Sie meine Bestellung {order}, ich habe mich vertan."),
    ("Erstattung {order}", "Hallo,\nbitte erstatten Sie den Betrag für Bestellung {order} auf mein Konto {iban}."),
    ("Gutschein einlösen", "Hallo,\nmein Gutscheincode funktioniert bei der Bestellung nicht. Können Sie helfen?"),
    ("Kundenkonto löschen?", "Guten Tag,\nwie kann ich mein Passwort für das Kundenkonto zurücksetzen? Meine E-Mail ist {email}."),
    ("Telefonnummer geändert", "Hallo,\nbitte hinterlegen Sie meine neue Telefonnummer {phone} in meinem Konto."),
    ("Fehlender Artikel", "Guten Tag,\nin meinem Paket zu Bestellung {order} fehlte der {product}."),
    ("Garantie {product}", "Hallo,\nwie lange gilt die Garantie für den {product}? Er funktioniert seit gestern nicht mehr richtig."),
    ("Lieferung an Packstation", "Hallo,\nkann ich Bestellung {order} an eine Packstation liefern lassen?"),
    ("Zahlung fehlgeschlagen", "Guten Tag,\ndie Zahlung für Bestellung {order} wurde abgelehnt. Was kann ich tun?"),
    ("Newsletter abbestellen", "Hallo,\nbitte tragen Sie {email} aus dem Newsletter aus. Danke."),
]
EN_CUSTOMER_TEMPLATES = [
    ("Question about order {order}", "Hello,\nwhen will my order {order} be delivered? I have not received a shipping confirmation yet."),
    ("Return {product}", "Hi,\nI would like to return the {product} from order {order}. How does that work?"),
    ("Damaged {product}", "Hello,\nthe {product} from order {order} arrived damaged. Could you send a replacement?"),
    ("Invoice request", "Hi,\ncould you please send me the invoice for order {order} as a PDF?"),
    ("Change of address", "Hello,\nI have moved. My new address is {address}. Please update my account."),
    ("Refund {order}", "Hi,\nplease refund order {order} to my account {iban}."),
    ("Warranty question", "Hello,\nhow long is the warranty on the {product}? It stopped working properly."),
    ("Thank you", "Hi,\njust wanted to say the {product} is great. Thanks for the quick delivery!"),
]
DE_REPLY = "Guten Tag {name},\nvielen Dank für Ihre Nachricht. Wir haben Ihr Anliegen aufgenommen und melden uns innerhalb von zwei Werktagen.\n\nViele Grüße\n{staff}\nKundenservice"
EN_REPLY = "Dear {name},\nthank you for your message. We have logged your request and will get back to you within two working days.\n\nBest regards\n{staff}\nCustomer service"
INTERNAL_TEMPLATES = [
    (LOG, KS, "Lieferung {product} eingetroffen", "Hallo zusammen,\ndie Nachlieferung {product} ist heute im Lager eingetroffen. Offene Rückstände können raus."),
    (FIN, KS, "Monatsabschluss", "Hallo,\nbitte alle offenen Gutschriften bis Freitag in das System eintragen."),
    (MKT, KS, "Kampagne {campaign}", "Hallo Team,\ndie Kampagne \"{campaign}\" startet Montag. Bitte mit mehr Anfragen rechnen."),
    (LOG, KS, "Inventur", "Hallo,\nam Samstag ist Inventur. Bitte keine Versandzusagen für Samstag machen."),
    (KS, LOG, "Rückstau Retouren", "Hallo Logistik,\nwir haben aktuell viele offene Retouren zum {product}. Könnt ihr priorisieren?"),
    (f"it@{CO}", KS, "Wartung Ticketsystem", "Hallo,\ndas Ticketsystem ist am Sonntag von 8 bis 10 Uhr nicht erreichbar."),
    (FIN, LOG, "Lieferantenrechnung", "Hallo,\ndie Rechnung des Lieferanten für den {product} ist da. Bitte Wareneingang bestätigen."),
    (MKT, FIN, "Budget {campaign}", "Hallo,\nfür \"{campaign}\" brauchen wir das Budget bis Ende des Monats freigegeben."),
    (f"geschaeftsfuehrung@{CO}", KS, "Feedback Kundenzufriedenheit", "Hallo zusammen,\ndie Zufriedenheit liegt diesen Monat bei 4,6 von 5. Danke an alle!"),
    (KS, MKT, "Produktfragen {product}", "Hallo Marketing,\nzum {product} kommen viele Fragen zur Pflege. Können wir eine FAQ ergänzen?"),
]
BG_CHAT = [
    ("kundenservice", "Wer übernimmt heute die Spätschicht im Chat?"),
    ("kundenservice", "Die Vorlage für Lieferverzögerungen ist aktualisiert, bitte ab sofort nutzen."),
    ("kundenservice", "Kann jemand bei {name} zurückrufen? Es geht um Bestellung {order}."),
    ("kundenservice", "Bitte bei Reklamationen zum {product} immer ein Foto anfordern."),
    ("logistik", "Paketdienst holt heute erst um 17 Uhr ab."),
    ("logistik", "Retoure von {name} ist angekommen, {product} ist unbeschädigt."),
    ("logistik", "Wir haben wieder Kartons in Größe M, Engpass vorbei."),
    ("marketing", "Newsletter für \"{campaign}\" ist im Entwurf, Feedback bis morgen bitte."),
    ("marketing", "Die Produktfotos für den {product} sind online."),
    ("allgemein", "Kaffeemaschine im 2. OG ist repariert."),
    ("allgemein", "Erinnerung: Teammeeting morgen um 10 Uhr."),
    ("kundenservice", "{name} hat sich über die schnelle Lösung gefreut, Ticket kann zu."),
]


def fold(s: str) -> str:
    s = s.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss").replace("ı", "i")
    s = s.replace("Ä", "Ae").replace("Ö", "Oe").replace("Ü", "Ue")
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()


def iban(account: str) -> str:
    bban = "99990000" + account  # fake bank code, valid mod-97 checksum
    num = int("".join(str(int(c, 36)) for c in bban + "DE00"))
    return f"DE{98 - num % 97:02d}{bban}"


def fmt_iban(i: str) -> str:
    return " ".join(i[k:k + 4] for k in range(0, len(i), 4))


class World:
    def __init__(self, seed: int):
        self.rng = random.Random(seed)
        self.fake = Faker("de_DE")
        self.fake.seed_instance(seed)
        self.customers: list[dict] = []
        self.by_id: dict[str, dict] = {}
        self.orders, self.emails, self.tickets, self.chats, self.calls, self.newsletter = [], [], [], [], [], []
        self.items: list[dict] = []
        self.people: dict[str, list[tuple[str, str]]] = defaultdict(list)  # pid -> [(value, kind)]
        self.local_people: set[str] = set()
        self.item_people: dict[str, list[str]] = {}
        self.gold: dict[str, list[dict]] = defaultdict(list)
        self.confusables: dict[str, list[str]] = defaultdict(list)  # sid -> confusable crm ids
        self.requests: list[dict] = []
        self.subject_crm: dict[str, str] = {}
        self.used_phone = {"1234"}
        self.used_ids: set[str] = set()
        self.thread_n = 1000

    # ---- ids -------------------------------------------------------------
    def uid(self, fmt: str, lo: int, hi: int) -> str:
        while True:
            v = fmt.format(self.rng.randint(lo, hi))
            if v not in self.used_ids:
                self.used_ids.add(v)
                return v

    def seq(self, prefix: str, width: int, reserved: set[int]):
        n = 1
        while True:
            while n in reserved:
                n += 1
            yield f"{prefix}{n:0{width}d}"
            n += 1

    def thread(self) -> str:
        self.thread_n += 1
        return f"TH-{self.thread_n}"

    def date(self, start=datetime(2024, 3, 1), end=datetime(2026, 11, 25)) -> datetime:
        d = start + timedelta(seconds=self.rng.randint(0, int((end - start).total_seconds())))
        return d.replace(second=0, hour=self.rng.randint(7, 19))

    # ---- people ----------------------------------------------------------
    def phone(self, city: str, fixed: str | None = None) -> str:
        n = fixed
        while n is None or (n in self.used_phone and not fixed):
            n = str(self.rng.randint(1000, 9999))
        self.used_phone.add(n)
        return f"+49 {AREA[city]} 0000 {n}"

    def add_customer(self, cid, first, last, email, city, district, zip_, street, *, phone=None, since=None,
                     newsletter=None, note=None, lang="de", acct=None) -> dict:
        self.used_ids.add(cid)
        c = {"id": cid, "first": first, "last": last, "email": email, "phone": phone or self.phone(city),
             "street": street, "zip": zip_, "city": city, "district": district,
             "since": since or self.date(datetime(2019, 1, 1), datetime(2025, 6, 1)),
             "newsletter": self.rng.random() < 0.5 if newsletter is None else newsletter, "note": note, "lang": lang,
             "iban": iban(acct or f"{self.rng.randint(0, 999999):06d}{self.rng.randint(1000, 9999)}"),
             "pid": f"P-{cid}", "orders": []}
        self.customers.append(c)
        self.by_id[cid] = c
        pid = c["pid"]
        self.people[pid] += [(f"{first} {last}", "third_party_person"), (email, "email"), (c["phone"], "phone"),
                             (f"{street}, {zip_} {city}", "address"), (cid, "customer_id"),
                             (fmt_iban(c["iban"]), "iban"), (c["iban"], "iban")]
        return c

    def bg_customer(self, taken_names: set[str], banned_last: set[str], lang="de") -> dict:
        while True:
            first, last = self.fake.first_name(), self.fake.last_name()
            if not (first.isalpha() and last.isalpha()) or last in banned_last or f"{first} {last}" in taken_names:
                continue
            break
        taken_names.add(f"{first} {last}")
        city, district, zip_ = self.rng.choice(BG_PLACES)
        email = f"{fold(first).lower()}.{fold(last).lower()}@example.{self.rng.choice(['org', 'net', 'com'])}"
        return self.add_customer(self.uid("C-{}", 10000, 39999), first, last, email, city, district, zip_,
                                 f"{self.fake.street_name()} {self.rng.randint(1, 120)}", lang=lang)

    # ---- records ---------------------------------------------------------
    def add_order(self, c, oid=None, lines=None, date=None, status=None, method=None):
        oid = oid or self.uid("A-{}", 60000, 89999)
        self.used_ids.add(oid)
        if lines is None:
            prods = self.rng.sample(sorted(PRODUCTS), self.rng.randint(1, 2))
            lines = [(self.rng.choice([1, 1, 1, 2]), p, PRODUCTS[p]) for p in prods]
        method = method or self.rng.choice(["Kreditkarte", "PayPal", "SEPA-Lastschrift", "Rechnung"])
        o = {"id": oid, "date": date or self.date(), "customer_id": c["id"], "first": c["first"], "last": c["last"],
             "lines": lines, "method": method, "iban_last4": c["iban"][-4:] if method == "SEPA-Lastschrift" else None,
             "street": c["street"], "zip": c["zip"], "city": c["city"],
             "status": status or self.rng.choice(["Zugestellt", "Zugestellt", "Zugestellt", "Versandt", "Storniert", "Retoure"])}
        self.orders.append(o)
        c["orders"].append(oid)
        self.people[c["pid"]].append((oid, "other_identifier"))
        return o

    def emit(self, item: dict, people: list[str]):
        self.items.append(item)
        self.item_people[item["item_id"]] = people
        return item["item_id"]

    def name(self, c) -> str:
        return f"{c['first']} {c['last']}"

    def addr(self, c) -> str:
        return f"{c['street']}, {c['zip']} {c['city']}"


def build(seed: int) -> World:
    w = World(seed)
    rng = w.rng
    email_ids = w.seq("E", 4, {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 101, 102, 107, 115, 131, 140})
    chat_ids = w.seq("M", 4, {42, 57})
    call_ids = w.seq("K", 4, {7})
    nl_ids = w.seq("N", 4, {3})
    for eid, name, dept in EMPLOYEES:
        w.people[eid].append((name, "employee"))

    # ---- S01 Anna Schmidt and her look-alikes (PRD §8.5) -----------------
    anna = w.add_customer("C-10482", "Anna", "Schmidt", "anna.schmidt@example.org", "Hamburg", "Altona", "22767",
                          "Beispielweg 12", phone="+49 40 0000 1234", since=datetime(2023, 4, 11, 10, 0),
                          newsletter=True, note="Schwierige Kundin, Kulanz nur nach Rücksprache mit der Teamleitung.",
                          acct="0012343000")
    anna_muc = w.add_customer("C-20931", "Anna", "Schmidt", "a.schmidt.muc@example.net", "München", "Schwabing-West",
                              "80797", "Hohenzollernstraße 5", newsletter=False)
    anna_koeln = w.add_customer("C-31007", "Anna", "Schmitt", "anna.schmitt@example.com", "Köln", "Deutz", "50679",
                                "Deutzer Freiheit 70", newsletter=False)
    andreas = w.add_customer("C-11250", "Andreas", "Schmidt", "andreas.schmidt@example.com", "Hamburg", "Barmbek",
                             "22305", "Fuhlsbüttler Straße 101", newsletter=False)
    w.subject_crm["S01"] = anna["id"]
    w.confusables["S01"] = ["C-20931", "C-11250", "C-31007"]
    w.people["P-X-0007"] += [("Klaus Becker", "third_party_person"), ("Beispielweg 14, 22767 Hamburg", "address")]
    w.people["P-X-0008"] += [("Markus", "third_party_person")]
    w.local_people.add("P-X-0008")

    # ---- S02-S12 subjects and their look-alikes --------------------------
    subj: dict[str, dict] = {"S01": anna}
    meta: dict[str, tuple] = {}
    conf_of: dict[str, dict] = {}
    for row in SUBJECTS:
        sid, first, last, g, city, district, zip_, street, lang, product, _desc, _ch, conf = row
        c = w.add_customer(w.uid("C-{}", 10000, 39999), first, last,
                           f"{fold(first).lower()}.{fold(last).lower()}@example.{['org', 'net', 'com'][int(sid[1:]) % 3]}",
                           city, district, zip_, street, newsletter=True, lang=lang)
        subj[sid], meta[sid] = c, row
        w.subject_crm[sid] = c["id"]
        if conf:
            cf, cl, ccity, cdist, czip = conf
            cc = w.add_customer(w.uid("C-{}", 10000, 39999), cf, cl,
                                f"{fold(cf).lower()[0]}.{fold(cl).lower()}.{fold(ccity).lower()[:3]}@example.net",
                                ccity, cdist, czip, f"{w.fake.street_name()} {rng.randint(1, 90)}", newsletter=False)
            conf_of[sid] = cc
            w.confusables[sid] = [cc["id"]]

    # designed background customers for H12, then the generic background
    taken = {w.name(c) for c in w.customers} | {e[1] for e in EMPLOYEES} | {"Klaus Becker"}
    banned = {c["last"] for c in w.customers} | {"Becker", "Schmitt", "Mueller", "Yilmaz", "Krueger"}
    krause = w.add_customer(w.uid("C-{}", 10000, 39999), "Julia", "Krause", "j.krause@example.com", "Hamburg",
                            "Winterhude", "22301", "Mühlenkamp 8")
    okafor = w.add_customer(w.uid("C-{}", 10000, 39999), "Michael", "Okafor", "m.okafor@example.net", "Hamburg",
                            "Ottensen", "22763", "Bahrenfelder Straße 52")
    nguyen = w.add_customer(w.uid("C-{}", 10000, 39999), "Linh", "Nguyen", "l.nguyen@example.org", "Hamburg",
                            "Barmbek", "22305", "Hufnerstraße 17")
    taken |= {"Julia Krause", "Michael Okafor", "Linh Nguyen"}
    bg = [krause, okafor, nguyen]
    while len(w.customers) < 80:
        bg.append(w.bg_customer(taken, banned, lang="en" if rng.random() < 0.12 else "de"))

    # ---- orders ----------------------------------------------------------
    w.add_order(anna, "A-65530", [(1, "Messerset Kiri", 89.00)], datetime(2025, 11, 14, 11, 20), "Zugestellt", "SEPA-Lastschrift")
    w.add_order(anna, "A-71207", [(1, "Wasserkocher Lumo", 39.90)], datetime(2026, 3, 2, 9, 5), "Zugestellt", "PayPal")
    w.add_order(anna, "A-77812", [(1, "BlendPro 900 Standmixer", 129.00)], datetime(2026, 9, 20, 15, 40), "Reklamation", "Kreditkarte")
    w.add_order(anna, "A-80114", [(1, "Ersatzdichtung BlendPro", 9.90)], datetime(2026, 10, 5, 8, 30), "Zugestellt", "PayPal")
    w.add_order(anna_muc, "A-77990", [(1, "Wasserkocher Lumo", 39.90)], datetime(2026, 10, 1, 12, 0), "Versandt", "PayPal")
    w.add_order(anna_muc, None, [(1, "Pfannenset Alto", 79.00)], datetime(2025, 5, 3, 10, 0), "Zugestellt", "Kreditkarte")
    w.add_order(andreas, None, [(1, "Messerset Kiri", 89.00)], datetime(2026, 10, 2, 14, 0), "Zugestellt", "Rechnung")
    w.add_order(andreas, None, [(1, "Thermoskanne Polar", 27.50)], datetime(2025, 8, 9, 9, 0), "Zugestellt", "PayPal")
    w.add_order(anna_koeln, None, [(1, "Toaster Duo", 49.90)], datetime(2026, 2, 17, 16, 0), "Zugestellt", "PayPal")
    w.add_order(anna_koeln, None, [(1, "Teekanne Yuki", 44.00)], datetime(2025, 12, 1, 18, 0), "Zugestellt", "Kreditkarte")
    defect_order: dict[str, dict] = {}
    for sid, row in meta.items():
        c, product = subj[sid], row[9]
        defect_order[sid] = w.add_order(c, None, [(1, product, PRODUCTS[product])],
                                         w.date(datetime(2026, 8, 1), datetime(2026, 9, 30)), "Reklamation")
        for _ in range(2):
            others = [p for p in sorted(PRODUCTS) if p != product and "BlendPro" not in p]
            p = rng.choice(others)
            w.add_order(c, None, [(1, p, PRODUCTS[p])], w.date(datetime(2024, 3, 1), datetime(2026, 7, 31)))
        if sid in conf_of:
            for _ in range(2):
                w.add_order(conf_of[sid])
    for c in bg:
        w.add_order(c)
    while len(w.orders) < 180:
        w.add_order(rng.choice(bg))

    # ---- S01 hero items --------------------------------------------------
    A = anna["pid"]
    def gold(sid, iid, rel):
        w.gold[sid].append({"item_id": iid, "relation": rel})

    req_body = ("Sehr geehrte Damen und Herren, hiermit mache ich von meinem Recht auf Auskunft gemäß Art. 15 DSGVO Gebrauch. "
                "Bitte teilen Sie mir mit, welche personenbezogenen Daten Sie über mich verarbeiten, und stellen Sie mir eine "
                "Kopie dieser Daten zur Verfügung. Meine Kundennummer lautet C-10482. Mit freundlichen Grüßen, Anna Schmidt, "
                "Beispielweg 12, 22767 Hamburg")
    h1 = {"id": "E0001", "from": "Anna Schmidt <anna.schmidt@example.org>", "to": DPO,
          "subject": "Auskunftsersuchen nach Art. 15 DSGVO", "body": req_body, "date": datetime(2026, 11, 30, 8, 15),
          "thread_id": "TH-0001", "mailbox": "datenschutz"}
    hero_emails = [
        (h1, [A], "subject"),
        ({"id": "E0101", "from": "Anna Schmidt <anna.schmidt@example.org>", "to": KS, "subject": "Ersatzgerät BlendPro",
          "body": "Hallo,\nWo bleibt mein Ersatzgerät? Bestellung A-77812.\n\nViele Grüße\nAnna Schmidt",
          "date": datetime(2026, 10, 10, 18, 2), "thread_id": "TH-0088", "mailbox": "kundenservice"}, [A], "subject"),
        ({"id": "E0102", "from": LOG, "to": KS, "subject": "AW: Ersatzgerät BlendPro",
          "body": "Ersatzgerät ist heute raus. Die erste Sendung kam zurück, weil die Hausnummer fehlte - Adresse im Shop korrigiert.",
          "date": datetime(2026, 10, 12, 9, 30), "thread_id": "TH-0088", "mailbox": "logistik"}, [A], "mentions_subject"),
        ({"id": "E0107", "from": "tracking@paketdienst.example", "to": LOG, "subject": "Zustellung A-80114",
          "body": "Sendung zu Auftrag A-80114 wurde beim Nachbarn Klaus Becker (Beispielweg 14, 22767 Hamburg) abgegeben.",
          "date": datetime(2026, 10, 8, 14, 12), "thread_id": "TH-0091", "mailbox": "logistik"}, [A, "P-X-0007"], "subject"),
    ]
    # H8 refund batch: Anna + 19 background customers
    batch = rng.sample(bg, 19)
    lines = [(c, rng.choice(c["orders"])) for c in batch]
    lines.insert(7, (anna, "A-77812"))
    amount = {o["id"]: sum(q * p for q, _, p in o["lines"]) for o in w.orders}
    body = "Hallo zusammen,\nanbei die Erstattungen der KW 43 zur Freigabe:\n\n" + "\n".join(
        f"{c['id']} · {w.name(c)} · {oid} · {eur(amount[oid])} EUR" for c, oid in lines) + "\n\nViele Grüße\nFinanzen"
    hero_emails.append(({"id": "E0115", "from": FIN, "to": KS, "subject": "Erstattungen KW 43", "body": body,
                         "date": datetime(2026, 10, 23, 10, 0), "thread_id": "TH-0095", "mailbox": "finanzen"},
                        [A] + [c["pid"] for c in batch], "mentions_subject"))
    for e, ppl, rel in hero_emails:
        w.emails.append(e)
        gold("S01", w.emit(render_email(e), ppl), rel)
    # look-alike emails (H11, H13)
    for e, c in [({"id": "E0131", "from": "Anna Schmidt <a.schmidt.muc@example.net>", "to": KS, "subject": "Bestellung A-77990",
                   "body": "Hallo, meine Bestellung A-77990 (Wasserkocher Lumo) ist immer noch nicht angekommen. Viele Grüße, Anna Schmidt, München",
                   "date": datetime(2026, 10, 15, 19, 3), "thread_id": "TH-0097", "mailbox": "kundenservice"}, anna_muc),
                 ({"id": "E0140", "from": "A. Schmidt <andreas.schmidt@example.com>", "to": KS, "subject": "Reklamation Messerset Kiri",
                   "body": "Guten Tag,\ndas Messerset Kiri ist nach zwei Wochen schon stumpf. Ich möchte es zurückgeben.\n\nA. Schmidt, Hamburg",
                   "date": datetime(2026, 10, 20, 11, 47), "thread_id": "TH-0099", "mailbox": "kundenservice"}, andreas)]:
        w.emails.append(e)
        w.emit(render_email(e), [c["pid"]])
    t = {"id": "T-5531", "channel": "Kontaktformular", "date": datetime(2026, 9, 28, 8, 12), "customer_id": "C-10482",
         "subject": "Standmixer BlendPro 900 defekt", "messages": [
             (datetime(2026, 9, 28, 8, 12), "Anna Schmidt", "Kundin", "Der Mixer macht seit gestern ein lautes Geräusch und riecht verbrannt. Bestellung A-77812."),
             (datetime(2026, 9, 28, 10, 31), "Jonas Weber", "Kundenservice", "Guten Tag Frau Schmidt, das tut uns leid. Bitte senden Sie uns ein Foto des Geräts."),
             (datetime(2026, 9, 30, 14, 5), "Lea Hoffmann", "Kundenservice", "Ein Ersatzgerät ist unterwegs.")]}
    w.used_ids.add("T-5531")
    w.tickets.append(t)
    gold("S01", w.emit(render_ticket(t), [A]), "subject")
    m = {"id": "M0042", "channel": "kundenservice", "date": datetime(2026, 10, 7, 9, 41), "author": "Jonas Weber",
         "text": "Kann bitte jemand nochmal nach der Blender-Dame aus Altona schauen? Die schreibt jetzt zum dritten Mal wegen dem kaputten Mixer."}
    w.chats.append(m)
    gold("S01", w.emit(render_chat(m), [A]), "mentions_subject")
    m = {"id": "M0057", "channel": "marketing", "date": datetime(2026, 11, 2, 15, 20), "author": "Nina Krämer",
         "text": "Segment 'Top-Kundinnen Hamburg' für die Winter-Kampagne exportiert: anna.schmidt@example.org, j.krause@example.com, m.okafor@example.net, l.nguyen@example.org"}
    w.chats.append(m)
    gold("S01", w.emit(render_chat(m), [A, krause["pid"], okafor["pid"], nguyen["pid"]]), "mentions_subject")
    k = {"id": "K0007", "date": datetime(2026, 10, 6, 16, 20), "agent": "Lea Hoffmann", "phone": anna["phone"],
         "text": "Kundin C-10482 fragt nach der Ersatzdichtung. Falls sie nicht da ist, nimmt ihr Mann Markus das Paket an."}
    w.calls.append(k)
    gold("S01", w.emit(render_call(k), [A, "P-X-0008"]), "subject")

    # ---- S02-S12 stories -------------------------------------------------
    for sid, row in meta.items():
        _, first, last, g, city, district, zip_, street, lang, product, desc, desc_ch, conf = row
        c, P, o = subj[sid], subj[sid]["pid"], defect_order[sid]
        short = product.split()[0]
        en = lang == "en"
        th = w.thread()
        e1 = {"id": next(email_ids), "from": f"{w.name(c)} <{c['email']}>", "to": KS,
              "subject": f"{'Replacement' if en else 'Ersatz'} {short}",
              "body": (f"Hello,\nwhere is my replacement? Order {o['id']}.\n\nBest regards\n{w.name(c)}" if en else
                       f"Hallo,\nwo bleibt mein Ersatz für den {short}? Bestellung {o['id']}.\n\nViele Grüße\n{w.name(c)}"),
              "date": o["date"] + timedelta(days=12, hours=2), "thread_id": th, "mailbox": "kundenservice"}
        e2 = {"id": next(email_ids), "from": LOG, "to": KS, "subject": f"AW: {e1['subject']}",
              "body": rng.choice(["Ersatz ist heute rausgegangen, Sendungsnummer folgt.",
                                  "Ersatzgerät wurde verpackt und geht morgen früh raus.",
                                  "Ersatz ist unterwegs. Altes Gerät bitte nicht zurückfordern, Kulanz."]),
              "date": e1["date"] + timedelta(days=1, hours=3), "thread_id": th, "mailbox": "logistik"}
        for e, rel in [(e1, "subject"), (e2, "mentions_subject")]:
            w.emails.append(e)
            gold(sid, w.emit(render_email(e), [P]), rel)
        staff = rng.sample(KS_STAFF, 2)
        sal = ("Dear Ms" if g == "f" else "Dear Mr") if en else ("Guten Tag Frau" if g == "f" else "Guten Tag Herr")
        td = o["date"] + timedelta(days=5)
        t = {"id": w.uid("T-{}", 5000, 5999), "channel": rng.choice(["E-Mail", "Kontaktformular", "Telefon"]), "date": td,
             "customer_id": c["id"], "subject": f"{product} defekt", "messages": [
                 (td, w.name(c), "Customer" if en else ("Kundin" if g == "f" else "Kunde"),
                  f"My {product} is broken after a few uses. Order {o['id']}." if en else
                  f"Mein {product} ist nach wenigen Wochen kaputt. Bestellung {o['id']}."),
                 (td + timedelta(hours=3), staff[0], "Kundenservice",
                  f"{sal} {last}, we are sorry. Could you send us a photo?" if en else
                  f"{sal} {last}, das tut uns leid. Können Sie uns ein Foto schicken?"),
                 (td + timedelta(days=2), staff[1], "Kundenservice",
                  "A replacement is on its way." if en else "Ein Ersatz ist unterwegs.")]}
        w.tickets.append(t)
        gold(sid, w.emit(render_ticket(t), [P]), "subject")
        dd = o["date"] + timedelta(days=15, hours=1)
        if desc_ch == "chat":
            m = {"id": next(chat_ids), "channel": "kundenservice", "date": dd, "author": rng.choice(KS_STAFF), "text": desc}
            w.chats.append(m)
            gold(sid, w.emit(render_chat(m), [P]), "mentions_subject")
        else:
            e = {"id": next(email_ids), "from": KS, "to": LOG, "subject": "Bitte um Rückmeldung", "body": f"Hallo Logistik,\n{desc}\n\nDanke!",
                 "date": dd, "thread_id": w.thread(), "mailbox": "kundenservice"}
            w.emails.append(e)
            gold(sid, w.emit(render_email(e), [P]), "mentions_subject")
        if sid in ("S03", "S07", "S11"):
            k = {"id": next(call_ids), "date": o["date"] + timedelta(days=9), "agent": rng.choice(KS_STAFF), "phone": c["phone"],
                 "text": f"{'Kundin' if g == 'f' else 'Kunde'} {c['id']} fragt nach dem Stand der Reklamation zu {o['id']}. Rückruf zugesagt."}
            w.calls.append(k)
            gold(sid, w.emit(render_call(k), [P]), "subject")
        if conf:
            cc = conf_of[sid]
            e = {"id": next(email_ids), "from": f"{w.name(cc)} <{cc['email']}>", "to": KS,
                 "subject": f"Bestellung {cc['orders'][0]}",
                 "body": f"Hallo,\nich habe eine Frage zu meiner Bestellung {cc['orders'][0]}. Bitte rufen Sie mich an.\n\nViele Grüße\n{w.name(cc)}, {cc['city']}",
                 "date": w.date(datetime(2026, 6, 1)), "thread_id": w.thread(), "mailbox": "kundenservice"}
            w.emails.append(e)
            w.emit(render_email(e), [cc["pid"]])

    # S03/S05/S07 refund batch and S04/S10 marketing export (multi-person items)
    group = [subj["S03"], subj["S05"], subj["S07"]] + rng.sample(bg, 7)
    rng.shuffle(group)
    gl = [(c, defect_order[s]["id"] if (s := next((k for k, v in subj.items() if v is c), None)) else rng.choice(c["orders"])) for c in group]
    body = "Hallo zusammen,\nanbei die Erstattungen der KW 45 zur Freigabe:\n\n" + "\n".join(
        f"{c['id']} · {w.name(c)} · {oid} · {eur(amount[oid])} EUR" for c, oid in gl) + "\n\nViele Grüße\nFinanzen"
    e = {"id": next(email_ids), "from": FIN, "to": KS, "subject": "Erstattungen KW 45", "body": body,
         "date": datetime(2026, 11, 6, 10, 0), "thread_id": w.thread(), "mailbox": "finanzen"}
    w.emails.append(e)
    iid = w.emit(render_email(e), [c["pid"] for c in group])
    for s in ("S03", "S05", "S07"):
        gold(s, iid, "mentions_subject")
    seg = [subj["S04"], subj["S10"]] + rng.sample(bg, 2)
    m = {"id": next(chat_ids), "channel": "marketing", "date": datetime(2026, 11, 9, 11, 5), "author": "Felix Bauer",
         "text": "Segment 'Reklamation mit Gutschein' für die Black Week exportiert: " + ", ".join(c["email"] for c in seg)}
    w.chats.append(m)
    iid = w.emit(render_chat(m), [c["pid"] for c in seg])
    for s in ("S04", "S10"):
        gold(s, iid, "mentions_subject")

    # ---- newsletter ------------------------------------------------------
    def ip():
        return f"{rng.choice(['192.0.2', '198.51.100', '203.0.113'])}.{rng.randint(1, 254)}"
    def nl(c, nid, ip_, optin):
        evs = sorted(w.date(optin + timedelta(days=30), datetime(2026, 11, 25)) for _ in range(3))
        n = {"id": nid, "email": c["email"], "ip": ip_, "optin": optin, "confirmed": optin + timedelta(minutes=3),
             "events": [(d, rng.choice(CAMPAIGNS)) for d in evs]}
        w.newsletter.append(n)
        w.people[c["pid"]].append((ip_, "other_identifier"))
        return w.emit(render_newsletter(n), [c["pid"]])
    gold("S01", nl(anna, "N0003", "192.0.2.44", datetime(2023, 4, 11, 10, 2)), "subject")
    for sid in meta:
        gold(sid, nl(subj[sid], next(nl_ids), ip(), subj[sid]["since"] + timedelta(days=1)), "subject")
    for c in bg:
        if len(w.newsletter) >= 50:
            break
        if c["newsletter"]:
            nl(c, next(nl_ids), ip(), c["since"] + timedelta(days=rng.randint(0, 300)))
    while len(w.newsletter) < 50:
        c = rng.choice([c for c in bg if not c["newsletter"]])
        c["newsletter"] = True
        nl(c, next(nl_ids), ip(), c["since"] + timedelta(days=rng.randint(0, 300)))
    for c in bg + list(conf_of.values()) + [anna_muc, anna_koeln, andreas]:
        if c["newsletter"] and not any(n["email"] == c["email"] for n in w.newsletter):
            c["newsletter"] = False

    # ---- DSAR requests (S02-S12) ----------------------------------------
    w.requests.append({"subject_id": "S01", "from": h1["from"], "to": DPO, "subject": h1["subject"], "body": req_body,
                       "date": "2026-11-30T08:15:00Z"})
    for i, (sid, row) in enumerate(meta.items(), start=2):
        c = subj[sid]
        en = row[8] == "en"
        cust = (f" My customer number is {c['id']}." if en else f" Meine Kundennummer lautet {c['id']}.") if i % 2 == 0 else ""
        body = (f"Dear Sir or Madam, under Art. 15 GDPR I request access to the personal data you hold about me and a copy of it.{cust} "
                f"Kind regards, {w.name(c)}, {w.addr(c)}" if en else
                f"Sehr geehrte Damen und Herren, gemäß Art. 15 DSGVO bitte ich um Auskunft über die zu meiner Person gespeicherten "
                f"Daten sowie um eine Kopie.{cust} Mit freundlichen Grüßen, {w.name(c)}, {w.addr(c)}")
        e = {"id": f"E{i:04d}", "from": f"{w.name(c)} <{c['email']}>", "to": DPO,
             "subject": "Subject access request (Art. 15 GDPR)" if en else "Auskunftsersuchen nach Art. 15 DSGVO",
             "body": body, "date": datetime(2026, 11, 1, 9, 0) + timedelta(days=i), "thread_id": w.thread(), "mailbox": "datenschutz"}
        w.emails.append(e)
        gold(sid, w.emit(render_email(e), [c["pid"]]), "subject")
        w.requests.append({"subject_id": sid, "from": e["from"], "to": DPO, "subject": e["subject"], "body": body,
                           "date": e["date"].strftime("%Y-%m-%dT%H:%M:%SZ")})

    # ---- remaining S02-S12 records: crm ----------------------------------
    for c in w.customers:
        iid = w.emit(render_crm(c), [c["pid"]])
        sid = next((s for s, v in subj.items() if v is c), None)
        if sid:
            gold(sid, iid, "subject")
    for o in w.orders:
        c = w.by_id[o["customer_id"]]
        iid = w.emit(render_order(o), [c["pid"]])
        sid = next((s for s, v in subj.items() if v is c), None)
        if sid:
            gold(sid, iid, "subject")

    # ---- background tickets, chat, calls, emails -------------------------
    while len(w.tickets) < 60:
        c = rng.choice(bg)
        p = rng.choice(BG_ISSUE_PRODUCTS)
        en = c["lang"] == "en"
        d = w.date()
        staff = rng.choice(KS_STAFF)
        t = {"id": w.uid("T-{}", 5000, 5999), "channel": rng.choice(["E-Mail", "Kontaktformular", "Telefon"]), "date": d,
             "customer_id": c["id"], "subject": rng.choice([f"Frage zu {p}", f"{p} beschädigt", f"Lieferung {p}"]),
             "messages": [(d, w.name(c), "Customer" if en else "Kunde",
                           f"Question about my {p}, order {rng.choice(c['orders'])}." if en else
                           f"Ich habe eine Frage zum {p}, Bestellung {rng.choice(c['orders'])}."),
                          (d + timedelta(hours=4), staff, "Kundenservice",
                           f"Hello {w.name(c)}, thanks, we will check." if en else f"Hallo {w.name(c)}, danke, wir prüfen das.")]}
        w.tickets.append(t)
        w.emit(render_ticket(t), [c["pid"]])
    while len(w.chats) < 60:
        ch, txt = rng.choice(BG_CHAT)
        c = rng.choice(bg)
        m = {"id": next(chat_ids), "channel": ch, "date": w.date(), "author": rng.choice([e[1] for e in EMPLOYEES]),
             "text": txt.format(name=w.name(c), order=rng.choice(c["orders"]), product=rng.choice(BG_ISSUE_PRODUCTS),
                                campaign=rng.choice(CAMPAIGNS))}
        w.chats.append(m)
        w.emit(render_chat(m), [c["pid"]] if "{name}" in txt or "{order}" in txt else [])
    while len(w.calls) < 20:
        c = rng.choice(bg)
        k = {"id": next(call_ids), "date": w.date(), "agent": rng.choice(KS_STAFF), "phone": c["phone"],
             "text": rng.choice([f"Kunde {c['id']} fragt nach dem Lieferstatus von {rng.choice(c['orders'])}.",
                                 f"Anruf von {w.name(c)}, möchte die Zahlungsart ändern. Rückruf morgen.",
                                 "Anrufer fragt nach Öffnungszeiten des Lagerverkaufs. Erledigt."])}
        w.calls.append(k)
        w.emit(render_call(k), [c["pid"]])
    while len(w.emails) < 200:
        if rng.random() < 0.75:
            c = rng.choice(bg)
            en = c["lang"] == "en"
            subj_t, body_t = rng.choice(EN_CUSTOMER_TEMPLATES if en else DE_CUSTOMER_TEMPLATES)
            o = rng.choice(c["orders"])
            p = next(x[1] for x in next(oo for oo in w.orders if oo["id"] == o)["lines"])
            other = rng.choice(BG_PLACES)
            fill = dict(order=o, product=p, email=c["email"], phone=c["phone"], iban=fmt_iban(c["iban"]),
                        address=f"{w.fake.street_name()} {rng.randint(1, 99)}, {other[2]} {other[0]}")
            th = w.thread()
            d = w.date()
            sig = "Best regards" if en else "Viele Grüße"
            e = {"id": next(email_ids), "from": f"{w.name(c)} <{c['email']}>", "to": KS, "subject": subj_t.format(**fill),
                 "body": body_t.format(**fill) + f"\n\n{sig}\n{w.name(c)}", "date": d, "thread_id": th, "mailbox": "kundenservice"}
            w.emails.append(e)
            w.emit(render_email(e), [c["pid"]])
            if "{address}" in body_t:  # new address belongs to the customer too
                w.people[c["pid"]].append((fill["address"], "address"))
            if rng.random() < 0.4 and len(w.emails) < 200:
                r = {"id": next(email_ids), "from": KS, "to": c["email"], "subject": f"{'Re' if en else 'AW'}: {e['subject']}",
                     "body": (EN_REPLY if en else DE_REPLY).format(name=w.name(c), staff=rng.choice(KS_STAFF)),
                     "date": d + timedelta(hours=5), "thread_id": th, "mailbox": "kundenservice"}
                w.emails.append(r)
                w.emit(render_email(r), [c["pid"]])
        else:
            frm, to, s_t, b_t = rng.choice(INTERNAL_TEMPLATES)
            fill = dict(product=rng.choice(sorted(PRODUCTS)), campaign=rng.choice(CAMPAIGNS))
            e = {"id": next(email_ids), "from": frm, "to": to, "subject": s_t.format(**fill), "body": b_t.format(**fill),
                 "date": w.date(), "thread_id": w.thread(), "mailbox": frm.split("@")[0]}
            w.emails.append(e)
            w.emit(render_email(e), [])
    w.subj = subj
    return w


# ---- labels -----------------------------------------------------------------
def _find_all(text: str, value: str):
    i = text.find(value)
    while i != -1:
        j = i + len(value)
        if (i == 0 or not text[i - 1].isalnum()) and (j == len(text) or not text[j].isalnum()):
            yield i, j
        i = text.find(value, i + 1)


def label_spans(w: World) -> dict[str, list[dict]]:
    index: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for pid, vals in w.people.items():
        if pid in w.local_people:
            continue
        for v, k in vals:
            if (pid, k) not in index[v]:
                index[v].append((pid, k))
    out = {}
    for it in w.items:
        text, ppl = it["text"], w.item_people[it["item_id"]]
        cands = []
        local = {v: [(pid, k)] for pid in ppl if pid in w.local_people for v, k in w.people[pid]}
        for v, owners in list(index.items()) + list(local.items()):
            if v not in text:
                continue
            owner, kind = next(((p, k) for p, k in owners if p in ppl), owners[0])
            for s, e in _find_all(text, v):
                cands.append({"start": s, "end": e, "text": v, "kind": kind, "owner": owner})
        cands.sort(key=lambda x: (x["start"], -(x["end"] - x["start"])))
        spans, last_end = [], -1
        for c in cands:
            if c["start"] >= last_end:
                spans.append(c)
                last_end = c["end"]
        if spans:
            out[it["item_id"]] = spans
    return out


def dumps(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, indent=1,
                      default=lambda d: d.strftime("%Y-%m-%dT%H:%M:%SZ") if isinstance(d, datetime) else str(d))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=42)
    seed = ap.parse_args().seed
    w = build(seed)
    spans = label_spans(w)
    demo = DATA_DIR / "demo"
    demo.mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "eval").mkdir(parents=True, exist_ok=True)
    emp = [{"employee_id": e, "name": n, "email": f"{fold(n).lower().replace(' ', '.')}@{CO}",
            "role": f"Mitarbeiter:in {d}", "department": d} for e, n, d in EMPLOYEES]
    crm = [{k: v for k, v in c.items() if k not in ("orders",)} for c in w.customers]
    for name, data in [("employees", emp), ("crm_customers", crm), ("orders", w.orders), ("emails", w.emails),
                       ("tickets", w.tickets), ("chat", w.chats), ("calls", w.calls), ("newsletter", w.newsletter),
                       ("dsar_requests", w.requests)]:
        (demo / f"{name}.json").write_text(dumps(data) + "\n", encoding="utf-8")
    w.items.sort(key=lambda i: (i["source"], i["item_id"]))
    with open(demo / "items.jsonl", "w", encoding="utf-8") as f:
        for it in w.items:
            f.write(json.dumps(it, ensure_ascii=False) + "\n")
    conf_items = {}
    for sid, cids in w.confusables.items():
        pids = {f"P-{c}" for c in cids}
        conf_items[sid] = [i["item_id"] for i in w.items if set(w.item_people[i["item_id"]]) & pids
                           and not set(w.item_people[i["item_id"]]) & {w.subj[sid]["pid"]}]
    subjects = []
    for sid in sorted(w.subj):
        c = w.subj[sid]
        seen, gl = set(), []
        for g in w.gold[sid]:
            if g["item_id"] not in seen:
                seen.add(g["item_id"])
                gl.append(g)
        subjects.append({"subject_id": sid, "person_ids": [c["pid"]], "crm_ids": [c["id"]],
                         "request_item_id": next(g["item_id"] for g in gl if g["item_id"].startswith("email_E00")
                                                 and int(g["item_id"][-4:]) <= 12),
                         "gold_items": gl, "confusable_items": conf_items.get(sid, [])})
    labels = {"seed": seed, "subjects": subjects, "spans": spans}
    (DATA_DIR / "eval" / "labels.json").write_text(json.dumps(labels, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    print("items per source:", dict(Counter(i["source"] for i in w.items)), "total", len(w.items))
    for s in subjects:
        print(f"  {s['subject_id']} {w.subj[s['subject_id']]['first']} {w.subj[s['subject_id']]['last']}: "
              f"{len(s['gold_items'])} gold, {len(s['confusable_items'])} confusable items")
    tp = sum(1 for sid in subjects for g in sid["gold_items"] for sp in spans.get(g["item_id"], [])
             if sp["owner"] not in sid["person_ids"])
    print("labelled spans:", sum(map(len, spans.values())), "| third-party spans in gold items:", tp)


if __name__ == "__main__":
    main()
