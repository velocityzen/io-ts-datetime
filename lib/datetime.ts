/**
 * Codecs between luxon's `DateTime` and the strings, `Date`s and numbers it
 * is stored as. Each codec decodes with one of luxon's parsers and encodes
 * with one of its formatters; a failure carries luxon's explanation, and no
 * input makes `decode` throw.
 *
 * @since 1.0.0
 */
import { Type, success, failure, Context, Validation } from "io-ts";

import {
  DateTime,
  DateTimeMaybeValid,
  DateTimeOptions,
  LocaleOptions,
  Settings,
  TokenParser,
  ToSQLOptions,
  ToISOTimeOptions,
} from "luxon";

// -------------------------------------------------------------------------------------
// models
// -------------------------------------------------------------------------------------

/**
 * A codec between a valid `DateTime` and a string.
 *
 * @category models
 * @since 1.3.0
 */
export type DateTimeCodec = Type<DateTime<true>, string>;

/**
 * A codec between a valid `DateTime` and a number: a Unix time.
 *
 * @category models
 * @since 2.0.0
 */
export type DateTimeNumberCodec = Type<DateTime<true>, number>;

// -------------------------------------------------------------------------------------
// options
// -------------------------------------------------------------------------------------

/**
 * Options for decoding a string: the format, and the options luxon's parsers
 * take (`zone`, `setZone`, `locale`, `outputCalendar`, `numberingSystem`,
 * `weekSettings`).
 *
 * @category options
 * @since 1.0.0
 */
export interface DecodeOptions extends DateTimeOptions {
  /**
   * `"ISO"` (the default), `"SQL"`, `"RFC2822"`, `"HTTP"`, or a luxon format
   * string such as `"yyyyMMdd"`. `"Basic"`, `"Extended"` and `"ISODate"`
   * decode as `"ISO"`, which reads them all. The names are matched
   * case-insensitively.
   */
  format?: string;
}

/**
 * Options for decoding an instant, a `Date` or a Unix time: the zone the
 * `DateTime` is in (the default zone if left out), and its locale, numbering
 * system, output calendar and week settings.
 *
 * @category options
 * @since 2.0.0
 */
export type InstantDecodeOptions = Omit<DateTimeOptions, "setZone">;

/**
 * The ISO format names, in either case. `"ISO"` is `"Extended"`
 * (`2024-01-05T09:03:04.005+05:30`); `"Basic"` has no separators
 * (`20240105T090304.005+05:30`; luxon keeps the colon in the offset).
 *
 * @category options
 * @since 2.0.0
 */
export type ISOFormat =
  "ISO" | "iso" | "Basic" | "basic" | "Extended" | "extended";

/**
 * Encode ISO with `DateTime#toISO` and its options, such as
 * `suppressMilliseconds` and `includeOffset`.
 *
 * @category options
 * @since 2.0.0
 */
export interface ISOEncodeOptions extends Omit<ToISOTimeOptions, "format"> {
  format: ISOFormat;
}

/**
 * Encode the date only, with `DateTime#toISODate`: `2024-01-05`.
 *
 * @category options
 * @since 2.0.0
 */
export interface ISODateEncodeOptions {
  format: "ISODate" | "isodate";
}

/**
 * The name `ISODateEncodeOptions` had before 2.0.0.
 *
 * @category options
 * @since 1.0.0
 * @deprecated Use `ISODateEncodeOptions`, the same type. This alias will be
 * removed in 3.0.0.
 */
export type ISODateEncoderOptions = ISODateEncodeOptions;

/**
 * Encode SQL with `DateTime#toSQL` and its options, such as `includeOffset`:
 * `2024-01-05 09:03:04.005 +05:30`.
 *
 * @category options
 * @since 2.0.0
 */
export interface SQLEncodeOptions extends ToSQLOptions {
  format: "SQL" | "sql";
}

/**
 * Encode RFC 2822, as email headers have it, with `DateTime#toRFC2822`:
 * `Fri, 05 Jan 2024 09:03:04 +0530`. It has no milliseconds.
 *
 * @category options
 * @since 2.0.0
 */
