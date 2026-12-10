import { isLeft, isRight } from "fp-ts/Either";
import { Validation } from "io-ts";
import { PathReporter } from "io-ts/PathReporter";
import { Settings } from "luxon";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DateTime, dateTimeFromFormat } from "../lib";

// One fixed instant, in a fixed offset that is nobody's local zone, so a
// failure replays and a test can't pass by accident because the machine's
// zone happens to match.
const iso = "2024-01-05T09:03:04.005+05:30";
const instant = DateTime.fromISO(iso, { setZone: true }) as DateTime<true>;

function right<A>(result: Validation<A>): A {
  if (isLeft(result)) {
    throw new Error(PathReporter.report(result).join("\n"));
  }

  return result.right;
}

describe("dateTimeFromFormat", () => {
  describe("defaults: decode and encode ISO", () => {
    const codec = dateTimeFromFormat();

    test("name", () => {
      expect(codec.name).toBe("DateTime from ISO to ISO");
    });

    test("decodes to the same instant in the default zone", () => {
      const decoded = right(codec.decode(iso));

      expect(decoded.toMillis()).toBe(instant.toMillis());
      expect(decoded.zoneName).toBe(Settings.defaultZone.name);
    });

    test("encodes in the DateTime's own zone", () => {
      expect(codec.encode(instant)).toBe(iso);
    });

    test("encode then decode gives back an equal DateTime", () => {
      const local = instant.toLocal();

      expect(right(codec.decode(codec.encode(local))).equals(local)).toBe(true);
    });

    test("is accepts what decode returns", () => {
      expect(codec.is(right(codec.decode(iso)))).toBe(true);
    });
  });

  describe("decode options", () => {
    test("setZone keeps the offset in the input", () => {
      const codec = dateTimeFromFormat({ setZone: true });

      expect(right(codec.decode(iso)).equals(instant)).toBe(true);
    });

    test("zone converts to that zone", () => {
      const codec = dateTimeFromFormat({ zone: "America/New_York" });
      const decoded = right(codec.decode(iso));

      expect(decoded.toMillis()).toBe(instant.toMillis());
      expect(decoded.zoneName).toBe("America/New_York");
      expect(decoded.toISO()).toBe("2024-01-04T22:33:04.005-05:00");
    });

    test("zone applies to input without an offset", () => {
      const codec = dateTimeFromFormat({ zone: "Asia/Tokyo" });

      expect(right(codec.decode("2024-01-05T09:03")).toISO()).toBe(
        "2024-01-05T09:03:00.000+09:00",
      );
    });

    test("locale is set on the result", () => {
      const codec = dateTimeFromFormat({ locale: "fr" });

      expect(right(codec.decode(iso)).locale).toBe("fr");
    });

    test.each(["ISO", "iso", "Iso"])("format %s parses ISO", (format) => {
      const codec = dateTimeFromFormat({ format, setZone: true });

      expect(right(codec.decode(iso)).equals(instant)).toBe(true);
    });

    test.each([
      ["Basic", "20240105T090304.005+05:30"],
      ["basic", "20240105T090304.005+05:30"],
      ["Extended", iso],
      ["EXTENDED", iso],
    ])("format %s parses ISO, and decodes what it encodes", (format, input) => {
      const codec = dateTimeFromFormat({ format, setZone: true });

      expect(right(codec.decode(input)).equals(instant)).toBe(true);
      expect(codec.encode(instant)).toBe(input);
    });

    test.each(["ISODate", "isodate"])(
      "format %s parses ISO, and decodes the date it encodes",
      (format) => {
        const codec = dateTimeFromFormat({ format, zone: "utc" });

        expect(codec.encode(instant)).toBe("2024-01-05");
        expect(right(codec.decode("2024-01-05")).toISO()).toBe(
          "2024-01-05T00:00:00.000Z",
        );
      },
    );

    test.each(["RFC2822", "rfc2822"])(
      "format %s parses RFC 2822, to the second",
      (format) => {
        const codec = dateTimeFromFormat({ format, setZone: true });
        const decoded = right(codec.decode("Fri, 05 Jan 2024 09:03:04 +0530"));

        expect(decoded.toISO()).toBe("2024-01-05T09:03:04.000+05:30");
        expect(codec.encode(decoded)).toBe("Fri, 05 Jan 2024 09:03:04 +0530");
        expect(codec.name).toBe(`DateTime from ${format} to ${format}`);
      },
    );

    test.each(["HTTP", "http"])(
      "format %s parses HTTP dates, in GMT and to the second",
      (format) => {
        const codec = dateTimeFromFormat({ format, setZone: true });
        const decoded = right(codec.decode("Fri, 05 Jan 2024 03:33:04 GMT"));

        expect(decoded.toISO()).toBe("2024-01-05T03:33:04.000Z");
        expect(codec.encode(instant)).toBe("Fri, 05 Jan 2024 03:33:04 GMT");
        // the obsolete RFC 850 and asctime forms an HTTP server must accept
        expect(
          right(codec.decode("Friday, 05-Jan-24 03:33:04 GMT")).equals(decoded),
        ).toBe(true);
        expect(right(codec.decode("Fri Jan  5 03:33:04 2024")).toMillis()).toBe(
          decoded.toMillis(),
        );
      },
    );

    test.each(["SQL", "sql", "Sql"])("format %s parses SQL", (format) => {
      const codec = dateTimeFromFormat({ format, setZone: true });

      expect(
        right(codec.decode("2024-01-05 09:03:04.005 +05:30")).equals(instant),
      ).toBe(true);
    });
  });

  describe("encode options", () => {
    test.each([
      [{ format: "SQL" }, "2024-01-05 09:03:04.005 +05:30"],
      [{ format: "sql" }, "2024-01-05 09:03:04.005 +05:30"],
      [
        { format: "SQL", includeOffsetSpace: false },
        "2024-01-05 09:03:04.005+05:30",
      ],
      [{ format: "SQL", includeOffset: false }, "2024-01-05 09:03:04.005"],
      [
        { format: "SQL", includeZone: true },
        "2024-01-05 09:03:04.005 UTC+5:30",
      ],
      [
        { format: "SQL", includeZone: true, includeOffsetSpace: false },
        "2024-01-05 09:03:04.005UTC+5:30",
      ],
      [{ format: "ISODate" }, "2024-01-05"],
      [{ format: "isodate" }, "2024-01-05"],
      [{ format: "RFC2822" }, "Fri, 05 Jan 2024 09:03:04 +0530"],
      [{ format: "rfc2822" }, "Fri, 05 Jan 2024 09:03:04 +0530"],
      [{ format: "HTTP" }, "Fri, 05 Jan 2024 03:33:04 GMT"],
      [{ format: "http" }, "Fri, 05 Jan 2024 03:33:04 GMT"],
      [{ format: "iso" }, iso],
      [{ format: "ISO", suppressMilliseconds: true }, iso],
      [{ format: "ISO", includeOffset: false }, "2024-01-05T09:03:04.005"],
      [{ format: "yyyyMMdd" }, "20240105"],
      [{ format: "d MMMM yyyy" }, "5 January 2024"],
      [{ format: "d MMMM yyyy", locale: "fr" }, "5 janvier 2024"],
    ] as const)("%o encodes as %s", (encodeOptions, expected) => {
      const codec = dateTimeFromFormat({ format: "ISO" }, encodeOptions);

      expect(codec.encode(instant)).toBe(expected);
    });

    test("encode follows the decode format when it has none", () => {
      const codec = dateTimeFromFormat({ format: "yyyyMMdd", zone: "utc" });

      expect(codec.name).toBe("DateTime from yyyyMMdd to yyyyMMdd");
      expect(codec.encode(instant)).toBe("20240105");
    });

    test("names list both formats", () => {
      expect(
        dateTimeFromFormat({ format: "SQL" }, { format: "ISODate" }).name,
      ).toBe("DateTime from SQL to ISODate");
      expect(dateTimeFromFormat(undefined, { format: "SQL" }).name).toBe(
        "DateTime from ISO to SQL",
      );
    });
  });

  describe("failures", () => {
    const codec = dateTimeFromFormat();

    test.each([
      [20240105, "20240105"],
      [null, "null"],
      [undefined, "undefined"],
      [new Date(0), '"1970-01-01T00:00:00.000Z"'],
      [{}, "{}"],
    ])("rejects non-string %s", (value, shown) => {
      expect(PathReporter.report(codec.decode(value))).toStrictEqual([
        `Invalid value ${shown} supplied to : DateTime from ISO to ISO`,
      ]);
    });

    test("an unparsable string fails with luxon's explanation", () => {
      expect(PathReporter.report(codec.decode("2024-13-05"))).toStrictEqual([
        `you specified 13 (of type number) as a month, which is invalid`,
      ]);
    });

    test.each([
      ["RFC2822", `the input "nope" can't be parsed as RFC 2822`],
      // luxon 3.7 explains this one with its options in place of the input
      ["HTTP", `the input "nope" can't be parsed as HTTP`],
    ])("an unparsable %s string names the input", (format, message) => {
      expect(
        PathReporter.report(dateTimeFromFormat({ format }).decode("nope")),
      ).toStrictEqual([message]);
    });

    test("an unknown zone fails with luxon's explanation", () => {
      const result = dateTimeFromFormat({ zone: "Mars/Olympus" }).decode(iso);

      expect(PathReporter.report(result)).toStrictEqual([
        `the zone "Mars/Olympus" is not supported`,
      ]);
    });

    test("the error holds the input and the context", () => {
      const result = codec.decode("nope");

      expect(isLeft(result) && result.left).toStrictEqual([
        {
          value: "nope",
          context: [{ key: "", type: codec, actual: "nope" }],
          message: `the input "nope" can't be parsed as ISO 8601`,
        },
      ]);
    });

    describe("a parser that throws", () => {
      afterEach(() => {
        vi.restoreAllMocks();
      });

      test("an Error becomes a failure with its message", () => {
        vi.spyOn(DateTime, "fromISO").mockImplementation(() => {
          throw new RangeError("boom");
        });

        expect(PathReporter.report(codec.decode(iso))).toStrictEqual(["boom"]);
      });

      test("anything else becomes a failure naming the format", () => {
        vi.spyOn(DateTime, "fromISO").mockImplementation(() => {
          // eslint-disable-next-line @typescript-eslint/only-throw-error
          throw "boom";
        });

        expect(PathReporter.report(codec.decode(iso))).toStrictEqual([
          "Failed to decode from ISO",
        ]);
      });
    });

    test("decode never throws", () => {
      expect(() => codec.decode(Symbol("x"))).not.toThrow();
      expect(isRight(codec.decode(iso))).toBe(true);
    });
  });
});
