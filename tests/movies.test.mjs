import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./load-module.mjs";
import * as expiry from "../src/server/modules/booking/expiry.mjs";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";


const movies = "src/server/modules/movies/";
const sharedResult = load("src/shared/contracts/result.ts");
const errors = load("src/server/errors/AppError.ts", { "@/shared/contracts/result": sharedResult });
const { AppError } = errors;
const errorHandler = load("src/server/errors/handleError.ts", {
  "./AppError": errors, "@/shared/contracts/result": sharedResult,
});
const validation = load(movies + "movie.validation.ts", { "@/server/errors/AppError": errors });
const filters = load(movies + "movie.filters.ts", {
  "@/server/errors/AppError": errors, "./movie.validation": validation,
});
const dto = load(movies + "movie.dto.ts");
const movie = {
  title: "Test movie", description: "Test description", durationMinutes: 100,
  releaseDate: "2024-02-29", ageRatingId: 2, genreIds: [1, 3],
  languageCodes: ["uk"], countryCodes: ["UA"], posterUrl: null, trailerUrl: null,
};

function repository(db) {
  return load(movies + "movie.repository.ts", {
    "../schedule/availability": load("src/server/modules/schedule/availability.ts", { "../booking/expiry.mjs": expiry }), "server-only": {}, "../../db/db": { db }, "./movie.filters": filters, "@/server/errors/AppError": errors,
  }).movieRepository;
}

test("public collections constrain visibility in SQL and direct detail binds its movie ID", async () => {
  const calls = [];
  const repo = repository({ execute: async (sql, args) => { calls.push({ sql, args }); return [[{ total: 0, movie_id: null }]]; } });
  for (const collection of ["all", "now-playing", "coming-soon"]) {
    await repo.listMovies(filters.parseMovieFilters({}), { collection });
  }
  await repo.listMovies(filters.parseMovieFilters({}), { collection: "all", movieId: 37 });
  for (const { sql } of calls) assert.match(sql, /visible\.is_active=1/);
  assert.doesNotMatch(calls[0].sql, /UTC_DATE/);
  assert.match(calls[1].sql, /release_date <= UTC_DATE\(\)/);
  assert.match(calls[1].sql, /p.showtime_id=st.showtime_id/);
  assert.match(calls[2].sql, /release_date > UTC_DATE\(\)/);
  assert.match(calls[3].sql, /m.description/);
  assert.equal(calls[3].args[0], 37);
});

test("movie validation rejects malformed payloads and reports invalid fields together", () => {
  for (const input of [null, [], 42]) {
    assert.throws(() => validation.validateMovie(input), { code: "VALIDATION_ERROR" });
  }
  for (const changes of [
    { durationMinutes: 0 }, { durationMinutes: 601 }, { durationMinutes: 4.5 },
    { title: " " }, { title: "a".repeat(256) }, { description: "🍿".repeat(16384) },
    { ageRatingId: 2 ** 32 }, { genreIds: [null, 1] }, { genreIds: [] },
    { releaseDate: "2025-02-29" }, { releaseDate: "0000-01-01" },
    { countryCodes: "UA" }, { languageCodes: [null] }, { countryCodes: [] },
    { languageCodes: ["en-US"] }, { posterUrl: "https://example.test/" + "a".repeat(500) },
    { trailerUrl: "file:///movie" }, { posterUrl: "https://bad url" },
    { title: null, description: [], ageRatingId: "2", durationMinutes: "100" },
  ]) {
    assert.throws(() => validation.validateMovie({ ...movie, ...changes }), error =>
      error.code === "VALIDATION_ERROR" && Object.keys(changes).every(key => error.fieldErrors[key]));
  }
  assert.deepEqual(validation.validateMovie({
    ...movie, title: " Test movie ", genreIds: [1, 1, 3],
    countryCodes: ["ua", "UA"], languageCodes: ["UK", " uk "], posterUrl: "  ",
  }), movie);
});

function guards(role) {
  return load("src/server/modules/auth/auth.guards.ts", {
    "next/headers": { headers: async () => ({}) }, "@/server/errors/AppError": errors,
    "./auth": { auth: { api: { getSession: async () => role ? { user: { role } } : null } } },
  });
}
function actions(role, movieService, paths = []) {
  return load("src/features/movies/movie.actions.ts", {
    "@/server/modules/auth": guards(role), "@/server/errors/handleError": errorHandler,
    "@/server/modules/movies": { movieService }, "next/cache": { revalidatePath: path => paths.push(path) },
  });
}

