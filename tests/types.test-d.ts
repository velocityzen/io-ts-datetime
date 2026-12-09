import { DateTime } from "luxon";
import { describe, expectTypeOf, test } from "vitest";
import {
  dateTimeFromDate,
  dateTimeFromFormat,
  dateTimeFromMillis,
  dateTimeFromSeconds,
  DateTimeCodec,
  DateTimeNumberCodec,
  DecodeOptions,
  EncodeOptions,
  FormatEncodeOptions,
  fromNumber,
  FromNumberOptions,
  HTTPEncodeOptions,
  InstantDecodeOptions,
  ISODateEncodeOptions,
  ISODateEncoderOptions,
  ISOEncodeOptions,
  ISOFormat,
  RFC2822EncodeOptions,
  SQLEncodeOptions,
  toNumber,
  ToNumberOptions,
} from "../lib";

// MM-1145: the option types match the README and are all exported.
describe("option types", () => {
  test("decode format is optional", () => {
    expectTypeOf(
      dateTimeFromFormat({ zone: "utc" }),
    ).toEqualTypeOf<DateTimeCodec>();
    expectTypeOf<{ setZone: true }>().toExtend<DecodeOptions>();
  });

  test("every encode option type is exported and part of EncodeOptions", () => {
    expectTypeOf<ISOEncodeOptions>().toExtend<EncodeOptions>();
    expectTypeOf<ISODateEncodeOptions>().toExtend<EncodeOptions>();
    expectTypeOf<SQLEncodeOptions>().toExtend<EncodeOptions>();
    expectTypeOf<RFC2822EncodeOptions>().toExtend<EncodeOptions>();
    expectTypeOf<HTTPEncodeOptions>().toExtend<EncodeOptions>();
    expectTypeOf<FormatEncodeOptions>().toExtend<EncodeOptions>();
  });

  test("the 1.x name ISODateEncoderOptions still works", () => {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- the alias under test
    type Alias = ISODateEncoderOptions;
    const options: Alias = { format: "ISODate" };

    expectTypeOf<Alias>().toEqualTypeOf<ISODateEncodeOptions>();
    dateTimeFromFormat(undefined, options);
  });

  test("every format name is typed as written and in lowercase", () => {
    expectTypeOf<"ISO" | "Basic" | "Extended">().toExtend<ISOFormat>();
    expectTypeOf<"iso" | "basic" | "extended">().toExtend<ISOFormat>();
    expectTypeOf<"ISODate" | "isodate">().toEqualTypeOf<
      ISODateEncodeOptions["format"]
    >();
    expectTypeOf<"SQL" | "sql">().toEqualTypeOf<SQLEncodeOptions["format"]>();
    expectTypeOf<"RFC2822" | "rfc2822">().toEqualTypeOf<
      RFC2822EncodeOptions["format"]
    >();
    expectTypeOf<"HTTP" | "http">().toEqualTypeOf<
      HTTPEncodeOptions["format"]
    >();
  });

  test("format-specific options type-check with their format", () => {
    dateTimeFromFormat(undefined, {
      format: "ISO",
      suppressMilliseconds: true,
    });
    dateTimeFromFormat(undefined, { format: "iso", suppressSeconds: true });
    dateTimeFromFormat(undefined, { format: "Basic", includeOffset: false });
    dateTimeFromFormat(undefined, { format: "SQL", includeZone: true });
    dateTimeFromFormat(undefined, { format: "dd.MM.yyyy", locale: "de" });
    dateTimeFromDate({ zone: "utc" }, { format: "ISODate" });
    dateTimeFromDate(undefined, { format: "isodate" });
    dateTimeFromDate(undefined, { format: "HTTP" });
  });

  test("a value typed as the union is accepted", () => {
    const options = { format: "SQL" } as EncodeOptions;

    expectTypeOf(
      dateTimeFromFormat(undefined, options),
    ).toEqualTypeOf<DateTimeCodec>();
    expectTypeOf(
      dateTimeFromDate(undefined, options),
    ).toEqualTypeOf<DateTimeCodec>();
  });

  test("codecs decode to a valid DateTime and encode to a string", () => {
    expectTypeOf<DateTimeCodec["_A"]>().toEqualTypeOf<DateTime<true>>();
    expectTypeOf<DateTimeCodec["_O"]>().toEqualTypeOf<string>();
  });
});

describe("instants", () => {
  test("Date and Unix-time codecs take the same options", () => {
    expectTypeOf(dateTimeFromDate)
      .parameter(0)
      .toEqualTypeOf<InstantDecodeOptions | undefined>();
    expectTypeOf(dateTimeFromMillis)
      .parameter(0)
      .toEqualTypeOf<InstantDecodeOptions | undefined>();
    expectTypeOf(dateTimeFromSeconds)
      .parameter(0)
      .toEqualTypeOf<InstantDecodeOptions | undefined>();
    expectTypeOf<{
      zone: "utc";
      locale: "fr";
      numberingSystem: "arab";
      outputCalendar: "gregory";
    }>().toExtend<InstantDecodeOptions>();
    expectTypeOf<{ setZone: true }>().not.toExtend<InstantDecodeOptions>();
  });

  test("Unix-time codecs decode to a valid DateTime and encode to a number", () => {
    expectTypeOf(dateTimeFromMillis()).toEqualTypeOf<DateTimeNumberCodec>();
    expectTypeOf(dateTimeFromSeconds()).toEqualTypeOf<DateTimeNumberCodec>();
    expectTypeOf<DateTimeNumberCodec["_A"]>().toEqualTypeOf<DateTime<true>>();
    expectTypeOf<DateTimeNumberCodec["_O"]>().toEqualTypeOf<number>();
  });
});

describe("number combinators", () => {
  test("fromNumber and toNumber take a name, or options", () => {
    const codec = dateTimeFromFormat({ format: "yyyyMMdd" });

    expectTypeOf(fromNumber)
      .parameter(1)
      .toEqualTypeOf<string | FromNumberOptions | undefined>();
    expectTypeOf(toNumber)
      .parameter(1)
      .toEqualTypeOf<string | ToNumberOptions | undefined>();
    expectTypeOf(toNumber(fromNumber(codec, { length: 8 }), { name: "Day" }))
      .toHaveProperty("_O")
      .toEqualTypeOf<number>();
  });
});
