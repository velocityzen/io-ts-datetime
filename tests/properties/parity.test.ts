import * as hegel from "@hegeldev/hegel";
import type { TestCase } from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { Validation } from "io-ts";
import { PathReporter } from "io-ts/PathReporter";
import {
  DateTime,
  DateTimeOptions,
  LocaleOptions,
  Settings,
  ToISOTimeOptions,
  ToSQLOptions,
} from "luxon";
import { describe, expect, test } from "vitest";
import { dateTimeFromFormat, EncodeOptions } from "../../lib";
import {
  drawAnyDateTime,
  drawCase,
  drawDecodeOptions,
  drawLosslessFormat,
  drawNearby,
  drawSettings,
  drawWritten,
  formatStrings,
  fourDigitYears,
  locales,
  luxonResult,
  numberingSystems,
  outcome,
  outputCalendars,
  reach,
  resetSettings,
  right,
  roundTripLocales,
  property,
  unset,
  withSettings,
  zones,
} from "./support";

// Property 2 of MM-1152: decode is luxon's parser, wrapped. For any input
// and options it succeeds exactly when luxon gives a valid DateTime, with an
// equal one (same instant, zone, locale, numbering system and calendar), and
// fails with luxon's explanation, or the message of what luxon throws. Encode
// is luxon's formatter: it writes what luxon writes, and throws what luxon
// throws. MM-1168 widened every input past the happy path.

type Outcome = "luxon accepts" | "luxon rejects" | "luxon throws";

function expectSameAsLuxon(
  result: Validation<DateTime<true>>,
  expected: DateTime | Error,
  source: string,
): Outcome {
  if (expected instanceof Error) {
    expect(PathReporter.report(result)).toStrictEqual([expected.message]);
    return "luxon throws";
  }

  if (expected.isValid) {
    expect(right(result).equals(expected)).toBe(true);
    return "luxon accepts";
  }

  expect(PathReporter.report(result)).toStrictEqual([
    expected.invalidExplanation ?? `Failed to decode from ${source}`,
  ]);
  return "luxon rejects";
}

const isoLike = gs.fromRegex(
  String.raw`[+-]?\d{4,6}(-?\d{2}(-?\d{2})?)?([T ]\d{2}(:?\d{2}(:?\d{2}([.,]\d{1,12})?)?)?)?(Z|[+-]\d{2}(:?\d{2})?)?(\[[A-Za-z_/+-]{1,20}\])?`,
  { fullmatch: true },
);

/**
 * An input for a codec: `at` written the way the codec reads (by `write`, if
 * luxon can write it), in another format, in an ISO-like shape, or arbitrary
 * text; then edited by {@link drawNearby}.
 */
function drawInput(
  tc: TestCase,
  at: DateTime<true>,
  write: () => string,
): string {
  // the codec's own output most often, the one kind that parses as is
  const kind = tc.draw(
    gs.oneOf(
      gs.just("this format" as const),
      gs.sampledFrom([
        "this format",
        "another format",
        "ISO-like",
        "text",
      ] as const),
    ),
    "input kind",
  );
  const written = kind === "this format" ? outcome(write) : undefined;
  const input =
    typeof written === "string"
      ? written
      : kind === "another format" || written instanceof Error
        ? drawWritten(tc, at)
        : kind === "ISO-like"
          ? tc.draw(isoLike, "input")
          : tc.draw(gs.text({ maxSize: 40 }), "input");

  return drawNearby(tc, input);
}

