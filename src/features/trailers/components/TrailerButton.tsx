"use client";

import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTrailerModal } from "../store/useTrailerModal";

export function TrailerButton({ id, title }: { id: string; title: string }) {
  const open = useTrailerModal(state => state.openTrailer);
  return <Button variant="outline" size="xl" iconLeft={Play} onClick={() => open(id, title)}>Watch trailer</Button>;
}
