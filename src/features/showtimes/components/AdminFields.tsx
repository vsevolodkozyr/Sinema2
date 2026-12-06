import type { ReactNode, SelectHTMLAttributes } from "react";
export const sectionClass = "mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-8";
export const panelClass = "grid min-w-0 gap-4 rounded-lg border border-neutral-700 bg-neutral-900/40 p-4 sm:p-6";
export const fieldsClass = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";
export const linkClass = "text-primary-400 underline underline-offset-4";
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 content-start gap-1 text-sm text-neutral-200">
      {label}
      {children}
    </label>
  );
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className="min-h-10 w-full rounded-md border border-neutral-700 bg-neutral-900 px-2 text-base text-neutral-50 disabled:opacity-60"
    />
  );
}
export function FormError({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="text-error-500">
      {message}
    </p>
  ) : null;
}