describe("decode agrees with luxon on any input", () => {
  test("ISO, Basic, Extended and ISODate", () => {
    const seen = reach<Outcome>();
    hegel.test((tc) => {
      const options = drawDecodeOptions(tc);
      const format = drawCase(
        tc,
        tc.draw(
          gs.sampledFrom(["ISO", "Basic", "Extended", "ISODate"]),
          "format",
        ),
        "format",
      );
      const at = drawAnyDateTime(tc);
      const input = drawInput(tc, at, () => at.toISO());

      const codec = dateTimeFromFormat({ ...options, format });

      const [result, expected] = withSettings(drawSettings(tc), () => [
        codec.decode(input),
        luxonResult(() => DateTime.fromISO(input, options)),
      ]);

      seen(tc, expectSameAsLuxon(result, expected, format));
    });
    seen.expect("luxon accepts", "luxon rejects", "luxon throws");
  });

  test("SQL", () => {
    const seen = reach<Outcome>();
    hegel.test((tc) => {
      const options = drawDecodeOptions(tc);
      const format = drawCase(tc, "SQL", "format");
      const at = drawAnyDateTime(tc);
      const input = drawInput(tc, at, () =>
        tc.draw(
          gs.sampledFrom([
            at.toSQL(),
            at.toSQL({ includeZone: true }),
            at.toSQL({ includeOffsetSpace: false }),
            at.toSQLDate(),
            at.toSQLTime(),
          ]),
          "written as",
        ),
      );

      const codec = dateTimeFromFormat({ ...options, format });

      const [result, expected] = withSettings(drawSettings(tc), () => [
        codec.decode(input),
        luxonResult(() => DateTime.fromSQL(input, options)),
      ]);

      seen(tc, expectSameAsLuxon(result, expected, format));
    });
    seen.expect("luxon accepts", "luxon rejects", "luxon throws");
  });

  test("custom formats, in any locale, numbering system and calendar", () => {
    const seen = reach<Outcome>();
    hegel.test((tc) => {
      // a policy per case: wide options and settings, or the plain ones an
      // app starts with, where most inputs parse
      const plain = tc.draw(gs.booleans(), "plain options and settings");
      const options = plain
        ? {
            locale: tc.draw(roundTripLocales, "locale"),
            numberingSystem: "latn",
            outputCalendar: "gregory",
          }
        : drawDecodeOptions(tc);
      // half from a grammar of formats luxon reads back, in the years it
      // reads back; the rest in any year, or in four-digit ones
      const { format, years } = tc.draw(
        gs.booleans(),
        "a format luxon reads back",
      )
        ? drawLosslessFormat(tc)
        : {
            format: tc.draw(formatStrings, "format"),
            years: tc.draw(gs.booleans(), "any year") ? {} : fourDigitYears,
          };
      const at = drawAnyDateTime(tc, years);
      const settings = plain ? {} : drawSettings(tc);
      // written as an app would, with the locale the codec reads, under the
      // same settings
      const input = withSettings(settings, () =>
        drawInput(tc, at, () =>
          at
            .reconfigure({
              locale: options.locale,
              numberingSystem: options.numberingSystem,
              outputCalendar: options.outputCalendar,
            })
            .toFormat(format),
        ),
      );

      const codec = dateTimeFromFormat({ ...options, format });

      const [result, expected] = withSettings(settings, () => [
        codec.decode(input),
        luxonResult(() => DateTime.fromFormat(input, format, options)),
      ]);

      seen(tc, expectSameAsLuxon(result, expected, format));
    });
    seen.expect("luxon accepts", "luxon rejects", "luxon throws");
  });
});

describe("luxon's settings change between decodes", () => {
  // Codecs built once, at startup, before any setting changes: each must
  // follow the settings luxon has when it decodes, as DateTime.fromFormat
  // does (MM-1149).
  test("custom-format codecs keep matching DateTime.fromFormat", () => {
    const seen = reach<Outcome>();
    hegel.test((tc) => {
      resetSettings();
      try {
        const specs = tc.draw(
          gs.arrays(
            gs.record({
              format: formatStrings,
              locale: gs.optional(locales),
              numberingSystem: gs.optional(numberingSystems),
              zone: gs.optional(zones),
            }),
            { minSize: 1, maxSize: 4 },
          ),
          "codecs",
        );
        const codecs = specs.map(({ format, ...drawn }) => {
          const options: DateTimeOptions = {
            locale: drawn.locale ?? undefined,
            numberingSystem: drawn.numberingSystem ?? undefined,
            zone: drawn.zone ?? undefined,
          };
          return {
            format,
            options,
            codec: dateTimeFromFormat({ ...options, format }),
          };
        });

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
                tc.draw(
                  gs.optional(outputCalendars),
                  "defaultOutputCalendar",
                ) ?? unset;
            },
            setDefaultZone: (tc) => {
              Settings.defaultZone =
                tc.draw(gs.optional(zones), "defaultZone") ?? unset;
            },
            setTwoDigitCutoffYear: (tc) => {
              Settings.twoDigitCutoffYear = tc.draw(
                gs.oneOf(
                  gs.sampledFrom([60, 0, 50, 99]),
                  gs.integers({ minValue: 0, maxValue: 99 }),
                ),
                "twoDigitCutoffYear",
              );
            },
            setThrowOnInvalid: (tc) => {
              Settings.throwOnInvalid = tc.draw(
                gs.booleans(),
                "throwOnInvalid",
              );
            },
            decode: (tc) => {
              const { format, options, codec } = tc.draw(
                gs.sampledFrom(codecs),
                "codec",
              );
              // written with the settings as they are now, as an app would
              const at = drawAnyDateTime(tc);
              const input = drawInput(tc, at, () =>
                at.reconfigure(options).toFormat(format),
              );

              seen(
                tc,
                expectSameAsLuxon(
                  codec.decode(input),
                  luxonResult(() =>
                    DateTime.fromFormat(input, format, options),
                  ),
                  format,
                ),
              );
            },
          },
        };

        hegel.stateful.run(tc, machine, null);
      } finally {
        resetSettings();
      }
    });
    seen.expect("luxon accepts", "luxon rejects", "luxon throws");
  });
});