test("guest and client cannot look up admin options or create; admin cannot use client guard", async () => {
  for (const [role, code] of [[null, "UNAUTHENTICATED"], ["client", "FORBIDDEN"]]) {
    const action = actions(role, {});
    assert.equal((await action.insertMovie(movie)).error.code, code);
    assert.equal((await action.getMovieParams()).error.code, code);
  }
  await assert.rejects(guards("admin").requireClient(), { code: "FORBIDDEN" });
});

function creation({ missingGenre = false, failInsert, dbCode, failCommit, loadDirectory } = {}) {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push("begin"),
    commit: async () => {
      calls.push("commit");
      if (failCommit) throw Error("acknowledgement lost");
    },
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release"),
    async execute(sql) {
      if (sql.startsWith("SELECT age_rating_id")) return [[{ age_rating_id: 2 }]];
      assert.match(sql, /INSERT INTO movie \(/);
      calls.push("movie");
      return [{ insertId: 71 }];
    },
    async query(sql) {
      if (sql.startsWith("SELECT genre_id")) return [missingGenre ? [] : [{ genre_id: 1 }, { genre_id: 3 }]];
      const table = /INSERT INTO (\w+)/.exec(sql)[1];
      calls.push(table);
      if (failInsert === table) throw Object.assign(new Error("private driver diagnostic"), { code: dbCode });
      return [{}];
    },
  };
  const db = { getConnection: async () => { calls.push("acquire"); return connection; } };
  const movieService = load(movies + "movie.service.ts", {
    "@/features/movies/catalog": load("src/features/movies/catalog.ts"), "./movie.dto": dto, "./movie.repository": { movieRepository: repository(db) },
    "./movie.filters": filters, "./movie.validation": validation, "@/server/errors/AppError": errors,
    "@/shared/movie-code-directory": { loadCodeDirectory: loadDirectory ?? (async kind => kind === "countries" ? { UA: {} } : { uk: {} }) },
  }).movieService;
  const paths = [];
  return { action: actions("admin", movieService, paths), calls, paths };
}

test("commit and release precede a successful result and invalidation", async () => {
  const { action, calls, paths } = creation();
  assert.deepEqual(await action.insertMovie(movie), { ok: true, data: { movieId: 71 } });
  assert.deepEqual(calls, ["acquire", "begin", "movie", "movie_genre", "movie_language", "movie_country", "commit", "release"]);
  assert.deepEqual(paths, ["/admin/movies", "/admin/showtimes", "/", "/movies"]);
});

test("unknown codes and directory outages fail before acquiring a connection", async () => {
  const unknown = creation();
  const result = await unknown.action.insertMovie({ ...movie, languageCodes: ["ua"], countryCodes: ["ZZ"] });
  assert.equal(result.error.code, "VALIDATION_ERROR");
  assert.deepEqual(Object.keys(result.error.fieldErrors).sort(), ["countryCodes", "languageCodes"]);
  const outage = creation({ loadDirectory: async () => { throw Error("offline"); } });
  assert.equal((await outage.action.insertMovie(movie)).error.code, "SERVICE_UNAVAILABLE");
  assert.deepEqual([...unknown.calls, ...outage.calls], []);
});

test("stale references or a late child write failure roll back and release without success", async () => {
  const stale = creation({ missingGenre: true });
  const conflict = await stale.action.insertMovie(movie);
  assert.equal(conflict.error.code, "CONFLICT");
  assert.ok(conflict.error.fieldErrors.genreIds);
  assert.deepEqual(stale.calls, ["acquire", "begin", "rollback", "release"]);
  const late = creation({ failInsert: "movie_country" });
  const failure = await late.action.insertMovie(movie);
  assert.equal(failure.error.code, "INTERNAL_ERROR");
  assert.doesNotMatch(failure.error.message, /private driver/);
  assert.deepEqual(late.calls.slice(-3), ["movie_country", "rollback", "release"]);
  assert.deepEqual([...stale.paths, ...late.paths], []);
});

test("constraint conflicts and uncertain commits give actionable results", async () => {
  const err = creation({ failInsert: "movie_genre", dbCode: "ER_NO_REFERENCED_ROW_2" });
  assert.equal((await err.action.insertMovie(movie)).error.code, "CONFLICT");
  const lost = creation({ failCommit: true });
  assert.match((await lost.action.insertMovie(movie)).error.message, /Check the movie list/);
  assert.deepEqual(lost.paths, []);
});

