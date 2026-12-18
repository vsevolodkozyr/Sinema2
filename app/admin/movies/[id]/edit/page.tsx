import { notFound } from "next/navigation";
import { requireAdmin } from "@/server/modules/auth";
import { AppError } from "@/server/errors/AppError";
import { getMovieEditor } from "@/server/modules/movies/movie.editor";
import { saveMovie } from "@/features/movies/movie-editor.actions";
import { MovieForm } from "@/features/movies/components/MovieForm";
import { RemoveMovie } from "@/features/movies/components/RemoveMovie";

export default async function EditMoviePage({ params }: { params: Promise<{id: string}> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id)) notFound();
  const movie = await getMovieEditor(Number(id)).catch(error => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  return <>
    <MovieForm key={movie.revision} initial={movie} save={saveMovie.bind(null, movie.id, movie.revision)} />
    <RemoveMovie movie={movie} />
  </>;
}
