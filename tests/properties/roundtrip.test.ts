import * as hegel from "@hegeldev/hegel";
import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { isLeft } from "fp-ts/Either";
import {
  DateTime,
  DateTimeOptions,
  FixedOffsetZone,
  Info,
  SystemZone,
  Zone,
} from "luxon";
import { PathReporter } from "io-ts/PathReporter";
import { describe, expect, test } from "vitest";
import {
  dateTimeFromDate,
  dateTimeFromFormat,
  dateTimeFromMillis,
  dateTimeFromSeconds,
  EncodeOptions,
} from "../../lib";
import {
  anyRealmDates,
  drawAnyDateTime,
  drawCase,
  drawDateTime,
  drawFormatName,
  drawInstantDecodeOptions,
  drawLosslessFormat,
  fourDigitYears,
  hasWholeMinuteOffset,
  invalidWeekSettings,
  luxonKeepsWallClock,
  luxonResult,
  reach,
  right,
  roundTripLocales,
  roundTripNumberingSystems,
  sqlYears,
  property,
} from "./support";

// Property 1 of MM-1152: what a codec encodes, it decodes. Lossless formats
// give back the same instant, and the same offset with setZone or the given
// zone with `zone`; lossy ones re-encode to the same string. MM-1168 draws
// every kind of zone, format names in any case, and custom formats from a
// grammar.

/** Zones luxon knows, of every kind: names, offsets and instances. */
const knownZones = gs.oneOf<string | Zone>(
  gs.just("utc"),
  gs.temporal.zones(),
  gs.temporal.offsets().map((offset) => `UTC${offset}`),
  gs
    .integers({ minValue: -1439, maxValue: 1439 })
    .map((minutes) => FixedOffsetZone.instance(minutes)),
  gs.sampledFrom(["system", "default"]),
  gs.just(SystemZone.instance),
);

/**
 * How the codec places what it decodes: in the offset of the input
 * (`setZone`), or converted to a drawn zone.
 */
function drawPlacement(
  tc: TestCase,
): { setZone: true } | { zone: string | Zone } {
  return tc.draw(gs.booleans(), "setZone")
    ? { setZone: true }
    : { zone: tc.draw(knownZones, "zone") };
}

/**
 * A DateTime's offset in minutes, with -0 read as 0. luxon's system zone
 * negates `Date#getTimezoneOffset`, so a system zone at UTC (as on CI) has
 * offset -0, while UTC itself has 0: the same place, which `toBe` tells apart.
 */
function offsetOf(dateTime: DateTime): number {
  return dateTime.offset + 0;
}

function expectSamePlace(
  decoded: DateTime<true>,
  at: DateTime<true>,
  placement: { setZone: true } | { zone: string | Zone },
) {
  expect(decoded.toMillis()).toBe(at.toMillis());
  if ("zone" in placement) {
    expect(decoded.zone.equals(Info.normalizeZone(placement.zone))).toBe(true);
  } else {
    expect(offsetOf(decoded)).toBe(offsetOf(at));
  }
}

/** luxon's macros that write a zone name, which it doesn't parse. */
const zoneNameMacros = [
  "ttt",
  "tttt",
  "TTT",
  "TTTT",
  "fff",
  "ffff",
  "FFF",
  "FFFF",
];
/** Thai times end in "น.", which luxon doesn't parse. */
const thaiTimeMacros = ["t", "T", "f", "ff"];

const narrowSpace = "\u202f";

/**
 * Whether luxon's parser for `format` expects a narrow no-break space
 * (U+202F) where `encoded` has none. luxon builds the parser of a localized
 * macro from `Intl`'s formatToParts, and writes with `Intl`'s format in every
 * zone but UTC and offsets that aren't whole hours. On Node 24, formatToParts
 * writes U+202F in some dates where format writes a space: Russian `DD` is
 * "1 янв. 1970 г.", with U+202F before "г." only in the parser.
 */
function lacksNarrowSpace(
  encoded: string,
  format: string,
  options: DateTimeOptions,
): boolean {
  return DateTime.fromFormatExplain(encoded, format, options).tokens.some(
    ({ literal, val }) =>
      literal && val.includes(narrowSpace) && !encoded.includes(val),
  );
}

/** A zone, or none (the default zone), with the locale options. */
function drawInstantOptions(tc: TestCase) {
  const zone = tc.draw(gs.optional(knownZones), "zone");
  const locale = tc.draw(gs.optional(roundTripLocales), "locale");
  return {
    zone: zone ?? undefined,
    locale: locale ?? undefined,
    numberingSystem:
      tc.draw(gs.optional(roundTripNumberingSystems), "numberingSystem") ??
      undefined,
  };
}

