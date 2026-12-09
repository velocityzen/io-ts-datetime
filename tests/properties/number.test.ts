import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isLeft } from "fp-ts/Either";
import { PathReporter } from "io-ts/PathReporter";
import { DateTime } from "luxon";
import { describe, expect, test } from "vitest";
import { dateTimeFromFormat, fromNumber, toNumber } from "../../lib";
import { formatStrings, property, reach, right } from "./support";

// Property 4 of MM-1152: dates stored as numbers. With `length`, every format
// the README lists as fitting a number round-trips, leading zeros included;
// any number decodes as the README defines it, and the ones a double can't
// hold exactly are refused. MM-1168 widened the years, lengths, formats and
// numbers.

const numberFormats = [
  ["HHmm", 4],
  ["HHmmss", 6],
  ["MMdd", 4],
  ["yyMMdd", 6],
  ["ddMMyyyy", 8],
  ["yyyyMMdd", 8],
  ["yyyyMMddHHmm", 12],
  ["yyyyMMddHHmmss", 14],
] as const;

/** Instants in years 0 to 9999, in UTC: every year `yyyy` writes. */
const nanoseconds = (iso: string) => BigInt(Date.parse(iso)) * 1_000_000n;
const utcInstants = gs.temporal
  .instants({
    minValue: nanoseconds("0000-01-01T00:00:00.000Z"),
    maxValue: nanoseconds("9999-12-31T23:59:59.999Z"),
    precision: "millisecond",
  })
  .map((instant) =>
    DateTime.fromMillis(instant.epochMilliseconds, { zone: "utc" }),
  );

describe("toNumber(fromNumber(codec, { length }))", () => {
  test(
    "re-encodes to the same number, in any year yyyy writes",
    property((tc) => {
      const [format, length] = tc.draw(gs.sampledFrom(numberFormats), "format");
      const at = tc.draw(utcInstants, "at") as DateTime<true>;
      const codec = toNumber(
        fromNumber(dateTimeFromFormat({ format, zone: "utc" }), { length }),
      );

      const once = codec.encode(at);
      expect(Number.isSafeInteger(once)).toBe(true);

      // a format without a year reads the date in the current year (2026 in
      // these tests), where 29 February doesn't exist
      if (
        format.includes("M") &&
        !format.includes("y") &&
        at.month === 2 &&
        at.day === 29 &&
        !DateTime.now().isInLeapYear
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
  // small non-negative integers, any integer, any float, and the edges
  const numbers = gs.oneOf(
    gs.integers({ minValue: 0, maxValue: 99_999_999 }),
    gs.integers(),
    gs.floats(),
    gs.floats({ minValue: -1e20, maxValue: 1e20 }),
    gs.sampledFrom([
      0,
      -0,
      903,
      -903,
      Number.MAX_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER + 1,
      -Number.MAX_SAFE_INTEGER,
      -Number.MAX_SAFE_INTEGER - 1,
      1e21,
      Number.MIN_VALUE,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]),
  );

  test("decodes a number as its codec decodes the number's digits, left-padded to length", () => {
    const seen = reach<
      "Right" | "Left" | "refused" | "negative, shorter than length"
    >();
    hegel.test((tc) => {
      // mostly a format that writes digits only, as the README requires;
      // any format the rest of the time
      const format = tc.draw(
        gs.weightedBooleans(2 / 3),
        "a format that fits a number",
      )
        ? tc.draw(
            gs.sampledFrom(numberFormats.map(([format]) => format)),
            "format",
          )
        : tc.draw(formatStrings, "format");
      const inner = dateTimeFromFormat({ format, zone: "utc" });
      const length =
        tc.draw(
          gs.optional(
            gs.oneOf(
              gs.sampledFrom([4, 6, 8, 12, 14]),
              gs.integers({ minValue: -2, maxValue: 20 }),
            ),
          ),
          "length",
        ) ?? undefined;
      const codec = fromNumber(inner, { length });
      // a number this format writes, any number, or a small negative
      // integer, which `length` must not pad
      const kind = tc.draw(
        gs.sampledFrom([
          "written by the format",
          "any number",
          "a small negative integer",
        ] as const),
        "input kind",
      );
      const input =
        kind === "written by the format"
          ? Number(tc.draw(utcInstants, "at").toFormat(format))
          : kind === "any number"
            ? tc.draw(numbers, "input")
            : tc.draw(
                gs.integers({ minValue: -99_999, maxValue: -1 }),
                "input",
              );
      if (
        length !== undefined &&
        Number.isInteger(input) &&
        input < 0 &&
        String(input).length < length
      ) {
        // the case that tells padding only non-negative integers apart
        seen(tc, "negative, shorter than length");
      }

      const result = codec.decode(input);

      if (!Number.isFinite(input)) {
        seen(tc, "refused");
        expect(PathReporter.report(result)).toStrictEqual([
          `Input ${String(input)} is not a finite number`,
        ]);
        return;
      }
      if (Math.abs(input) > Number.MAX_SAFE_INTEGER) {
        seen(tc, "refused");
        expect(PathReporter.report(result)).toStrictEqual([
          `Input ${String(input)} is beyond Number.MAX_SAFE_INTEGER, so its digits may have been rounded`,
        ]);
        return;
      }

      const digits =
        length !== undefined && Number.isInteger(input) && input >= 0
          ? String(input).padStart(length, "0")
          : String(input);
      const expected = inner.decode(digits);

      if (isLeft(expected)) {
        seen(tc, "Left");
        expect(PathReporter.report(result)).toStrictEqual(
          PathReporter.report(expected),
        );
        expect(
          isLeft(result) && result.left.every((e) => e.value === input),
        ).toBe(true);
      } else {
        seen(tc, "Right");
        expect(right(result).equals(expected.right)).toBe(true);
      }
    });
    seen.expect("Right", "Left", "refused", "negative, shorter than length");
  });
});
