import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { Validation } from "io-ts";
import { PathReporter } from "io-ts/PathReporter";
import { DateTime, DateTimeOptions, Settings } from "luxon";
import { afterEach, describe, expect, test } from "vitest";
import { dateTimeFromFormat, EncodeOptions } from "../../lib";
import {
  drawDateTime,
  drawNearby,
  fourDigitYears,
  locales,
  luxonResult,
  numberingSystems,
  outputCalendars,
  right,
  property,
} from "./support";

// Property 2 of MM-1152: decode is luxon's parser, wrapped. For any input
// and options it succeeds exactly when luxon gives a valid DateTime, with an
// equal one (same instant, zone, locale, numbering system and calendar), and
// fails with luxon's explanation, or the message of what luxon throws.

function expectSameAsLuxon(
  result: Validation<DateTime<true>>,
  expected: DateTime | Error,
  source: string,
) {
  if (expected instanceof Error) {
    expect(PathReporter.report(result)).toStrictEqual([expected.message]);
  } else if (expected.isValid) {
    expect(right(result).equals(expected)).toBe(true);
  } else {
    expect(PathReporter.report(result)).toStrictEqual([
      expected.invalidExplanation ?? `Failed to decode from ${source}`,
    ]);
  }
}

function drawDecodeOptions(tc: hegel.TestCase): DateTimeOptions {
  return {
    zone: tc.draw(gs.oneOf(gs.temporal.zones(), gs.just("utc")), "zone"),
    setZone: tc.draw(gs.booleans(), "setZone"),
    locale: tc.draw(locales, "locale"),
    numberingSystem: tc.draw(numberingSystems, "numberingSystem"),
    outputCalendar: tc.draw(outputCalendars, "outputCalendar"),
  };
}

const isoLike = gs.fromRegex(
  String.raw`[+-]?\d{4,6}(-?\d{2}(-?\d{2})?)?([T ]\d{2}(:?\d{2}(:?\d{2}([.,]\d{1,12})?)?)?)?(Z|[+-]\d{2}(:?\d{2})?)?`,
  { fullmatch: true },
);

const formats = gs.sampledFrom([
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
]);

describe("decode agrees with luxon on any input", () => {
  test(
    "ISO",
    property((tc) => {
      const options = drawDecodeOptions(tc);
      const at = drawDateTime(tc);
      const input = tc.draw(
        gs.oneOf(isoLike, gs.just(at.toISO()), gs.text({ maxSize: 40 })),
        "input",
      );
      const nearby = drawNearby(tc, input);

      expectSameAsLuxon(
        dateTimeFromFormat({ ...options, format: "ISO" }).decode(nearby),
        luxonResult(() => DateTime.fromISO(nearby, options)),
        "ISO",
      );
    }),
  );

  test(
    "SQL",
    property((tc) => {
      const options = drawDecodeOptions(tc);
      const at = drawDateTime(tc, fourDigitYears);
      const input = tc.draw(
        gs.oneOf(
          gs.just(at.toSQL()),
          gs.just(at.toSQL({ includeZone: true })),
          gs.just(at.toSQLDate()),
          isoLike,
          gs.text({ maxSize: 40 }),
        ),
        "input",
      );
      const nearby = drawNearby(tc, input);

      expectSameAsLuxon(
        dateTimeFromFormat({ ...options, format: "SQL" }).decode(nearby),
        luxonResult(() => DateTime.fromSQL(nearby, options)),
        "SQL",
      );
    }),
  );

  test(
    "custom formats, in any locale, numbering system and calendar",
    property((tc) => {
      const options = drawDecodeOptions(tc);
      const format = tc.draw(formats, "format");
      const at = drawDateTime(tc, fourDigitYears);
      const written = at
        .reconfigure({
          locale: options.locale,
          numberingSystem: options.numberingSystem,
          outputCalendar: options.outputCalendar,
        })
        .toFormat(format);
      const input = tc.draw(
        gs.oneOf(gs.just(written), gs.text({ maxSize: 40 })),
        "input",
      );
      const nearby = drawNearby(tc, input);

      expectSameAsLuxon(
        dateTimeFromFormat({ ...options, format }).decode(nearby),
        luxonResult(() => DateTime.fromFormat(nearby, format, options)),
        format,
      );
    }),
  );
});

