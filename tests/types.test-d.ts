import { DateTime } from "luxon";
import { describe, expectTypeOf, test } from "vitest";
import {
  dateTimeFromDate,
  dateTimeFromFormat,
  DateTimeCodec,
  DecodeOptions,
  EncodeOptions,
  FormatEncodeOptions,
  ISODateEncoderOptions,
  ISOEncodeOptions,
  ISOFormat,
  SQLEncodeOptions,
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
    expectTypeOf<SQLEncodeOptions>().toExtend<EncodeOptions>();
    expectTypeOf<FormatEncodeOptions>().toExtend<EncodeOptions>();
    expectTypeOf<ISODateEncoderOptions>().toExtend<EncodeOptions>();
  });

  test("ISO formats accept the README's spellings", () => {
    expectTypeOf<"ISO" | "Basic" | "Extended">().toExtend<ISOFormat>();
    expectTypeOf<"basic" | "extended">().toExtend<ISOFormat>();
  });

  test("format-specific options type-check with their format", () => {
    dateTimeFromFormat(undefined, {
      format: "ISO",
      suppressMilliseconds: true,
    });
    dateTimeFromFormat(undefined, { format: "Basic", includeOffset: false });
    dateTimeFromFormat(undefined, { format: "SQL", includeZone: true });
    dateTimeFromFormat(undefined, { format: "dd.MM.yyyy", locale: "de" });
    dateTimeFromDate({ zone: "utc" }, { format: "ISODate" });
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
