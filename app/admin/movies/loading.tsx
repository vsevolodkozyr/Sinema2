import { Skeleton } from "@/components/ui/skeleton";

export default function LoadingMovies() {
  return <div role="status" className="mx-auto grid max-w-7xl gap-5 px-4 py-10 sm:px-8">
    <span>Loading movies…</span>
    <Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" />
  </div>;
}
