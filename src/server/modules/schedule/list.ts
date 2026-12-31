import "server-only";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { isMovieDate } from "@/server/modules/movies/movie.validation";
import { localTime } from "@/shared/screening-time";
import type { ListParams, ScheduleChoices } from "@/shared/contracts/schedule";
import { requireId, rows } from "./common";
import { liveHold, openForSales, soldTicket } from "./availability";
import { scheduleChoices } from "./showtime.repository";

export const sortColumns = {
  startAsc: "starts_at ASC",
  startDesc: "starts_at DESC",
  titleAsc: "title ASC",
  titleDesc: "title DESC",
  priceAsc: "priceFrom IS NULL, priceFrom ASC",
  priceDesc: "priceFrom IS NULL, priceFrom DESC",
};

export function single(params: ListParams, key: string) {
  const value = params[key];
  if (value === undefined) return "";
  if (typeof value !== "string")
    throw new AppError("VALIDATION_ERROR", `Choose one value for ${key}.`);
  return value.trim();
}

function dayBoundary(day: string, zone: string, next: boolean) {
  const date = new Date(day + "T00:00:00Z");
  if (next) date.setUTCDate(date.getUTCDate() + 1);
  const target = date.toISOString().slice(0, 10);

  // Find the first instant of the local calendar day, including zones that skip midnight.
  let lo = date.getTime() - 36 * 3600000,
    hi = date.getTime() + 36 * 3600000;

  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (localTime(new Date(mid).toISOString(), zone).slice(0, 10) < target)
      lo = mid + 1;
    else hi = mid;
  }

  return new Date(lo).toISOString().slice(0, -1).replace("T", " ");
}

export function listCriteria(
  p: ListParams,
  options: {
    cinemas: Pick<ScheduleChoices["cinemas"][number], "id" | "timezone">[];
  },
) {
  const q = single(p, "q"),
    match = single(p, "match") || "partial",
    sort = single(p, "sort") || "startAsc";

  const page = Number(single(p, "page") || 1);

  if (
    !["partial", "exact"].includes(match) ||
    !Object.hasOwn(sortColumns, sort) ||
    q.length > 255 ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100000000
  )
    throw new AppError("VALIDATION_ERROR", "Check the search, sort and page.");

  const where: string[] = [],
    args: (string | number)[] = [];

  if (q) {
    where.push(match === "exact" ? "m.title=?" : "m.title LIKE ? ESCAPE '!'");
    args.push(match === "exact" ? q : "%" + q.replace(/[!%_]/g, "!$&") + "%");
  }

  for (const [key, column] of [
    ["cinema", "c.cinema_id"],
    ["hall", "h.hall_id"],
    ["screen", "h.screen_type_id"],
  ]) {
    const value = single(p, key);

    if (value) {
      where.push(column + "=?");
      args.push(requireId(Number(value)));
    }
  }

  const status = single(p, "status"),
    language = single(p, "language");

  if (status) {
    if (!["Scheduled", "Cancelled", "Completed"].includes(status))
      throw new AppError("VALIDATION_ERROR", "Choose a valid status.");

    where.push("st.status=?");
    args.push(status);
  }

  if (language) {
    where.push("ml.language_code=?");
    args.push(language);
  }

  const from = single(p, "from"),
    to = single(p, "to");

  if (
    (from && !isMovieDate(from)) ||
    (to && (!isMovieDate(to) || to === "9999-12-31")) ||
    (from && to && from > to)
  )
    throw new AppError("VALIDATION_ERROR", "Choose a valid date interval.");

  const zone =
    options.cinemas.find((v) => v.id === Number(single(p, "cinema")))
      ?.timezone ?? "UTC";

  if (from) {
    where.push("st.starts_at>=?");
    args.push(dayBoundary(from, zone, false));
  }

  if (to) {
    where.push("st.starts_at<?");
    args.push(dayBoundary(to, zone, true));
  }

  const min = single(p, "min"),
    max = single(p, "max");

  const validPrice = /^\d{1,9}(\.\d{1,2})?$/;

  if (
    (min && !validPrice.test(min)) ||
    (max && !validPrice.test(max)) ||
    (min && max && Number(min) > Number(max))
  )
    throw new AppError(
      "VALIDATION_ERROR",
      "Choose a non-negative starting-price range with up to two decimals.",
    );

  const prices = [];

  if (min) {
    prices.push("priceFrom >= CAST(? AS DECIMAL(11,2))");
    args.push(min);
  }

  if (max) {
    prices.push("priceFrom <= CAST(? AS DECIMAL(11,2))");
    args.push(max);
  }

  return {
    where: where.length ? " WHERE " + where.join(" AND ") : "",
    prices: prices.length ? " WHERE " + prices.join(" AND ") : "",
    args,
    order: sortColumns[sort as keyof typeof sortColumns],
    page,
    zone,
  };
}

