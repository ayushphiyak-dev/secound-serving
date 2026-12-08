import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createOffer, getBoard } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API service", () => {
  it("turns structured server errors into typed API errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Storage unavailable" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      }),
    ));
    await expect(getBoard()).rejects.toMatchObject({
      name: "ApiError",
      message: "Storage unavailable",
      status: 503,
    } satisfies Partial<ApiError>);
  });

  it("handles Vercel HTML failures without exposing a JSON parse error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response("A server error occurred", { status: 500 }),
    ));
    await expect(getBoard()).rejects.toThrow(/unexpected response/i);
  });

  it("validates listing data before making a network request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(() => createOffer({
      title: "ok",
      donor: "Kitchen",
      category: "Bakery",
      area: "Jayanagar",
      portions: 0,
      minutes: 90,
      pickup: "Front desk",
      notes: "",
      requestId: "0123456789abcdef",
    })).toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
