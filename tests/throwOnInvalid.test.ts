import { isLeft } from "fp-ts/Either";
import { PathReporter } from "io-ts/PathReporter";
import { Settings } from "luxon";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { dateTimeFromDate, dateTimeFromFormat, DateTimeCodec } from "../lib";

// MM-1143: with luxon's Settings.throwOnInvalid on, the parsers throw
// instead of returning an invalid DateTime; decode must still return Left.
// The message is luxon's explanation, or luxon's error message when it throws.
const cases: Array<[string, DateTimeCodec, unknown, string, string]> = [
  [
    "ISO",
    dateTimeFromFormat(),
    "nope",
    `the input "nope" can't be parsed as ISO 8601`,
    `Invalid DateTime: unparsable: the input "nope" can't be parsed as ISO 8601`,
  ],
  [
    "SQL",
    dateTimeFromFormat({ format: "SQL" }),
    "nope",
    `the input "nope" can't be parsed as SQL`,
    `Invalid DateTime: unparsable: the input "nope" can't be parsed as SQL`,
  ],
  [
    "custom format",
    dateTimeFromFormat({ format: "yyyyMMdd" }),
    "2024-01-05",
    `the input "2024-01-05" can't be parsed as format yyyyMMdd`,
    `Invalid DateTime: unparsable: the input "2024-01-05" can't be parsed as format yyyyMMdd`,
  ],
  [
    "Date",
    dateTimeFromDate(),
    new Date("nope"),
    "Failed to decode from Date",
    "Invalid DateTime: invalid input",
  ],
];

describe.each([false, true])(
  "Settings.throwOnInvalid = %s",
  (throwOnInvalid) => {
    let previous: boolean;

    beforeEach(() => {
      previous = Settings.throwOnInvalid;
      Settings.throwOnInvalid = throwOnInvalid;
    });

    afterEach(() => {
      Settings.throwOnInvalid = previous;
    });

    test.each(cases)(
      "%s decode returns Left",
      (_, codec, input, message, thrownMessage) => {
        const result = codec.decode(input);

        expect(isLeft(result)).toBe(true);
        expect(PathReporter.report(result)).toStrictEqual([
          throwOnInvalid ? thrownMessage : message,
        ]);
      },
    );

    test("valid input still decodes", () => {
      const result = dateTimeFromFormat().decode("2024-01-05T09:03:04.005Z");

      expect(isLeft(result)).toBe(false);
    });
  },
);
