import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import ts from "typescript";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";

// Load the actual TS module with explicit imports. Missing test doubles fail
// immediately, so this suite cannot import the MySQL pool or Better Auth client.
function load(file, imports = {}) {
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const result = {};
  compileFunction(outputText, ["exports", "require"])(result, name => {
    assert.ok(Object.hasOwn(imports, name), "Unexpected import: " + name);
    return imports[name];
  });
  return result;
}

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
    "server-only": {}, "../../db/db": { db }, "./movie.filters": filters, "@/server/errors/AppError": errors,
  }).movieRepository;
}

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
    "./movie.dto": dto, "./movie.repository": { movieRepository: repository(db) },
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
  assert.deepEqual(paths, ["/admin/movies", "/", "/movies"]);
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
    react: { useRef: current => ({ current }), useState: initial => [initial, () => {}] },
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
