import { handleError } from "@/server/errors/handleError";
import { viewTicket } from "@/server/modules/booking/tickets";
import { ticketPdf } from "@/server/modules/booking/documents";

export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{id:string}> }) {
  const headers = { "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff" };
  try {
    const { id } = await params;
    const ticket = await viewTicket(/^[1-9]\d{0,9}$/.test(id) ? Number(id) : 0);
    const bytes = await ticketPdf(ticket);
    return new Response(new Uint8Array(bytes), {headers:{...headers, "Content-Type":"application/pdf",
      "Content-Disposition":`attachment; filename="sinema-ticket-${ticket.id}.pdf"` }});
  } catch (error) {
    const failure = handleError(error);
    return Response.json({ok:false, error:failure}, {status:failure.status, headers});
  }
}
