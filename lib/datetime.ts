import { pipe } from "fp-ts/function";
import * as E from "fp-ts/Either";
import { Type, string, success, failure, Context } from "io-ts";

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
  const decode = getDecode(decodeFormat, decodeOptions);

  // encode
  const encodeFormat = encodeOptions?.format ?? decodeFormat;
  const encode = getEncode(encodeFormat, encodeOptions);

  return new Type(
    `DateTime from ${decodeFormat} to ${encodeFormat}`,
    (u): u is DateTime<true> => u instanceof DateTime && u.isValid === true,
    (u, c) =>
      pipe(
        string.validate(u, c),
        E.map(decode),
        E.flatMap(isValid(u, c, decodeFormat)),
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

  return new Type(
    `DateTime from Date to ${encodeFormat}`,
    (u): u is DateTime<true> => u instanceof DateTime && u.isValid === true,
    (u, c) =>
      pipe(
        isDate(u, c),
        E.map((date) => DateTime.fromJSDate(date, decodeOptions)),
        E.flatMap(isValid(u, c, "Date")),
      ),
    encode,
  );
}

function isDate(u: unknown, c: Context) {
  if (u instanceof Date) {
    return success<Date>(u);
  }

  return failure<Date>(u, c, "Input is not an instance of Date");
}

function isValid(u: unknown, c: Context, decodeFormat: string) {
  return (date: DateTimeMaybeValid) =>
    date.isValid
      ? success<DateTime<true>>(date)
      : // failure's type argument is the success type
        failure<DateTime<true>>(
          u,
          c,
          date.invalidExplanation ?? `Failed to decode from ${decodeFormat}`,
        );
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
