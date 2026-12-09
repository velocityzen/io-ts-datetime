import { isLeft } from "fp-ts/Either";
import * as t from "io-ts";
import { PathReporter } from "io-ts/PathReporter";
import { describe, expect, test } from "vitest";
import { decode } from "./helpers";
import { DateTime, dateTimeFromFormat, fromNumber, toNumber } from "../lib";

describe("number", () => {
  const n = 20240723;
  const s = "20240723";
  const date = DateTime.fromISO("2024-07-23") as DateTime<true>;

  // DateTime#equals compares the instant, zone and locale, where a deep
  // toEqual would also compare luxon's private caches
  function expectDate(actual: DateTime | undefined) {
    expect(actual?.equals(date)).toBe(true);
  }

  const codec = dateTimeFromFormat(
    { format: "yyyyMMdd" },
    { format: "yyyyMMdd" },
  );

  const dateFromNumber = fromNumber(codec);
  const dateToNumber = toNumber(codec);
  const dateFromAndToNumber = toNumber(dateFromNumber);

  test("fromNumber decode", () => {
    expectDate(decode(dateFromNumber, n));
  });

  test("fromNumber encode", () => {
    expect(dateFromNumber.encode(date)).toEqual(s);
  });

  test("toNumber decode", () => {
    expectDate(decode(dateToNumber, s));
  });

  test("toNumber encode", () => {
    expect(dateToNumber.encode(date)).toEqual(n);
  });

  test("fromNumber & toNumber decode", () => {
    expectDate(decode(dateFromAndToNumber, n));
  });

  test("fromNumber & toNumber encode", () => {
    expect(dateFromAndToNumber.encode(date)).toEqual(n);
  });

  test("names", () => {
    expect(dateFromNumber.name).toBe(
      "DateTime from yyyyMMdd to yyyyMMdd from Number",
    );
    expect(dateToNumber.name).toBe(
      "DateTime from yyyyMMdd to yyyyMMdd to Number",
    );
    expect(fromNumber(codec, "Day").name).toBe("Day");
    expect(fromNumber(codec, { name: "Day", length: 8 }).name).toBe("Day");
    expect(toNumber(codec, "Day").name).toBe("Day");
    expect(toNumber(codec, { name: "Day" }).name).toBe("Day");
    expect(toNumber(codec, {}).name).toBe(
      "DateTime from yyyyMMdd to yyyyMMdd to Number",
    );
  });
});

// MM-1140
describe("number limits", () => {
  const date = DateTime.fromISO("2024-01-05T09:03:04.005Z", {
    zone: "utc",
  }) as DateTime<true>;

  const hhmm = dateTimeFromFormat({ format: "HHmm", zone: "utc" });

  test("without length, leading zeros lost in encode can't be decoded", () => {
    const codec = toNumber(fromNumber(hhmm));

    expect(codec.encode(date)).toBe(903);
    expect(isLeft(codec.decode(903))).toBe(true);
  });

  test.each([
    ["HHmm", 4, "0903", 903],
    ["MMdd", 4, "0105", 105],
    ["ddMMyyyy", 8, "05012024", 5012024],
  ])(
    "length pads %s back to %i digits",
    (format, length, formatted, number) => {
      const base = dateTimeFromFormat({ format, zone: "utc" });
      const codec = toNumber(fromNumber(base, { length }));

      expect(base.encode(date)).toBe(formatted);
      expect(codec.encode(date)).toBe(number);

      const decoded = codec.decode(number);
      expect(isLeft(decoded) ? decoded.left : decoded.right.toISO()).toBe(
        DateTime.fromFormat(formatted, format, { zone: "utc" }).toISO(),
      );
    },
  );

  test("length pads only non-negative integers", () => {
    // a codec that hands back the string fromNumber made
    const digits = new t.Type<string, string>(
      "digits",
      (u): u is string => typeof u === "string",
      (u, c) => (typeof u === "string" ? t.success(u) : t.failure(u, c)),
      (a) => a,
    );
    const codec = fromNumber(digits, { length: 6 });

    expect(decode(codec, 903)).toBe("000903");
    expect(decode(codec, 0)).toBe("000000");
    expect(decode(codec, -903)).toBe("-903");
    expect(decode(codec, 9.5)).toBe("9.5");
    expect(decode(fromNumber(digits), 903)).toBe("903");
  });

  test("length leaves numbers that are already long enough alone", () => {
    const codec = fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" }), {
      length: 8,
    });

    expect(decode(codec, 20240105)?.toISODate()).toBe("2024-01-05");
  });

  test("rejects numbers beyond MAX_SAFE_INTEGER instead of decoding a rounded date", () => {
    const format = "yyyyMMddHHmmssSSS";
    const codec = toNumber(
      fromNumber(dateTimeFromFormat({ format, zone: "utc" })),
    );

    // 17 digits: Number() rounds 20240105090304005 to 20240105090304004
    const encoded = codec.encode(date);
    expect(Number.isSafeInteger(encoded)).toBe(false);

    const result = codec.decode(encoded);
    expect(PathReporter.report(result)).toStrictEqual([
      `Input ${encoded} is beyond Number.MAX_SAFE_INTEGER, so its digits may have been rounded`,
    ]);
  });

  test.each([NaN, Infinity, -Infinity])("rejects %s", (value) => {
    const codec = fromNumber(hhmm);

    expect(PathReporter.report(codec.decode(value))).toStrictEqual([
      `Input ${value} is not a finite number`,
    ]);
  });

  test.each(["903", null, undefined, {}])("rejects non-number %s", (value) => {
    expect(isLeft(fromNumber(hhmm).decode(value))).toBe(true);
  });

  test("failures report the number passed in, not its string", () => {
    const result = fromNumber(hhmm).decode(9999);

    expect(isLeft(result) && result.left.map((e) => e.value)).toStrictEqual([
      9999,
    ]);
  });

  test("toNumber of a non-numeric output encodes NaN (documented)", () => {
    expect(toNumber(dateTimeFromFormat()).encode(date)).toBeNaN();
  });
});