export interface RFC2822EncodeOptions {
  format: "RFC2822" | "rfc2822";
}

/**
 * Encode an HTTP date, as headers such as `Last-Modified` have it, with
 * `DateTime#toHTTP`: `Fri, 05 Jan 2024 03:33:04 GMT`. It is always in GMT and
 * has no milliseconds.
 *
 * @category options
 * @since 2.0.0
 */
export interface HTTPEncodeOptions {
  format: "HTTP" | "http";
}

/**
 * Encode with `DateTime#toFormat`: a luxon format string, and the locale,
 * numbering system and output calendar to write it in.
 *
 * @category options
 * @since 1.0.0
 */
export interface FormatEncodeOptions extends LocaleOptions {
  format: string;
}

/**
 * How a codec encodes: a format name and its options, or a luxon format
 * string.
 *
 * @category options
 * @since 2.0.0
 */
export type EncodeOptions =
  | ISOEncodeOptions
  | ISODateEncodeOptions
  | SQLEncodeOptions
  | RFC2822EncodeOptions
  | HTTPEncodeOptions
  | FormatEncodeOptions;

// -------------------------------------------------------------------------------------
// codecs
// -------------------------------------------------------------------------------------

/**
 * A codec between a `DateTime` and a string. It decodes with
 * `decodeOptions.format`, ISO by default, and encodes with
 * `encodeOptions.format`, the decode format by default.
 *
 * @example
 * import { isRight } from "fp-ts/lib/Either.js";
 * import { dateTimeFromFormat } from "io-ts-datetime";
 *
 * const codec = dateTimeFromFormat(
 *   { format: "dd.MM.yyyy HH:mm", zone: "Europe/Berlin" },
 *   { format: "ISO", suppressMilliseconds: true },
 * );
 *
 * const decoded = codec.decode("05.01.2024 09:03");
 * assert.ok(isRight(decoded));
 * assert.strictEqual(codec.encode(decoded.right), "2024-01-05T09:03:00+01:00");
 * assert.strictEqual(codec.name, "DateTime from dd.MM.yyyy HH:mm to ISO");
 *
 * @category codecs
 * @since 1.0.0
 */
export function dateTimeFromFormat(
  decodeOptions?: DecodeOptions,
  encodeOptions?: EncodeOptions,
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
    // the same as string.validate, then decode, without a closure per call
    (u, c) => (typeof u === "string" ? decode(u, u, c) : failure(u, c)),
    encode,
  );
}

/**
 * A codec between a `DateTime` and a `Date`, which it encodes to a string:
 * ISO by default. A `Date` from another realm (a `vm` context, an iframe,
 * jsdom) is accepted too.
 *
 * @example
 * import { isRight } from "fp-ts/lib/Either.js";
 * import { dateTimeFromDate } from "io-ts-datetime";
 *
 * const codec = dateTimeFromDate({ zone: "Asia/Kolkata" }, { format: "SQL" });
 *
 * const decoded = codec.decode(new Date("2024-01-05T03:33:04.005Z"));
 * assert.ok(isRight(decoded));
 * assert.strictEqual(
 *   codec.encode(decoded.right),
 *   "2024-01-05 09:03:04.005 +05:30",
 * );
 *
 * @category codecs
 * @since 1.2.0
 */
export function dateTimeFromDate(
  decodeOptions?: InstantDecodeOptions,
  encodeOptions?: EncodeOptions,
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
      isDate(u)
        ? decode(u, u, c)
        : failure(u, c, "Input is not an instance of Date"),
    encode,
  );
}

/**
 * A codec between a `DateTime` and a Unix time in milliseconds, as
 * `Date#getTime` and `DateTime#toMillis` give it. A fraction of a millisecond
 * is rounded.
 *
 * @example
 * import { isRight } from "fp-ts/lib/Either.js";
 * import { dateTimeFromMillis } from "io-ts-datetime";
 *
 * const codec = dateTimeFromMillis({ zone: "utc" });
 *
 * const decoded = codec.decode(1704425584005);
 * assert.ok(isRight(decoded));
 * assert.strictEqual(decoded.right.toISO(), "2024-01-05T03:33:04.005Z");
 * assert.strictEqual(codec.encode(decoded.right), 1704425584005);
 *
 * @category codecs
 * @since 2.0.0
 */