describe("lossless formats decode back to the same instant", () => {
  test(
    "ISO, Extended and Basic, any year, any zone",
    property((tc) => {
      const at = drawAnyDateTime(tc);
      tc.assume(hasWholeMinuteOffset(at));
      const format = drawCase(
        tc,
        tc.draw(gs.sampledFrom(["ISO", "Extended", "Basic"]), "format"),
        "format",
      );
      const placement = drawPlacement(tc);
      const codec = dateTimeFromFormat({ ...placement, format }, {
        format,
        suppressMilliseconds: tc.draw(gs.booleans(), "suppressMs"),
        suppressSeconds: tc.draw(gs.booleans(), "suppressSeconds"),
      } as EncodeOptions);

      expectSamePlace(right(codec.decode(codec.encode(at))), at, placement);
    }),
  );

  test(
    "SQL, years 0 to 9999, any zone",
    property((tc) => {
      const at = drawAnyDateTime(tc, sqlYears);
      tc.assume(hasWholeMinuteOffset(at));
      const format = drawCase(tc, "SQL", "format");
      const placement = drawPlacement(tc);
      const codec = dateTimeFromFormat({ ...placement, format }, {
        format,
        includeOffsetSpace: tc.draw(gs.booleans(), "includeOffsetSpace"),
      } as EncodeOptions);

      expectSamePlace(right(codec.decode(codec.encode(at))), at, placement);
    }),
  );

  test("custom formats that write every field, in any order and style", () => {
    const seen = reach<
      | "calendar"
      | "week"
      | "ordinal"
      | "12-hour"
      | "round trip"
      | "offset in other digits"
      | "narrow offset minutes"
    >();
    hegel.test((tc) => {
      const { format, years, dateStyle, twelveHour, offset } =
        drawLosslessFormat(tc);
      seen(tc, dateStyle);
      if (twelveHour) {
        seen(tc, "12-hour");
      }
      const at = drawAnyDateTime(tc, years);
      tc.assume(hasWholeMinuteOffset(at));
      const options = {
        locale: tc.draw(roundTripLocales, "locale"),
        numberingSystem: tc.draw(
          gs.oneOf(gs.just("latn"), roundTripNumberingSystems),
          "numberingSystem",
        ),
        outputCalendar: "gregory",
      };
      const placement = drawPlacement(tc);
      const codec = dateTimeFromFormat({ ...placement, format, ...options });

      const encoded = codec.encode(at.reconfigure(options));
      const decoded = codec.decode(encoded);

      // two limits of luxon's, in the README: it writes an offset in Latin
      // digits but reads it in the numbering system's, and `Z` writes the
      // minutes unpadded (+0:5) but reads two digits
      const minutes = Math.abs(at.offset) % 60;
      if (options.numberingSystem !== "latn") {
        seen(tc, "offset in other digits");
        expect(isLeft(decoded)).toBe(true);
      } else if (offset === "Z" && minutes > 0 && minutes < 10) {
        seen(tc, "narrow offset minutes");
        expect(isLeft(decoded)).toBe(true);
      } else {
        seen(tc, "round trip");
        expectSamePlace(right(decoded), at, placement);
      }
    });
    seen.expect(
      "calendar",
      "week",
      "ordinal",
      "12-hour",
      "round trip",
      "offset in other digits",
    );
  });

  test(
    "an offset with seconds is written to the minute, so decode is less than a minute off",
    property((tc) => {
      // only IANA zones had local mean time, and most of them before 1900
      const at = drawDateTime(tc, { maxYear: 1900 }, "lmt");
      tc.assume(!hasWholeMinuteOffset(at));
      const codec = dateTimeFromFormat({ setZone: true });

      const decoded = right(codec.decode(codec.encode(at)));

      expect(Math.abs(decoded.toMillis() - at.toMillis())).toBeLessThan(60_000);
      expect(offsetOf(decoded)).toBe(Math.trunc(offsetOf(at)) + 0);
    }),
  );
});