const pageSize = 20;

export function listSchedule(params: ListParams) {
  return catalogueTransaction(async (c) => {
    const options = await scheduleChoices(c);
    const f = listCriteria(params, options);

    // Price filters and price ordering need offers for every matching screening.
    const pageFirst =
      !f.prices &&
      f.order !== sortColumns.priceAsc &&
      f.order !== sortColumns.priceDesc;

    // Both LIMIT and DISTINCT keep MySQL from merging the same selection
    // into every seat and tariff join.
    const select = pageFirst ? "SELECT" : "SELECT DISTINCT";
    const orderBy = `ORDER BY ${f.order},id`;
    const limit = "LIMIT ? OFFSET ?";

    const data = await rows(
      c,
      `WITH selected AS (
        ${select}
          st.showtime_id id,
          st.starts_at,
          st.status,
          h.hall_id,
          DATE_ADD(
            st.starts_at,
            INTERVAL m.duration_minutes MINUTE
          ) endsAt,
          m.title,
          ml.language_code language,
          c.name cinema,
          c.location,
          c.timezone,
          h.name hall,
          sc.name screen,
          (${openForSales}) openForSales
        FROM showtime st
        JOIN movie_language ml USING(movie_language_id)
        JOIN movie m USING(movie_id)
        JOIN hall h USING(hall_id)
        JOIN cinema c USING(cinema_id)
        JOIN screen_type sc USING(screen_type_id)${f.where}
        ${pageFirst ? `${orderBy} ${limit}` : ""}
      ),
      blocked AS (
        SELECT DISTINCT
          st.id,
          t.seat_id
        FROM selected st
        JOIN booking b ON b.showtime_id=st.id
        JOIN ticket t ON t.booking_id=b.booking_id
        WHERE ${soldTicket} OR (${liveHold})
      ),
      tariff_min AS (
        SELECT
          st.id,
          p.seat_type_id,
          MIN(p.price+p.service_fee) amount
        FROM selected st
        JOIN showtime_price p ON p.showtime_id=st.id
        GROUP BY st.id,p.seat_type_id
      ),
      offers AS (
        SELECT
          st.id,
          MIN(p.amount) priceFrom,
          COUNT(*) available
        FROM selected st
        JOIN seat s
          ON s.hall_id=st.hall_id
          AND s.is_active=1
        JOIN tariff_min p
          ON p.id=st.id
          AND p.seat_type_id=s.seat_type_id
        LEFT JOIN blocked occ
          ON occ.id=st.id
          AND occ.seat_id=s.seat_id
        WHERE occ.id IS NULL
        GROUP BY st.id
      ),
      summary AS (
        SELECT
          s.*,
          o.priceFrom,
          IF(
            s.openForSales,
            COALESCE(o.available,0),
            0
          ) available
        FROM selected s
        LEFT JOIN offers o USING(id)
      )
      SELECT * FROM summary${f.prices}
      ${orderBy}
      ${pageFirst ? "" : limit}`,
      [...f.args, String(pageSize + 1), String((f.page - 1) * pageSize)],
    );

    return {
      options,
      page: f.page,
      zone: f.zone,
      more: data.length > pageSize,
      shows: data.slice(0, pageSize).map((r) => ({
        id: Number(r.id),
        title: String(r.title),
        language: String(r.language),
        cinema: String(r.cinema),
        location: String(r.location),
        hall: String(r.hall),
        screen: String(r.screen),
        timezone: String(r.timezone),
        start: r.starts_at.toISOString() as string,
        end: r.endsAt.toISOString() as string,
        status: String(r.status),
        available: Number(r.available),
        priceFrom: r.priceFrom as string | null,
      })),
    };
  });
}