export function dateTimeFromMillis(
  decodeOptions?: InstantDecodeOptions,
): DateTimeNumberCodec {
  return unixTime("Millis", "milliseconds", 1, decodeOptions, (date) =>
    date.toMillis(),
  );
}

/**
 * A codec between a `DateTime` and a Unix time in seconds, as JWTs and many
 * APIs have it. It decodes a fraction of a second to the millisecond, and
 * encodes the milliseconds as a fraction, as `DateTime#toSeconds` does.
 *
 * @example
 * import { isRight } from "fp-ts/lib/Either.js";
 * import { dateTimeFromSeconds } from "io-ts-datetime";
 *
 * const codec = dateTimeFromSeconds({ zone: "utc" });
 *
 * const decoded = codec.decode(1704425584.005);
 * assert.ok(isRight(decoded));
 * assert.strictEqual(decoded.right.toISO(), "2024-01-05T03:33:04.005Z");
 * assert.strictEqual(codec.encode(decoded.right), 1704425584.005);
 *
 * @category codecs
 * @since 2.0.0
 */
export function dateTimeFromSeconds(
  decodeOptions?: InstantDecodeOptions,
): DateTimeNumberCodec {
  return unixTime("Seconds", "seconds", 1000, decodeOptions, (date) =>
    date.toSeconds(),
  );
}

// -------------------------------------------------------------------------------------
// internal
// -------------------------------------------------------------------------------------

/** The most milliseconds from 1970 a `Date`, and so a `DateTime`, can hold. */
const maxMillis = 8.64e15;

/**
 * A codec of a Unix time in `unit` (milliseconds per unit). The number is
 * rounded to the millisecond first: luxon would keep the fraction, and
 * `fromSeconds(toSeconds())` would then miss by a fraction of a millisecond.
 */
function unixTime(
  name: string,
  unitName: string,
  unit: number,
  decodeOptions: InstantDecodeOptions | undefined,
  encode: (date: DateTime<true>) => number,
): DateTimeNumberCodec {
  const decode = parseWith(
    (millis: number) => DateTime.fromMillis(millis, decodeOptions),
    name,
  );
  const max = maxMillis / unit;

  return new Type(
    `DateTime from ${name} to ${name}`,
    isValidDateTime,
    (u, c) => {
      if (typeof u !== "number") {
        return failure(u, c);
      }

      if (!Number.isFinite(u)) {
        return failure(u, c, `Input ${u} is not a finite number`);
      }

      if (Math.abs(u) > max) {
        return failure(
          u,
          c,
          `Input ${u} is out of range: a DateTime holds at most ${max} ${unitName} either side of 1970`,
        );
      }

      // + 0 turns a -0 from rounding into 0
      return decode(Math.round(u * unit) + 0, u, c);
    },
    encode,
  );
}

/**
 * A Date from any realm: `instanceof Date` is false for one made in a vm
 * context, an iframe or jsdom, which luxon's fromJSDate accepts.
 * `Date.prototype.getTime` throws on anything that has no Date's time value,
 * so an object that only looks like a Date is still rejected.
 */
function isDate(u: unknown): u is Date {
  if (u instanceof Date) {
    return true;
  }

  try {
    Date.prototype.getTime.call(u);
    return true;
  } catch {
    return false;
  }
}

/**
 * A valid luxon DateTime. `DateTime.isDateTime` also recognises instances made
 * by another copy of luxon (a duplicate install, or the CJS and ESM builds side
 * by side), which `instanceof` rejects.
 */
