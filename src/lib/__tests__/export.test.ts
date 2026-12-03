import { describe, expect, it } from "vitest";
import { buildCSVContent, escapeCSV } from "@/lib/export";
import type { AnalysisResult } from "@/lib/schema";

describe("escapeCSV", () => {
  it("returns plain strings untouched", () => {
    expect(escapeCSV("factual_claim")).toBe("factual_claim");
  });

  it("returns an empty string for null or undefined", () => {
    expect(escapeCSV(null)).toBe("");
    expect(escapeCSV(undefined)).toBe("");
  });

  it("wraps values containing commas in double quotes", () => {
    expect(escapeCSV("Pune, Maharashtra")).toBe('"Pune, Maharashtra"');
  });

  it("escapes embedded double quotes per RFC-4180", () => {
    expect(escapeCSV('He said "45% growth"')).toBe('"He said ""45% growth"""');
  });

  it("wraps values containing newlines", () => {
    expect(escapeCSV("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
  });
});

describe("buildCSVContent", () => {
  it("generates headers and properly escaped rows", () => {
    const sample: AnalysisResult = {
      summary: {
        total_sentences: 2,
        factual_claims_count: 1,
        high_priority_count: 1,
      },
      sentences: [
        {
          id: 1,
          text: 'In 2025, sales rose "sharply" by 45%.',
          category: "factual_claim",
          check_worthiness: 90,
          reason: "Verifiable statistic, high impact.",
          verification_query: "2025 sales growth 45%",
        },
        {
          id: 2,
          text: "Do you agree?",
          category: "non_claim",
          check_worthiness: 0,
          reason: "Question with no factual assertion.",
          verification_query: null,
        },
      ],
    };

    const lines = buildCSVContent(sample).split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      "ID,Category,Check-Worthiness,Sentence,Reason,Verification Query"
    );
    expect(lines[1]).toBe(
      '1,factual_claim,90,"In 2025, sales rose ""sharply"" by 45%.","Verifiable statistic, high impact.",2025 sales growth 45%'
    );
    expect(lines[2]).toBe(
      "2,non_claim,0,Do you agree?,Question with no factual assertion.,"
    );
  });
});
