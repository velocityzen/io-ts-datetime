import * as hegel from "@hegeldev/hegel";
import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isLeft } from "fp-ts/Either";
import * as t from "io-ts";
import { DateTime } from "luxon";
import { describe, expect, test } from "vitest";
import {
  dateTimeFromDate,
  dateTimeFromFormat,
  dateTimeFromMillis,
  dateTimeFromSeconds,
  fromNumber,
  toNumber,
} from "../../lib";
import {
  anyRealmDates,
  drawAnyDateTime,
  drawDecodeOptions,
  drawFormatName,
  drawNearby,
  drawSettings,
  drawWritten,
  formatStrings,
  fourDigitYears,
  LuxonSettings,
  outcome,
  reach,
  roundTripLocales,
  unixTimes,
  withSettings,
  zones,
} from "./support";

// Properties 3 and 5 of MM-1152: whatever a codec is given, decode returns a
// validation and never throws, every error carries the input, and a Right is
// something `is` accepts. `is` is exactly "a valid luxon DateTime", and
// encode takes any valid DateTime in luxon's range without throwing. MM-1168
// draws the codec, its options and luxon's settings too.

type Codec = t.Type<DateTime<true>, unknown>;

/**
 * Codecs as apps build them, with options that work, and how to write an
 * input of the type each one reads: what a client of the app would send.
 */
const codecs: Array<
  [string, Codec, (tc: TestCase, at: DateTime<true>) => unknown]
> = [
  ["ISO", dateTimeFromFormat(), (tc, at) => drawNearby(tc, at.toISO())],
  [
    "ISO, setZone",
    dateTimeFromFormat({ setZone: true }),
    (tc, at) => drawNearby(tc, drawWritten(tc, at)),
  ],
  [
    "SQL",
    dateTimeFromFormat({ format: "SQL" }, { format: "ISODate" }),
    (tc, at) => drawNearby(tc, at.toSQL()),
  ],
  [
    "yyyyMMdd",
    dateTimeFromFormat({ format: "yyyyMMdd", zone: "utc" }),
    (tc, at) => drawNearby(tc, at.toFormat("yyyyMMdd")),
  ],
  [
    "d MMMM yyyy, de",
    dateTimeFromFormat({ format: "d MMMM yyyy", locale: "de" }),
    (tc, at) => drawNearby(tc, at.setLocale("de").toFormat("d MMMM yyyy")),
  ],
  // luxon writes but can't parse "X" (Unix seconds), so a codec of it
  // decodes nothing: a format with names and an offset instead
  [
    "EEE, d MMM yyyy HH:mm:ss ZZZ",
    dateTimeFromFormat(
      { format: "EEE, d MMM yyyy HH:mm:ss ZZZ", setZone: true },
      { format: "SQL" },
    ),
    (tc, at) => drawNearby(tc, at.toFormat("EEE, d MMM yyyy HH:mm:ss ZZZ")),
  ],
  [
    "RFC2822",
    dateTimeFromFormat({ format: "RFC2822", setZone: true }),
    (tc, at) => drawNearby(tc, at.toRFC2822()),
  ],
  [
    "HTTP",
    dateTimeFromFormat({ format: "HTTP" }, { format: "ISO" }),
    (tc, at) => drawNearby(tc, at.toHTTP()),
  ],
  [
    "Date",
    dateTimeFromDate({ zone: "Asia/Kolkata" }),
    (tc) => tc.draw(anyRealmDates(), "date"),
  ],
  [
    "Millis",
    dateTimeFromMillis({ zone: "utc" }),
    (tc, at) =>
      tc.draw(gs.oneOf(gs.just(at.toMillis()), unixTimes(1)), "milliseconds"),
  ],
  [
    "Seconds",
    dateTimeFromSeconds({ zone: "America/New_York", locale: "fr" }),
    (tc, at) =>
      tc.draw(gs.oneOf(gs.just(at.toSeconds()), unixTimes(1000)), "seconds"),
  ],
  [
    "fromNumber",
    fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" }), { length: 8 }),
    (_, at) => Number(at.toFormat("yyyyMMdd")),
  ],
  [
    "toNumber(fromNumber)",
    toNumber(fromNumber(dateTimeFromFormat({ format: "HHmm" }), { length: 4 })),
    (_, at) => Number(at.toFormat("HHmm")),
  ],
];

/**
 * A codec as any caller might build one: a decode format that's a name in
 * any case, any format string, or left out; options from the wide
 * generators, including ones luxon rejects; wrapped for numbers, or reading
 * Dates.
 */
function drawCodec(tc: TestCase): Codec {
  const options = drawDecodeOptions(tc);
  const format = tc.draw(
    gs.sampledFrom(["left out", "a name", "a format string"] as const),
    "decode format",
  );
  const stringCodec = dateTimeFromFormat({
    ...options,
    ...(format === "a name"
      ? { format: drawFormatName(tc) }
      : format === "a format string"
        ? { format: tc.draw(formatStrings, "format") }
        : {}),
  });

  const kind = tc.draw(
    gs.sampledFrom([
      "string",
      "Date",
      "Millis",
      "Seconds",
      "number",
      "number both ways",
    ] as const),
    "codec kind",
  );
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { setZone, ...instantOptions } = options;
  switch (kind) {
    case "string":
      return stringCodec;
    case "Date":
      return dateTimeFromDate(instantOptions);
    case "Millis":
      return dateTimeFromMillis(instantOptions);
    case "Seconds":
      return dateTimeFromSeconds(instantOptions);
    case "number":
    case "number both ways": {
      const length = tc.draw(
        gs.optional(gs.integers({ minValue: -2, maxValue: 20 })),
        "length",
      );
      const numberCodec = fromNumber(stringCodec, {
        length: length ?? undefined,
      });
      return kind === "number" ? numberCodec : toNumber(numberCodec);
    }
  }
}

