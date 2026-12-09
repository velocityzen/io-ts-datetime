import { describe, expect, test } from "vitest";
import { decode } from "../lib/helpers";
import { DateTime, dateTimeFromDate } from "../lib";

describe("dateTimeFromDate", () => {
  const now = DateTime.now();

  test("decode/encode ISO (defaults)", () => {
    const codec = dateTimeFromDate();
    const date = now.toJSDate();
    const isoDate = now.toISO();

    expect(decode(codec, date)).toEqual(now);
    expect(codec.encode(now)).toEqual(isoDate);
  });

  test("fails to decode a string", () => {
    const codec = dateTimeFromDate();
    const isoDate = now.toISO();

    expect(decode(codec, isoDate)).toEqual(undefined);
  });
});
