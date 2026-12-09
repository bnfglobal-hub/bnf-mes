import { NextResponse } from "next/server";

export function csvCell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 한글 Excel 호환(BOM) CSV 다운로드 응답 */
export function csvResponse(filename: string, header: string[], rows: unknown[][]): NextResponse {
  const body = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  return new NextResponse("﻿" + body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
