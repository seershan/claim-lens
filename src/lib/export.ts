import type { AnalysisResult } from "./schema";

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportAsJSON(result: AnalysisResult, sourceText: string) {
  const payload = {
    exported_at: new Date().toISOString(),
    source_text: sourceText,
    ...result,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  triggerDownload(blob, `claim-analysis-${Date.now()}.json`);
}

export function escapeCSV(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCSVContent(result: AnalysisResult): string {
  const headers = [
    "ID",
    "Category",
    "Check-Worthiness",
    "Sentence",
    "Reason",
    "Verification Query",
  ];

  const rows = result.sentences.map((s) =>
    [
      s.id,
      s.category,
      s.check_worthiness,
      s.text,
      s.reason,
      s.verification_query ?? "",
    ]
      .map(escapeCSV)
      .join(",")
  );

  return [headers.join(","), ...rows].join("\n");
}

export function exportAsCSV(result: AnalysisResult) {
  const csvContent = buildCSVContent(result);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  triggerDownload(blob, `claim-analysis-${Date.now()}.csv`);
}
