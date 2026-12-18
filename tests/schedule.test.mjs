import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as jsxRuntime from "react/jsx-runtime";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./load-module.mjs";
import * as expiry from "../src/server/modules/booking/expiry.mjs";

const base = "src/server/modules/schedule/";
const errors = load("src/server/errors/AppError.ts", {
  "@/shared/contracts/result": load("src/shared/contracts/result.ts"),
});
const validation = load("src/server/modules/movies/movie.validation.ts", { "@/server/errors/AppError": errors });
const time = load("src/shared/screening-time.ts");
const deps = {
  "server-only": {},
  "@/server/errors/AppError": errors,
  "@/server/modules/movies/movie.validation": validation,
};
const common = load(base + "common.ts", { ...deps, "node:crypto": { createHash } });
const availability = load(base + "availability.ts", { "../booking/expiry.mjs": expiry });
const cancellation = load(base + "cancellation.ts", { ...deps, "../booking/expiry.mjs": expiry });
const input = {
  cinemaId: 1,
  movieId: 1,
  hallId: 2,
  languageId: 3,
  duration: 90,
  timezone: "UTC",
  localStart: "2030-07-14T23:30",
};
const show = {
  id: 8,
  hallId: 2,
  languageId: 3,
  startsAt: new Date("2030-07-14T23:30:00Z"),
  endsAt: new Date("2030-07-15T01:00:00Z"),
  status: "Scheduled",
  future: 1,
  ended: 0,
  bookings: 0,
  tickets: 0,
};
const showRevision = (r) =>
  common.revision({
    id: r.id,
    hallId: r.hallId,
    languageId: r.languageId,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    status: r.status,
    bookings: r.bookings,
    tickets: r.tickets,
  });

