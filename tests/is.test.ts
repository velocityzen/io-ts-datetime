import { createRequire } from "node:module";
import { DateTime } from "luxon";
import { describe, expect, test } from "vitest";
import { dateTimeFromDate, dateTimeFromFormat } from "../lib";

// MM-1144: `is` must accept any valid luxon DateTime, including one made by
// another copy of luxon. Here the test imports luxon's ESM build and requires
// its CommonJS build: two DateTime classes, as with a duplicate install.
const { DateTime: OtherDateTime } = createRequire(import.meta.url)(
  "luxon",
) as typeof import("luxon");

describe.each([
  ["dateTimeFromFormat", dateTimeFromFormat()],
  ["dateTimeFromDate", dateTimeFromDate()],
])("%s is", (_, codec) => {
  test("accepts a valid DateTime", () => {
    expect(codec.is(DateTime.fromISO("2024-01-05T09:03:04Z"))).toBe(true);
  });

  test("accepts a valid DateTime from another copy of luxon", () => {
    const other = OtherDateTime.fromISO("2024-01-05T09:03:04Z");

    expect(other instanceof DateTime).toBe(false);
    expect(codec.is(other)).toBe(true);
  });

  test("rejects an invalid DateTime", () => {
    expect(codec.is(DateTime.invalid("test"))).toBe(false);
    expect(codec.is(OtherDateTime.invalid("test"))).toBe(false);
  });

  test.each([
    ["a string", "2024-01-05T09:03:04Z"],
    ["a Date", new Date("2024-01-05T09:03:04Z")],
    ["a number", 1704445384000],
    ["null", null],
    ["undefined", undefined],
    ["a plain object", { isValid: true }],
  ])("rejects %s", (_, value) => {
    expect(codec.is(value)).toBe(false);
  });
});
