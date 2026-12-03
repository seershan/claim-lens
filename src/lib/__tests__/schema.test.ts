import { describe, expect, it } from "vitest";
import { AnalyzeRequestSchema, AnalysisResultSchema } from "@/lib/schema";

describe("AnalyzeRequestSchema", () => {
  it("accepts valid input and trims surrounding whitespace", () => {
    const parsed = AnalyzeRequestSchema.parse({
      text: "   EV sales in India grew by 45% in 2025.   ",
    });
    expect(parsed.text).toBe("EV sales in India grew by 45% in 2025.");
  });

  it("rejects input shorter than 10 characters", () => {
    const result = AnalyzeRequestSchema.safeParse({ text: "Too short" });
    expect(result.success).toBe(false);
  });

  it("rejects input exceeding 5,000 characters", () => {
    const result = AnalyzeRequestSchema.safeParse({ text: "a".repeat(5001) });
    expect(result.success).toBe(false);
  });
});

describe("AnalysisResultSchema", () => {
  const validResult = {
    summary: {
      total_sentences: 2,
      factual_claims_count: 1,
      high_priority_count: 1,
    },
    sentences: [
      {
        id: 1,
        text: "EV sales in India grew by 45% in 2025.",
        category: "factual_claim",
        check_worthiness: 88,
        reason: "Contains a specific, verifiable market statistic.",
        verification_query: "India EV sales growth 2025 percentage",
      },
      {
        id: 2,
        text: "EVs are the best choice for city commuters.",
        category: "opinion",
        check_worthiness: 10,
        reason: "Expresses a subjective value judgment.",
        verification_query: null,
      },
    ],
  };

  it("validates a well-formed Gemini response", () => {
    const parsed = AnalysisResultSchema.safeParse(validResult);
    expect(parsed.success).toBe(true);
  });

  it("rejects check_worthiness outside 0-100", () => {
    const invalid = structuredClone(validResult);
    invalid.sentences[0].check_worthiness = 105;
    expect(AnalysisResultSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects unknown categories", () => {
    const invalid = structuredClone(validResult);
    (invalid.sentences[0] as { category: string }).category = "rumor";
    expect(AnalysisResultSchema.safeParse(invalid).success).toBe(false);
  });
});