/** A Date to Object.prototype.toString, with no Date's time value. */
class DateLike {
  readonly [Symbol.toStringTag] = "Date";
  getTime() {
    return 0;
  }
  valueOf() {
    return 0;
  }
}

/** Anything a codec might be handed: right type or wrong, valid or not. */
const anything: gs.PrintableGenerator<unknown> = gs.oneOf<unknown>(
  gs.text({ maxSize: 30 }),
  gs.fromRegex(String.raw`\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?`, {
    fullmatch: true,
  }),
  gs.text({ alphabet: "0123456789", minSize: 100, maxSize: 400 }),
  gs.integers(),
  gs.integers({ minValue: 0, maxValue: 99_999_999 }),
  gs.floats(),
  gs.sampledFrom([-0, Number.MAX_SAFE_INTEGER, 2 ** 53, Number.MIN_VALUE]),
  gs.bigIntegers(),
  gs.booleans(),
  gs.just(null),
  gs.just(undefined),
  anyRealmDates(),
  gs.just(new DateLike()),
  gs.text({ maxSize: 12 }).map((s) => new String(s)),
  gs.integers().map((n) => new Number(n)),
  gs
    .tuples(
      gs.temporal.instants({ precision: "millisecond" }),
      gs.optional(zones),
    )
    .map(([instant, zone]) =>
      DateTime.fromMillis(instant.epochMilliseconds, {
        zone: zone ?? undefined,
      }),
    ),
  gs.just(DateTime.invalid("drawn")),
  gs.arrays(gs.integers(), { maxSize: 3 }),
  gs.just({ isLuxonDateTime: true, isValid: true }),
  gs.just(Object.create(null) as unknown),
  gs.just(() => "2024-01-05"),
  gs.just(Symbol("s")),
);

function expectValidation(
  tc: TestCase,
  codec: Codec,
  input: unknown,
  settings: Partial<LuxonSettings>,
  seen: (tc: TestCase, key: "Right" | "Left") => void,
) {
  const result = withSettings(settings, () => codec.decode(input));

  if (isLeft(result)) {
    seen(tc, "Left");
    expect(result.left.length).toBeGreaterThan(0);
    for (const error of result.left) {
      expect(Object.is(error.value, input)).toBe(true);
      expect(error.context[0].type).toBe(codec);
    }
  } else {
    seen(tc, "Right");
    expect(codec.is(result.right)).toBe(true);
    expect(result.right.isValid).toBe(true);
  }
}

describe("decode never throws", () => {
  test.each(codecs)("%s", (_, codec, write) => {
    const seen = reach<"Right" | "Left">();
    hegel.test((tc) => {
      const settings = drawSettings(tc);
      // anything, or an input of the type this codec reads, written under
      // the same settings (luxon throws writing names in a malformed
      // locale); in any year, or in the four-digit ones every format reads
      // back
      const written = tc.draw(gs.weightedBooleans(0.75), "of the codec's type")
        ? withSettings(settings, () =>
            outcome(() =>
              write(
                tc,
                drawAnyDateTime(
                  tc,
                  tc.draw(gs.weightedBooleans(0.3), "any year")
                    ? {}
                    : fourDigitYears,
                  "written",
                ),
              ),
            ),
          )
        : undefined;
      const input =
        written === undefined || written instanceof Error
          ? tc.draw(anything, "input")
          : written;

      expectValidation(tc, codec, input, settings, seen);
    });
    seen.expect("Right", "Left");
  });

  test("a codec built with any options", () => {
    const seen = reach<"Right" | "Left">();
    hegel.test((tc) => {
      const codec = drawCodec(tc);
      const at = drawAnyDateTime(tc);
      const kind = tc.draw(
        gs.sampledFrom([
          "anything",
          "a string",
          "a Date",
          "a number",
          "a Unix time",
        ] as const),
        "input kind",
      );
      const input =
        kind === "anything"
          ? tc.draw(anything, "input")
          : kind === "a string"
            ? drawNearby(tc, drawWritten(tc, at))
            : kind === "a Date"
              ? at.toJSDate()
              : kind === "a number"
                ? Number(at.toFormat("yyyyMMdd"))
                : tc.draw(
                    gs.oneOf(
                      gs.sampledFrom([at.toMillis(), at.toSeconds()]),
                      unixTimes(1),
                      unixTimes(1000),
                    ),
                    "unix time",
                  );

      expectValidation(tc, codec, input, drawSettings(tc), seen);
    });
    seen.expect("Right", "Left");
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
      const locale = tc.draw(gs.optional(roundTripLocales), "locale");
      const at = drawAnyDateTime(tc).reconfigure({
        locale: locale ?? undefined,
      });

      expect(["string", "number"]).toContain(typeof codec.encode(at));
    });
  });
});
