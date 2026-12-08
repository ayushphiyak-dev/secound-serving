import type { ChangeEvent } from "react";
import type { FieldProps, SelectControlProps, TextControlProps } from "../types";

/** Wraps controls in the board's existing labelled-field layout. */
export function Field({ label, children }: FieldProps) {
  return <label className="field">{label}{children}</label>;
}

/** Renders a text input or textarea with a visible field label. */
export function TextControl(props: TextControlProps) {
  const { label, multiline, value, onValue, ...control } = props;
  const onChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onValue?.(event.target.value);
  return (
    <Field label={label}>
      {multiline
        ? <textarea {...control} value={value ?? ""} onChange={onChange} />
        : <input {...control} value={value ?? ""} onChange={onChange} />}
    </Field>
  );
}

/** Renders a labelled select with a placeholder and typed option list. */
export function SelectControl({
  label,
  options,
  placeholder,
  ...control
}: SelectControlProps) {
  return (
    <Field label={label}>
      <select {...control}>
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </Field>
  );
}
