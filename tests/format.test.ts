import { isLeft } from "fp-ts/Either";
import { PathReporter } from "io-ts/PathReporter";
import { DateTime, DateTimeOptions, Settings } from "luxon";
import { afterEach, describe, expect, test } from "vitest";
import { dateTimeFromFormat } from "../lib";

// MM-1149: custom formats parse with a parser luxon compiles once. The result
// must be what DateTime.fromFormat gives for the same input and options.
function expectSameAsFromFormat(
  input: string,
  format: string,
  options: DateTimeOptions = {},
) {
  const expected = DateTime.fromFormat(input, format, options);
  const result = dateTimeFromFormat({ ...options, format }).decode(input);

  if (expected.isValid) {
    expect(isLeft(result)).toBe(false);
    if (!isLeft(result)) {
      expect(result.right.toISO()).toBe(expected.toISO());
      expect(result.right.zoneName).toBe(expected.zoneName);
      expect(result.right.locale).toBe(expected.locale);
    }
  } else {
    expect(PathReporter.report(result)).toStrictEqual([
      expected.invalidExplanation,
    ]);
  }
}

describe("custom formats decode as DateTime.fromFormat does", () => {
  test.each([
    ["20240105", "yyyyMMdd", {}],
    ["05/01/2024 09:03", "dd/MM/yyyy HH:mm", {}],
    ["5 January 2024", "d MMMM yyyy", {}],
    ["5 Januar 2024", "d MMMM yyyy", { locale: "de" }],
    ["2024-01-05 09:03 +05:30", "yyyy-MM-dd HH:mm ZZ", {}],
    ["2024-01-05 09:03 +05:30", "yyyy-MM-dd HH:mm ZZ", { setZone: true }],
    ["2024-01-05 09:03", "yyyy-MM-dd HH:mm", { zone: "Asia/Tokyo" }],
    ["1704445384", "X", { zone: "utc" }],
    ["1704445384005", "x", { zone: "utc" }],
    ["2024 W01 5", "kkkk 'W'WW c", {}],
    ["٢٠٢٤٠١٠٥", "yyyyMMdd", { numberingSystem: "arab" }],
  ] as Array<[string, string, DateTimeOptions]>)(
    "%s as %s %o",
    (input, format, options) => {
      expectSameAsFromFormat(input, format, options);
    },
  );

  test.each([
    ["2024-01-05", "yyyyMMdd"],
    ["20241305", "yyyyMMdd"],
    ["5 Janvier 2024", "d MMMM yyyy"],
    ["", "yyyyMMdd"],
    ["20240105", "yyyyMMdd HH"],
  ])(
    "invalid %j as %s fails with fromFormat's explanation",
    (input, format) => {
      expectSameAsFromFormat(input, format);
    },
  );

  test("a codec decodes many inputs with one parser", () => {
    const codec = dateTimeFromFormat({ format: "yyyyMMdd", zone: "utc" });

    for (let day = 1; day <= 31; day++) {
      const input = `202401${String(day).padStart(2, "0")}`;
      const result = codec.decode(input);
      expect(isLeft(result) ? undefined : result.right.day).toBe(day);
    }
  });
});

describe("luxon's default locale changes after the codec is built", () => {
  const previous = {
    locale: Settings.defaultLocale,
    numberingSystem: Settings.defaultNumberingSystem,
    outputCalendar: Settings.defaultOutputCalendar,
  };

  afterEach(() => {
    Settings.defaultLocale = previous.locale;
    Settings.defaultNumberingSystem = previous.numberingSystem;
    Settings.defaultOutputCalendar = previous.outputCalendar;
  });

  test("the parser follows Settings.defaultLocale", () => {
    const codec = dateTimeFromFormat({ format: "d MMMM yyyy" });
    expect(isLeft(codec.decode("5 January 2024"))).toBe(false);

    Settings.defaultLocale = "fr";
    expectSameAsFromFormat("5 janvier 2024", "d MMMM yyyy");
    const result = codec.decode("5 janvier 2024");
    expect(isLeft(result) ? result.left : result.right.month).toBe(1);
    expect(isLeft(codec.decode("5 January 2024"))).toBe(true);

    Settings.defaultLocale = previous.locale;
    expect(isLeft(codec.decode("5 January 2024"))).toBe(false);
  });

  test("the parser follows Settings.defaultNumberingSystem", () => {
    const codec = dateTimeFromFormat({ format: "yyyyMMdd" });
    expect(isLeft(codec.decode("20240105"))).toBe(false);

    Settings.defaultNumberingSystem = "arab";
    const result = codec.decode("٢٠٢٤٠١٠٥");
    expect(isLeft(result) ? result.left : result.right.toISODate()).toBe(
      "2024-01-05",
    );
  });

  test("the parser follows Settings.defaultOutputCalendar", () => {
    const codec = dateTimeFromFormat({ format: "yyyyMMdd" });
    expect(isLeft(codec.decode("20240105"))).toBe(false);

    Settings.defaultOutputCalendar = "islamic";
    const result = codec.decode("20240105");
    expect(isLeft(result) ? result.left : result.right.outputCalendar).toBe(
      "islamic",
    );
  });

  test("an explicit locale ignores the default", () => {
    const codec = dateTimeFromFormat({ format: "d MMMM yyyy", locale: "de" });

    Settings.defaultLocale = "fr";
    expect(isLeft(codec.decode("5 Januar 2024"))).toBe(false);
  });
});
