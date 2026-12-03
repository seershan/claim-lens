import { z } from "zod";

export const AnalyzeRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(10, "Please enter at least 10 characters to analyze.")
    .max(5000, "Input is capped at 5,000 characters to stay within free-tier limits."),
});

export const ClaimCategorySchema = z.enum([
  "factual_claim",
  "opinion",
  "non_claim",
]);

export const SentenceAnalysisSchema = z.object({
  id: z.number().int().describe("Sequential 1-based index of the sentence."),
  text: z
    .string()
    .describe("Exact verbatim sentence extracted from the input text."),
  category: ClaimCategorySchema.describe(
    "factual_claim if verifiable/falsifiable, opinion if subjective/value judgment, non_claim if question/command/filler."
  ),
  check_worthiness: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("0-100 score representing how important it is to fact-check this sentence."),
  reason: z
    .string()
    .describe("Concise one-sentence explanation for the category and score."),
  verification_query: z
    .string()
    .nullable()
    .describe(
      "A concise web search query a fact-checker can use to verify the claim, or null if not a factual_claim."
    ),
});

export const AnalysisResultSchema = z.object({
  summary: z.object({
    total_sentences: z.number().int(),
    factual_claims_count: z.number().int(),
    high_priority_count: z
      .number()
      .int()
      .describe("Count of factual_claims with check_worthiness >= 70."),
  }),
  sentences: z.array(SentenceAnalysisSchema),
});

export const VerifyRequestSchema = z.object({
  claim: z.string().trim().min(5).max(1000),
  query: z.string().trim().min(3).max(300),
});

export const VerdictSchema = z.enum([
  "supported",
  "refuted",
  "misleading",
  "unverifiable",
]);

export const GeminiVerdictSchema = z.object({
  verdict: VerdictSchema.describe(
    "supported if evidence confirms it, refuted if evidence contradicts it, misleading if partially true or exaggerated, unverifiable if evidence is insufficient."
  ),
  confidence: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("0-100 confidence in the verdict based strictly on the provided sources."),
  explanation: z
    .string()
    .describe("Two-sentence maximum summary explaining what the web sources show."),
});

export const VerifySourceSchema = z.object({
  title: z.string(),
  url: z.string(),
  snippet: z.string(),
});

export const VerifyResultSchema = GeminiVerdictSchema.extend({
  sources: z.array(VerifySourceSchema),
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;
export type SentenceAnalysis = z.infer<typeof SentenceAnalysisSchema>;
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;
export type VerifyRequest = z.infer<typeof VerifyRequestSchema>;
export type VerifyResult = z.infer<typeof VerifyResultSchema>;
