import type { DraftSuggestion, DraftValues, OfferFields, ParseResponse } from "../types";

const fieldLabels: Record<keyof OfferFields, string> = {
  title: "Food name",
  category: "Food type",
  donor: "Donor",
  area: "Neighbourhood",
  pickup: "Pickup point",
  notes: "Food notes",
  portions: "Portions",
  minutes: "Pickup window",
};

/** Applies unedited, non-empty parser fields and returns their evidence labels. */
export function applySuggestions(
  result: ParseResponse,
  values: DraftValues,
  edited: ReadonlySet<keyof OfferFields>,
): { values: DraftValues; suggestions: DraftSuggestion[] } {
  const next = { ...values };
  const suggestions: DraftSuggestion[] = [];
  for (const [rawKey, value] of Object.entries(result.fields)) {
    if (value === undefined || !isOfferField(rawKey) || edited.has(rawKey)) continue;
    if (!values[rawKey]) next[rawKey] = String(value);
    suggestions.push({
      key: rawKey,
      label: fieldLabels[rawKey],
      quote: evidenceQuote(rawKey, value, result),
    });
  }
  return { values: next, suggestions };
}

function isOfferField(key: string): key is keyof OfferFields {
  return key in fieldLabels;
}

function evidenceQuote(
  key: keyof OfferFields,
  value: string | number,
  result: ParseResponse,
): string {
  if (key === "category") {
    return `${value} · Closest training example: “${result.classification.example ?? ""}”`;
  }
  return `“${result.evidence[key] ?? ""}”`;
}
