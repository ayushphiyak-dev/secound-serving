import { useRef, useState, type FormEvent } from "react";
import { createOffer } from "../services/api";
import { createOfferSchema } from "../lib/validation";
import type {
  CreateOfferRequest,
  DraftControlsProps,
  EvidenceItemProps,
  EvidenceListProps,
  OfferFields,
  ListingFormProps,
} from "../types";
import { Field, SelectControl, TextControl } from "./Field";
import { useListingDraft } from "../hooks/useListingDraft";

/** Renders the reviewed, editable donation form inside the native dialog. */
export function ListingForm({ board, onComplete }: ListingFormProps) {
  const draft = useListingDraft(board);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const requestId = useRef(crypto.randomUUID());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await createOffer(buildPayload(draft.values, requestId.current));
      onComplete("Listing published. Open My activity to manage the handover.");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "The listing could not be published.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <NoteEntry draft={draft} board={board} />
      <OfferFields board={board} draft={draft} />
      <p className="fine">Shown to the volunteer after reservation.</p>
      <div className="feedback" role="status">{message}</div>
      <button className="primary" type="submit" disabled={submitting}>
        Publish listing
      </button>
    </form>
  );
}

function buildPayload(values: Record<keyof OfferFields, string>, requestId: string): CreateOfferRequest {
  return createOfferSchema.parse({
    title: values.title,
    donor: values.donor,
    category: values.category,
    area: values.area,
    pickup: values.pickup,
    notes: values.notes,
    portions: Number(values.portions),
    minutes: Number(values.minutes),
    requestId,
  });
}

function NoteEntry({ board, draft }: DraftControlsProps) {
  return (
    <details className="note-entry" open>
      <summary>Start from a donor message</summary>
      <p className="fine">
        The local model suggests a food type and shows the example behind its choice.
      </p>
      <TextControl
        label="Paste a food note"
        multiline
        value={draft.note}
        maxLength={600}
        rows={3}
        placeholder={draft.example}
        onValue={draft.setNote}
      />
      {board.geminiAvailable && <ReaderChoice draft={draft} />}
      <DraftActions draft={draft} />
      <div className="feedback" role="status">{draft.review}</div>
      <EvidenceList suggestions={draft.suggestions} />
    </details>
  );
}

function ReaderChoice({
  draft,
}: Pick<DraftControlsProps, "draft">) {
  return (
    <Field label="Message reader">
      <select value={draft.reader} onChange={(event) =>
        draft.setReader(event.target.value === "gemini" ? "gemini" : "local")
      }>
        <option value="local">Local food model</option>
        <option value="gemini">Gemini · send this note to Google</option>
      </select>
    </Field>
  );
}

function DraftActions({ draft }: Pick<DraftControlsProps, "draft">) {
  return (
    <div className="actions">
      <button type="button" className="secondary" disabled={draft.busy} onClick={() => void draft.extract()}>
        Extract details
      </button>
      <button type="button" className="text-btn" onClick={() => draft.setNote(draft.example)}>
        Use example
      </button>
    </div>
  );
}

function EvidenceList({ suggestions }: EvidenceListProps) {
  return (
    <details className="sources" hidden={!suggestions.length}>
      <summary>Why these suggestions?</summary>
      <dl className="source-list">
        {suggestions.map((item) => (
          <EvidenceItem key={item.key} label={item.label} quote={item.quote} />
        ))}
      </dl>
    </details>
  );
}

function EvidenceItem({ label, quote }: EvidenceItemProps) {
  return <><dt>{label}</dt><dd>{quote}</dd></>;
}

function OfferFields({ board, draft }: DraftControlsProps) {
  const update = draft.updateField;
  const value = draft.values;
  const controls = {
    title: <TextControl label="Food name" value={value.title} minLength={3} maxLength={70} required onValue={(input) => update("title", input)} />,
    donor: <TextControl label="Donor or organisation" value={value.donor} minLength={2} maxLength={60} required onValue={(input) => update("donor", input)} />,
    category: <SelectControl label="Food type" value={value.category} options={board.categories} placeholder="Choose type" required onChange={(e) => update("category", e.target.value)} />,
    area: <SelectControl label="Neighbourhood" value={value.area} options={board.areas} placeholder="Choose area" required onChange={(e) => update("area", e.target.value)} />,
    portions: <TextControl label="Number of portions" type="number" value={value.portions} min={1} max={1000} step={1} required onValue={(input) => update("portions", input)} />,
    minutes: <SelectControl label="Pickup within" value={value.minutes} options={board.windows.map(String)} placeholder="Choose window" required onChange={(e) => update("minutes", e.target.value)} />,
    pickup: <TextControl label="Pickup instructions" value={value.pickup} minLength={3} maxLength={140} required placeholder="e.g. Reception desk, east entrance" onValue={(input) => update("pickup", input)} />,
    notes: <TextControl label="Food notes (optional)" multiline value={value.notes} rows={2} maxLength={350} placeholder="Ingredients, packaging or handling details" onValue={(input) => update("notes", input)} />,
  };
  return (
    <>
      <div>{controls.title}</div>
      <div>{controls.donor}</div>
      <div className="pair">{controls.category}{controls.area}</div>
      <div className="pair">{controls.portions}{controls.minutes}</div>
      <div>{controls.pickup}</div>
      <div>{controls.notes}</div>
    </>
  );
}
