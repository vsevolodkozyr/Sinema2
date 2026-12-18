import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/server/modules/auth";
import { AppError } from "@/server/errors/AppError";
import { isCatalogueId } from "@/server/modules/movies/movie.validation";
import { loadScheduleEditor } from "@/server/modules/schedule/showtime.repository";
import { ScreeningForm } from "@/features/showtimes/components/ScreeningForm";
import { TariffMatrix } from "@/features/showtimes/components/TariffMatrix";
import { linkClass, sectionClass } from "@/features/showtimes/components/AdminFields";

export default async function EditScreeningPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!isCatalogueId(id)) notFound();
  let data;
  try {
    data = await loadScheduleEditor(id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { options, show, prices } = data;
  if (!show || !prices) notFound();
  const version = options.languages.find((v) => v.id === show.languageId);
  return (
    <section className={sectionClass}>
      <Link className={linkClass} href="/admin/showtimes">
        Back to schedule
      </Link>
      <h1 className="font-manrope text-4xl font-bold">{version?.title} · Screening</h1>
      <ScreeningForm key={show.revision} options={options} show={show} />
      <TariffMatrix key={prices.revision} show={show} matrix={prices} />
    </section>
  );
}
