import { handleError } from "@/server/errors/handleError";
import { runReport } from "@/server/modules/reports/service";
import { revenuePdf } from "@/server/modules/reports/document";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  try {
    const params = new URL(request.url).searchParams;
    const single = (key: string) => params.getAll(key).length === 1 ? params.get(key) : null;
    const report = await runReport("revenue", single("from"), single("to"));
    const bytes = await revenuePdf(report);
    const filename = `sinema-revenue-${report.period.from}-${report.period.to}.pdf`;
    return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"` } });
  } catch (error) {
    const failure = handleError(error);
    return Response.json({ ok: false, error: failure }, { status: failure.status, headers });
  }
}
