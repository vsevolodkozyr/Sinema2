import Link from "next/link";
import { cn } from "@/lib/utils";

export function DateItem({ date, href, active }: { date: string; href: string; active: boolean }) {
  const value = new Date(date + "T12:00:00Z");
  const label = (options: Intl.DateTimeFormatOptions) => value.toLocaleDateString("en", { ...options, timeZone: "UTC" });
  return <Link href={href} scroll={false} aria-current={active ? "date" : undefined} aria-label={label({ dateStyle: "full" })}
    className={cn("grid w-20 shrink-0 justify-items-center gap-0.5 rounded-sm border px-3 py-2 text-sm",
      active ? "border-primary-400 bg-neutral-900" : "border-neutral-700 bg-neutral-800 hover:border-neutral-400")}>
    <span>{label({ weekday: "short" })}</span><strong className="text-xl">{value.getUTCDate()}</strong>
    <span>{label({ month: "short" })}</span>
  </Link>;
}