test("filters reject invalid ranges, sort keys, modes, IDs and page numbers", () => {
  for (const params of [{ sort: "constructor" }, { sort: "arbitrary" }, { match: "other" },
    { genre: ["0"] }, { rating: "2.5" }, { min: "20", max: "1" },
    { from: "2026-03-01", to: "2026-02-07" }, { to: "2026-02-29" },
    { q: ["first", "second"] }, { page: "-1" }, { page: "123456789012345" }]) {
    assert.throws(() => filters.parseMovieFilters(params), { code: "VALIDATION_ERROR" });
  }
});

test("list binds literal wildcards and combines filters, preserving total on an empty page", async () => {
  let statement, bound;
  const repo = repository({ execute: async (sql, args) => {
    statement = sql; bound = args;
    return [[{ total: 3, movie_id: null }]];
  } });
  const result = await repo.listAdminMovies(filters.parseMovieFilters({
    q: "  50%!_  ", genre: ["2", "7", "2"], rating: "4", from: "2024-01-01",
    min: "0", max: "180", sort: "releaseDesc", page: "2",
  }));
  assert.deepEqual(result, { rows: [], total: 3 });
  assert.match(statement, /LIKE \? ESCAPE '!'/);
  assert.match(statement, /EXISTS .*genre_id IN \(\?, \?\)/);
  assert.match(statement, /ORDER BY m.release_date DESC, m.movie_id ASC/);
  assert.deepEqual(bound, ["%50!%!!!_%", 2, 7, 4, "2024-01-01", 0, 180, "20", "20"]);
  await repo.listAdminMovies(filters.parseMovieFilters({ match: "exact", q: "A_B" }));
  assert.match(statement, /m.title = \?/);
  assert.deepEqual(bound, ["A_B", "20", "0"]);
});

test("list DTO preserves dates, nullable media, language states and legacy codes", () => {
  const row = { movie_id: 7, title: "Movie", duration_minutes: 80, release_date: "2024-02-29",
    genres: ["Drama"], age_rating: "PG", poster_url: null, trailer_url: null,
    languages: [{ code: "uk", active: 1 }, { code: "ua", active: 0 }], countries: ["UA"] };
  const mapped = dto.adminMovieDTO(row);
  assert.deepEqual(dto.adminMovieDTO({
    ...row, genres: JSON.stringify(row.genres), languages: JSON.stringify(row.languages),
    countries: JSON.stringify(row.countries),
  }), mapped);
  assert.equal(mapped.releaseDate, "2024-02-29");
  assert.equal(mapped.posterUrl, null);
  assert.deepEqual(mapped.languages, [{ code: "ua", active: false }, { code: "uk", active: true }]);
});

// Exercise the actual form submission callback. Child widgets and navigation
// are inert; no browser, network request, Next server or DB is started.
function formSubmission(insertMovie) {
  const notices = [], fieldErrors = [], destinations = [];
  const deps = Object.fromEntries([
    "button", "combobox", "field", "FormField", "input", "input-group", "textarea", "calendar", "popover",
  ].map(name => ["@/components/ui/" + name, {}]));
  const { MovieForm } = load("src/features/movies/components/MovieForm.tsx", {
    ...deps, "./GenreSelect": {}, "lucide-react": {}, "@/lib/utils": {}, "react/jsx-runtime": jsxRuntime,
    react: { useEffect: () => {}, useRef: current => ({ current }), useState: initial => [initial, () => {}] },
    "date-fns": { format: () => movie.releaseDate },
    "next/navigation": { useRouter: () => ({ replace: path => destinations.push(path) }) },
    "react-hook-form": { useForm: () => ({
      handleSubmit: fn => fn, register: () => ({}), formState: { errors: {} },
      clearErrors: () => {}, setError: (field, error) => fieldErrors.push([field, error.message]),
    }) },
    swr: { useSWRConfig: () => ({ mutate: async () => {} }) },
    "../hooks/useMovieParams": { useMovieParams: () => ({ data: { ageRatings: [], genres: [] } }) },
    "../hooks/useCountriesLanguages": { useGetCountries: () => ({}), useGetLanguages: () => ({}) },
    "@/components/ui/toast": { toast: { add: item => notices.push(item.type) } },
    "../movie.actions": { insertMovie },
  });
  return { submit: MovieForm().props.onSubmit, notices, fieldErrors, destinations };
}

