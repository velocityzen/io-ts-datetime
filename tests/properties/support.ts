import * as hegel from "@hegeldev/hegel";
import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isLeft } from "fp-ts/Either";
import { Validation } from "io-ts";
import { PathReporter } from "io-ts/PathReporter";
import { expect } from "vitest";
import {
  DateTime,
  DateTimeMaybeValid,
  DateTimeOptions,
  FixedOffsetZone,
  IANAZone,
  Settings,
  SystemZone,
  WeekSettings,
  Zone,
} from "luxon";
import { runInNewContext } from "node:vm";
import type { InstantDecodeOptions } from "../../lib";

/**
 * Shared generators and helpers for the property tests.
 *
 * Each generator mixes three kinds of value: the ones apps use, the edges of
 * what luxon accepts, and values luxon rejects. The properties compare the
 * codecs with luxon on all three, so a narrow generator would only show that
 * the happy path works.
 */

export interface YearRange {
  minYear?: number;
  maxYear?: number;
}

/** Years every format can write with four digits. */
export const fourDigitYears: YearRange = { minYear: 1000, maxYear: 9999 };

/**
 * The years luxon's SQL parser and custom-format years (`yyyy`) read back:
 * outside them luxon writes a sign or more digits than it parses.
 */
export const sqlYears: YearRange = { minYear: 0, maxYear: 9999 };

/**
 * A valid DateTime at millisecond precision in a drawn IANA zone. Hegel's
 * zoned datetimes aim at DST gaps and folds and at the ends of the range, in
 * the zones the host's `Intl` knows: the database luxon uses. Without a range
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

  return valid(
    DateTime.fromMillis(zoned.epochMilliseconds, { zone: zoned.timeZone }),
  );
}

const day = 86_400_000;

/** The first or last millisecond of a year, in UTC. */
function edgeOfYear(year: number, edge: "start" | "end"): number {
  const date = new Date(0);
  date.setUTCFullYear(edge === "start" ? year : year + 1, 0, 1);
  return edge === "start" ? date.getTime() : date.getTime() - 1;
}

/** Offsets in minutes: the edges of a day, common odd ones, and any other. */
const offsetMinutes = gs.oneOf(
  gs.sampledFrom([0, 1, -1, 60, -60, 330, 345, 765, -210, -1439, 1439]),
  gs.integers({ minValue: -1439, maxValue: 1439 }),
);

/**
 * A valid DateTime in any kind of zone luxon has: an IANA zone (from
 * {@link drawDateTime}), UTC, a fixed offset, or the system zone, which a
 * default decode returns. A range bounds the year in every zone.
 */
export function drawAnyDateTime(
  tc: TestCase,
  range: YearRange = {},
  label = "at",
): DateTime<true> {
  const kind = tc.draw(
    gs.sampledFrom(["iana", "utc", "fixed offset", "system"] as const),
    `${label}: zone kind`,
  );
  if (kind === "iana") {
    return drawDateTime(tc, range, label);
  }

  const zone =
    kind === "utc"
      ? FixedOffsetZone.utcInstance
      : kind === "system"
        ? SystemZone.instance
        : FixedOffsetZone.instance(tc.draw(offsetMinutes, `${label}: offset`));

  // three days inside the range: the wall clock is in it in any zone, and
  // so is luxon's first guess when it reads that wall clock back, which
  // starts from the zone's offset today (Pacific/Kiritimati: +14:00 now,
  // -10:29 then); the README's ends of the range
  const margin = 3 * day;
  const min =
    range.minYear === undefined
      ? -8.64e15 + margin
      : edgeOfYear(range.minYear, "start") + margin;
  const max =
    range.maxYear === undefined
      ? 8.64e15 - margin
      : edgeOfYear(range.maxYear, "end") - margin;
  const millis = tc.draw(
    gs.oneOf(
      gs.integers({ minValue: min, maxValue: max }),
      gs.sampledFrom([0, min, max]),
    ),
    `${label}: epoch milliseconds`,
  );

  return valid(DateTime.fromMillis(millis, { zone }));
}

