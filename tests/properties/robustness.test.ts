import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isLeft } from "fp-ts/Either";
import * as t from "io-ts";
import { DateTime } from "luxon";
import { describe, expect, test } from "vitest";
import {
  dateTimeFromDate,
  dateTimeFromFormat,
  fromNumber,
  toNumber,
} from "../../lib";
import { drawDateTime, withSettings } from "./support";

// Properties 3 and 5 of MM-1152: whatever a codec is given, decode returns a
// validation and never throws, every error carries the input, and a Right is
// something `is` accepts. `is` is exactly "a valid luxon DateTime", and
// encode takes any valid DateTime in luxon's range without throwing.

const codecs: Array<[string, t.Type<DateTime<true>, unknown>]> = [
  ["ISO", dateTimeFromFormat()],
  ["ISO, setZone", dateTimeFromFormat({ setZone: true })],
  ["SQL", dateTimeFromFormat({ format: "SQL" }, { format: "ISODate" })],
  ["yyyyMMdd", dateTimeFromFormat({ format: "yyyyMMdd", zone: "utc" })],
  [
    "d MMMM yyyy, de",
    dateTimeFromFormat({ format: "d MMMM yyyy", locale: "de" }),
  ],
  ["X", dateTimeFromFormat({ format: "X" }, { format: "SQL" })],
  ["Date", dateTimeFromDate({ zone: "Asia/Kolkata" })],
  [
    "fromNumber",
    fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" }), { length: 8 }),
  ],
  [
    "toNumber(fromNumber)",
    toNumber(fromNumber(dateTimeFromFormat({ format: "HHmm" }), { length: 4 })),
  ],
];

const anything: gs.PrintableGenerator<unknown> = gs.oneOf<unknown>(
  gs.text({ maxSize: 30 }),
  gs.fromRegex(String.raw`\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?`, {
    fullmatch: true,
  }),
  gs.integers(),
  gs.integers({ minValue: 0, maxValue: 99_999_999 }),
  gs.floats(),
  gs.booleans(),
  gs.just(null),
  gs.just(undefined),
  gs.temporal.jsDates(),
  gs.just(new Date(Number.NaN)),
  gs.temporal
    .instants({ precision: "millisecond" })
    .map((instant) => DateTime.fromMillis(instant.epochMilliseconds)),
  gs.just(DateTime.invalid("drawn")),
  gs.arrays(gs.integers(), { maxSize: 3 }),
  gs.just({ isLuxonDateTime: true, isValid: true }),
  gs.just(Symbol("s")),
);

describe("decode never throws", () => {
  test.each(codecs)("%s", (_, codec) => {
    hegel.test((tc) => {
      const input = tc.draw(anything, "input");
      const throwOnInvalid = tc.draw(gs.booleans(), "throwOnInvalid");

      const result = withSettings({ throwOnInvalid }, () =>
        codec.decode(input),
      );

      if (isLeft(result)) {
        expect(result.left.length).toBeGreaterThan(0);
        for (const error of result.left) {
          expect(Object.is(error.value, input)).toBe(true);
          expect(error.context[0].type).toBe(codec);
        }
      } else {
        expect(codec.is(result.right)).toBe(true);
        expect(result.right.isValid).toBe(true);
      }
    });
  });
});

describe("is accepts exactly the valid DateTimes", () => {
  test.each(codecs)("%s", (_, codec) => {
    hegel.test((tc) => {
      const input = tc.draw(anything, "input");

      expect(codec.is(input)).toBe(DateTime.isDateTime(input) && input.isValid);
    });
  });
});

describe("encode takes any valid DateTime", () => {
  test.each(codecs)("%s", (_, codec) => {
    hegel.test((tc) => {
      const at = drawDateTime(tc);

      expect(["string", "number"]).toContain(typeof codec.encode(at));
    });
  });
});
