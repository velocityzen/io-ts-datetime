import { describe, expect, test } from "vitest";
import { decode } from "../lib/helpers";
import { DateTime, dateTimeFromFormat, fromNumber, toNumber } from "../lib";

describe("number", () => {
  const n = 20240723;
  const s = "20240723";
  const date = DateTime.fromISO("2024-07-23") as DateTime<true>;

  const codec = dateTimeFromFormat(
    { format: "yyyyMMdd" },
    { format: "yyyyMMdd" },
  );

  const dateFromNumber = fromNumber(codec);
  const dateToNumber = toNumber(codec);
  const dateFromAndToNumber = toNumber(dateFromNumber);

  test("fromNumber decode", () => {
    expect(decode(dateFromNumber, n)).toEqual(date);
  });

  test("fromNumber encode", () => {
    expect(dateFromNumber.encode(date)).toEqual(s);
  });

  test("toNumber decode", () => {
    expect(decode(dateToNumber, s)).toEqual(date);
  });

  test("toNumber encode", () => {
    expect(dateToNumber.encode(date)).toEqual(n);
  });

  test("fromNumber & toNumber decode", () => {
    expect(decode(dateFromAndToNumber, n)).toEqual(date);
  });

  test("fromNumber & toNumber encode", () => {
    expect(dateFromAndToNumber.encode(date)).toEqual(n);
  });
});
