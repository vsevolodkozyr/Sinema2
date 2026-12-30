"use client";

import Image from "next/image";
import { useState } from "react";

export function MoviePoster({
  src,
  title,
}: {
  src: string | null;
  title: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return (
    <Image
      loading="eager"
      src={src && failedSrc !== src ? src : "/images/movie_poster.webp"}
      alt={`${title} poster`}
      width={217}
      height={316}
      unoptimized
      onError={() => setFailedSrc(src)}
      className="size-full object-cover"
    />
  );
}
