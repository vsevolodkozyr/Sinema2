"use server";

import { handleError } from "@/server/errors/handleError";
import { runReport } from "@/server/modules/reports/service";
import type { Report, ReportKind } from "@/shared/contracts/reports";
import type { Result } from "@/shared/contracts/result";

export async function getReport(kind: ReportKind, from: string, to: string): Promise<Result<Report>> {
  try {
    return { ok: true, data: await runReport(kind, from, to) };
  } catch (error) {
    return { ok: false, error: handleError(error) };
  }
}
