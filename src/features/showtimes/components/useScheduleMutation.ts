"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import type { Result } from "@/shared/contracts/result";

export function useScheduleMutation() {
  const router = useRouter(),
    busy = useRef(false);
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const [refreshing, startTransition] = useTransition();
  async function submit<T>(work: () => Promise<Result<T>>, message: string, done?: (data: T) => void) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const result = await work();
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      toast.add({ type: "success", title: message });
      startTransition(() => {
        done?.(result.data);
        router.refresh();
      });
    } catch {
      setError("Could not confirm the change. Reload and check the saved record before retrying.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return { pending: pending || refreshing, error, submit, router };
}
