# ClaimLens

**NLP Check-Worthiness Detector & Live Fact Verifier**

ClaimLens is a full-stack NLP fact-checking web application built with Next.js, TypeScript, Gemini, and Tavily Search. Instead of treating every sentence in an article or transcript equally, it isolates verifiable factual claims from subjective opinions, ranks them by check-worthiness (`0–100`), and verifies high-priority claims on demand against live web sources with clickable citations.

- **Live App:** [https://claim-lens.vercel.app](https://claim-lens.vercel.app) *(update if your Vercel subdomain differs)*
- **Repository:** [https://github.com/seershan/claim-lens](https://github.com/seershan/claim-lens)

---

## Key Features

- **Two-Stage Detection & Verification Pipeline:** Separates sentence-level claim detection (`/api/analyze`) from on-demand web verification (`/api/verify`) to prevent hallucinated citations and conserve API quota.
- **Check-Worthiness Scoring (`0–100`):** Classifies every sentence into `factual_claim`, `opinion`, or `non_claim` with a rationale and a neutral verification search query.
- **Live Evidence Retrieval:** Fetches real-time web snippets via Tavily Search and evaluates claims into four structured verdicts: `Supported`, `Refuted`, `Misleading`, or `Unverifiable`, paired with confidence scores and source links.
- **Interactive Reader & Filtering:** Click any highlighted sentence in the passage to focus its breakdown card, filter by category, or adjust the minimum check-worthiness threshold slider.
- **Frosted Glassmorphism UI (Black & White Modes):** Monochrome aesthetic with persistent Black/White theme switching and local scan history stored in `localStorage`.
- **Structured Exports:** Download analyzed results as formatted JSON or RFC-4180 compliant CSV files.
- **Production Safeguards:** Sliding-window per-IP rate limiting (`10 requests / 60s`), 5,000-character input caps, strict Zod runtime validation, Vitest unit tests, and GitHub Actions CI.

---

## System Architecture

```text
User Input (<= 5,000 chars)
        │
        ▼
POST /api/analyze  ──► Rate Limiter + Zod Input Validation
        │
        ▼
Gemini Structured Output (JSON Schema)
  • Splits passage into sentences
  • Classifies: factual_claim | opinion | non_claim
  • Scores check-worthiness (0–100) + generates search query
        │
        ▼  (On-Demand per Claim)
POST /api/verify   ──► Tavily Search API (Top 4 Live Web Snippets)
        │
        ▼
Gemini Verdict Synthesis
  • Returns: Supported | Refuted | Misleading | Unverifiable
  • Attaches verified source URLs directly from search results
```

---

## Tech Stack

- **Framework:** Next.js 16 (App Router) & TypeScript
- **Styling:** Tailwind CSS v4 (Custom frosted glassmorphism & Black/White theme tokens)
- **LLM & Structured Outputs:** Google Gen AI SDK (`@google/genai`) + Zod (`z.toJSONSchema`)
- **Live Web Search:** Tavily Search API
- **Testing & CI:** Vitest (`16` unit tests) + GitHub Actions (`tsc --noEmit` & `npm test`)
- **Hosting:** Vercel

---

## Local Setup

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/seershan/claim-lens.git](https://github.com/seershan/claim-lens.git)
   cd claim-lens
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   Create a `.env.local` file in the project root:
   ```env
   GEMINI_API_KEY=your_google_ai_studio_api_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   TAVILY_API_KEY=tvly-your_tavily_api_key
   ```

4. **Run the development server and test suite:**
   ```bash
   npm run dev
   npm test
   ```

---

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── analyze/route.ts    # Sentence classification & check-worthiness endpoint
│   │   └── verify/route.ts     # Live Tavily retrieval + Gemini verdict endpoint
│   ├── globals.css             # Monochrome glassmorphism & Black/White theme styles
│   ├── icon.svg                # Custom red-dot SVG favicon
│   └── page.tsx                # Main entry page
├── components/
│   └── ClaimWorkspace.tsx      # Interactive reader, filters, verification cards & history
└── lib/
    ├── __tests__/              # Vitest unit tests (schema, CSV export, rate limiter)
    ├── export.ts               # JSON and RFC-4180 CSV export utilities
    ├── gemini.ts               # Google Gen AI client initialization
    ├── prompt.ts               # Claim detection system prompt
    ├── rate-limit.ts           # Sliding-window per-IP rate limiter
    ├── samples.ts              # Built-in sample passages
    └── schema.ts               # Zod schemas & TypeScript types
```

---

## Engineering Tradeoffs & Future Roadmap

- **Rate Limiting:** Currently uses an in-memory sliding-window `Map` per serverless instance to keep infrastructure at $0; migrating to Redis (e.g., Upstash) would enforce global rate limits across concurrent cold starts.
- **URL Ingestion:** Adding server-side article extraction so users can paste a news URL directly alongside raw text.
- **Automated Evaluation Suite:** Expanding Vitest coverage with a labeled benchmark dataset of factual claims to track prompt and verdict accuracy over time.
