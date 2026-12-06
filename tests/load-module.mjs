import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import ts from "typescript";

// Load the actual TS module with explicit imports. Missing test doubles fail
// immediately, so this suite cannot import the MySQL pool or Better Auth client.
export function load(file, imports = {}) {
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const result = {};
  compileFunction(outputText, ["exports", "require"])(result, (name) => {
    assert.ok(Object.hasOwn(imports, name), "Unexpected import: " + name);
    return imports[name];
  });
  return result;
}
