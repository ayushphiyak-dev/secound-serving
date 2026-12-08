"""Validation, an editable note parser, and fictional first-run listings."""
import re
import unicodedata
from food_model import REVIEW, local_model

AREAS = ("Indiranagar", "Koramangala", "Jayanagar", "HSR Layout", "Whitefield", "Malleshwaram")
CATEGORIES = ("Prepared meals", "Bakery", "Produce")
WINDOWS = (30, 60, 90, 120, 180, 240)


def clean_text(value, label, minimum, maximum):
    if not isinstance(value, str):
        raise ValueError(f"Enter {label}.")
    value = " ".join(unicodedata.normalize("NFC", value).split())
    if not minimum <= len(value) <= maximum or any(unicodedata.category(c) == "Cc" for c in value):
        raise ValueError(f"Use {minimum}–{maximum} characters for {label}.")
    return value


def validate(data):
    result = {k: clean_text(data.get(k), k, low, high) for k, low, high in (
        ("title", 3, 70), ("donor", 2, 60), ("pickup", 3, 140), ("notes", 0, 350)
    )}
    for key, choices in (("area", AREAS), ("category", CATEGORIES), ("minutes", WINDOWS)):
        if data.get(key) not in choices or (key == "minutes" and type(data[key]) is not int):
            raise ValueError(f"Choose a valid {key}.")
        result[key] = data[key]
    portions = data.get("portions")
    if type(portions) is not int or not 1 <= portions <= 1000:
        raise ValueError("Enter a whole number of portions between 1 and 1,000.")
    result["portions"] = portions
    return result


def read_note(value, quoted=None):
    note = clean_text(value, "the food note", 3, 600)
    fields = {}
    evidence = {}
    review = []

    def assign(key, value, source):
        fields[key] = value
        evidence[key] = source

    units = r"(?:portions?|servings?|meals?|loaves|boxes|plates?)"
    quantities = list(re.finditer(rf"(?<![\w.,+\-])(\d{{1,5}})\s*{units}\b", note, re.I))
    if quantities:
        values = {int(match[1]) for match in quantities}
        uncertain = re.search(rf"\d+\s*(?:to|or|[-–/])\s*\d+\s*{units}\b", note, re.I)
        if len(values) == 1 and not uncertain and 1 <= int(quantities[0][1]) <= 1000:
            assign("portions", int(quantities[0][1]), quantities[0][0])
        else:
            review.append("Confirm one portion count for this listing.")
    areas = [area for area in AREAS if re.search(rf"\b{re.escape(area)}\b", note, re.I)]
    if len(areas) == 1:
        assign("area", areas[0], re.search(re.escape(areas[0]), note, re.I)[0])
    elif areas:
        review.append("Choose the pickup neighbourhood from the places mentioned.")

    stop = r"(?=\s+(?:from|at|in|within)\b|[.,;:!?]|$)"
    patterns = {
        "title": (rf"\b{units}\s+of\s+(.+?){stop}", 3, 70),
        "donor": (rf"(?<!collect )(?<!pickup )(?<!pick up )\bfrom\s+(.+?){stop}", 2, 60),
        "pickup": (r"\b(?:collect|pick\s?up)\s+(?:at|from)\s+(.+?)(?=\s+within\b|[.,;!?]|$)", 3, 140),
    }
    for key, (pattern, minimum, maximum) in patterns.items():
        match = re.search(pattern, note, re.I)
        span = (quoted or {}).get(key) or (match[1] if match else "")
        if minimum <= len(span) <= maximum and span in note:
            assign(key, span[0].upper() + span[1:] if key == "title" else span, span)

    windows = list(re.finditer(r"\bwithin\s+(\d{1,3})\s*(minutes?|mins?|hours?|hrs?)\b", note, re.I))
    durations = {int(m[1]) * (60 if m[2].lower().startswith("h") else 1) for m in windows}
    if len(durations) == 1 and next(iter(durations)) in WINDOWS:
        assign("minutes", durations.pop(), windows[0][0])
    elif windows:
        review.append("Confirm a supported pickup window.")

    remainder = note
    for key in ("pickup", "donor", "area"):
        if key in evidence:
            remainder = remainder.replace(evidence[key], " ")
    subject = evidence.get("title", remainder.strip())
    prediction = local_model().predict(subject)
    if prediction["label"] == REVIEW:
        review.append("Choose the food type. The local model could not identify a clear match.")
    else:
        assign("category", prediction["label"], subject)
    return {"fields": fields, "evidence": evidence, "classification": prediction, "review": review}


def parse_note(value):
    return read_note(value)["fields"]


SAMPLES = (
    ("Sourdough loaves", "Bakery", "Indiranagar", "Mango Tree Bakery", 16, 90, "Collect at the bakery counter.", "Contains wheat. Bring a clean tote."),
    ("Vegetable pulao", "Prepared meals", "Koramangala", "The Lunch Room", 24, 120, "Ask at the side entrance.", "Packed in individual boxes. Ask the donor about ingredients."),
    ("Market vegetable boxes", "Produce", "Jayanagar", "Market Collective", 12, 180, "Meet at the green stall by Gate 2.", "Mixed carrots, tomatoes and greens. Bring a crate."),
    ("Breakfast rolls", "Bakery", "HSR Layout", "Corner Bakehouse", 18, 180, "Collect from the front desk.", "Contains wheat and milk."),
    ("Dal and rice bowls", "Prepared meals", "Malleshwaram", "Courtyard Canteen", 30, 240, "Use the canteen service counter.", "Lentils and rice in separate containers."),
    ("Seasonal fruit bags", "Produce", "Whitefield", "Orchard Stand", 10, 240, "Find the collection table inside the gate.", "Each portion is a small mixed bag.")
)
