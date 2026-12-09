import { pipe } from "fp-ts/function";
import * as E from "fp-ts/Either";
import { Type, string, success, failure, Context, Validation } from "io-ts";

import {
  DateTime,
  DateTimeMaybeValid,
  DateTimeOptions,
  LocaleOptions,
  ToSQLOptions,
  ToISOTimeOptions,
} from "luxon";

export interface DecodeOptions extends DateTimeOptions {
  format: string;
}

export type DateTimeCodec = Type<DateTime<true>, string>;

type ISOFormat = "ISO" | "Basic" | "basic" | "Extended" | "extended";

type ISOEncodeOptions = Omit<ToISOTimeOptions, "format"> & {
  format: ISOFormat;
};

interface SQLEncodeOptions extends ToSQLOptions {
  format: "SQL";
}

export interface FormatEncodeOptions extends LocaleOptions {
  format: string;
}

export interface ISODateEncoderOptions {
  format: "ISODate";
}

export function dateTimeFromFormat(
  decodeOptions?: DecodeOptions,
  encodeOptions?:
    | ISODateEncoderOptions
    | ISOEncodeOptions
    | SQLEncodeOptions
    | FormatEncodeOptions,
): DateTimeCodec {
  // decode
  const decodeFormat = decodeOptions?.format ?? "ISO";
  const decode = parseWith(
    getDecode(decodeFormat, decodeOptions),
    decodeFormat,
  );

  // encode
  const encodeFormat = encodeOptions?.format ?? decodeFormat;
  const encode = getEncode(encodeFormat, encodeOptions);

  return new Type(
    `DateTime from ${decodeFormat} to ${encodeFormat}`,
    isValidDateTime,
    (u, c) =>
      pipe(
        string.validate(u, c),
        E.flatMap((s) => decode(s, u, c)),
      ),
    encode,
  );
}

export function dateTimeFromDate(
  decodeOptions?: Pick<DateTimeOptions, "zone">,
  encodeOptions?:
    | ISODateEncoderOptions
    | ISOEncodeOptions
    | SQLEncodeOptions
    | FormatEncodeOptions,
): DateTimeCodec {
  // encode
  const encodeFormat = encodeOptions?.format ?? "ISO";
  const encode = getEncode(encodeFormat, encodeOptions);
  const decode = parseWith(
    (date: Date) => DateTime.fromJSDate(date, decodeOptions),
    "Date",
  );

  return new Type(
    `DateTime from Date to ${encodeFormat}`,
    isValidDateTime,
    (u, c) =>
      pipe(
        isDate(u, c),
        E.flatMap((date) => decode(date, u, c)),
      ),
    encode,
  );
}

/**
 * A valid luxon DateTime. `DateTime.isDateTime` also recognises instances made
 * by another copy of luxon (a duplicate install, or the CJS and ESM builds side
 * by side), which `instanceof` rejects.
 */
function isValidDateTime(u: unknown): u is DateTime<true> {
  return DateTime.isDateTime(u) && u.isValid;
}

function isDate(u: unknown, c: Context) {
  if (u instanceof Date) {
    return success<Date>(u);
  }

  return failure<Date>(u, c, "Input is not an instance of Date");
}

/**
 * Runs a luxon parser and turns its result into a validation. luxon returns
 * an invalid DateTime for input it can't parse, or throws when
 * `Settings.throwOnInvalid` is on; both become a failure, never an exception.
 */
function parseWith<I>(
  parse: (input: I) => DateTimeMaybeValid,
  source: string,
): (input: I, u: unknown, c: Context) => Validation<DateTime<true>> {
  return (input, u, c) => {
    let date: DateTimeMaybeValid;
    try {
      date = parse(input);
    } catch (error) {
      return failure(
        u,
        c,
        error instanceof Error
          ? error.message
          : `Failed to decode from ${source}`,
      );
    }

    return date.isValid
      ? success(date)
      : failure(
          u,
          c,
          date.invalidExplanation ?? `Failed to decode from ${source}`,
        );
  };
}

function getDecode(
  format: string,
  decodeOptions?: DecodeOptions,
): (date: string) => DateTimeMaybeValid {
  switch (format.toLowerCase()) {
    case "iso":
      return (s) => DateTime.fromISO(s, decodeOptions);

    case "sql":
      return (s) => DateTime.fromSQL(s, decodeOptions);

    default:
      return (s) => DateTime.fromFormat(s, format, decodeOptions);
  }
}

function getEncode(
  format: string,
  encodeOptions?:
    | ISODateEncoderOptions
    | ISOEncodeOptions
    | SQLEncodeOptions
    | FormatEncodeOptions,
): (date: DateTime<true>) => string {
  const lowerCaseFormat = format.toLowerCase();
  switch (lowerCaseFormat) {
    case "isodate":
      return (date) => date.toISODate();

    case "iso":
    case "basic":
    case "extended": {
      // luxon only knows the lowercase names, and "ISO" is "extended"
      const options: ToISOTimeOptions = {
        ...encodeOptions,
        format: lowerCaseFormat === "basic" ? "basic" : "extended",
      };
      return (date) => date.toISO(options);
    }

    case "sql":
      return (date) => date.toSQL(encodeOptions as SQLEncodeOptions);

    default:
      return (date) =>
        date.toFormat(format, encodeOptions as FormatEncodeOptions);
  }
}
