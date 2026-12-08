import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/server/modules/auth";
import { AppError } from "@/server/errors/AppError";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireAdmin();
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") redirect("/login");
    if (error instanceof AppError && error.code === "FORBIDDEN") {
      return <main className="mx-auto p-8"><h1>Administrator access required</h1>
        <Link className="text-primary-400 underline" href="/">Return to Sinema</Link></main>;
    }
    throw error;
  }

  return (
    <div className="min-h-dvh bg-neutral-950 text-neutral-50">
      <header className="border-b border-neutral-700">
        <nav aria-label="Administration" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4 sm:px-8">
          <Link className="mr-auto font-manrope text-xl font-bold tracking-tight" href="/admin">Sinema <span className="text-primary-400">Admin</span></Link>
          <Link href="/admin/movies" className="hover:underline">Movies</Link>
          <Link href="/admin/cinemas" className="hover:underline">Cinemas and halls</Link>
          <Link href="/admin/showtimes" className="hover:underline">Schedule</Link>
          <Link href="/admin/bookings" className="hover:underline">Bookings and admission</Link>
          <Link href="/admin/reports" className="hover:underline">Reports</Link>
          <Link href="/admin/references" className="hover:underline">Reference lists</Link>
          <Link href="/" className="text-neutral-200 hover:underline">Cinema site</Link>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
