import { NextResponse } from "next/server";
import { z } from "zod";
import { ai, GEMINI_MODEL } from "@/lib/gemini";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  GeminiVerdictSchema,
  VerifyRequestSchema,
  VerifyResultSchema,
} from "@/lib/schema";

interface TavilyResultItem {
  title?: string;
  url?: string;
  content?: string;
}

const VERIFY_SYSTEM_PROMPT = `
You are an impartial fact-checker. You will be given a factual claim and live web search snippets.
Evaluate the claim strictly using the provided snippets and established scientific/factual consensus.

Verdict rules:
- "supported": Credible evidence clearly confirms the claim.
- "refuted": Credible evidence directly contradicts the claim or shows it is biologically/factually false.
- "misleading": The claim mixes real facts with exaggeration, wrong numbers, or missing context.
- "unverifiable": The provided snippets do not contain enough reliable evidence to confirm or refute the claim.

Keep your explanation concise (1-2 sentences), neutral, and grounded in the evidence.
`.trim();

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req.headers);
    const rateLimit = checkRateLimit(`verify:${ip}`, 10, 60_000);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many verification requests. Please wait ${rateLimit.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const tavilyKey = process.env.TAVILY_API_KEY;
    if (!tavilyKey) {
      return NextResponse.json(
        { error: "Web verification is not configured (missing TAVILY_API_KEY)." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const parsedInput = VerifyRequestSchema.safeParse(body);

    if (!parsedInput.success) {
      return NextResponse.json(
        { error: "Invalid verification request." },
        { status: 400 }
      );
    }

    const { claim, query } = parsedInput.data;

    // 1. Fetch live web evidence from Tavily
    const searchRes = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tavilyKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 4,
        include_answer: false,
      }),
    });

    if (!searchRes.ok) {
      if (searchRes.status === 429) {
        return NextResponse.json(
          { error: "Search rate limit reached. Please try again shortly." },
          { status: 429 }
        );
      }
      return NextResponse.json(
        { error: "Live web search failed. Please try again." },
        { status: 502 }
      );
    }

    const searchData = (await searchRes.json()) as {
      results?: TavilyResultItem[];
    };

    const sources = (searchData.results ?? [])
      .filter((r) => r.url && r.content)
      .slice(0, 4)
      .map((r) => ({
        title: r.title?.trim() || r.url!,
        url: r.url!,
        snippet: r.content!.slice(0, 400),
      }));

    if (sources.length === 0) {
      return NextResponse.json(
        VerifyResultSchema.parse({
          verdict: "unverifiable",
          confidence: 50,
          explanation: "No relevant web sources were returned for this claim.",
          sources: [],
        }),
        { status: 200 }
      );
    }

    // 2. Ask Gemini to judge the claim against the retrieved snippets
    const evidenceBlock = sources
      .map(
        (s, i) =>
          `[Source ${i + 1}] ${s.title}\nURL: ${s.url}\nSnippet: ${s.snippet}`
      )
      .join("\n\n");

    const llmRes = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `<claim>\n${claim}\n</claim>\n\n<evidence>\n${evidenceBlock}\n</evidence>`,
      config: {
        systemInstruction: VERIFY_SYSTEM_PROMPT,
        temperature: 0.1,
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(GeminiVerdictSchema),
      },
    });

    if (!llmRes.text) {
      return NextResponse.json(
        { error: "Empty response from verification model." },
        { status: 502 }
      );
    }

    const verdictData = GeminiVerdictSchema.parse(JSON.parse(llmRes.text));
    const finalResult = VerifyResultSchema.parse({
      ...verdictData,
      sources,
    });

    return NextResponse.json(finalResult, { status: 200 });
  } catch (error: unknown) {
    console.error("[/api/verify] Error:", error);
    return NextResponse.json(
      { error: "Failed to verify claim. Please try again." },
      { status: 500 }
    );
  }
}
