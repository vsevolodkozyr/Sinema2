// Print the application's SELECTs for owner-run MySQL acceptance. No database driver.
import { readFileSync } from "node:fs";
import { revenue, showtimeOccupancy, popularity, categories } from "../src/server/modules/reports/queries.mjs";

const mode = process.argv[2] ?? "fixture";
if (!["fixture", "large", "database"].includes(mode)) throw new Error("Choose fixture, large or database.");
const fixture = mode === "database" ? "" :
  readFileSync(new URL("../tests/fixtures/report-" + mode + ".sql", import.meta.url), "utf8").trim() + ",\n";

console.log(`-- Run in a fresh dedicated MySQL 8 session. Edit both UTC boundaries together.
SET @from_utc = '2026-10-25 00:00:00.000', @until_utc = '2026-10-26 00:00:00.000';
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;`);
for (const [label, statement] of Object.entries({ revenue, showtimeOccupancy, popularity, categories })) {
  const query = statement.replace(/^WITH /, () => "WITH " + fixture)
    .replace(">= ?", ">= @from_utc").replace("< ?", "< @until_utc");
  console.log("\n-- " + label + "\n" + query + ";");
}
console.log("ROLLBACK;");
