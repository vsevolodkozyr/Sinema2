import { Skeleton } from "@/components/ui/skeleton";

export default function LoadingReferences() {
  return <section role="status" className="mx-auto grid max-w-5xl gap-4 px-4 py-8">
    <p>Loading reference lists…</p>
    <Skeleton className="h-16 w-full" /><Skeleton className="h-24 w-full" />
  </section>;
}
