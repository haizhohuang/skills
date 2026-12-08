// Print a numeric table from a C source file as a JavaScript array, counted and checked.
// Usage: node scripts/ctable.mjs <source.c> <tableName> [--name <exportName>]
// Retyping a 128-entry table by hand is how a figure ends up with a readout that is
// quietly wrong, so every constant table in a figure comes from here instead.
import { readFileSync } from "node:fs";

const [file, table, ...flags] = process.argv.slice(2);
const alias = flags.includes("--name") ? flags[flags.indexOf("--name") + 1] : table;
if (!file || !table) {
  console.error("usage: node scripts/ctable.mjs <source.c> <tableName> [--name <exportName>]");
  process.exit(2);
}

const lines = readFileSync(file, "utf8").split("\n");
const start = lines.findIndex((line) => new RegExp(`\\b${table}\\s*\\[\\s*\\d*\\s*\\]\\s*=\\s*\\{`).test(line) && !line.trim().startsWith("//"));
if (start < 0) {
  console.error(`${table}: no table initializer found in ${file}`);
  process.exit(1);
}
const end = lines.findIndex((line, index) => index >= start && line.includes("};"));
const text = lines.slice(start, end + 1).join("\n");
const inner = text.slice(text.indexOf("{") + 1, text.lastIndexOf("}")).replace(/\/\/.*$/gm, "");
const values = inner.split(",").map((item) => item.trim()).filter(Boolean).map(Number);
if (!values.length || values.some((value) => !Number.isInteger(value))) {
  console.error(`${table}: could not read integers from ${file}:${start + 1}`);
  process.exit(1);
}

const width = 16;
const rows = [];
for (let index = 0; index < values.length; index += width) rows.push("  " + values.slice(index, index + width).join(", ") + ",");
console.log(`// ${file.replace(/^.*?\/(src\/)/, "$1")}:${start + 1}, ${values.length} values`);
console.log(`export const ${alias} = [`);
console.log(rows.join("\n"));
console.log("];");
