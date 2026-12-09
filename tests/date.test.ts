import { isLeft } from "fp-ts/Either";
import { Validation } from "io-ts";
import { PathReporter } from "io-ts/PathReporter";
import { Settings } from "luxon";
import { runInNewContext } from "node:vm";
import { describe, expect, test } from "vitest";
import { DateTime, dateTimeFromDate } from "../lib";

const date = new Date("2024-01-05T03:33:04.005Z");

function right<A>(result: Validation<A>): A {
  if (isLeft(result)) {
    throw new Error(PathReporter.report(result).join("\n"));
  }

  return result.right;
}

describe("dateTimeFromDate", () => {
  describe("defaults: encode ISO", () => {
    const codec = dateTimeFromDate();

    test("name", () => {
      expect(codec.name).toBe("DateTime from Date to ISO");
    });

    test("decodes to the same instant in the default zone", () => {
      const decoded = right(codec.decode(date));

      expect(decoded.toMillis()).toBe(date.getTime());
      expect(decoded.zoneName).toBe(Settings.defaultZone.name);
    });

    test("encodes ISO in the DateTime's own zone", () => {
      const decoded = right(codec.decode(date));

      expect(codec.encode(decoded)).toBe(decoded.toISO());
      expect(
        codec.encode(right(dateTimeFromDate({ zone: "utc" }).decode(date))),
      ).toBe("2024-01-05T03:33:04.005Z");
    });

    test("is accepts what decode returns", () => {
      expect(codec.is(right(codec.decode(date)))).toBe(true);
    });
  });

  test("options set the locale and numbering system too", () => {
    const decoded = right(
      dateTimeFromDate({ locale: "fr", numberingSystem: "arab" }).decode(date),
    );

    expect(decoded.locale).toBe("fr");
    expect(decoded.numberingSystem).toBe("arab");
  });

  test("zone converts to that zone", () => {
    const decoded = right(
      dateTimeFromDate({ zone: "Asia/Kolkata" }).decode(date),
    );

    expect(decoded.toMillis()).toBe(date.getTime());
    expect(decoded.toISO()).toBe("2024-01-05T09:03:04.005+05:30");
  });

  test.each([
    [{ format: "SQL" }, "2024-01-05 03:33:04.005 Z"],
    [{ format: "SQL", includeOffset: false }, "2024-01-05 03:33:04.005"],
    [{ format: "ISODate" }, "2024-01-05"],
    [{ format: "basic" }, "20240105T033304.005Z"],
    [{ format: "dd.MM.yyyy HH:mm" }, "05.01.2024 03:33"],
  ] as const)("%o encodes as %s", (encodeOptions, expected) => {
    const codec = dateTimeFromDate({ zone: "utc" }, encodeOptions);

    expect(codec.name).toBe(`DateTime from Date to ${encodeOptions.format}`);
    expect(codec.encode(right(codec.decode(date)))).toBe(expected);
  });

  test.each([
    ["another realm", runInNewContext(`new Date(${String(date.getTime())})`)],
    ["a subclass", new (class extends Date {})(date.getTime())],
  ])("accepts a Date from %s", (_, value: unknown) => {
    const codec = dateTimeFromDate({ zone: "utc" });

    expect(right(codec.decode(value)).toMillis()).toBe(date.getTime());
  });

  describe("failures", () => {
    const codec = dateTimeFromDate();

    test.each<unknown>([
      date.toISOString(),
      date.getTime(),
      null,
      undefined,
      {},
      DateTime.fromJSDate(date),
    ])("rejects %o, which is not a Date", (value) => {
      expect(PathReporter.report(codec.decode(value))).toStrictEqual([
        "Input is not an instance of Date",
      ]);
    });

    test("rejects an object that only looks like a Date", () => {
      // a Date to Object.prototype.toString, but it holds no time value
      const lookalike = {
        [Symbol.toStringTag]: "Date",
        getTime: () => 0,
        valueOf: () => 0,
      };

      expect(PathReporter.report(codec.decode(lookalike))).toStrictEqual([
        "Input is not an instance of Date",
      ]);
    });

    test("an invalid Date fails", () => {
      expect(PathReporter.report(codec.decode(new Date("nope")))).toStrictEqual(
        ["Failed to decode from Date"],
      );
    });

    test("an unknown zone fails with luxon's explanation", () => {
      const result = dateTimeFromDate({ zone: "Mars/Olympus" }).decode(date);

      expect(PathReporter.report(result)).toStrictEqual([
        `the zone "Mars/Olympus" is not supported`,
      ]);
    });

    test("the error holds the Date passed in", () => {
      const invalid = new Date("nope");
      const result = codec.decode(invalid);

      expect(isLeft(result) && result.left[0].value).toBe(invalid);
    });
  });
});
