import { DateTime } from "luxon";
import { describe, expect, test } from "vitest";
import { dateTimeFromFormat } from "../lib";

// MM-1137: the README spells the ISO encode formats "Basic" and "Extended";
// luxon's toISO only knows the lowercase names.
describe("ISO encode formats", () => {
  const date = DateTime.fromISO("2024-01-05T09:03:04.005Z", {
    zone: "utc",
  }) as DateTime<true>;

  const extended = "2024-01-05T09:03:04.005Z";
  const basic = "20240105T090304.005Z";

  test.each([
    ["ISO", extended],
    ["iso", extended],
    ["Extended", extended],
    ["extended", extended],
    ["Basic", basic],
    ["basic", basic],
  ] as const)("%s", (format, expected) => {
    expect(dateTimeFromFormat(undefined, { format }).encode(date)).toBe(
      expected,
    );
  });

  test("keeps the other toISO options", () => {
    const codec = dateTimeFromFormat(undefined, {
      format: "Basic",
      suppressMilliseconds: true,
      includeOffset: false,
    });

    expect(codec.encode(date.set({ millisecond: 0 }))).toBe("20240105T090304");
  });

  test("basic output decodes back to the same instant", () => {
    const codec = dateTimeFromFormat(
      { format: "ISO", zone: "utc" },
      { format: "Basic" },
    );
    const decoded = codec.decode(codec.encode(date));

    expect(decoded._tag === "Right" && decoded.right.equals(date)).toBe(true);
  });
});
