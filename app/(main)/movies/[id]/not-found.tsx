import Link from "next/link";
import { Container } from "@/components/layouts/Container";

export default function NotFound() {
  return <Container className="grid gap-4 py-[calc(var(--spacing-header)+2rem)]">
    <h1 className="text-3xl">Listing unavailable</h1>
    <p>This movie or screening could not be found in the current listings.</p>
    <Link href="/showtimes" className="text-primary-300 underline">Browse current showtimes</Link>
    <Link href="/movies" className="underline">Browse movies</Link>
  </Container>;
}