test("public discovery binds compound filters and distinguishes free, unpriced and sold-out results", async () => {
  const calls = [];
  const instant = new Date("2031-07-14T23:30:00Z");
  const row = { starts_at: instant, endsAt: instant, movieId: 7, capacity: 4, title: "Test", total: 3 };
  const db = { execute: async (sql, args) => {
    calls.push({ sql, args });
    return [[
      { ...row, id: 8, priced: 2, available: 2, priceFrom: "0.00" },
      { ...row, id: 9, priced: 2, available: 0, priceFrom: null },
      { ...row, id: 10, priced: 0, available: 0, priceFrom: null },
    ]];
  }};
  const d = load(base + "discovery.ts", { ...deps, "./availability": availability,
    "./list": fixture().list, "@/server/db/db": { db }, "@/shared/screening-time": time, "@/server/modules/movies/movie.service": {} });
  const f = d.discoveryCriteria({ date: "2030-07-14", cinema: "1", screen: "2", genre: "3", rating: "4",
    language: "uk", min: "0", max: "10.50", page: "2" }, [{ id: 1, timezone: "Europe/Kyiv" }]);
  const { shows } = await d.publicScreenings(f, { movieId: 7 });
  assert.deepEqual(calls[0].args, [7, "4", "3", 1, 2, "uk", "2030-07-13 21:00:00.000", "2030-07-14 21:00:00.000",
    "0", "10.50", "20", "20"]);
  assert.match(calls[0].sql, /EXISTS \(SELECT 1 FROM movie_genre/);
  assert.match(calls[0].sql, /MIN\(p.price\+p.service_fee\)/);
  assert.match(calls[0].sql, /b.created_at>UTC_TIMESTAMP\(3\)-INTERVAL 10 MINUTE/);
  assert.deepEqual(shows.map(s => [s.priceFrom, s.unavailable]), [["0.00", null], [null, "Sold out"], [null, "Tickets not priced yet"]]);
  for (const params of [{ genre: "1e2" }, { rating: ["2","3"] }, { date: "2030-02-30" }, { min: "4", max: "0" }]) {
    assert.throws(() => d.discoveryCriteria(params, []), { code: "VALIDATION_ERROR" });
  }
  await d.publicScreenings(d.discoveryCriteria({}, []), { movieId: 7, showtimeId: 9 });
  assert.match(calls[1].sql, /ml.movie_id=\? AND st.showtime_id=\?/);
  assert.deepEqual(calls[1].args, [7, 9, "1", "0"]);
});

// Interpret the expected statements with an in-memory hall mutex. Unknown SQL fails closed.
function fixture({ record = show, override = () => undefined } = {}) {
  const calls = [],
    slots = [],
    queues = new Map();
  let next = 0;
  const db = {
    getConnection: async () => {
      const connection = ++next,
        unlock = [],
        held = new Set(),
        pending = [];
      async function run(statement, args = []) {
        const sql = statement.replace(/\s+/g, " ").trim();
        calls.push({ connection, sql, args });
        const custom = override(sql, args);
        if (custom !== undefined) return [custom];
        if (sql.startsWith("SET TRANSACTION")) return [[]];
        if (sql.startsWith("SELECT st.showtime_id id,")) return [[record]];
        if (
          /^SELECT (movie_id|movie_language_id|cinema_id|showtime_id) FROM (movie|movie_language|hall|cinema|showtime) WHERE/.test(
            sql,
          )
        )
          return [[{ movie_id: 1, cinema_id: 1, showtime_id: 8 }]];
        if (sql.startsWith("SELECT hall_id FROM hall WHERE hall_id=? FOR UPDATE")) {
          const hall = args[0],
            previous = queues.get(hall);
          queues.set(hall, new Promise((resolve) => unlock.push(resolve)));
          await previous;
          held.add(hall);
          return [[{ hall_id: hall }]];
        }
        if (sql.startsWith("SELECT c.timezone")) return [[{ timezone: "UTC", duration: 90 }]];
        if (sql.startsWith("SELECT CAST(")) return [[{ future: 1 }]];
        if (sql.startsWith("SELECT m.title FROM showtime")) {
          const [hall, , start, , duration] = args;
          assert.ok(held.has(hall), "overlap check must follow hall lock");
          assert.match(sql, /\? < DATE_ADD\(st.starts_at,INTERVAL m.duration_minutes MINUTE\)/);
          assert.match(sql, /st.starts_at < DATE_ADD/);
          const first = Date.parse(start.replace(" ", "T") + "Z");
          return [slots.filter((s) => s.hall === hall && first < s.end && first + duration * 60000 > s.start)];
        }
        if (sql.startsWith("INSERT INTO showtime (")) {
          const [, hall, start] = args,
            first = Date.parse(start.replace(" ", "T") + "Z");
          pending.push({ hall, start: first, end: first + 90 * 60000, title: "Existing movie" });
          return [{ insertId: connection }];
        }
        if (sql.startsWith("SELECT DISTINCT t.seat_type_id")) return [[{ id: 2, name: "Standard" }]];
        if (sql.startsWith("SELECT category_id id")) return [[{ id: 4, name: "Adult" }]];
        if (sql.startsWith("SELECT p.seat_type_id")) return [[]];
        if (/^(INSERT INTO showtime_price|DELETE FROM showtime_price)/.test(sql)) return [{ affectedRows: 1 }];
        throw Error("Unexpected test statement: " + sql);
      }
      return {
        execute: run,
        query: run,
        beginTransaction: async () => {},
        commit: async () => {
          slots.push(...pending);
          calls.push({ connection, sql: "commit" });
        },
        rollback: async () => calls.push({ connection, sql: "rollback" }),
        release: () => {
          unlock.forEach((fn) => fn());
          calls.push({ connection, sql: "release" });
        },
      };
    },
  };
  const tx = load("src/server/db/catalogue-transaction.ts", { ...deps, "./db": { db } });
  const imports = {
    ...deps,
    "@/server/db/catalogue-transaction": tx,
    "./common": common,
    "./cancellation": cancellation,
    "@/shared/screening-time": time,
  };
  const venues = load(base + "venues.ts", imports);
  const repository = load(base + "showtime.repository.ts", { ...imports, "./venues": venues });
  const service = load(base + "showtime.service.ts", { ...imports, "./showtime.repository": repository });
  const list = load(base + "list.ts", { ...imports, "./availability": availability, "./showtime.repository": repository });
  return { service, venues, list, calls, slots };
}
test("local scheduling preserves milliseconds and rejects invalid zones, skipped and repeated wall times", () => {
  assert.equal(time.resolveLocal("2030-07-14T23:30", "UTC"), "2030-07-14T23:30:00.000Z");
  assert.equal(time.resolveLocal("2026-07-01T10:00:13.21", "Asia/Kathmandu"), "2026-07-01T04:15:13.210Z");
  assert.throws(() => time.resolveLocal("2026-03-08T02:30", "America/New_York"), /skips/);
  assert.throws(() => time.resolveLocal("2026-11-01T01:30", "America/New_York"), /repeats/);
  assert.throws(() => time.resolveLocal("2026-02-29T12:00", "UTC"), /calendar/);
  assert.equal(time.validZone("+03:00"), false);
});
test("two competing creates serialize, touching cross-midnight slots and different halls succeed", async () => {
  const { service, calls, slots } = fixture();
  const results = await Promise.allSettled([service.saveSlot(null, "", input), service.saveSlot(null, "", input)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(results.find((r) => r.status === "rejected").reason.code, "SHOWTIME_CONFLICT");
  await service.saveSlot(null, "", { ...input, localStart: "2030-07-15T01:00" });
  await service.saveSlot(null, "", { ...input, hallId: 7 });
  assert.equal(slots.length, 3);
  assert.equal(calls.filter((c) => c.sql === "rollback").length, 1);
  assert.equal(calls.filter((c) => c.sql.includes("SET TRANSACTION ISOLATION LEVEL READ COMMITTED")).length, 4);
  const locks = calls
    .filter((c) => c.connection === 1 && /FOR (SHARE|UPDATE)$/.test(c.sql))
    .map((c) => c.sql.split(" FROM ")[1].split(" ")[0]);
  assert.deepEqual(locks, ["movie", "movie_language", "cinema", "hall"]);
});
test("inactive parents, changed duration, stale revision, past slots and every ticket status prevent slot writes", async () => {
  for (const [prefix, reply, code] of [
    ["SELECT c.timezone", [], "CONFLICT"],
    ["SELECT c.timezone", [{ timezone: "UTC", duration: 120 }], "CONFLICT"],
    ["SELECT CAST(", [{ future: 0 }], "VALIDATION_ERROR"],
  ]) {
    const { service, slots } = fixture({ override: (sql) => (sql.startsWith(prefix) ? reply : undefined) });
    await assert.rejects(service.saveSlot(null, "", input), { code });
    assert.equal(slots.length, 0);
  }
  for (const [record, expected, code] of [
    [show, "old", "CONFLICT"],
    [{ ...show, tickets: 1 }, null, "RECORD_IN_USE"],
    [{ ...show, status: "Cancelled" }, null, "CONFLICT"],
  ]) {
    const { service, calls } = fixture({ record });
    await assert.rejects(service.saveSlot(8, expected ?? showRevision(record), input), { code });
    assert.ok(!calls.some((c) => c.sql.startsWith("UPDATE showtime")));
  }
});
test("filters bind compound criteria, local half-open DST dates, literal wildcards and zero price", () => {
  const { list } = fixture(),
    options = { cinemas: [{ id: 5, timezone: "America/New_York" }] };
  const f = list.listCriteria(
    {
      q: "50%_!",
      cinema: "5",
      hall: "2",
      screen: "3",
      language: "en",
      status: "Scheduled",
      from: "2026-03-08",
      to: "2026-03-08",
      min: "0",
      max: "4.50",
      sort: "priceDesc",
    },
    options,
  );
  assert.deepEqual(f.args, [
    "%50!%!_!!%",
    5,
    2,
    3,
    "Scheduled",
    "en",
    "2026-03-08 05:00:00.000",
    "2026-03-09 04:00:00.000",
    "0",
    "4.50",
  ]);
  assert.match(f.order, /priceFrom IS NULL, priceFrom DESC/);
  for (const params of [
    { page: "-1" },
    { sort: "constructor" },
    { match: "x" },
    { from: "2026-02-30" },
    { min: "10", max: "0" },
    { q: ["x", "y"] },
  ])
    assert.throws(() => list.listCriteria(params, options), { code: "VALIDATION_ERROR" });
});
test("list derives minimum combined price only for selectable types; missing fees never become a free tariff", async () => {
  const { list, calls } = fixture({
    override: (sql) => {
      if (sql.startsWith("WITH selected"))
        return [{ ...show, language: "uk", starts_at: show.startsAt, priceFrom: null, available: 0 }];
      if (/^(SELECT h.hall_id|SELECT ml.movie_language_id|SELECT cinema_id id)/.test(sql)) return [];
    },
  });
  const data = await list.listSchedule({});
  assert.equal(data.shows[0].priceFrom, null);
  const sql = calls.find((c) => c.sql.startsWith("WITH selected")).sql;
  assert.match(sql, /MIN\(p.price\+p.service_fee\)/);
  assert.match(sql, /COUNT\(DISTINCT f.seat_id\)/);
  assert.match(sql, /NOT EXISTS .*b.showtime_id=st.id AND t.seat_id=s.seat_id/);
  assert.match(sql, /LEFT JOIN offers/);
});
test("tariffs validate both decimals, reject stale matrix and duplicate keys, and only write current prices", async () => {
  const { service, calls } = fixture();
  const r = showRevision(show),
    p = common.revision([r, [{ id: 2, name: "Standard" }], [{ id: 4, name: "Adult" }], []]);
  const cell = { seatTypeId: 2, categoryId: 4, price: "0.00", fee: "99999999.99" };
  await service.savePrices(8, r, p, [cell]);
  const saved = calls.find((c) => c.sql.startsWith("INSERT INTO showtime_price"));
  assert.deepEqual(saved.args, [8, 2, 4, "0.00", "99999999.99", "0.00", "99999999.99"]);
  assert.ok(
    calls.findIndex((c) => c.sql.includes("FROM showtime WHERE showtime_id=? FOR UPDATE")) < calls.indexOf(saved),
  );
  for (const invalid of [
    { ...cell, fee: "1.001" },
    { ...cell, price: "100000000.00" },
    { ...cell, price: null },
    { ...cell, categoryId: 99 },
  ])
    await assert.rejects(service.savePrices(8, r, p, [invalid]), { code: "VALIDATION_ERROR" });
  await assert.rejects(service.savePrices(8, r, p, [cell, cell]), { code: "VALIDATION_ERROR" });
  await assert.rejects(service.savePrices(8, r, "outdated", [cell]), { code: "CONFLICT" });
  await service.savePrices(8, r, p, [{ ...cell, price: null, fee: null }]);
  assert.ok(!calls.some((c) => c.sql.startsWith("UPDATE ticket")));
});
test("moving an unbooked screening locks both halls in order, validates the selected parents and excludes its own slot", async () => {
  const { service, calls } = fixture({
    override: (sql, args) => {
      if (sql.startsWith("SELECT c.timezone")) {
        assert.deepEqual(args, [3, 1, 1, 1]);
        return [{ timezone: "UTC", duration: 90 }];
      }
      if (sql.startsWith("UPDATE showtime SET movie_language_id")) return { affectedRows: 1 };
    },
  });
  assert.equal(await service.saveSlot(8, showRevision(show), { ...input, hallId: 1 }), 8);
  assert.deepEqual(
    calls.filter((c) => c.sql === "SELECT hall_id FROM hall WHERE hall_id=? FOR UPDATE").map((c) => c.args[0]),
    [1, 2],
  );
  assert.equal(calls.find((c) => c.sql.startsWith("SELECT m.title FROM showtime")).args[1], 8);
  assert.match(calls.find((c) => c.sql.startsWith("UPDATE showtime")).sql, /WHERE showtime_id=\?/);
});

test("deletion requires a future, unbooked screening and completion requires its end", async () => {
  for (const [record, op, code] of [
    [{ ...show, bookings: 1 }, "delete", "RECORD_IN_USE"],
    [show, "complete", "VALIDATION_ERROR"],
    [{ ...show, status: "Completed" }, "cancel", "CONFLICT"],
  ]) {
    const { service, calls } = fixture({ record });
    await assert.rejects(service.transition(8, showRevision(record), op), { code });
    assert.ok(calls.some((c) => c.sql === "rollback"));
  }
});
test("row insert is atomic, duplicate seats and layout history return actionable conflicts", async () => {
  const form = new FormData();
  for (const [k, v] of Object.entries({ hall: "2", row: "A", number: "1", through: "3", type: "5", active: "on" }))
    form.set(k, v);
  for (const outcome of ["saved", "duplicate", "history"]) {
    const { venues, calls } = fixture({
      override: (sql, args) => {
        if (sql.startsWith("SELECT showtime_id FROM showtime WHERE hall_id")) return [];
        if (sql.startsWith("SELECT 1 FROM showtime")) return outcome === "history" ? [{}] : [];
        if (sql.startsWith("INSERT INTO seat ")) {
          assert.deepEqual(
            args[0].map((r) => r[2]),
            [1, 2, 3],
          );
          if (outcome === "duplicate") throw Object.assign(Error(), { code: "ER_DUP_ENTRY" });
          return { insertId: 25 };
        }
      },
    });
    const result = venues.changeVenue("seat", null, "", form, false);
    if (outcome === "saved") assert.equal(await result, 25);
    else await assert.rejects(result, { code: outcome === "duplicate" ? "ALREADY_EXISTS" : "RECORD_IN_USE" });
    assert.equal(
      calls.some((c) => c.sql === "commit"),
      outcome === "saved",
    );
  }
});
test("each schedule action authorizes before reaching a repository or invalidating paths", async () => {
  const actions = load("src/features/showtimes/admin.actions.ts", {
    "next/cache": {},
    "@/server/modules/auth": {
      requireAdmin: async () => {
        throw new errors.AppError("FORBIDDEN", "Administrator required.");
      },
    },
    "@/server/errors/handleError": { handleError: (e) => e.toResponse() },
    "@/server/modules/schedule/venues": {},
    "@/server/modules/schedule/showtime.service": {},
  });
  for (const action of Object.values(actions)) assert.equal((await action()).error.code, "FORBIDDEN");
});

test("cinema deactivation checks running shows, cancels future sales before the parent write and rolls back a late failure", async () => {
  const cinema = {
    id: 1,
    name: "Central",
    location: "Lviv",
    address: "Main 1",
    timezone: "UTC",
    phone: "",
    email: "",
    active: true,
  };
  const form = new FormData();
  for (const key of ["name", "location", "address", "timezone", "phone", "email"]) form.set(key, cinema[key]);
  for (const scenario of ["success", "running", "late failure", "referenced delete"]) {
    const { venues, calls } = fixture({
      override: (sql) => {
        if (sql.startsWith("SELECT cinema_id id,")) return [cinema];
        if (sql.startsWith("SELECT hall_id FROM hall WHERE cinema_id")) return [{ hall_id: 2 }];
        if (
          sql.startsWith("SELECT showtime_id FROM showtime WHERE hall_id") ||
          sql.startsWith("SELECT showtime_id FROM showtime WHERE showtime_id IN")
        )
          return [{ showtime_id: 8 }];
        if (sql.startsWith("SELECT UTC_TIMESTAMP")) return [{ cutoff: new Date("2030-07-14T01:00Z") }];
        if (sql.startsWith("SELECT 1 FROM showtime st")) return scenario === "running" ? [{}] : [];
        if (sql.startsWith("SELECT booking_id")) return [{ booking_id: 9 }];
        if (sql.startsWith("UPDATE ticket") && scenario === "late failure") throw Error("ticket write failed");
        if (sql.startsWith("UPDATE ")) return { affectedRows: 1 };
        if (sql.startsWith("DELETE FROM cinema")) throw Object.assign(Error(), { code: "ER_ROW_IS_REFERENCED_2" });
      },
    });
    const result = venues.changeVenue(
      "cinema",
      1,
      common.revision(cinema),
      form,
      scenario === "referenced delete",
    );
    if (scenario === "success") {
      await result;
      assert.deepEqual(
        calls.filter((c) => c.sql.startsWith("UPDATE ")).map((c) => c.sql.split(" ")[1]),
        ["showtime", "booking", "ticket", "cinema"],
      );
      assert.match(calls.find((c) => c.sql.startsWith("UPDATE booking")).sql, /status='Pending'/);
    } else {
      await assert.rejects(
        result,
        scenario === "late failure" ? /ticket write failed/ : { code: "RECORD_IN_USE" },
      );
      assert.ok(calls.some((c) => c.sql === "rollback"));
      assert.ok(!calls.some((c) => c.sql.startsWith("UPDATE cinema")));
    }
  }
});

test("the rendered matrix distinguishes an absent offer, a free ticket and the exact sum of price and fee", () => {
  const { TariffMatrix } = load("src/features/showtimes/components/TariffMatrix.tsx", {
    "react/jsx-runtime": jsxRuntime,
    react: React,
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "../admin.actions": {},
    "./useScheduleMutation": { useScheduleMutation: () => ({}) },
    "./AdminFields": {
      Field: ({ label, children }) => React.createElement("label", {}, label, children),
      FormError: () => null,
    },
  });
  const matrix = {
    types: [{ id: 2, name: "Standard" }],
    unusedTypes: [],
    categories: [
      { id: 1, name: "Adult" },
      { id: 2, name: "Child" },
      { id: 3, name: "Student" },
    ],
    tariffs: [
      { seatTypeId: 2, categoryId: 1, price: "0.10", fee: "0.20" },
      { seatTypeId: 2, categoryId: 2, price: "0.00", fee: "0.00" },
    ],
  };
  const html = renderToStaticMarkup(React.createElement(TariffMatrix, { show, matrix }));
  assert.match(html, /Total 0\.30/);
  assert.match(html, /Total 0\.00/);
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 3);
  assert.equal((html.match(/checked=""/g) ?? []).length, 2);
});