test("fulfilled failures and network errors keep the form open without a success toast", async () => {
  const form = formSubmission(async () => ({
    ok: false, error: new AppError("VALIDATION_ERROR", "Check movie", { title: "Required" }).toResponse(),
  }));
  await form.submit(movie);
  assert.deepEqual(form.notices, ["error"]);
  assert.deepEqual(form.fieldErrors, [["title", "Required"], ["root.server", "Check movie"]]);
  assert.deepEqual(form.destinations, []);
  const network = formSubmission(async () => { throw Error("offline"); });
  await network.submit(movie);
  assert.deepEqual(network.notices, ["error"]);
  assert.match(network.fieldErrors[0][1], /Check the movie list/);
  assert.deepEqual(network.destinations, []);
});

test("repeated submit during save sends once and announces success after confirmation", async () => {
  let finish, saves = 0;
  const form = formSubmission(() => { saves++; return new Promise(resolve => { finish = resolve; }); });
  const pending = form.submit(movie);
  await form.submit(movie);
  assert.equal(saves, 1);
  assert.deepEqual(form.notices, []);
  finish({ ok: true, data: { movieId: 4 } });
  await pending;
  assert.deepEqual(form.notices, ["success"]);
  assert.deepEqual(form.destinations, ["/admin/movies"]);
  await form.submit(movie);
  assert.equal(saves, 1);
});

test("movie removal toasts distinguish deletion, withdrawal, rejection and a lost response", async t => {
  const notices = [], destinations = [];
  const actions = [
    async () => ({ ok: true, data: "deleted" }),
    async () => ({ ok: true, data: "withdrawn" }),
    async () => ({ ok: false, error: { message: "Reload the movie before retrying." } }),
    async () => { throw Error("offline"); },
  ];
  globalThis.window = { confirm: () => true };
  t.after(() => { delete globalThis.window; });
  let actionIndex = 0;
  const { RemoveMovie } = load("src/features/movies/components/RemoveMovie.tsx", {
    react: { useRef: current => ({ current }), useState: initial => [initial, () => {}] },
    "react/jsx-runtime": jsxRuntime,
    "next/navigation": { useRouter: () => ({ replace: path => destinations.push(path) }) },
    swr: { useSWRConfig: () => ({ mutate: async () => {} }) },
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/toast": { toast: { add: item => notices.push(item) } },
    "../movie-editor.actions": { deleteMovie: () => actions[actionIndex++]() },
  });
  for (let attempt = 0; attempt < actions.length; attempt++) {
    const section = RemoveMovie({ movie: { id: 1, revision: "saved", values: movie } });
    await section.props.children[0].props.onClick();
  }
  assert.deepEqual(notices.map(item => item.type), ["success", "info", "error", "error"]);
  assert.match(notices[0].title, /Test movie.*deleted/);
  assert.match(notices[1].title, /Test movie.*withdrawn/);
  assert.match(notices[1].description, /kept.*screenings/);
  assert.equal(notices[2].title, "Reload the movie before retrying.");
  assert.match(notices[3].title, /Could not confirm removal/);
  assert.deepEqual(destinations, ["/admin/movies", "/admin/movies"]);
});

test("admin list renders saved labels, inactive versions and links that preserve filters", async () => {
  const page = load("app/admin/movies/page.tsx", {
    "react/jsx-runtime": jsxRuntime, "next/link": { default: "a" },
    "@/server/modules/auth": guards("admin"), "@/server/errors/handleError": errorHandler,
    "@/server/errors/AppError": errors, "@/server/modules/movies/movie.filters": filters,
    "@/features/movies/components/MovieFilters": { MovieFilters: () => null },
    "@/features/movies/components/MoviePoster": { MoviePoster: () => null },
    "@/server/modules/movies": { movieService: {
      getMovieParams: async () => ({ genres: [], ageRatings: [] }),
      listAdminMovies: async params => ({
        movies: params.q ? [{
          id: 8, title: "Test premiere", releaseDate: "2026-10-10", duration: 100,
          ageRating: "PG", posterUrl: null, genres: ["Drama"], countries: ["UA"],
          languages: [{ code: "uk", active: false }],
        }] : [],
        total: params.q ? 21 : 0, page: 1,
      }),
    } },
  }).default;
  const html = renderToStaticMarkup(await page({ searchParams: Promise.resolve({ q: "premiere", genre: ["2", "7"] }) }));
  for (const label of ["Test premiere", "100 min", "PG", "Drama", "Ukrainian (inactive)", "Ukraine", "Page 1 of 2"]) {
    assert.ok(html.includes(label), label);
  }
  assert.match(html, /q=premiere&amp;genre=2&amp;genre=7&amp;page=2/);
  const empty = renderToStaticMarkup(await page({ searchParams: Promise.resolve({}) }));
  assert.match(empty, /The repertoire is empty/);
  const filtered = renderToStaticMarkup(await page({ searchParams: Promise.resolve({ min: "100" }) }));
  assert.match(filtered, /No movies match these filters/);
});