// luxon's setters take null to go back to the system's default
const unset = null as unknown as string;

describe("luxon's defaults change between decodes", () => {
  afterEach(() => {
    Settings.defaultLocale = unset;
    Settings.defaultNumberingSystem = unset;
    Settings.defaultOutputCalendar = unset;
  });

  // Codecs built once, before any default changes: each must follow the
  // defaults luxon has when it decodes, as DateTime.fromFormat does (MM-1149).
  test(
    "custom-format codecs keep matching DateTime.fromFormat",
    property((tc) => {
      const codecs = [
        "d MMMM yyyy",
        "EEEE, d MMM yyyy h:mm a",
        "dd/MM/yyyy HH:mm",
      ].map((format) => ({
        format,
        codec: dateTimeFromFormat({ format, zone: "utc" }),
      }));

      const machine: hegel.stateful.StateMachine<null> = {
        rules: {
          setDefaultLocale: (tc) => {
            Settings.defaultLocale =
              tc.draw(gs.optional(locales), "defaultLocale") ?? unset;
          },
          setDefaultNumberingSystem: (tc) => {
            Settings.defaultNumberingSystem =
              tc.draw(
                gs.optional(numberingSystems),
                "defaultNumberingSystem",
              ) ?? unset;
          },
          setDefaultOutputCalendar: (tc) => {
            Settings.defaultOutputCalendar =
              tc.draw(gs.optional(outputCalendars), "defaultOutputCalendar") ??
              unset;
          },
          decode: (tc) => {
            const { format, codec } = tc.draw(gs.sampledFrom(codecs), "codec");
            // written with the current defaults, as an app would
            const input = drawDateTime(tc, fourDigitYears)
              .setZone("utc")
              .toFormat(format);

            expectSameAsLuxon(
              codec.decode(input),
              luxonResult(() =>
                DateTime.fromFormat(input, format, { zone: "utc" }),
              ),
              format,
            );
          },
        },
      };

      hegel.stateful.run(tc, machine, null);
    }),
  );
});

describe("encode writes what luxon's formatter writes", () => {
  test(
    "ISO, Extended, Basic, ISODate, SQL and custom formats",
    property((tc) => {
      const at = drawDateTime(tc);
      const suppressMilliseconds = tc.draw(gs.booleans(), "suppressMs");
      const includeOffset = tc.draw(gs.booleans(), "includeOffset");
      const locale = tc.draw(locales, "locale");
      const format = tc.draw(formats, "format");
      const encode = (encodeOptions: EncodeOptions, dateTime = at) =>
        dateTimeFromFormat(undefined, encodeOptions).encode(dateTime);

      for (const name of ["ISO", "iso", "Extended", "extended"] as const) {
        expect(
          encode({ format: name, suppressMilliseconds, includeOffset }),
        ).toBe(at.toISO({ suppressMilliseconds, includeOffset }));
      }
      for (const name of ["Basic", "basic"] as const) {
        expect(encode({ format: name, includeOffset })).toBe(
          at.toISO({ format: "basic", includeOffset }),
        );
      }
      expect(encode({ format: "ISODate" })).toBe(at.toISODate());
      const sqlOptions = {
        includeOffset,
        includeZone: tc.draw(gs.booleans(), "includeZone"),
        includeOffsetSpace: tc.draw(gs.booleans(), "includeOffsetSpace"),
      };
      for (const name of ["SQL", "sql"] as const) {
        expect(encode({ format: name, ...sqlOptions })).toBe(
          at.toSQL(sqlOptions),
        );
      }
      // the system zone, which a default decode returns, writes its own name
      const local = at.toLocal();
      expect(encode({ format: "SQL", ...sqlOptions }, local)).toBe(
        local.toSQL(sqlOptions),
      );
      expect(encode({ format, locale })).toBe(at.toFormat(format, { locale }));
    }),
  );
});
