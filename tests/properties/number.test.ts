import * as gs from "@hegeldev/hegel/generators";
import { isLeft } from "fp-ts/Either";
import { PathReporter } from "io-ts/PathReporter";
import { DateTime } from "luxon";
import { describe, expect, test } from "vitest";
import { dateTimeFromFormat, fromNumber, toNumber } from "../../lib";
import { drawDateTime, property, right } from "./support";

// Property 4 of MM-1152: dates stored as numbers. With `length`, every format
// the README lists as fitting a number round-trips, leading zeros included;
// any number decodes to a validation, and the ones a double can't hold
// exactly are refused.

const formats = gs.sampledFrom([
  ["HHmm", 4],
  ["HHmmss", 6],
  ["MMdd", 4],
  ["yyMMdd", 6],
  ["ddMMyyyy", 8],
  ["yyyyMMdd", 8],
  ["yyyyMMddHHmm", 12],
  ["yyyyMMddHHmmss", 14],
] as const);

describe("toNumber(fromNumber(codec, { length }))", () => {
  test(
    "re-encodes to the same number",
    property((tc) => {
      const [format, length] = tc.draw(formats, "format");
      // years whose UTC date still has four digits, whatever the zone
      const at = drawDateTime(tc, { minYear: 1000, maxYear: 9998 }).toUTC();
      const codec = toNumber(
        fromNumber(dateTimeFromFormat({ format, zone: "utc" }), { length }),
      );

      const once = codec.encode(at);
      expect(Number.isSafeInteger(once)).toBe(true);

      // a format without a year reads the date in the current year, where
      // 29 February may not exist
      const thisYear = DateTime.now().setZone("utc");
      if (
        format.includes("M") &&
        !format.includes("y") &&
        at.month === 2 &&
        at.day === 29 &&
        !thisYear.isInLeapYear
      ) {
        expect(PathReporter.report(codec.decode(once))).toStrictEqual([
          "you specified 29 (of type number) as a day, which is invalid",
        ]);
      } else {
        expect(codec.encode(right(codec.decode(once)))).toBe(once);
      }
    }),
  );
});

describe("fromNumber", () => {
  const codec = fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" }), {
    length: 8,
  });

  test(
    "refuses numbers a double can't hold exactly, and decodes the rest without throwing",
    property((tc) => {
      const input = tc.draw(
        gs.oneOf(
          gs.integers(),
          gs.integers({ minValue: 10_000_101, maxValue: 99_991_231 }),
          gs.floats(),
          gs.floats({ minValue: -1e20, maxValue: 1e20 }),
        ),
        "input",
      );

      const result = codec.decode(input);

      if (!Number.isFinite(input)) {
        expect(PathReporter.report(result)).toStrictEqual([
          `Input ${String(input)} is not a finite number`,
        ]);
      } else if (Math.abs(input) > Number.MAX_SAFE_INTEGER) {
        expect(PathReporter.report(result)).toStrictEqual([
          `Input ${String(input)} is beyond Number.MAX_SAFE_INTEGER, so its digits may have been rounded`,
        ]);
      } else if (isLeft(result)) {
        expect(result.left.every((error) => error.value === input)).toBe(true);
      } else {
        expect(Number(codec.encode(result.right))).toBe(input);
      }
    }),
  );
});
