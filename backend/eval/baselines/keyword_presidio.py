"""Today's practice (PRD §13.1): include items containing the requester's full name or email; redact with
Microsoft Presidio (de) except the requester's own strings. Falls back to regex-only if Presidio is missing."""

import re

from app.pipeline.redact import RE_EMAIL, RE_IBAN, RE_PHONE
from app.sources.directory import directory

_analyzer = None
LABEL = "Keyword search + Presidio"


def analyzer():
    global _analyzer, LABEL
    if _analyzer is None:
        try:
            from presidio_analyzer import AnalyzerEngine
            from presidio_analyzer.nlp_engine import NlpEngineProvider
            nlp = NlpEngineProvider(nlp_configuration={"nlp_engine_name": "spacy", "models": [
                {"lang_code": "de", "model_name": "de_core_news_md"}]}).create_engine()
            _analyzer = AnalyzerEngine(nlp_engine=nlp, supported_languages=["de"])
        except Exception:  # regex-only fallback (PRD §13.1)
            _analyzer = False
            LABEL = "Keyword search + regex"
    return _analyzer


ENTITIES = ["PERSON", "EMAIL_ADDRESS", "PHONE_NUMBER", "IBAN_CODE", "LOCATION"]


def predict(crm_id: str) -> dict:
    d = directory()
    c = d.cust[crm_id]
    name, email = d.full_name(c), c["email"]
    own = {name.lower(), email.lower(), c["phone"], crm_id}
    inc = [iid for iid, it in d.items.items() if not it["metadata"].get("image")  # keyword search can't read images
           and (name.lower() in it["text"].lower() or email.lower() in it["text"].lower())]
    spans = {}
    an = analyzer()
    for iid in inc:
        text = d.items[iid]["text"]
        if an:
            found = [(r.start, r.end) for r in an.analyze(text=text, language="de", entities=ENTITIES)]
        else:
            found = [(mt.start(), mt.end()) for rx in (RE_EMAIL, RE_PHONE, RE_IBAN) for mt in rx.finditer(text)]
            found += [(mt.start(), mt.end()) for mt in re.finditer(r"\b[A-ZÄÖÜ][a-zäöüß]+ [A-ZÄÖÜ][a-zäöüß]+\b", text)]
        spans[iid] = [{"start": s, "end": e, "action": "redact"} for s, e in found if text[s:e].lower() not in own
                      and text[s:e] not in own]
    return {"included": inc, "spans": spans}
