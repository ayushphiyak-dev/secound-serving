import type { EmptyStateProps } from "../types";

/** Displays the existing empty board and activity messages. */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