describe("every codec decodes what it encodes", () => {
  test(
    "a codec named by any format name, in any case",
    property((tc) => {
      const format = drawFormatName(tc);
      const name = format.toLowerCase();
      const at = drawAnyDateTime(
        tc,
        // RFC 2822 and HTTP write a four-digit year, as SQL does
        name === "sql" || name === "rfc2822" || name === "http"
          ? sqlYears
          : name === "isodate"
            ? // a date decodes at midnight in the system zone (setZone, and
              // no offset to set), which on luxon's first or last day can be
              // out of range: the README's ends of the range
              { minYear: -271820, maxYear: 275759 }
            : {},
      );
      tc.assume(hasWholeMinuteOffset(at));
      // HTTP writes the year in GMT, which can be a year after or before the
      // zone's: 9999-12-31T15:00-09:00 writes as year 10000
      const gmtYear = at.toUTC().year;
      tc.assume(name !== "http" || (gmtYear >= 0 && gmtYear <= 9999));
      const codec = dateTimeFromFormat({ format, setZone: true });

      const once = codec.encode(at);
      const decoded = right(codec.decode(once));

      if (name === "isodate") {
        expect(codec.encode(decoded)).toBe(once);
      } else if (name === "rfc2822" || name === "http") {
        // to the second; HTTP is always in GMT
        expect(codec.encode(decoded)).toBe(once);
        expect(decoded.toMillis()).toBe(at.startOf("second").toMillis());
        expect(offsetOf(decoded)).toBe(name === "http" ? 0 : offsetOf(at));
      } else {
        // the same instant and offset; not always the same string, since
        // offset 0 outside UTC writes "+00:00" and decodes into UTC, "Z"
        expect(decoded.toMillis()).toBe(at.toMillis());
        expect(offsetOf(decoded)).toBe(offsetOf(at));
      }
    }),
  );

  test(
    "ISODate, any year, any zone",
    property((tc) => {
      const at = drawAnyDateTime(tc);
      // a date decodes at midnight, a wall-clock time luxon can misread next
      // to a transition: in Pacific/Palau, which skipped 31 December 1844 to
      // cross the date line, "1845-01-01" reads as 1845-01-02
      tc.assume(luxonKeepsWallClock(at.startOf("day")));
      const codec = dateTimeFromFormat(
        { zone: at.zone },
        {
          format: drawCase(tc, "ISODate", "format"),
        },
      );

      const once = codec.encode(at);

      expect(codec.encode(right(codec.decode(once)))).toBe(once);
    }),
  );

  test("custom formats in any locale and numbering system luxon reads back", () => {
    const seen = reach<
      "round trip" | "Thai time" | "zone name" | "narrow space"
    >();
    hegel.test((tc) => {
      const at = drawAnyDateTime(tc, fourDigitYears);
      tc.assume(luxonKeepsWallClock(at));
      const format = tc.draw(
        gs.oneOf(
          gs.sampledFrom([
            "yyyyMMdd",
            "dd/MM/yyyy HH:mm",
            "d MMMM yyyy",
            "d MMM yyyy, h:mm a",
            "EEEE, d MMMM yyyy HH:mm",
            "yyyy-MM-dd HH:mm:ss",
            "kkkk-'W'WW-c",
            "yyyy-ooo",
            "yyyyMMddHHmmssSSS",
            "LLL d, yy",
            "q yyyy",
          ]),
          // luxon's localized macros
          gs.sampledFrom(["D", "DD", "DDD", "DDDD", "t", "tt", "T", "TT"]),
          gs.sampledFrom(["f", "ff", "F", "FF"]),
          gs.sampledFrom(zoneNameMacros),
        ),
        "format",
      );
      const locale = tc.draw(roundTripLocales, "locale");
      const numberingSystem = tc.draw(
        roundTripNumberingSystems,
        "numberingSystem",
      );
      const options = { locale, numberingSystem, outputCalendar: "gregory" };
      const decodeOptions = { zone: at.zone, ...options };
      const codec = dateTimeFromFormat({ format, ...decodeOptions });

      const once = codec.encode(at.reconfigure(options));
      const decoded = codec.decode(once);

      // three limits of luxon's, in the README: it doesn't parse the zone
      // names these macros write, nor the "น." that ends a Thai time, and on
      // Node 24 it writes a space where its parser expects U+202F
      if (zoneNameMacros.includes(format)) {
        seen(tc, "zone name");
        expect(isLeft(decoded)).toBe(true);
      } else if (locale === "th" && thaiTimeMacros.includes(format)) {
        seen(tc, "Thai time");
        expect(isLeft(decoded)).toBe(true);
      } else if (lacksNarrowSpace(once, format, decodeOptions)) {
        seen(tc, "narrow space");
        expect(isLeft(decoded)).toBe(true);
      } else {
        // a format without a time decodes to midnight, or to the start of
        // a quarter; on local mean time then, the offset has seconds
        tc.assume(hasWholeMinuteOffset(right(decoded)));
        seen(tc, "round trip");
        expect(codec.encode(right(decoded))).toBe(once);
      }
    });
    seen.expect("round trip", "zone name");
  });
});

