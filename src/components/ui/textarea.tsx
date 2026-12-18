import type * as React from "react";
import { inputVariants } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        inputVariants(),
        "block field-sizing-content h-auto min-h-16 resize-none py-3 text-[14px] in-data-[slot=input-group]:px-0",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
