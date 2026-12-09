// Decode and encode cost per codec, against the built package: run
// `npm run build` first (`npm run bench` does both). Each row is the median
// of 7 runs, each timing enough calls to take about 50 ms, after a warm-up.
// Compare rows within one run: absolute numbers depend on the machine.
import { DateTime, Settings } from "luxon";
import {
  dateTimeFromDate,
  dateTimeFromFormat,
  fromNumber,
  toNumber,
} from "io-ts-datetime";

const RUNS = 7;
const TARGET_MS = 50;

let sink;

function measure(fn) {
  // warm up, and find how many calls take about TARGET_MS
  let calls = 1;
  for (;;) {
    const start = performance.now();
    for (let i = 0; i < calls; i++) sink = fn();
    const ms = performance.now() - start;
    if (ms >= TARGET_MS / 4) {
      calls = Math.max(1, Math.round((calls * TARGET_MS) / ms));
      break;
    }
    calls *= 4;
  }

  const ns = [];
  for (let run = 0; run < RUNS; run++) {
    const start = performance.now();
    for (let i = 0; i < calls; i++) sink = fn();
    ns.push(((performance.now() - start) * 1e6) / calls);
  }
  ns.sort((a, b) => a - b);
  return ns[Math.floor(RUNS / 2)];
}

function table(title, rows) {
  console.log(`\n${title}`);
  const width = Math.max(...rows.map(([name]) => name.length));
  for (const [name, fn] of rows) {
    const ns = measure(fn);
    console.log(`  ${name.padEnd(width)}  ${ns.toFixed(0).padStart(7)} ns/op`);
  }
}

const iso = "2024-01-05T09:03:04.005-05:00";
const sql = "2024-01-05 09:03:04.005";
const date = DateTime.fromISO(iso);
const jsDate = date.toJSDate();

const codecs = {
  iso: dateTimeFromFormat(),
  sql: dateTimeFromFormat({ format: "SQL" }),
  yyyyMMdd: dateTimeFromFormat({ format: "yyyyMMdd" }),
  dmyhm: dateTimeFromFormat({ format: "dd/MM/yyyy HH:mm" }),
  monthName: dateTimeFromFormat({ format: "d MMMM yyyy" }),
  date: dateTimeFromDate(),
  number: toNumber(fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" }))),
  isoZone: dateTimeFromFormat({ zone: "America/New_York" }),
  isoSetZone: dateTimeFromFormat({ setZone: true }),
  isoLocale: dateTimeFromFormat({ locale: "fr" }),
  monthNameDe: dateTimeFromFormat({ format: "d MMMM yyyy", locale: "de" }),
  basic: dateTimeFromFormat(undefined, { format: "Basic" }),
  isoDate: dateTimeFromFormat(undefined, { format: "ISODate" }),
  sqlZone: dateTimeFromFormat(undefined, { format: "SQL", includeZone: true }),
  monthNameFr: dateTimeFromFormat(undefined, {
    format: "d MMMM yyyy",
    locale: "fr",
  }),
};

function withThrowOnInvalid(fn) {
  return () => {
    Settings.throwOnInvalid = true;
    try {
      return fn();
    } finally {
      Settings.throwOnInvalid = false;
    }
  };
}

table("luxon alone (baseline)", [
  ["DateTime.fromISO", () => DateTime.fromISO(iso)],
  ["DateTime.fromSQL", () => DateTime.fromSQL(sql)],
  [
    "DateTime.fromFormat yyyyMMdd",
    () => DateTime.fromFormat("20240105", "yyyyMMdd"),
  ],
  [
    "DateTime.fromFormat dd/MM/yyyy HH:mm",
    () => DateTime.fromFormat("05/01/2024 09:03", "dd/MM/yyyy HH:mm"),
  ],
  ["DateTime.fromJSDate", () => DateTime.fromJSDate(jsDate)],
]);

table("decode, valid input", [
  ["ISO", () => codecs.iso.decode(iso)],
  ["SQL", () => codecs.sql.decode(sql)],
  ["yyyyMMdd", () => codecs.yyyyMMdd.decode("20240105")],
  ["dd/MM/yyyy HH:mm", () => codecs.dmyhm.decode("05/01/2024 09:03")],
  ["d MMMM yyyy", () => codecs.monthName.decode("5 January 2024")],
  ["Date", () => codecs.date.decode(jsDate)],
  ["fromNumber yyyyMMdd", () => codecs.number.decode(20240105)],
  ["ISO, zone America/New_York", () => codecs.isoZone.decode(iso)],
  ["ISO, setZone", () => codecs.isoSetZone.decode(iso)],
  ["ISO, locale fr", () => codecs.isoLocale.decode(iso)],
  ["d MMMM yyyy, locale de", () => codecs.monthNameDe.decode("5 Januar 2024")],
]);

table("decode, invalid input", [
  ["ISO, unparsable", () => codecs.iso.decode("2024-13-45")],
  ["yyyyMMdd, unparsable", () => codecs.yyyyMMdd.decode("2024-01-05")],
  ["ISO, not a string", () => codecs.iso.decode(20240105)],
  [
    "ISO, unparsable, throwOnInvalid",
    withThrowOnInvalid(() => codecs.iso.decode("2024-13-45")),
  ],
  [
    "yyyyMMdd, unparsable, throwOnInvalid",
    withThrowOnInvalid(() => codecs.yyyyMMdd.decode("2024-01-05")),
  ],
]);

table("build a codec, then decode once", [
  ["ISO", () => dateTimeFromFormat().decode(iso)],
  [
    "yyyyMMdd",
    () => dateTimeFromFormat({ format: "yyyyMMdd" }).decode("20240105"),
  ],
]);

table("luxon alone, encode (baseline)", [
  ["toISO", () => date.toISO()],
  ["toISODate", () => date.toISODate()],
  ["toSQL", () => date.toSQL()],
  ["toFormat yyyyMMdd", () => date.toFormat("yyyyMMdd")],
]);

table("encode", [
  ["ISO", () => codecs.iso.encode(date)],
  ["Basic", () => codecs.basic.encode(date)],
  ["ISODate", () => codecs.isoDate.encode(date)],
  ["SQL", () => codecs.sql.encode(date)],
  ["SQL, includeZone", () => codecs.sqlZone.encode(date)],
  ["yyyyMMdd", () => codecs.yyyyMMdd.encode(date)],
  ["d MMMM yyyy", () => codecs.monthName.encode(date)],
  ["d MMMM yyyy, locale fr", () => codecs.monthNameFr.encode(date)],
  ["toNumber yyyyMMdd", () => codecs.number.encode(date)],
]);

table("is", [["valid DateTime", () => codecs.iso.is(date)]]);

if (sink === undefined) console.log("");