describe("encode writes what luxon's formatter writes, or throws what it throws", () => {
  function expectSameEncode(encoded: string | Error, expected: string | Error) {
    if (expected instanceof Error) {
      expect(encoded).toBeInstanceOf(Error);
      expect((encoded as Error).message).toBe(expected.message);
    } else {
      expect(encoded).toBe(expected);
    }
  }

  /** `at` as a decode with drawn locale options returns it. */
  function drawLocalized(tc: TestCase): DateTime<true> {
    const at = drawAnyDateTime(tc);
    const options: LocaleOptions = {};
    const locale = tc.draw(gs.optional(locales), "at: locale");
    if (locale !== null) {
      options.locale = locale;
    }
    const numberingSystem = tc.draw(
      gs.optional(numberingSystems),
      "at: numberingSystem",
    );
    if (numberingSystem !== null) {
      options.numberingSystem = numberingSystem;
    }
    const outputCalendar = tc.draw(
      gs.optional(outputCalendars),
      "at: outputCalendar",
    );
    if (outputCalendar !== null) {
      options.outputCalendar = outputCalendar;
    }

    return at.reconfigure(options);
  }

  /** Each of an options object's fields, present or left out. */
  function drawOptional<T extends object>(
    tc: TestCase,
    fields: { [K in keyof T]: gs.PrintableGenerator<T[K]> },
  ): T {
    const options: Partial<T> = {};
    for (const key of Object.keys(fields) as Array<keyof T>) {
      const value = tc.draw(gs.optional(fields[key]), String(key));
      if (value !== null) {
        options[key] = value;
      }
    }
    return options as T;
  }

  const precisions = gs.oneOf(
    gs.sampledFrom([
      "millisecond",
      "second",
      "minute",
      "hour",
      "day",
      "month",
      "year",
    ] as const),
    gs.sampledFrom(["milliseconds", "minutes", "days", "years"] as const),
    // not a unit: luxon throws
    gs.just("fortnight" as "year"),
  );

  function drawISOOptions(tc: TestCase): Omit<ToISOTimeOptions, "format"> {
    return drawOptional<Omit<ToISOTimeOptions, "format">>(tc, {
      suppressMilliseconds: gs.booleans(),
      suppressSeconds: gs.booleans(),
      includeOffset: gs.booleans(),
      extendedZone: gs.booleans(),
      precision: precisions,
      includePrefix: gs.booleans(),
    });
  }

  const encoder = (options: EncodeOptions) =>
    dateTimeFromFormat(undefined, options).encode;

  test(
    "ISO and Extended",
    property((tc) => {
      const at = drawLocalized(tc);
      const options = drawISOOptions(tc);
      const format = drawCase(
        tc,
        tc.draw(gs.sampledFrom(["ISO", "Extended"]), "format"),
        "format",
      );
      const encode = encoder({ ...options, format });

      expectSameEncode(
        outcome(() => encode(at)),
        outcome(() => at.toISO(options)),
      );
    }),
  );

  test(
    "Basic",
    property((tc) => {
      const at = drawLocalized(tc);
      const options = drawISOOptions(tc);
      const format = drawCase(tc, "Basic", "format");
      const encode = encoder({ ...options, format });

      expectSameEncode(
        outcome(() => encode(at)),
        outcome(() => at.toISO({ ...options, format: "basic" })),
      );
    }),
  );

  test(
    "ISODate",
    property((tc) => {
      const at = drawLocalized(tc);
      const format = drawCase(tc, "ISODate", "format");
      const encode = encoder({ format });

      expectSameEncode(
        outcome(() => encode(at)),
        outcome(() => at.toISODate()),
      );
    }),
  );

  test(
    "SQL",
    property((tc) => {
      const at = drawLocalized(tc);
      const options = drawOptional<ToSQLOptions>(tc, {
        includeOffset: gs.booleans(),
        includeZone: gs.booleans(),
        includeOffsetSpace: gs.booleans(),
      });
      const format = drawCase(tc, "SQL", "format");
      const encode = encoder({ ...options, format });

      expectSameEncode(
        outcome(() => encode(at)),
        outcome(() => at.toSQL(options)),
      );
    }),
  );

  test(
    "custom formats, with any locale options",
    property((tc) => {
      const at = drawLocalized(tc);
      const format = tc.draw(formatStrings, "format");
      const options = drawOptional<LocaleOptions>(tc, {
        locale: locales,
        numberingSystem: numberingSystems,
        outputCalendar: outputCalendars,
      });
      const encode = encoder({ ...options, format });

      expectSameEncode(
        outcome(() => encode(at)),
        outcome(() => at.toFormat(format, options)),
      );
    }),
  );
});
