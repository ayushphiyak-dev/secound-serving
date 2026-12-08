import { z } from "zod";
import type {
  Area,
  Category,
  CreateOfferRequest,
  PickupWindow,
} from "../types";

export const areas = [
  "Indiranagar",
  "Koramangala",
  "Jayanagar",
  "HSR Layout",
  "Whitefield",
  "Malleshwaram",
] as const satisfies readonly Area[];
export const categories = [
  "Prepared meals",
  "Bakery",
  "Produce",
] as const satisfies readonly Category[];
export const pickupWindows = [30, 60, 90, 120, 180, 240] as const satisfies
  readonly PickupWindow[];

const text = (minimum: number, maximum: number, label: string) =>
  z.string().trim().min(minimum, `Enter ${label}.`).max(
    maximum,
    `Use no more than ${maximum} characters for ${label}.`,
  );

export const createOfferSchema = z.object({
  title: text(3, 70, "food name"),
  donor: text(2, 60, "donor"),
  pickup: text(3, 140, "pickup instructions"),
  notes: z.string().trim().max(350, "Use no more than 350 characters for notes."),
  category: z.enum(categories),
  area: z.enum(areas),
  minutes: z.number().refine(
    (value): value is PickupWindow =>
      pickupWindows.includes(value as PickupWindow),
    "Choose a supported pickup window.",
  ),
  portions: z.number().int().min(1).max(1000),
  requestId: z.string().regex(/^[a-zA-Z0-9-]{16,64}$/, "Supply a valid submission ID."),
});

/** Validates the typed client payload before it is sent to the API. */
export function validateOffer(
  payload: CreateOfferRequest,
): CreateOfferRequest {
  return createOfferSchema.parse(payload);
}
