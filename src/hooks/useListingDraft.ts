import { useRef, useState } from "react";
import { applySuggestions } from "../lib/draft";
import { parseNote } from "../services/api";
import type {
  BoardResponse,
  DraftValues,
  OfferFields,
  ParseResponse,
} from "../types";

const initialValues: DraftValues = {
  title: "",
  category: "",
  donor: "",
  area: "",
  pickup: "",
  notes: "",
  portions: "",
  minutes: "",
};
const example =
  "18 portions of cinnamon swirls from Olive Oven in Indiranagar. Collect at the side counter within 60 minutes.";

/** Manages donor-note extraction, editable fields, and evidence suggestions. */
export function useListingDraft(board: BoardResponse) {
  const [note, setNote] = useState("");
  const noteRef = useRef(note);
  const [reader, setReader] = useState<"local" | "gemini">("local");
  const fields = useDraftFields();
  const [review, setReview] = useState("");
  const [busy, setBusy] = useState(false);

  function updateNote(value: string) {
    noteRef.current = value;
    setNote(value);
  }

  async function extract() {
    const source = note;
    setBusy(true);
    setReview("Reading the message…");
    fields.clearSuggestions();
    try {
      const result = await parseNote({ note: source, reader });
      applyResult(result, source, noteRef.current, fields, setReview);
    } catch (reason) {
      setReview(reason instanceof Error ? reason.message : "The note could not be read.");
    } finally {
      setBusy(false);
    }
  }

  return {
    note,
    setNote: updateNote,
    reader,
    setReader,
    values: fields.values,
    updateField: fields.updateField,
    suggestions: fields.suggestions,
    review,
    busy,
    extract,
    example,
    board,
  };
}

function useDraftFields() {
  const [values, setValues] = useState<DraftValues>(initialValues);
  const [edited, setEdited] = useState<Set<keyof OfferFields>>(new Set());
  const [suggestions, setSuggestions] = useState<
    ReturnType<typeof applySuggestions>["suggestions"]
  >([]);
  const current = useRef({ values, edited });
  current.current = { values, edited };

  function updateField(key: keyof OfferFields, value: string) {
    setEdited((previous) => new Set(previous).add(key));
    setValues((previous) => ({ ...previous, [key]: value }));
  }
  function apply(result: ParseResponse) {
    const next = applySuggestions(result, current.current.values, current.current.edited);
    setValues(next.values);
    setSuggestions(next.suggestions);
    return next.suggestions;
  }
  return {
    values,
    suggestions,
    updateField,
    clearSuggestions: () => setSuggestions([]),
    apply,
  };
}

function applyResult(
  result: ParseResponse,
  source: string,
  currentNote: string,
  fields: ReturnType<typeof useDraftFields>,
  setReview: (value: string) => void,
) {
  if (source !== currentNote) {
    setReview("The note changed. Extract again to use the updated text.");
    return;
  }
  const added = fields.apply(result);
  setReview([
    result.notice,
    added.length
      ? `${added.length} fields suggested. Review before publishing.`
      : "Review the fields below.",
    ...result.review,
  ].filter(Boolean).join(" "));
}
