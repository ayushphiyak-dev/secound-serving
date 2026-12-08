import type { NetworkNoticeProps } from "../types";

/** Displays API failures and offers an accessible retry action. */
export function NetworkNotice({ error, message, onRetry }: NetworkNoticeProps) {
  if (error) {
    return <>{error} <button type="button" className="text-btn" onClick={onRetry}>Retry</button></>;
  }
  return message;
}