describe("Unix-time codecs", () => {
  /** Any instant luxon holds, the ends of its range included. */
  function drawInstant(tc: TestCase): DateTime<true> {
    const millis = tc.draw(
      gs.oneOf(
        gs.integers({ minValue: -8.64e15, maxValue: 8.64e15 }),
        gs.sampledFrom([0, -1, 8.64e15, -8.64e15]),
      ),
      "epoch milliseconds",
    );
    return DateTime.fromMillis(millis, { zone: "utc" }) as DateTime<true>;
  }

  test.each([
    ["dateTimeFromMillis", dateTimeFromMillis],
    ["dateTimeFromSeconds", dateTimeFromSeconds],
  ])(
    "%s decodes what it encodes to the same millisecond, in the zone and locale asked for",
    (_, unixCodec) => {
      property((tc) => {
        const options = drawInstantOptions(tc);
        const codec = unixCodec(options);
        const at = drawInstant(tc);

        const once = codec.encode(at);
        // luxon's own fromSeconds(toSeconds()) misses by a fraction of a
        // millisecond about once in a hundred
        const decoded = codec.decode(once);

        // a wall clock past the ends of the range: the README's limit
        if (isLeft(decoded)) {
          expect(Math.abs(at.toMillis())).toBeGreaterThan(8.64e15 - 86_400_000);
          return;
        }
        expect(decoded.right.toMillis()).toBe(at.toMillis());
        expect(codec.encode(decoded.right)).toBe(once);
        // in the zone and locale asked for, or the defaults
        expect(
          decoded.right.equals(
            DateTime.fromMillis(at.toMillis(), options) as DateTime<true>,
          ),
        ).toBe(true);
      })();
    },
  );
});

describe("dateTimeFromDate", () => {
  // luxon needs the wall-clock time in range too, so the first and last day
  // of a Date's range fail in zones east or west of UTC
  const day = 86_400_000;
  const dates = anyRealmDates(
    { minValue: new Date(-8.64e15 + day), maxValue: new Date(8.64e15 - day) },
    { invalid: false },
  );

  test(
    "keeps the instant of any valid Date, from any realm, in the zone and locale asked for",
    property((tc) => {
      const date = tc.draw(dates, "date");
      const options = drawInstantOptions(tc);

      const decoded = right(dateTimeFromDate(options).decode(date));

      expect(decoded.toMillis()).toBe(date.getTime());
      // in the zone and locale asked for, or the defaults
      expect(
        decoded.equals(
          DateTime.fromMillis(date.getTime(), options) as DateTime<true>,
        ),
      ).toBe(true);
    }),
  );

  test("decodes exactly the Dates luxon can represent, with any options, at the ends of the range too", () => {
    const seen = reach<"valid" | "invalid" | "throws">();
    hegel.test((tc) => {
      const date = tc.draw(anyRealmDates(), "date");
      const options = drawInstantDecodeOptions(tc);
      // the one option luxon's fromJSDate throws on, more often than the
      // shared options draw it
      if (tc.draw(gs.weightedBooleans(0.2), "invalid weekSettings, again")) {
        options.weekSettings = invalidWeekSettings;
      }

      const result = dateTimeFromDate(options).decode(date);
      const expected = luxonResult(() => DateTime.fromJSDate(date, options));

      if (expected instanceof Error) {
        seen(tc, "throws");
        expect(PathReporter.report(result)).toStrictEqual([expected.message]);
      } else if (expected.isValid) {
        seen(tc, "valid");
        expect(right(result).equals(expected)).toBe(true);
      } else {
        seen(tc, "invalid");
        expect(isLeft(result)).toBe(true);
      }
    });
    seen.expect("valid", "invalid", "throws");
  });

  test(
    "encodes ISO that dateTimeFromFormat decodes to the same instant",
    property((tc) => {
      const date = tc.draw(dates, "date");
      const zone = tc.draw(knownZones, "zone");
      const fromDate = dateTimeFromDate({ zone });
      const fromISO = dateTimeFromFormat({ setZone: true });

      const decoded = right(fromDate.decode(date));
      tc.assume(hasWholeMinuteOffset(decoded));
      const iso = fromDate.encode(decoded);

      expect(right(fromISO.decode(iso)).toMillis()).toBe(date.getTime());
    }),
  );
});
