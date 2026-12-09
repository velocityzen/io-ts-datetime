import * as hegel from "@hegeldev/hegel";
import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isLeft } from "fp-ts/Either";
import { Validation } from "io-ts";
import { PathReporter } from "io-ts/PathReporter";
import { DateTime, Settings } from "luxon";

/**
 * Shared generators and helpers for the property tests.
 *
 * Instants come from Hegel's zoned datetimes, which aim at DST gaps and folds
 * and at the ends of the range, in IANA zones the host's `Intl` knows: the
 * same database luxon uses.
 */

export interface YearRange {
  minYear?: number;
  maxYear?: number;
}

/**
 * A valid DateTime at millisecond precision in a drawn zone. Without a range
 * it spans luxon's whole range (a `Date`'s, years -271821 to 275760).
 */
export function drawDateTime(
  tc: TestCase,
  { minYear, maxYear }: YearRange = {},
  label = "at",
): DateTime<true> {
  const zoned = tc.draw(
    gs.temporal.zonedDatetimes({
      precision: "millisecond",
      ...(minYear === undefined
        ? {}
        : { minValue: { year: minYear, month: 1, day: 1 } }),
      ...(maxYear === undefined
        ? {}
        : {
            maxValue: {
              year: maxYear,
              month: 12,
              day: 31,
              hour: 23,
              minute: 59,
              second: 59,
              millisecond: 999,
            },
          }),
    }),
    label,
  );

  const dateTime = DateTime.fromMillis(zoned.epochMilliseconds, {
    zone: zoned.timeZone,
  });

  if (!dateTime.isValid) {
    throw new Error(
      `luxon can't represent ${zoned.toString()}: ${dateTime.invalidExplanation ?? ""}`,
    );
  }

  return dateTime;
}

/** A vitest test body that runs `body` as a Hegel property. */
export function property(body: (tc: TestCase) => void): () => void {
  return () => {
    hegel.test(body);
  };
}

/** Years every format can write with four digits. */
export const fourDigitYears: YearRange = { minYear: 1000, maxYear: 9999 };

/**
 * The years luxon's SQL parser and custom-format years (`yyyy`) read back:
 * outside them luxon writes a sign or more digits than it parses.
 */
export const sqlYears: YearRange = { minYear: 0, maxYear: 9999 };

/**
 * Before standard time, zones ran on local mean time, whose offsets have
 * seconds (Africa/Abidjan: -00:16:08). ISO, SQL and `ZZ` write the offset to
 * the minute, so such an instant can't round-trip.
 */
export function hasWholeMinuteOffset(dateTime: DateTime): boolean {
  return Number.isInteger(dateTime.offset);
}

/**
 * Whether luxon reads the wall-clock time of `dateTime`, in its zone, back as
 * the same wall-clock time. luxon 3.7.2 doesn't next to a transition in a
 * zone whose offset has changed since (America/Scoresbysund: 23:59 on
 * 1999-10-30 reads as 00:59 the next day), because fixOffset corrects its
 * first guess only twice (moment/luxon#1863).
 */
export function luxonKeepsWallClock(dateTime: DateTime<true>): boolean {
  const wallClock = "yyyy-MM-dd HH:mm:ss.SSS";
  const back = DateTime.fromObject(dateTime.toObject(), {
    zone: dateTime.zone,
  });
  return (
    back.isValid && back.toFormat(wallClock) === dateTime.toFormat(wallClock)
  );
}

const allLocales = [
  "en-US",
  "en-GB",
  "de",
  "fr",
  "es",
  "ru",
  "ja",
  "zh",
  "ko",
  "ar",
  "fa",
  "he",
  "hi",
  "th",
  "tr",
];

const allNumberingSystems = [
  "latn",
  "arab",
  "deva",
  "thai",
  "hanidec",
  "beng",
  "fullwide",
];

/** Locales and numbering systems for comparing the codecs with luxon. */
export const locales = gs.sampledFrom(allLocales);
export const numberingSystems = gs.sampledFrom(allNumberingSystems);

/**
 * The ones luxon also parses back what it formats. luxon 3.7.2:
 * - writes Japanese month names without "月" ("1月" formats as "1") and can't
 *   read them back;
 * - names months and weekdays from the locale's default calendar, while the
 *   numbers are Gregorian: Persian writes 31 December 1999 as "31 دی 1999",
 *   and Thai (Buddhist, Julian before 1582) writes 9 January 1500 as
 *   "9 ธันวาคม 1500". Round trips pin outputCalendar: "gregory", which
 *   fixes Thai, but the parser ignores it and still reads Persian names only;
 * - misreads fullwide digits ("２０２４"), or throws "Invalid unit value NaN"
 *   from fromFormat.
 * The parity properties check that the codecs fail there exactly as luxon
 * does, and never throw.
 */
export const roundTripLocales = gs.sampledFrom(
  allLocales.filter((locale) => locale !== "ja" && locale !== "fa"),
);
export const roundTripNumberingSystems = gs.sampledFrom(
  allNumberingSystems.filter((system) => system !== "fullwide"),
);

export const outputCalendars = gs.sampledFrom([
  "gregory",
  "buddhist",
  "islamic",
  "japanese",
  "hebrew",
]);

/** The value of a Right, or a failure naming every error of a Left. */
export function right<A>(result: Validation<A>): A {
  if (isLeft(result)) {
    throw new Error(PathReporter.report(result).join("\n"));
  }

  return result.right;
}

/** Calls `f` with luxon's Settings changed, and puts them back afterwards. */
export function withSettings<A>(
  settings: Partial<{
    throwOnInvalid: boolean;
    defaultLocale: string;
    defaultNumberingSystem: string;
    defaultOutputCalendar: string;
  }>,
  f: () => A,
): A {
  const previous = {
    throwOnInvalid: Settings.throwOnInvalid,
    defaultLocale: Settings.defaultLocale,
    defaultNumberingSystem: Settings.defaultNumberingSystem,
    defaultOutputCalendar: Settings.defaultOutputCalendar,
  };

  Object.assign(Settings, settings);
  try {
    return f();
  } finally {
    Object.assign(Settings, previous);
  }
}

/**
 * `input` with one character dropped, replaced or inserted, or unchanged:
 * strings next to valid ones reach further into a parser than random text.
 */
export function drawNearby(tc: TestCase, input: string): string {
  const chars = Array.from(input);
  const edit = tc.draw(
    gs.sampledFrom(["none", "drop", "replace", "insert"] as const),
    "edit",
  );
  if (edit === "none") {
    return input;
  }

  const index = tc.draw(
    gs.integers({ minValue: 0, maxValue: Math.max(chars.length - 1, 0) }),
    "index",
  );
  if (edit === "drop") {
    chars.splice(index, 1);
  } else {
    const char = tc.draw(
      gs.oneOf(
        gs.sampledFrom(Array.from("0123456789-:+ ZT./,")),
        gs.characters(),
      ),
      "char",
    );
    chars.splice(index, edit === "replace" ? 1 : 0, char);
  }

  return chars.join("");
}

/**
 * What luxon's own parser gives for an input: a DateTime, valid or not, or
 * the error it throws.
 */
export function luxonResult(parse: () => DateTime): DateTime | Error {
  try {
    return parse();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}
