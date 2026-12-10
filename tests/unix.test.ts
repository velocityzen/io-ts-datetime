import { isLeft } from "fp-ts/Either";
import { Validation } from "io-ts";
import { PathReporter } from "io-ts/PathReporter";
import { Settings } from "luxon";
import { describe, expect, test } from "vitest";
import { DateTime, dateTimeFromMillis, dateTimeFromSeconds } from "../lib";

const millis = 1704425584005; // 2024-01-05T03:33:04.005Z

function right<A>(result: Validation<A>): A {
  if (isLeft(result)) {
    throw new Error(PathReporter.report(result).join("\n"));
  }

  return result.right;
}

describe("dateTimeFromMillis", () => {
  const codec = dateTimeFromMillis();

  test("name", () => {
    expect(codec.name).toBe("DateTime from Millis to Millis");
  });

  test("decodes to the same instant in the default zone", () => {
    const decoded = right(codec.decode(millis));

    expect(decoded.toMillis()).toBe(millis);
    expect(decoded.zoneName).toBe(Settings.defaultZone.name);
  });

  test("encodes the milliseconds back", () => {
    expect(codec.encode(right(codec.decode(millis)))).toBe(millis);
    expect(codec.encode(right(codec.decode(-1)))).toBe(-1);
  });

  test("options set the zone, locale and numbering system", () => {
    const decoded = right(
      dateTimeFromMillis({
        zone: "Asia/Kolkata",
        locale: "fr",
        numberingSystem: "arab",
      }).decode(millis),
    );

    expect(decoded.toISO()).toBe("2024-01-05T09:03:04.005+05:30");
    expect(decoded.locale).toBe("fr");
    expect(decoded.numberingSystem).toBe("arab");
  });

  test.each([
    [1.4, 1],
    [1.5, 2],
    [-1.5, -1],
    [-0.4, 0],
  ])("rounds %s to %s milliseconds", (input, expected) => {
    expect(Object.is(right(codec.decode(input)).toMillis(), expected)).toBe(
      true,
    );
  });

  test("decodes the ends of the range", () => {
    const utc = dateTimeFromMillis({ zone: "utc" });

    expect(right(utc.decode(8.64e15)).toISO()).toBe(
      "+275760-09-13T00:00:00.000Z",
    );
    expect(right(utc.decode(-8.64e15)).toISO()).toBe(
      "-271821-04-20T00:00:00.000Z",
    );
  });

  test("is accepts what decode returns", () => {
    expect(codec.is(right(codec.decode(millis)))).toBe(true);
    expect(codec.is(millis)).toBe(false);
  });
});

describe("dateTimeFromSeconds", () => {
  const codec = dateTimeFromSeconds({ zone: "utc" });

  test("name", () => {
    expect(codec.name).toBe("DateTime from Seconds to Seconds");
  });

  test("decodes a fraction of a second to the millisecond", () => {
    expect(right(codec.decode(1704425584.005)).toISO()).toBe(
      "2024-01-05T03:33:04.005Z",
    );
    expect(right(codec.decode(1704425584.0056)).toMillis()).toBe(1704425584006);
    expect(right(codec.decode(1704425584)).toMillis()).toBe(1704425584000);
  });

  test("encodes the milliseconds as a fraction", () => {
    expect(codec.encode(right(codec.decode(1704425584.005)))).toBe(
      1704425584.005,
    );
    expect(codec.encode(right(codec.decode(1704425584)))).toBe(1704425584);
  });

  // luxon's own fromSeconds(toSeconds()) misses this one by 0.0002 ms
  test("round-trips what floating point would miss", () => {
    const at = DateTime.fromMillis(-2157761950621) as DateTime<true>;

    expect(right(codec.decode(codec.encode(at))).toMillis()).toBe(
      -2157761950621,
    );
  });

  test("decodes the ends of the range", () => {
    expect(right(codec.decode(8.64e12)).toISO()).toBe(
      "+275760-09-13T00:00:00.000Z",
    );
    expect(right(codec.decode(-8.64e12)).toISO()).toBe(
      "-271821-04-20T00:00:00.000Z",
    );
  });
});

describe("failures", () => {
  test.each([
    [dateTimeFromMillis(), "DateTime from Millis to Millis"],
    [dateTimeFromSeconds(), "DateTime from Seconds to Seconds"],
  ])("%#: a value that isn't a number has no message", (codec, name) => {
    for (const [value, shown] of [
      ["1704425584005", '"1704425584005"'],
      [null, "null"],
      [new Date(0), '"1970-01-01T00:00:00.000Z"'],
    ] as const) {
      expect(PathReporter.report(codec.decode(value))).toStrictEqual([
        `Invalid value ${shown} supplied to : ${name}`,
      ]);
    }
  });

  test.each([NaN, Infinity, -Infinity])("rejects %s", (value) => {
    for (const codec of [dateTimeFromMillis(), dateTimeFromSeconds()]) {
      expect(PathReporter.report(codec.decode(value))).toStrictEqual([
        `Input ${value} is not a finite number`,
      ]);
    }
  });

  test.each([
    [
      dateTimeFromMillis(),
      8.64e15 + 1,
      "Input 8640000000000001 is out of range: a DateTime holds at most 8640000000000000 milliseconds either side of 1970",
    ],
    [
      dateTimeFromMillis(),
      -1e16,
      "Input -10000000000000000 is out of range: a DateTime holds at most 8640000000000000 milliseconds either side of 1970",
    ],
    [
      dateTimeFromSeconds(),
      8.64e12 + 1,
      "Input 8640000000001 is out of range: a DateTime holds at most 8640000000000 seconds either side of 1970",
    ],
  ])("%#: rejects a time out of range", (codec, value, message) => {
    expect(PathReporter.report(codec.decode(value))).toStrictEqual([message]);
  });

  test("an unknown zone fails with luxon's explanation", () => {
    expect(
      PathReporter.report(
        dateTimeFromMillis({ zone: "Mars/Olympus" }).decode(millis),
      ),
    ).toStrictEqual([`the zone "Mars/Olympus" is not supported`]);
  });

  test("the error holds the number passed in", () => {
    const result = dateTimeFromSeconds().decode(NaN);

    expect(isLeft(result) && Object.is(result.left[0].value, NaN)).toBe(true);
  });

  // the README's ends of the range: luxon needs the wall clock in range too
  test("a wall clock past the end of the range fails, as from a Date", () => {
    expect(
      PathReporter.report(
        dateTimeFromMillis({ zone: "UTC+14" }).decode(8.64e15),
      ),
    ).toStrictEqual(["Failed to decode from Millis"]);
  });

  test("what luxon throws becomes a failure", () => {
    const codec = dateTimeFromSeconds({
      weekSettings: { firstDay: 1, minimalDays: 9, weekend: [6, 7] },
    } as never);

    expect(PathReporter.report(codec.decode(0))).toStrictEqual([
      "Invalid week settings",
    ]);
  });
});
