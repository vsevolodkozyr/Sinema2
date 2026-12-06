"use client";

import { Button } from "@/components/ui/button";
import { Container } from "@/components/layouts/Container";

export default function DiscoveryError({ retry }: { retry: () => void }) {
  return <Container className="grid justify-items-start gap-4 py-[calc(var(--spacing-header)+2rem)]">
    <p role="alert">Could not load the cinema listings. Check your connection and try again.</p>
    <Button onClick={retry}>Try again</Button>
  </Container>;
}
