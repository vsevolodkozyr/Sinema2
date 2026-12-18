import Link from "next/link";
import { requireAdmin } from "@/server/modules/auth";
import { loadScheduleEditor } from "@/server/modules/schedule/showtime.repository";
import { ScreeningForm } from "@/features/showtimes/components/ScreeningForm";
import { linkClass, sectionClass } from "@/features/showtimes/components/AdminFields";

export default async function NewScreeningPage() {
  await requireAdmin();
  const { options } = await loadScheduleEditor(null);
  return (
    <section className={sectionClass}>
      <Link className={linkClass} href="/admin/showtimes">
        Back to schedule
      </Link>
      <h1 className="font-manrope text-4xl font-bold">New screening</h1>
      <ScreeningForm options={options} show={null} />
    </section>
  );
}
