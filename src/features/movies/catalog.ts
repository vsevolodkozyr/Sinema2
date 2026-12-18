export const movieCollections = {
  all: "All movies",
  "now-playing": "Now playing",
  "coming-soon": "Coming soon",
} as const;

export type MovieCollection = keyof typeof movieCollections;

export function discoveryHref(path: string, params: Record<string, string | string[] | undefined>,
  changes: Record<string, string | null>) {
  const query = new URLSearchParams();
  for (const [key, values] of Object.entries(params)) {
    if (values !== undefined) for (const value of [values].flat()) if (value) query.append(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) query.delete(key);
    else query.set(key, value);
  }
  return query.size ? path + "?" + query : path;
}
