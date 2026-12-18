"use client";

import { Button } from "@/components/ui/button";

export default function AdminError({ retry }: { retry: () => void }) {
  return <div role="alert" className="mx-auto grid max-w-xl justify-items-start gap-4 p-8">
    <p>Could not load the admin page.</p>
    <Button onClick={retry}>Try again</Button>
  </div>;
}
