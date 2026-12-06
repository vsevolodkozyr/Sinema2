import { TicketDesk } from "@/features/booking/components/TicketDesk";
import { requireAdmin } from "@/server/modules/auth";
import { AppError } from "@/server/errors/AppError";

export default async function TicketDeskPage() {
  try { await requireAdmin(); }
  catch (error) {
    if (error instanceof AppError) return <p role="alert" className="p-6">{error.message}</p>;
    throw error;
  }
  return <section className="mx-auto grid max-w-5xl gap-8 px-4 py-8 sm:px-8">
    <h1 className="font-manrope text-3xl font-bold">Bookings and admission</h1><TicketDesk/>
  </section>;
}
