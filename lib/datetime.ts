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

/**
 * Options for decoding a string: the format, and the options luxon's parsers
 * take (`zone`, `setZone`, `locale`, `outputCalendar`, `numberingSystem`).
 */
export interface DecodeOptions extends DateTimeOptions {
  /**
   * "ISO" (the default), "SQL", or a luxon format string such as "yyyyMMdd".
   * "Basic", "Extended" and "ISODate" decode as "ISO", which reads them all.
   * The names are matched case-insensitively.
   */
  format?: string;
}

export type DateTimeCodec = Type<DateTime<true>, string>;

/** The ISO encode formats; "ISO" is "Extended". */
export type ISOFormat = "ISO" | "Basic" | "basic" | "Extended" | "extended";

/** Encode with `DateTime#toISO` and its options. */
export interface ISOEncodeOptions extends Omit<ToISOTimeOptions, "format"> {
  format: ISOFormat;
}

/** Encode with `DateTime#toSQL` and its options. */
export interface SQLEncodeOptions extends ToSQLOptions {
  format: "SQL" | "sql";
}

/** Encode with `DateTime#toFormat`, a luxon format string and locale options. */
export interface FormatEncodeOptions extends LocaleOptions {
  format: string;
}

/** Encode with `DateTime#toISODate`: the date only, such as "2024-01-05". */
export interface ISODateEncoderOptions {
  format: "ISODate";
}

export type EncodeOptions =
  | ISODateEncoderOptions
  | ISOEncodeOptions
  | SQLEncodeOptions
  | FormatEncodeOptions;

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

export function dateTimeFromDate(
  decodeOptions?: Pick<DateTimeOptions, "zone">,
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

    default:
      return formatParser(format, decodeOptions);
  }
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

    default:
      return (date) =>
        date.toFormat(format, encodeOptions as FormatEncodeOptions);
  }
}
