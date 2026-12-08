import { describe, expect, it } from "vitest";
import { createOfferSchema } from "./validation";

const validPayload = {
  title: "Vegetable pulao",
  donor: "Courtyard Kitchen",
  category: "Prepared meals",
  area: "Jayanagar",
  portions: 24,
  minutes: 90,
  pickup: "Courtyard reception",
  notes: "",
  requestId: "0123456789abcdef",
};

describe("createOfferSchema", () => {
  it("accepts boundary values and a supported pickup window", () => {
    expect(createOfferSchema.parse({
      ...validPayload,
      portions: 1,
      title: "Dal",
      minutes: 30,
      requestId: "0123456789abcdef",
    }).portions).toBe(1);
    expect(createOfferSchema.parse({ ...validPayload, portions: 1000 }).portions).toBe(1000);
  });

  it.each([
    { portions: 0 },
    { portions: 1001 },
    { portions: 1.5 },
    { minutes: 37 },
    { title: "x" },
    { area: "Unknown" },
    { requestId: "short" },
  ])("rejects malformed or out-of-range data: %o", (override) => {
    expect(createOfferSchema.safeParse({ ...validPayload, ...override }).success).toBe(false);
  });

  it("rejects a missing submission key", () => {
    const withoutRequestId: Record<string, unknown> = { ...validPayload };
    delete withoutRequestId.requestId;
    expect(createOfferSchema.safeParse(withoutRequestId).success).toBe(false);
  });
});