function editorFixture({ shows = [], fail = "", directory } = {}) {
  const calls = [];
  const languages = [
    { movie_language_id: 11, language_code: "en-US", is_active: 1 },
    { movie_language_id: 12, language_code: "uk", is_active: 0 },
  ];
  async function sql(statement, args) {
    calls.push([statement, args]);
    if (fail && statement.includes(fail)) throw Error("simulated failure");
    if (statement.includes("FROM movie WHERE") && statement.startsWith("SELECT")) return [[{
      title: movie.title, description: movie.description, duration_minutes: 100, age_rating_id: 2,
      release_date: movie.releaseDate, poster_url: null, trailer_url: null,
    }]];
    if (statement.startsWith("SELECT movie_language_id")) return [languages];
    if (statement.startsWith("SELECT genre_id")) return [[{ genre_id: 1 }]];
    if (statement.startsWith("SELECT country_code")) return [[{ country_code: "UA" }]];
    if (statement.startsWith("SELECT DISTINCT hall_id")) return [shows.map(s => ({ hall_id: s.hall_id }))];
    if (statement.startsWith("SELECT showtime_id FROM showtime")) return [shows.filter(s => s.future && s.status === "Scheduled")];
    if (statement.startsWith("SELECT showtime_id,")) return [shows];
    if (statement.startsWith("SELECT booking_id")) return [[{ booking_id: 9 }]];
    return [[]];
  }
  const connection = { execute: sql, query: sql, beginTransaction: async () => calls.push(["begin"]),
    rollback: async () => calls.push(["rollback"]), commit: async () => calls.push(["commit"]),
    release: () => calls.push(["release"]) };
  const transaction = load("src/server/db/catalogue-transaction.ts", {
    "server-only": {}, "./db": { db: { getConnection: async () => connection } }, "@/server/errors/AppError": errors,
  });
  const editor = load(movies + "movie.editor.ts", {
    "@/server/modules/schedule/cancellation": load("src/server/modules/schedule/cancellation.ts", { "server-only": {}, "../booking/expiry.mjs": expiry }),
    "server-only": {}, "node:crypto": { createHash }, "@/server/errors/AppError": errors,
    "@/server/db/catalogue-transaction": transaction, "./movie.validation": validation,
    "@/shared/movie-code-directory": { loadCodeDirectory: directory ?? (() => { throw Error("offline"); }) },
  });
  return { editor, calls };
}

test("edit retains legacy codes and reactivates existing version IDs during lookup outage", async () => {
  const { editor, calls } = editorFixture();
  const data = await editor.getMovieEditor(1);
  assert.deepEqual(validation.validateMovie({ ...data.values, languageCodes: [] }, data.versions.map(v => ({ ...v, active: false }))).languageCodes, []);
  await editor.editMovie(1, data.revision, { ...data.values, title: "New title", languageCodes: ["en-US", "uk"] });
  assert.deepEqual(calls.find(([s]) => s.startsWith("UPDATE movie_language"))[1], [true, 12]);
  assert.ok(!calls.some(([s]) => s.startsWith("INSERT INTO movie_language")));
  await assert.rejects(editor.editMovie(1, data.revision, { ...data.values, countryCodes: ["US"] }), {code: "SERVICE_UNAVAILABLE"});
});

test("stale editor and scheduled duration changes cannot write", async () => {
  const { editor, calls } = editorFixture({ shows: [{ showtime_id: 1, hall_id: 4, status: "Completed", future: 0 }] });
  const data = await editor.getMovieEditor(1);
  await assert.rejects(editor.removeMovie(1, "stale"), {code: "CONFLICT"});
  await assert.rejects(editor.editMovie(1, data.revision, { ...data.values, durationMinutes: 130 }), {code: "RECORD_IN_USE"});
  assert.ok(!calls.some(([s]) => /^(UPDATE|INSERT|DELETE)/.test(s)));
});

