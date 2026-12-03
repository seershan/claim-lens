import { NextResponse } from "next/server";
import { z } from "zod";
import { ai, GEMINI_MODEL } from "@/lib/gemini";
import { CLAIM_DETECTION_SYSTEM_PROMPT } from "@/lib/prompt";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { AnalyzeRequestSchema, AnalysisResultSchema } from "@/lib/schema";

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req.headers);
    const rateLimit = checkRateLimit(ip, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many requests. Please wait ${rateLimit.retryAfterSeconds}s before analyzing again.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds),
            "X-RateLimit-Remaining": "0",
          },
        }
      );
    }

    const body = await req.json();
    const parsedInput = AnalyzeRequestSchema.safeParse(body);

    if (!parsedInput.success) {
      return NextResponse.json(
        { error: parsedInput.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const { text } = parsedInput.data;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `<input_text>\n${text}\n</input_text>`,
      config: {
        systemInstruction: CLAIM_DETECTION_SYSTEM_PROMPT,
        temperature: 0.1,
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(AnalysisResultSchema),
      },
    });

    if (!response.text) {
      return NextResponse.json(
        { error: "Empty response from detection model." },
        { status: 502 }
      );
    }

    const rawJson = JSON.parse(response.text);
    const validatedResult = AnalysisResultSchema.parse(rawJson);

    return NextResponse.json(validatedResult, {
      status: 200,
      headers: {
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  } catch (error: unknown) {
    console.error("[/api/analyze] Error:", error);

    const status =
      typeof error === "object" && error !== null && "status" in error
        ? Number((error as { status?: number }).status)
        : 500;

    if (status === 429) {
      return NextResponse.json(
        {
          error:
            "Rate limit reached on the free tier. Please wait a few seconds and try again.",
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: "Failed to analyze text. Please try again." },
      { status: 500 }
    );
  }
}
