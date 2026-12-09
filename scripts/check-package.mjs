// Loads the built package the way a consumer would: through the exports map,
// with Node's own ESM and CommonJS loaders, and decodes a value with each.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const esm = await import("io-ts-datetime");
const cjs = require("io-ts-datetime");

const names = [
  "DateTime",
  "dateTimeFromDate",
  "dateTimeFromFormat",
  "fromNumber",
  "toNumber",
];

for (const [loader, lib] of [
  ["import", esm],
  ["require", cjs],
]) {
  for (const name of names) {
    if (typeof lib[name] !== "function") {
      throw new Error(`${loader}("io-ts-datetime").${name} is missing`);
    }
  }

  const codec = lib.toNumber(
    lib.fromNumber(lib.dateTimeFromFormat({ format: "yyyyMMdd", zone: "utc" })),
  );
  const decoded = codec.decode(20240105);
  if (decoded._tag !== "Right" || codec.encode(decoded.right) !== 20240105) {
    throw new Error(`${loader}: yyyyMMdd round trip failed`);
  }

  const iso = lib.dateTimeFromFormat({ zone: "utc" });
  const date = iso.decode("2024-01-05T09:03:04.005Z");
  if (date._tag !== "Right" || !iso.is(date.right)) {
    throw new Error(`${loader}: ISO decode failed`);
  }
}

console.log(`loaded io-ts-datetime with import and require`);
