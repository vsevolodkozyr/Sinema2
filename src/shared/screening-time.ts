// DATETIME(3) stores UTC. Use the same ICU conversion in the preview and on the server.
function formatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}
export function validZone(zone: string) {
  if (!/^[A-Za-z][A-Za-z0-9._+/-]*$/.test(zone) || zone.length > 64) return false;
  try {
    formatter(zone);
    return true;
  } catch {
    return false;
  }
}
function wallTime(date: Date, fmt: Intl.DateTimeFormat) {
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${String(date.getUTCMilliseconds()).padStart(3, "0")}`;
}
export function localTime(iso: string, zone: string) {
  return wallTime(new Date(iso), formatter(zone));
}

// Try the offsets on both sides of any nearby transition, then round-trip each candidate.
// A gap has no candidates and a repeated clock time has two.
export function resolveLocal(value: string, zone: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?$/.test(value) || value.slice(0, 4) < "1000")
    throw new Error("Enter a valid local date and time.");
  const parts = value.split(".");
  const normalized = parts[0].padEnd(19, ":00") + "." + (parts[1] ?? "").padEnd(3, "0");
  const wall = Date.parse(normalized + "Z");
  if (!Number.isFinite(wall) || new Date(wall).toISOString() !== normalized + "Z")
    throw new Error("Enter a valid calendar date and time.");
  if (!validZone(zone)) throw new Error("Choose a valid cinema timezone.");
  const fmt = formatter(zone);
  const candidates = new Set<number>();
  for (const hours of [-36, 0, 36]) {
    const sample = wall + hours * 3600000;
    const offset = Date.parse(wallTime(new Date(sample), fmt) + "Z") - sample;
    const utc = wall - offset;
    if (wallTime(new Date(utc), fmt) === normalized) candidates.add(utc);
  }
  if (!candidates.size) throw new Error("The cinema clock skips this time. Choose another start.");
  if (candidates.size > 1) throw new Error("The cinema clock repeats this time. Choose an unambiguous start.");
  return new Date([...candidates][0]).toISOString();
}
