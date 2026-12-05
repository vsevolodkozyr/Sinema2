export function getTrailerIdFromUrl(url: string | null): string | null {
  if (!url || !URL.canParse(url)) return null;
  const { hostname, pathname, protocol, searchParams } = new URL(url);
  if (!["http:", "https:"].includes(protocol)) return null;
  let id: string | null = null;
  if (hostname === "youtu.be") id = pathname.slice(1);
  if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(hostname)) {
    if (pathname === "/watch") id = searchParams.get("v");
    else id = /^\/(?:embed|shorts)\/([^/]+)$/.exec(pathname)?.[1] ?? null;
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
