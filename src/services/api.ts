import type {
  ApiSuccess,
  BoardResponse,
  CreateOfferRequest,
  CreateOfferResponse,
  OfferAction,
  OfferActionRequest,
  ParseRequest,
  ParseResponse,
} from "../types";
import { z, type ZodType } from "zod";
import { validateOffer } from "../lib/validation";

const categorySchema = z.enum(["Prepared meals", "Bakery", "Produce"]);
const areaSchema = z.enum([
  "Indiranagar",
  "Koramangala",
  "Jayanagar",
  "HSR Layout",
  "Whitefield",
  "Malleshwaram",
]);
const offerStateSchema = z.enum([
  "open",
  "reserved",
  "collected",
  "withdrawn",
  "expired",
]);
const pickupWindowSchema = z.union([
  z.literal(30), z.literal(60), z.literal(90),
  z.literal(120), z.literal(180), z.literal(240),
]);
const metricSchema = z.object({ rescues: z.number(), portions: z.number() });
const sampleFlagSchema = z.union([
  z.boolean(),
  z.literal(0),
  z.literal(1),
]).transform(Boolean);
const parsedFieldsSchema = z.object({
  title: z.string().optional(),
  category: categorySchema.optional(),
  donor: z.string().optional(),
  area: areaSchema.optional(),
  pickup: z.string().optional(),
  notes: z.string().optional(),
  portions: z.number().optional(),
  minutes: pickupWindowSchema.optional(),
});
const boardResponseSchema = z.object({
  offers: z.array(z.object({
    id: z.number(),
    title: z.string(),
    category: categorySchema,
    area: areaSchema,
    donor: z.string(),
    portions: z.number(),
    deadline: z.number(),
    state: offerStateSchema,
    notes: z.string(),
    sample: sampleFlagSchema,
    mine: z.boolean(),
    claimed: z.boolean(),
    pickup: z.string().optional(),
    code: z.string().optional(),
  })),
  impact: z.object({ community: metricSchema, sample: metricSchema }),
  areas: z.array(areaSchema),
  categories: z.array(categorySchema),
  windows: z.array(pickupWindowSchema),
  now: z.number(),
  geminiAvailable: z.boolean(),
});
const parseResponseSchema = z.object({
  fields: parsedFieldsSchema,
  evidence: z.object({
    title: z.string().optional(),
    category: z.string().optional(),
    donor: z.string().optional(),
    area: z.string().optional(),
    pickup: z.string().optional(),
    notes: z.string().optional(),
    portions: z.string().optional(),
    minutes: z.string().optional(),
  }),
  classification: z.object({
    label: z.union([categorySchema, z.literal("Review")]),
    example: z.string().optional(),
  }),
  review: z.array(z.string()),
  reader: z.enum(["local", "gemini"]),
  notice: z.string(),
});
const createdOfferSchema = z.object({ id: z.number() });
const successSchema = z.object({ ok: z.literal(true) });

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  path: string,
  schema: ZodType<T>,
  payload?: object,
): Promise<T> {
  const response = await send(path, payload);
  const body = await readBody(response);
  if (!response.ok) {
    throw new ApiError(serverMessage(body), response.status);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError("The board server returned an unexpected response.", response.status);
  }
  return parsed.data;
}

async function send(path: string, payload?: object): Promise<Response> {
  const options: RequestInit = payload
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Board-Request": "1" },
        body: JSON.stringify(payload),
      }
    : {};
  try {
    return await fetch(path, options);
  } catch {
    throw new ApiError("The board is offline. Check the connection and try again.", 0);
  }
}

async function readBody(response: Response): Promise<unknown> {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new ApiError(
      "The board server returned an unexpected response. Check Vercel Function Logs and confirm DATABASE_URL is configured.",
      response.status,
    );
  }
  try {
    return await response.json();
  } catch {
    throw new ApiError("The board server returned invalid JSON. Check Vercel Function Logs.", response.status);
  }
}

function serverMessage(body: unknown): string {
  const parsed = z.object({ error: z.string() }).safeParse(body);
  return parsed.success ? parsed.data.error : "The request could not be completed.";
}

/** Loads listings and impact data for the current browser session. */
export function getBoard(): Promise<BoardResponse> {
  return request("/api/board", boardResponseSchema);
}

/** Extracts evidence-backed draft fields from the supplied donor note. */
export function parseNote(payload: ParseRequest): Promise<ParseResponse> {
  return request("/api/parse", parseResponseSchema, payload);
}

/** Publishes a validated food listing. */
export function createOffer(
  payload: CreateOfferRequest,
): Promise<CreateOfferResponse> {
  return request("/api/offers", createdOfferSchema, validateOffer(payload));
}

/** Performs a reservation, release, collection, or withdrawal action. */
export function changeOffer(
  id: number,
  action: OfferAction,
  payload: OfferActionRequest = {},
): Promise<ApiSuccess> {
  return request(`/api/offers/${id}/${action}`, successSchema, payload);
}
