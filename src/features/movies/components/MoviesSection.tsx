"use client";

import Link from "next/link";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { MovieCard } from "./MovieCard";
import { movieCollections, type MovieCollection } from "../catalog";
import type { IMovieCard } from "@/server/modules/movies/movie.types";

export function MoviesSection({
  collection,
  movies,
}: {
  collection: MovieCollection;
  movies: IMovieCard[];
}) {
  const title = movieCollections[collection];
  return (
    <section aria-label={title} className="w-full overflow-hidden">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h2 className="font-manrope text-3xl font-bold">{title}</h2>
        <Link
          href={`/movies?collection=${collection}${collection === "coming-soon" ? "&sort=releaseAsc" : ""}`}
          className="text-primary-300 underline"
          aria-label={`View all movies in ${title}`}
        >
          View all
        </Link>
      </div>
      {movies.length ? (
        <Carousel className="w-full">
          <CarouselContent>
            {movies.map((movie) => (
              <CarouselItem
                key={movie.id}
                className="basis-1/2 sm:basis-1/3 lg:basis-1/5"
              >
                <MovieCard {...movie} />
              </CarouselItem>
            ))}
          </CarouselContent>
          <CarouselPrevious />
          <CarouselNext />
        </Carousel>
      ) : (
        <p className="border-y border-neutral-800 py-8">
          {collection === "now-playing"
            ? "No released movies have tickets available right now."
            : "No upcoming releases listed."}
        </p>
      )}
    </section>
  );
}