test("removal deletes only unreferenced movies and children in FK order", async () => {
  const { editor, calls } = editorFixture();
  const data = await editor.getMovieEditor(1);
  assert.equal(await editor.removeMovie(1, data.revision), "deleted");
  assert.deepEqual(calls.filter(([s]) => s.startsWith("DELETE")).map(([s]) => s.split(" ")[2]),
    ["movie_language", "movie_country", "movie_genre", "movie"]);
});

test("withdrawal locks halls before screenings, cancels eligible shows and preserves historical bookings", async () => {
  const shows = [
    { showtime_id: 1, hall_id: 4, status: "Completed", future: 0 },
    { showtime_id: 2, hall_id: 4, status: "Scheduled", future: 1 },
    { showtime_id: 3, hall_id: 4, status: "Cancelled", future: 1 },
  ];
  const { editor, calls } = editorFixture({ shows });
  const data = await editor.getMovieEditor(1);
  assert.equal(await editor.removeMovie(1, data.revision), "withdrawn");
  assert.ok(calls.findIndex(([s]) => s.startsWith("SELECT hall_id")) < calls.findIndex(([s]) => s.startsWith("SELECT showtime_id")));
  assert.deepEqual(calls.find(([s]) => s.startsWith("UPDATE showtime"))[1], [[2]]);
  assert.match(calls.find(([s]) => s.startsWith("UPDATE booking"))[0], /AND status='Pending'/);
  assert.match(calls.find(([s]) => s.startsWith("UPDATE ticket"))[0], /deactivated_at=UTC_TIMESTAMP/);
  assert.ok(!calls.some(([s]) => s.startsWith("DELETE")));
  const late = editorFixture({ shows, fail: "UPDATE ticket" });
  await assert.rejects(late.editor.removeMovie(1, data.revision), /simulated failure/);
  assert.deepEqual(late.calls.slice(-2), [["rollback"], ["release"]]);
});

test("reference mutations use the server dependency count and validate their table and operation", async () => {
  const original = { id: 3, label: "Standard", description: null, uses: 0 };
  const statements = [];
  const c = { execute: async (sql, args) => {
    statements.push([sql,args]);
    return [[{ ...original, uses: 2 }]];
  }};
  const references = load("src/server/modules/references/catalogue.ts", {
    "server-only": {}, "@/server/db/db": {}, "@/server/errors/AppError": errors,
    "@/server/db/catalogue-transaction": { catalogueTransaction: fn => fn(c) },
    "@/server/modules/movies/movie.validation": validation,
    "@/shared/contracts/catalogue-reference": load("src/shared/contracts/catalogue-reference.ts"),
  });
  for (const kind of ["genre","age_rating","screen_type","seat_type","ticket_category"]) {
    await assert.rejects(references.changeReference(kind, { operation: "delete", original }), {code:"RECORD_IN_USE"});
  }
  await assert.rejects(references.changeReference("constructor", {operation:"delete",original}), {code:"BAD_REQUEST"});
  await assert.rejects(references.changeReference("genre", {operation:"edit",original:{...original,label:"Old"},label:"New",description:""}), {code:"CONFLICT"});
  assert.ok(!statements.some(([s]) => /^(DELETE|UPDATE)/.test(s)));
  await references.changeReference("ticket_category", {operation:"add", label:" Junior ", description:"Under 16"});
  assert.deepEqual(statements.at(-1)[1], ["Junior", "Under 16"]);
});

test("all editor and reference actions guard direct calls before accessing the catalogue", async () => {
  for (const [role, code] of [[null, "UNAUTHENTICATED"], ["client", "FORBIDDEN"]]) {
    const deps = { "@/server/modules/auth": guards(role), "@/server/errors/handleError": errorHandler, "next/cache": {} };
    const editor = load("src/features/movies/movie-editor.actions.ts", { ...deps, "@/server/modules/movies/movie.editor": {} });
    const references = load("src/features/movies/reference.actions.ts", { ...deps, "@/server/modules/references/catalogue": {} });
    for (const result of await Promise.all([
      editor.saveMovie(1, "", movie), editor.deleteMovie(1, ""),
      references.saveReference("genre", { operation: "add", label: "Comedy", description: "" }),
    ])) assert.equal(result.error.code, code);
  }
});
