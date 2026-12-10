import { isLeft } from "fp-ts/Either";
import { PathReporter } from "io-ts/PathReporter";
import { Settings } from "luxon";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  dateTimeFromDate,
  dateTimeFromFormat,
  dateTimeFromMillis,
  DateTimeCodec,
  DateTimeNumberCodec,
} from "../lib";

// MM-1143: with luxon's Settings.throwOnInvalid on, the parsers throw
// instead of returning an invalid DateTime; decode must still return Left.
// The message is luxon's explanation, or luxon's error message when it throws.
const cases: Array<
  [string, DateTimeCodec | DateTimeNumberCodec, unknown, string, string]
> = [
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
    "RFC2822",
    dateTimeFromFormat({ format: "RFC2822" }),
    "nope",
    `the input "nope" can't be parsed as RFC 2822`,
    `Invalid DateTime: unparsable: the input "nope" can't be parsed as RFC 2822`,
  ],
  [
    // luxon 3.7 writes "[object Object]" for the input in both messages
    "HTTP",
    dateTimeFromFormat({ format: "HTTP" }),
    "nope",
    `the input "nope" can't be parsed as HTTP`,
    `Invalid DateTime: unparsable: the input "nope" can't be parsed as HTTP`,
  ],
  [
    "HTTP, other failures unchanged",
    dateTimeFromFormat({ format: "HTTP", zone: "Mars/Olympus" }),
    "Fri, 05 Jan 2024 03:33:04 GMT",
    `the zone "Mars/Olympus" is not supported`,
    `Invalid DateTime: unsupported zone: the zone "Mars/Olympus" is not supported`,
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
  [
    // luxon's fromMillis never throws for a zone: its constructor marks the
    // DateTime invalid instead
    "Millis",
    dateTimeFromMillis({ zone: "Mars/Olympus" }),
    0,
    `the zone "Mars/Olympus" is not supported`,
    `the zone "Mars/Olympus" is not supported`,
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
