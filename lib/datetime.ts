import { pipe } from "fp-ts/function";
import * as E from "fp-ts/Either";
import { Type, string, success, failure } from "io-ts";

import {
  DateTime,
  DateTimeOptions,
  LocaleOptions,
  ToSQLOptions,
  ToISOFormat,
  ToISOTimeOptions,
} from "luxon";

export interface DecodeOptions extends DateTimeOptions {
  format: string;
}

type DateTimeCodec = Type<DateTime<true>, string, unknown>;

type ISOFormat = "ISO" | ToISOFormat;

type ISOEncodeOptions = ToISOTimeOptions & {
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
  encodeOptions?: ISOEncodeOptions,
): DateTimeCodec;

export function dateTimeFromFormat(
  decodeOptions?: DecodeOptions,
  encodeOptions?: SQLEncodeOptions,
): DateTimeCodec;

export function dateTimeFromFormat(
  decodeOptions?: DecodeOptions,
  encodeOptions?: FormatEncodeOptions,
): DateTimeCodec;

export function dateTimeFromFormat(
  decodeOptions?: DecodeOptions,
  encodeOptions?: ISODateEncoderOptions,
): DateTimeCodec;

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
    (u): u is DateTime<true> => u instanceof DateTime && u.isValid,
    (u, c) =>
      pipe(
        string.validate(u, c),
        E.map(decode),
        E.flatMap((date) =>
          date.isValid
            ? success(date)
            : failure(
                u,
                c,
                date.invalidExplanation ??
                  `Failed to decode from ${decodeFormat}`,
              ),
        ),
      ),

    encode,
  );
}

function getDecode(
  format: string,
  decodeOptions?: DecodeOptions,
): (date: string) => DateTime {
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
  switch (format.toLowerCase()) {
    case "isodate":
      return (date) => date.toISODate();

    case "iso":
      // eslint-disable-next-line no-case-declarations
      const options: ISOEncodeOptions = {
        ...encodeOptions,
        format: "extended",
      };
      return (date) => date.toISO(options);

    case "basic":
    case "extended":
      return (date) => date.toISO(encodeOptions as ISOEncodeOptions);

    case "sql":
      return (date) => date.toSQL(encodeOptions as SQLEncodeOptions);

    default:
      return (date) =>
        date.toFormat(format, encodeOptions as FormatEncodeOptions);
  }
}