function valid(dateTime: DateTimeMaybeValid): DateTime<true> {
  if (!dateTime.isValid) {
    throw new Error(
      `drew a DateTime luxon can't represent: ${dateTime.invalidExplanation ?? ""}`,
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

/**
 * A reach counter: `seen(tc, outcome)` records an outcome as a Hegel event
 * (`PROPERTY_STATISTICS=1` prints their shares) and counts it;
 * `seen.expect(...)`, after the property, fails if no test case reached one
 * of them. A green property whose interesting outcomes never happened passed
 * without testing anything.
 */
export function reach<K extends string>(): ((tc: TestCase, key: K) => void) & {
  expect: (...keys: K[]) => void;
} {
  const counts = new Map<K, number>();
  const seen = (tc: TestCase, key: K) => {
    tc.event(key);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  return Object.assign(seen, {
    expect: (...keys: K[]) => {
      for (const key of keys) {
        expect(
          counts.get(key) ?? 0,
          `no test case reached "${key}"`,
        ).toBeGreaterThan(0);
      }
    },
  });
}

/**
 * Before standard time, zones ran on local mean time, whose offsets have
 * seconds (Africa/Abidjan: -00:16:08). ISO, SQL and `ZZ` write the offset to
 * the minute, so such an instant can't round-trip. luxon's system zone takes
 * its offset from `Date`, rounded to the minute (-04:56 for New York in
 * 1883), but formats with `Intl`, which keeps the seconds (-04:56:02): a date
 * decoded at midnight writes as 23:59:58 the day before. So the system zone
 * is judged by the IANA zone behind it.
 */
export function hasWholeMinuteOffset(dateTime: DateTime): boolean {
  const zone =
    dateTime.zone.type === "system"
      ? IANAZone.create(dateTime.zone.name)
      : dateTime.zone;
  return Number.isInteger(zone.offset(dateTime.toMillis()));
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

// --- zones, locales, numbering systems and calendars -----------------------

/** Zone names luxon rejects. */
export const rejectedZones = gs.sampledFrom([
  "",
  "Mars/Olympus",
  "America/New York",
  "utc+5:30x",
]);

/**
 * Zone names that look wrong but that luxon accepts: a 25-hour offset, and an
 * ISO offset, which `Intl` reads as a zone where it supports offset zones.
 */
const oddZones = gs.sampledFrom(["UTC+25", "+05:30"]);

/**
 * Zones a caller can pass: IANA names and `Zone` instances, the names luxon
 * gives UTC, fixed offsets (`UTC+5:30`), the system zone, names luxon
 * rejects, and names that look wrong but that luxon accepts.
 */
export const zones: gs.PrintableGenerator<string | Zone> = gs.oneOf<
  string | Zone
>(
  gs.just("utc"),
  gs.temporal.zones(),
  gs.sampledFrom(["UTC", "gmt", "Etc/UTC", "system", "local", "default"]),
  gs.temporal.offsets().map((offset) => `UTC${offset}`),
  offsetMinutes.map((minutes) => FixedOffsetZone.instance(minutes)),
  gs.temporal.zones().map((name) => IANAZone.create(name)),
  gs.just(SystemZone.instance),
  rejectedZones,
  oddZones,
);

const knownLocales = [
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

/**
 * Locales: common ones, tags with Unicode extensions and scripts, well-formed
 * tags `Intl` doesn't know (it falls back), and malformed tags, which `Intl`
 * throws on.
 */
export const locales = gs.oneOf(
  gs.sampledFrom(knownLocales),
  gs.sampledFrom([
    "en-u-nu-thai",
    "ar-EG-u-nu-latn",
    "th-TH-u-ca-buddhist",
    "ja-JP-u-ca-japanese",
    "zh-Hant-TW",
    "de-CH-1996",
    "EN-us",
  ]),
  gs.fromRegex("[a-z]{2,3}(-[A-Z]{2})?", { fullmatch: true }),
  gs.sampledFrom(["", "i", "en_US", "123", "en-", "x-private"]),
);

const knownNumberingSystems = [
  "latn",
  "arab",
  "deva",
  "thai",
  "hanidec",
  "beng",
  "fullwide",
];

/** Every numbering system `Intl` supports, and names it doesn't. */
export const numberingSystems = gs.oneOf(
  gs.sampledFrom(knownNumberingSystems),
  gs.sampledFrom(Intl.supportedValuesOf("numberingSystem")),
  gs.sampledFrom(["", "nope", "LATN", "latn-x"]),
);

/** Every calendar `Intl` supports, and names it doesn't. */
export const outputCalendars = gs.oneOf(
  gs.sampledFrom(["gregory", "buddhist", "islamic", "japanese", "hebrew"]),
  gs.sampledFrom(Intl.supportedValuesOf("calendar")),
  gs.sampledFrom(["", "nope", "GREGORY"]),
);

/**
 * Week settings. Parsing doesn't use them, but the DateTime a decode returns
 * carries them.
 */
const weekSettings: gs.PrintableGenerator<WeekSettings> = gs
  .record({
    firstDay: gs.integers({ minValue: 1, maxValue: 7 }),
    minimalDays: gs.integers({ minValue: 1, maxValue: 7 }),
    weekend: gs.subsequences([1, 2, 3, 4, 5, 6, 7]),
  })
  .map((settings) => settings as WeekSettings);

/** Week settings luxon refuses: every parse with them throws. */
export const invalidWeekSettings = {
  firstDay: 0,
  minimalDays: 9,
  weekend: [8],
} as unknown as WeekSettings;

/**
 * The locales and numbering systems luxon also parses back what it formats.
 * luxon 3.7.2:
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
  knownLocales.filter((locale) => locale !== "ja" && locale !== "fa"),
);
export const roundTripNumberingSystems = gs.sampledFrom(
  knownNumberingSystems.filter((system) => system !== "fullwide"),
);

/**
 * Decode options as a caller writes them: each one present or left out (so
 * luxon's `Settings` defaults apply), drawn from the wide generators above.
 */
export function drawDecodeOptions(tc: TestCase): DateTimeOptions {
  const options: DateTimeOptions = {};
  const zone = tc.draw(gs.optional(zones), "zone");
  if (zone !== null) {
    options.zone = zone;
  }
  const setZone = tc.draw(gs.optional(gs.booleans()), "setZone");
  if (setZone !== null) {
    options.setZone = setZone;
  }
  const locale = tc.draw(gs.optional(locales), "locale");
  if (locale !== null) {
    options.locale = locale;
  }
  const numberingSystem = tc.draw(
    gs.optional(numberingSystems),
    "numberingSystem",
  );
  if (numberingSystem !== null) {
    options.numberingSystem = numberingSystem;
  }
  const outputCalendar = tc.draw(
    gs.optional(outputCalendars),
    "outputCalendar",
  );
  if (outputCalendar !== null) {
    options.outputCalendar = outputCalendar;
  }
  const week = tc.draw(gs.optional(weekSettings), "weekSettings");
  if (week !== null) {
    options.weekSettings = week;
  }
  // luxon throws on these once the input parses; rare, so they don't crowd
  // out the cases that parse
  if (tc.draw(gs.weightedBooleans(0.05), "invalid weekSettings")) {
    options.weekSettings = invalidWeekSettings;
  }

  return options;
}

/**
 * Decode options for an instant (a `Date` or a Unix time): the same wide
 * options, without `setZone`, which an instant has no offset for.
 */
export function drawInstantDecodeOptions(tc: TestCase): InstantDecodeOptions {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { setZone, ...options } = drawDecodeOptions(tc);
  return options;
}

// --- Unix times -------------------------------------------------------------

/** The most milliseconds from 1970 a `Date`, and a `DateTime`, holds. */
export const maxMillis = 8.64e15;

/**
 * Unix times in units of `unit` milliseconds (1 for milliseconds, 1000 for
 * seconds), as callers send them: what `toMillis` or `toSeconds` writes, any
 * number in range with any fraction, half a millisecond (which rounding
 * decides), the ends of the range, -0, and numbers past the range or not
 * finite at all.
 */
export function unixTimes(unit: 1 | 1000): gs.PrintableGenerator<number> {
  const max = maxMillis / unit;
  const millis = gs.integers({ minValue: -maxMillis, maxValue: maxMillis });
  return gs.oneOf(
    millis.map((ms) => ms / unit),
    gs.floats({ minValue: -max, maxValue: max }),
    gs
      .integers({ minValue: -(2 ** 52), maxValue: 2 ** 52 })
      .map((ms) => (ms + 0.5) / unit),
    gs.sampledFrom([0, -0, max, -max, max + 1, -max - 1, 2 ** 53, -(2 ** 53)]),
    gs.sampledFrom([NaN, Infinity, -Infinity]),
    gs.floats(),
  );
}

// --- formats ----------------------------------------------------------------

/** The names a codec reads with one of luxon's parsers rather than as tokens. */
export const formatNames = [
  "ISO",
  "SQL",
  "Basic",
  "Extended",
  "ISODate",
  "RFC2822",
  "HTTP",
];

export function isFormatName(format: string): boolean {
  return formatNames.some(
    (name) => name.toLowerCase() === format.toLowerCase(),
  );
}

/** `name` as written, lowercased, uppercased, or in a drawn mix of cases. */
export function drawCase(tc: TestCase, name: string, label: string): string {
  const style = tc.draw(
    gs.sampledFrom(["as written", "lower", "upper", "mixed"] as const),
    `${label}: case`,
  );
  switch (style) {
    case "as written":
      return name;
    case "lower":
      return name.toLowerCase();
    case "upper":
      return name.toUpperCase();
    case "mixed": {
      const upper = tc.draw(
        gs.arrays(gs.booleans(), {
          minSize: name.length,
          maxSize: name.length,
        }),
        `${label}: uppercase`,
      );
      return Array.from(name)
        .map((char, i) => (upper[i] ? char.toUpperCase() : char.toLowerCase()))
        .join("");
    }
  }
}

/** A format name, in any case. */
export function drawFormatName(tc: TestCase, label = "format name"): string {
  return drawCase(tc, tc.draw(gs.sampledFrom(formatNames), label), label);
}

/** Every token luxon formats, and most of them parse. */
const formatTokens = [
  "S",
  "SSS",
  "u",
  "uu",
  "uuu",
  "s",
  "ss",
  "m",
  "mm",
  "h",
  "hh",
  "H",
  "HH",
  "Z",
  "ZZ",
  "ZZZ",
  "ZZZZ",
  "ZZZZZ",
  "z",
  "a",
  "d",
  "dd",
  "c",
  "ccc",
  "cccc",
  "ccccc",
  "E",
  "EEE",
  "EEEE",
  "EEEEE",
  "L",
  "LL",
  "LLL",
  "LLLL",
  "LLLLL",
  "M",
  "MM",
  "MMM",
  "MMMM",
  "MMMMM",
  "y",
  "yy",
  "yyyy",
  "yyyyyy",
  "G",
  "GG",
  "GGGGG",
  "kk",
  "kkkk",
  "W",
  "WW",
  "n",
  "nn",
  "ii",
  "iiii",
  "o",
  "ooo",
  "q",
  "qq",
  "D",
  "DD",
  "DDD",
  "DDDD",
  "t",
  "tt",
  "ttt",
  "tttt",
  "T",
  "TT",
  "TTT",
  "TTTT",
  "f",
  "ff",
  "fff",
  "ffff",
  "F",
  "FF",
  "FFF",
  "FFFF",
  "X",
  "x",
];

const separators = [" ", "-", "/", ":", ".", ",", "T", "_", ", ", "|"];

/** Formats apps use: the simplest first, so failures shrink to them. */
const curatedFormats = [
  "yyyyMMdd",
  "dd/MM/yyyy HH:mm",
  "d MMMM yyyy",
  "d MMM yyyy, h:mm a",
  "EEEE, d MMMM yyyy HH:mm",
  "yyyy-MM-dd'T'HH:mm:ss.SSSZZ",
  "kkkk-'W'WW-c",
  "yyyy-ooo",
  "X",
  "x",
  "yyyy-MM-dd HH:mm z",
];

/**
 * Custom format strings: formats apps use, any sequence of luxon's tokens,
 * separators and quoted literals (the empty format too), and arbitrary text,
 * unterminated quotes included. Format names are left out: a codec reads
 * "ISO" or "sql" as that format, not as tokens.
 */
export const formatStrings = gs
  .oneOf(
    gs.sampledFrom(curatedFormats),
    gs
      .arrays(
        gs.oneOf(
          gs.sampledFrom(formatTokens),
          gs.sampledFrom(separators),
          gs.text({ maxSize: 4 }).map((literal) => `'${literal}'`),
        ),
        { maxSize: 8 },
      )
      .map((parts) => parts.join("")),
    gs.text({ maxSize: 12 }),
  )
  .filter((format) => !isFormatName(format));

/** Separators between the fields of a lossless format. */
const fieldSeparators = [" ", "-", "/", ":", ".", ",", "|", " - ", "'T'", "_"];

/**
 * A custom format that writes every field of an instant: the date as a
 * calendar date, week date or ordinal date, the time on a 24- or 12-hour
 * clock down to the millisecond, each field in a drawn style and order with
 * drawn separators, and the offset last (an offset followed by `:` and digits
 * would read them as its minutes).
 */
export function drawLosslessFormat(tc: TestCase): {
  format: string;
  years: YearRange;
  dateStyle: "calendar" | "week" | "ordinal";
  twelveHour: boolean;
  offset: "ZZ" | "Z" | "ZZZ";
} {
  const pick = (tokens: string[], label: string) =>
    tc.draw(gs.sampledFrom(tokens), label);

  const dateStyle = tc.draw(
    gs.sampledFrom(["calendar", "week", "ordinal"] as const),
    "date style",
  );
  const date =
    dateStyle === "calendar"
      ? [
          pick(["yyyy", "y"], "year"),
          pick(["MM", "M", "MMM", "MMMM", "LL", "L", "LLL", "LLLL"], "month"),
          pick(["dd", "d"], "day"),
        ]
      : dateStyle === "week"
        ? ["kkkk", pick(["WW", "W"], "week"), pick(["c", "E"], "weekday")]
        : ["yyyy", pick(["ooo", "o"], "ordinal")];

  const twelveHour = tc.draw(gs.booleans(), "12-hour clock");
  const time = [
    twelveHour ? pick(["hh", "h"], "hour") : pick(["HH", "H"], "hour"),
    pick(["mm", "m"], "minute"),
    pick(["ss", "s"], "second"),
    pick(["SSS", "S", "u"], "millisecond"),
    ...(twelveHour ? ["a"] : []),
  ];

  const fields = tc.draw(gs.permutations([...date, ...time]), "order");
  const offset = tc.draw(gs.sampledFrom(["ZZ", "Z", "ZZZ"] as const), "offset");
  const parts = [...fields, offset].flatMap((field, i) =>
    i === 0
      ? [field]
      : [pick(fieldSeparators, `separator ${String(i)}`), field],
  );

  return {
    format: parts.join(""),
    // week years run a few days past the calendar year at each end
    years: dateStyle === "week" ? { minYear: 1, maxYear: 9998 } : sqlYears,
    dateStyle,
    twelveHour,
    offset,
  };
}

// --- inputs -----------------------------------------------------------------

/** Characters that sit next to valid ones in real input. */
const nearbyChars = Array.from("0123456789-:+ ZzTt./,−‎ ٣३２๓");

/**
 * `input` after 0 to 4 edits: a character dropped, replaced or inserted, the
 * case changed, whitespace added at either end, or a long run of one
 * character appended. Strings next to valid ones reach further into a parser
 * than random text, and long ones test how its time grows.
 */
export function drawNearby(tc: TestCase, input: string): string {
  let chars = Array.from(input);
  const count = tc.draw(
    gs.oneOf(gs.just(0), gs.integers({ minValue: 1, maxValue: 4 })),
    "edits",
  );

  for (let n = 1; n <= count; n++) {
    const label = `edit ${String(n)}`;
    const edit = tc.draw(
      gs.sampledFrom([
        "drop",
        "replace",
        "insert",
        "upper case",
        "lower case",
        "pad",
        "long run",
      ] as const),
      label,
    );
    const index = () =>
      tc.draw(
        gs.integers({ minValue: 0, maxValue: Math.max(chars.length - 1, 0) }),
        `${label}: index`,
      );
    const char = () =>
      tc.draw(
        gs.oneOf(gs.sampledFrom(nearbyChars), gs.characters()),
        `${label}: char`,
      );

    switch (edit) {
      case "drop":
        chars.splice(index(), 1);
        break;
      case "replace":
        chars.splice(index(), 1, char());
        break;
      case "insert":
        chars.splice(index(), 0, char());
        break;
      case "upper case":
        chars = Array.from(chars.join("").toUpperCase());
        break;
      case "lower case":
        chars = Array.from(chars.join("").toLowerCase());
        break;
      case "pad": {
        const space = tc.draw(
          gs.sampledFrom([" ", "\t", "\n", " ", "  "]),
          `${label}: space`,
        );
        if (tc.draw(gs.booleans(), `${label}: at start`)) {
          chars.unshift(space);
        } else {
          chars.push(space);
        }
        break;
      }
      case "long run": {
        const length = tc.draw(
          gs.sampledFrom([16, 1_000, 50_000]),
          `${label}: length`,
        );
        chars.push(char().repeat(length));
        break;
      }
    }
  }

  return chars.join("");
}

class DateSubclass extends Date {}

/**
 * `Date`s as code receives them: from this realm or another (a vm context,
 * an iframe, jsdom), of a subclass, and invalid ones.
 */
export function anyRealmDates(
  range?: gs.temporal.JsDateOptions,
  { invalid = true }: { invalid?: boolean } = {},
): gs.PrintableGenerator<Date> {
  const dates = gs.temporal.jsDates(range);
  const valid = [
    dates,
    dates.map(
      (date) => runInNewContext(`new Date(${String(date.getTime())})`) as Date,
    ),
    dates.map((date) => new DateSubclass(date.getTime())),
  ];
  return invalid
    ? gs.oneOf<Date>(
        ...valid,
        gs.just(new Date(Number.NaN)),
        gs.just(runInNewContext("new Date(NaN)") as Date),
      )
    : gs.oneOf<Date>(...valid);
}

/**
 * `at` written the ways callers write instants, in other formats too: what a
 * codec gets when someone passes the wrong format.
 */
export function drawWritten(tc: TestCase, at: DateTime<true>): string {
  // luxon formats through Intl, which throws on a malformed locale, and a
  // test may have set one as luxon's default
  const written = [
    () => at.toISO(),
    () => at.toISO({ format: "basic" }),
    () => at.toISO({ suppressMilliseconds: true, includeOffset: false }),
    () => at.toISODate(),
    () => at.toISOTime(),
    () => at.toSQL(),
    () => at.toSQLDate(),
    () => at.toRFC2822(),
    () => at.toHTTP(),
    () => at.toFormat("yyyyMMdd"),
    () => String(at.toMillis()),
    () => String(at.toSeconds()),
  ]
    .map(outcome)
    .filter((s): s is string => typeof s === "string");

  return tc.draw(gs.sampledFrom(written), "written as");
}

// --- outcomes ---------------------------------------------------------------

/** The value of a Right, or a failure naming every error of a Left. */
export function right<A>(result: Validation<A>): A {
  if (isLeft(result)) {
    throw new Error(PathReporter.report(result).join("\n"));
  }

  return result.right;
}

/** What `f` returns, or the error it throws. */
export function outcome<A>(f: () => A): A | Error {
  try {
    return f();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

/**
 * What luxon's own parser gives for an input: a DateTime, valid or not, or
 * the error it throws.
 */
export const luxonResult: (parse: () => DateTime) => DateTime | Error = outcome;

// --- luxon's settings -------------------------------------------------------

export interface LuxonSettings {
  throwOnInvalid: boolean;
  defaultZone: string | Zone;
  defaultLocale: string;
  defaultNumberingSystem: string;
  defaultOutputCalendar: string;
  twoDigitCutoffYear: number;
}

/** luxon's setters take null to go back to the system's default. */
export const unset = null as unknown as string;

/** luxon's settings as the tests start them. */
const initialSettings: LuxonSettings = {
  throwOnInvalid: false,
  defaultZone: SystemZone.instance,
  defaultLocale: unset,
  defaultNumberingSystem: unset,
  defaultOutputCalendar: unset,
  twoDigitCutoffYear: 60,
};

/**
 * Puts luxon's settings back as the tests start them. A property that changes
 * them calls this first in each test case, so no test case sees settings an
 * earlier one left behind.
 */
export function resetSettings(): void {
  Object.assign(Settings, initialSettings);
}

/** Calls `f` with luxon's settings changed, and puts them back afterwards. */
export function withSettings<A>(
  settings: Partial<LuxonSettings>,
  f: () => A,
): A {
  resetSettings();
  Object.assign(Settings, settings);
  try {
    return f();
  } finally {
    resetSettings();
  }
}

/**
 * Settings an app may have set on luxon before it decodes: each one left at
 * luxon's default or drawn from the wide generators, malformed values too.
 */
export function drawSettings(tc: TestCase): Partial<LuxonSettings> {
  const settings: Partial<LuxonSettings> = {
    throwOnInvalid: tc.draw(gs.booleans(), "throwOnInvalid"),
  };
  const zone = tc.draw(gs.optional(zones), "defaultZone");
  if (zone !== null) {
    settings.defaultZone = zone;
  }
  const locale = tc.draw(gs.optional(locales), "defaultLocale");
  if (locale !== null) {
    settings.defaultLocale = locale;
  }
  const numberingSystem = tc.draw(
    gs.optional(numberingSystems),
    "defaultNumberingSystem",
  );
  if (numberingSystem !== null) {
    settings.defaultNumberingSystem = numberingSystem;
  }
  const outputCalendar = tc.draw(
    gs.optional(outputCalendars),
    "defaultOutputCalendar",
  );
  if (outputCalendar !== null) {
    settings.defaultOutputCalendar = outputCalendar;
  }
  const cutoff = tc.draw(
    gs.optional(
      gs.oneOf(
        gs.sampledFrom([60, 0, 50, 99]),
        gs.integers({ minValue: 0, maxValue: 99 }),
      ),
    ),
    "twoDigitCutoffYear",
  );
  if (cutoff !== null) {
    settings.twoDigitCutoffYear = cutoff;
  }
  return settings;
}