function isValidDateTime(u: unknown): u is DateTime<true> {
  return DateTime.isDateTime(u) && u.isValid;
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
    // the encode-only names too: a codec encodes with its decode format by
    // default, and fromISO reads basic, extended and date-only ISO
    case "iso":
    case "basic":
    case "extended":
    case "isodate":
      return (s) => DateTime.fromISO(s, decodeOptions);

    case "sql":
      return (s) => DateTime.fromSQL(s, decodeOptions);

    case "rfc2822":
      return (s) => DateTime.fromRFC2822(s, decodeOptions);

    case "http":
      return (s) => httpParsed(s, decodeOptions);

    default:
      return formatParser(format, decodeOptions);
  }
}

/**
 * `DateTime.fromHTTP`, explained as luxon's other parsers explain. luxon 3.7
 * puts its options where the input belongs (`the input "[object Object]"
 * can't be parsed as HTTP`), in the invalid DateTime and in what it throws
 * with `Settings.throwOnInvalid`; this names the input.
 */
function httpParsed(
  input: string,
  options?: DecodeOptions,
): DateTimeMaybeValid {
  const wrong = `the input "[object Object]" can't be parsed as HTTP`;
  const right = `the input "${input}" can't be parsed as HTTP`;

  let date: DateTimeMaybeValid;
  try {
    date = DateTime.fromHTTP(input, options);
  } catch (error) {
    throw error instanceof Error && error.message.endsWith(wrong)
      ? new Error(error.message.slice(0, -wrong.length) + right)
      : error;
  }

  return date.invalidExplanation === wrong
    ? DateTime.invalid("unparsable", right)
    : date;
}

/**
 * Parses with a luxon format compiled once (`DateTime.buildFormatParser`)
 * instead of on every call, as `DateTime.fromFormat` does.
 *
 * A parser is tied to the locale it was built for, and luxon fills a missing
 * locale, numbering system and output calendar from `Settings`. The parser is
 * built on first use and rebuilt if those defaults change, so it always
 * matches what `fromFormat` would have used.
 */
function formatParser(
  format: string,
  options?: DecodeOptions,
): (date: string) => DateTimeMaybeValid {
  let parser: TokenParser | undefined;
  let locale: string | undefined;
  let numberingSystem: string | undefined;
  let outputCalendar: string | undefined;

  return (s) => {
    if (
      parser === undefined ||
      locale !== Settings.defaultLocale ||
      numberingSystem !== Settings.defaultNumberingSystem ||
      outputCalendar !== Settings.defaultOutputCalendar
    ) {
      parser = DateTime.buildFormatParser(format, options);
      locale = Settings.defaultLocale;
      numberingSystem = Settings.defaultNumberingSystem;
      outputCalendar = Settings.defaultOutputCalendar;
    }

    return DateTime.fromFormatParser(s, parser, options);
  };
}

/**
 * Writes what `toSQL(options)` writes, about three times faster. luxon's
 * toSQL formats the time through its token formatter; toISODate and
 * toISOTime write the same characters directly: the date, `HH:mm:ss.SSS`
 * (always 12 characters), and the offset luxon would write, `Z` included.
 */
function sqlEncoder({
  includeOffset = true,
  includeZone = false,
  includeOffsetSpace = true,
}: ToSQLOptions = {}): (date: DateTime<true>) => string {
  const space = includeOffsetSpace ? " " : "";

  if (includeZone) {
    return (date) =>
      `${date.toISODate()} ${date.toISOTime({ includeOffset: false })}${space}${date.zoneName}`;
  }

  if (!includeOffset) {
    return (date) =>
      `${date.toISODate()} ${date.toISOTime({ includeOffset: false })}`;
  }

  return (date) => {
    const time = date.toISOTime();
    return `${date.toISODate()} ${time.slice(0, 12)}${space}${time.slice(12)}`;
  };
}

function getEncode(
  format: string,
  encodeOptions?: EncodeOptions,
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
      return sqlEncoder(encodeOptions as SQLEncodeOptions | undefined);

    case "rfc2822":
      return (date) => date.toRFC2822();

    case "http":
      return (date) => date.toHTTP();

    default:
      return (date) =>
        date.toFormat(format, encodeOptions as FormatEncodeOptions);
  }
}
