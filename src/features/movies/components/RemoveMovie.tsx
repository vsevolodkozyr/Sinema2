"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { MovieEditorData } from "@/server/modules/movies/movie.types";
import { deleteMovie } from "../movie-editor.actions";

export function RemoveMovie({ movie }: { movie: MovieEditorData }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function showRemovalError(message: string) {
    setError(message);
    toast.add({ type: "error", title: message });
  }

  async function remove() {
    if (busy.current || !window.confirm(`Remove “${movie.values.title}”? Movies without screenings are permanently deleted. Otherwise all versions are withdrawn, future scheduled screenings are cancelled and their tickets invalidated. Paid bookings are retained.`)) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const result = await deleteMovie(movie.id, movie.revision);
      if (!result.ok) {
        showRemovalError(result.error.message);
        return;
      }
      const title = movie.values.title;
      toast.add(result.data === "deleted"
        ? { type: "success", title: `“${title}” was deleted.` }
        : {
          type: "info",
          title: `“${title}” was withdrawn from scheduling.`,
          description: "The movie was kept because it has linked screenings.",
        });
      void mutate(key => Array.isArray(key) && key[0] === "movie-cards").catch(() => undefined);
      router.replace("/admin/movies");
    } catch {
      showRemovalError("Could not confirm removal. Check the movie list before retrying.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <section className="mx-auto max-w-4xl border-t border-neutral-700 px-4 py-6 sm:px-8">
    <Button variant="outline" disabled={pending} onClick={remove}>{pending ? "Removing…" : "Remove movie"}</Button>
    {error && <p role="alert" className="mt-2 text-error-500">{error}</p>}
  </section>;
}
