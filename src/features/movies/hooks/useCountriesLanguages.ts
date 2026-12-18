"use client";

import useSWR from "swr";
import { loadCodeDirectory } from "@/shared/movie-code-directory";

export function useGetCountries() {
  return useSWR(["movie-countries"], () =>
    loadCodeDirectory("countries"),
  );
}
export function useGetLanguages() {
  return useSWR(["movie-languages"], () =>
    loadCodeDirectory("languages"),
  );
}
