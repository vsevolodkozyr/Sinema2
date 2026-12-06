import { Container } from "@/components/layouts/Container";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return <Container className="grid gap-5 py-[calc(var(--spacing-header)+2rem)]" >
    <p role="status">Loading cinema listings…</p>
    <Skeleton className="h-10 w-48" />
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{[1, 2, 3, 4].map(key =>
      <Skeleton key={key} className="aspect-[2/3] rounded-sm" />)}</div>
  </Container>;
}
