"use client";

import useSWR from "swr";
import { getMovieParams } from "../movie.actions";

export const useMovieParams = () =>
  useSWR(["movie-params"], async () => {
    const result = await getMovieParams();
    if (!result.ok) throw new Error(result.error.message);
    return result.data;
  });
