export type CodeDirectory = Record<string, { name: string; native: string }>;

const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
export function languageName(code: string) {
  try { return languageNames.of(code) ?? code; } catch { return code; }
}

export async function loadCodeDirectory(kind: "countries" | "languages"): Promise<CodeDirectory> {
  const response = await fetch(
    `https://cdn.jsdelivr.net/npm/countries-list@3.4.1/${kind}.min.json`,
    { next: { revalidate: 86400 }, signal: AbortSignal.timeout(8000) },
  );
  if (!response.ok) throw new Error(`Could not load ${kind}.`);
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !Object.keys(data).length || !Object.values(data).every(entry =>
        entry && typeof entry === "object" && "name" in entry && typeof entry.name === "string" &&
        "native" in entry && typeof entry.native === "string"
      )) throw new Error(`Invalid ${kind} directory.`);
  return data;
}
