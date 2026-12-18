import { ReportsDashboard } from "@/features/reports/ReportsDashboard";

export const dynamic = "force-dynamic";

export default function ReportsPage() {
  return <section className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
    <h1 className="font-manrope text-3xl font-semibold">Reports</h1>
    <ReportsDashboard today={new Date().toISOString().slice(0, 10)} />
  </section>;
}
