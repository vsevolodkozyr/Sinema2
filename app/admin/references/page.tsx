import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/server/modules/auth";
import { listReferences } from "@/server/modules/references/catalogue";
import { isReferenceKind, referenceLabels } from "@/shared/contracts/catalogue-reference";
import { ReferenceForm } from "@/features/movies/components/ReferenceForm";

export default async function ReferencePage({ searchParams }: { searchParams: Promise<{kind?: string}> }) {
  await requireAdmin();
  const kind = (await searchParams).kind ?? "age_rating";
  if (!isReferenceKind(kind)) notFound();
  const rows = await listReferences(kind);
  return <section className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-8">
    <h1 className="font-manrope text-4xl font-bold">Reference lists</h1>
    <nav aria-label="Reference lists" className="flex flex-wrap gap-4 border-b border-neutral-700 pb-4">
      {Object.entries(referenceLabels).map(([key, label]) => <Link key={key} href={`/admin/references?kind=${key}`}
        aria-current={key === kind ? "page" : undefined} className="hover:underline aria-[current=page]:text-primary-400">{label}</Link>)}
    </nav>
    <h2 className="text-2xl font-semibold">{referenceLabels[kind]}</h2>
    <ReferenceForm key={kind} kind={kind} />
    {!rows.length && <p>No entries yet.</p>}
    {rows.map(row => <ReferenceForm key={JSON.stringify([kind,row])} kind={kind} row={row} />)}
  </section>;
}
