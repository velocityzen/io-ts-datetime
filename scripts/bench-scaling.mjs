// How decode time grows with the length of the input, against the built
// package: run `npm run build` first (`npm run bench:scaling` does both).
// Each size is 10 times the one before, so for a parser that is linear in its
// input each row takes about 10 times as long; a regular expression that
// backtracks shows as a much larger ratio. The inputs are the near misses
// that make a backtracking pattern retry: long runs of digits, spaces and
// separators, without the part that would let it match.
import { dateTimeFromFormat } from "io-ts-datetime";

function median(run, times = 5) {
  const ms = [];
  for (let i = 0; i < times; i++) {
    const start = performance.now();
    run();
    ms.push(performance.now() - start);
  }
  ms.sort((a, b) => a - b);
  return ms[Math.floor(times / 2)];
}

function table(title, codec, input, sizes = [1_000, 10_000, 100_000]) {
  console.log(`\n${title}`);
  let previous;
  for (const n of sizes) {
    const s = input(n);
    // enough repetitions that the smallest size takes a measurable time
    const repeat = Math.max(1, Math.round(1_000_000 / n));
    const ms = median(() => {
      for (let i = 0; i < repeat; i++) codec.decode(s);
    });
    const per = (ms * 1e3) / repeat;
    const ratio =
      previous === undefined ? "" : `  x${(per / previous).toFixed(1)}`;
    console.log(
      `  n = ${String(n).padStart(7)}  ${per.toFixed(1).padStart(10)} µs/decode${ratio}`,
    );
    previous = per;
  }
}

const iso = dateTimeFromFormat();
const sql = dateTimeFromFormat({ format: "SQL" });
const yyyyMMdd = dateTimeFromFormat({ format: "yyyyMMdd" });
const spaced = dateTimeFromFormat({ format: "d MMMM yyyy HH:mm" });

table("ISO, digits", iso, (n) => "2".repeat(n));
table(
  "ISO, a time with a long fraction",
  iso,
  (n) => `2024-01-05T09:03:04.${"1".repeat(n)}x`,
);
table("ISO, repeated date parts", iso, (n) => "2024-01-".repeat(n / 8));
table("SQL, digits and spaces", sql, (n) => "2024-01-05 ".repeat(n / 11));
table(
  "SQL, a long fraction",
  sql,
  (n) => `2024-01-05 09:03:04.${"1".repeat(n)} +`,
);
table("yyyyMMdd, digits", yyyyMMdd, (n) => "1".repeat(n));
table("d MMMM yyyy HH:mm, spaces", spaced, (n) => `5 ${" ".repeat(n)}January`);
table("d MMMM yyyy HH:mm, digits", spaced, (n) => "5".repeat(n));
