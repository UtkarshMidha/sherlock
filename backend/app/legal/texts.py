"""Labels and static legal templates (PRD §9.5 labels, §9.6 rights/complaint). Kept in code, not .md files."""

CATEGORY_ORDER = ["identity", "contact", "address", "order_history", "payment", "support_case", "communication",
                  "internal_note", "voice_call", "marketing_consent", "technical_identifiers", "other"]
CATEGORY_LABEL = {
    "de": {"identity": "Identitätsdaten", "contact": "Kontaktdaten", "address": "Adressdaten",
           "order_history": "Bestellhistorie", "payment": "Zahlungsdaten", "support_case": "Kundenservice-Vorgänge",
           "communication": "Korrespondenz", "internal_note": "Interne Notizen und Vermerke",
           "voice_call": "Telefonnotizen", "marketing_consent": "Newsletter-Einwilligung",
           "technical_identifiers": "Technische Kennungen (z. B. IP-Adresse)", "other": "Sonstige Daten"},
    "en": {"identity": "Identity data", "contact": "Contact data", "address": "Address data",
           "order_history": "Order history", "payment": "Payment data", "support_case": "Customer service cases",
           "communication": "Correspondence", "internal_note": "Internal notes and remarks", "voice_call": "Call notes",
           "marketing_consent": "Newsletter consent", "technical_identifiers": "Technical identifiers (e.g. IP address)",
           "other": "Other data"},
}
KIND_LABEL = {
    "de": {"email": "[E-Mail]", "phone": "[Telefon]", "iban": "[IBAN]", "address": "[Adresse]",
           "customer_id": "[Kundennr.]", "other_identifier": "[geschwärzt]", "person": "[Person {n}]",
           "employee_role": "[Mitarbeiter:in {dept}]", "employee": "[Mitarbeiter:in]"},
    "en": {"email": "[Email]", "phone": "[Phone]", "iban": "[IBAN]", "address": "[Address]",
           "customer_id": "[Customer no.]", "other_identifier": "[redacted]", "person": "[Person {n}]",
           "employee_role": "[Staff · {dept}]", "employee": "[Staff]"},
}
DEPT_EN = {"Kundenservice": "Customer service", "Logistik": "Logistics", "Finanzen": "Finance", "Marketing": "Marketing",
           "IT": "IT", "Geschäftsführung": "Management", "Datenschutz": "Data protection"}

RIGHTS = {
    "de": ("Sie haben das Recht auf Berichtigung unrichtiger Daten (Art. 16 DSGVO), auf Löschung (Art. 17 DSGVO), "
           "auf Einschränkung der Verarbeitung (Art. 18 DSGVO), auf Datenübertragbarkeit (Art. 20 DSGVO) sowie das Recht, "
           "der Verarbeitung aus Gründen, die sich aus Ihrer besonderen Situation ergeben, und jederzeit der Verarbeitung "
           "zu Zwecken der Direktwerbung zu widersprechen (Art. 21 DSGVO). Eine erteilte Einwilligung können Sie jederzeit "
           "mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3 DSGVO)."),
    "en": ("You have the right to rectification of inaccurate data (Art. 16 GDPR), to erasure (Art. 17 GDPR), to "
           "restriction of processing (Art. 18 GDPR), to data portability (Art. 20 GDPR) and to object to processing on "
           "grounds relating to your particular situation and, at any time, to processing for direct marketing (Art. 21 "
           "GDPR). You may withdraw any consent at any time with effect for the future (Art. 7(3) GDPR)."),
}
COMPLAINT = {
    "de": "Sie haben das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren (Art. 77 DSGVO). Zuständig für uns ist: {authority}.",
    "en": "You have the right to lodge a complaint with a supervisory authority (Art. 77 GDPR). Our competent authority is: {authority}.",
}
NO_AUTOMATED = {
    "de": "Keine automatisierte Entscheidungsfindung im Sinne von Art. 22 DSGVO.",
    "en": "No automated decision-making within the meaning of Art. 22 GDPR.",
}
CONFIRMATION = {
    "de": "Wir bestätigen, dass wir personenbezogene Daten zu Ihrer Person verarbeiten (Art. 15 Abs. 1 DSGVO).",
    "en": "We confirm that we process personal data concerning you (Art. 15(1) GDPR).",
}
