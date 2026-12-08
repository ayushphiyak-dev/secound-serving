import { useState, type FormEvent } from "react";
import { pickupDeadline, stateLabel } from "../lib/format";
import { useOfferAction } from "../hooks/useOfferAction";
import type {
  ActionButtonsProps,
  DetailPairProps,
  HandoverCodeProps,
  HandoverFormProps,
  ListingDetailsProps,
  ListingInformationProps,
  WithdrawConfirmationProps,
} from "../types";
import { TextControl } from "./Field";

/** Displays pickup details and the permitted reservation actions. */
export function ListingDetails({ offer, onComplete }: ListingDetailsProps) {
  const { message, busy, setMessage, mutate } = useOfferAction(offer, onComplete);
  const [confirming, setConfirming] = useState(false);

  return (
    <div>
      {offer.sample && <p className="detail-note">Practice listing with a fictional donor. You can try the entire pickup here.</p>}
      <ListingInformation offer={offer} />
      {offer.notes && <p className="detail-note">{offer.notes}</p>}
      {offer.code && <HandoverCode sample={offer.sample} code={offer.code} />}
      <HandoverForm offer={offer} busy={busy} onCollect={(code) =>
        void mutate("collect", "Collection confirmed. The impact totals are updated.", code)
      } />
      <div className="feedback" role="status">{message}</div>
      <ActionButtons
        offer={offer}
        busy={busy}
        confirming={confirming}
        onReserve={() => void mutate("reserve", "Pickup reserved. Open My activity for the collection details.")}
        onRelease={() => void mutate("release", "Reservation released. The listing is available again.")}
        onWithdraw={() => void mutate("withdraw", "Listing withdrawn.")}
        onConfirm={() => {
          setConfirming(true);
          setMessage("Withdrawing removes this listing from the rescue board.");
        }}
        onKeep={() => {
          setConfirming(false);
          setMessage("");
        }}
      />
    </div>
  );
}

function ListingInformation({ offer }: ListingInformationProps) {
  const details = [
    ["Donor", offer.donor],
    ["Neighbourhood", offer.area],
    ["Quantity", `${offer.portions} portions`],
    ["Pickup by", pickupDeadline(offer.deadline)],
    ["Status", stateLabel(offer)],
    ["Pickup point", offer.pickup || "Revealed after reservation"],
  ] as const;
  return (
    <dl className="details-grid">
      {details.map(([label, value]) => (
        <DetailPair key={label} label={label} value={value} />
      ))}
    </dl>
  );
}

function DetailPair({ label, value }: DetailPairProps) {
  return <><dt>{label}</dt><dd>{value}</dd></>;
}

function HandoverCode({ sample, code }: HandoverCodeProps) {
  const label = sample
    ? "Practice donor’s handover code"
    : "Give this code to the volunteer at collection";
  return <><p className="fine">{label}</p><p className="demo-code">{code}</p></>;
}

function HandoverForm({
  offer,
  busy,
  onCollect,
}: HandoverFormProps) {
  const [code, setCode] = useState("");
  if (offer.state !== "reserved" || !offer.claimed) return null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onCollect(code);
  }
  return (
    <form onSubmit={submit}>
      <TextControl
        label="6-digit code from the donor"
        name="code"
        maxLength={6}
        minLength={6}
        value={code}
        onValue={setCode}
        required
        inputMode="numeric"
        pattern="[0-9]{6}"
        autoComplete="off"
      />
      <button className="primary" type="submit" disabled={busy}>Confirm collection</button>
    </form>
  );
}

function ActionButtons({
  offer,
  busy,
  confirming,
  onReserve,
  onRelease,
  onWithdraw,
  onConfirm,
  onKeep,
}: ActionButtonsProps) {
  return (
    <div className="actions">
      {offer.state === "open" && !offer.mine && <button className="primary" disabled={busy} onClick={onReserve}>Reserve pickup</button>}
      {offer.state === "open" && offer.mine && (
        confirming
          ? <WithdrawConfirmation busy={busy} onConfirm={onWithdraw} onKeep={onKeep} />
          : <button className="secondary" disabled={busy} onClick={onConfirm}>Withdraw listing</button>
      )}
      {offer.state === "reserved" && offer.claimed && <button className="text-btn" disabled={busy} onClick={onRelease}>Release reservation</button>}
    </div>
  );
}

function WithdrawConfirmation({
  busy,
  onConfirm,
  onKeep,
}: WithdrawConfirmationProps) {
  return (
    <>
      <button className="primary" disabled={busy} onClick={onConfirm}>Confirm withdrawal</button>
      <button className="secondary" onClick={onKeep}>Keep listing</button>
    </>
  );
}
