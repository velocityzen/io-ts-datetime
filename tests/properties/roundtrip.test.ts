import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { DateTime, Info } from "luxon";
import { describe, expect, test } from "vitest";
import { dateTimeFromDate, dateTimeFromFormat } from "../../lib";
import {
  drawDateTime,
  fourDigitYears,
  hasWholeMinuteOffset,
  luxonKeepsWallClock,
  right,
  roundTripLocales,
  roundTripNumberingSystems,
  sqlYears,
  property,
} from "./support";

// Property 1 of MM-1152: what a codec encodes, it decodes. Lossless formats
// give back the same instant and offset; lossy ones re-encode to the same
// string.

describe("lossless formats decode back to the same instant and offset", () => {
  test.each(["ISO", "Extended", "Basic"] as const)("%s, any year", (format) => {
    hegel.test((tc) => {
      const at = drawDateTime(tc);
      tc.assume(hasWholeMinuteOffset(at));
      const suppressMilliseconds = tc.draw(gs.booleans(), "suppressMs");
      const suppressSeconds = tc.draw(gs.booleans(), "suppressSeconds");
      const codec = dateTimeFromFormat(
        { setZone: true },
        { format, suppressMilliseconds, suppressSeconds },
      );

      const decoded = right(codec.decode(codec.encode(at)));

      expect(decoded.toMillis()).toBe(at.toMillis());
      expect(decoded.offset).toBe(at.offset);
    });
  });

  test(
    "SQL, years 0 to 9999",
    property((tc) => {
      const at = drawDateTime(tc, sqlYears);
      tc.assume(hasWholeMinuteOffset(at));
      const includeOffsetSpace = tc.draw(gs.booleans(), "includeOffsetSpace");
      const codec = dateTimeFromFormat(
        { format: "SQL", setZone: true },
        { format: "SQL", includeOffsetSpace },
      );

      const decoded = right(codec.decode(codec.encode(at)));

      expect(decoded.toMillis()).toBe(at.toMillis());
      expect(decoded.offset).toBe(at.offset);
    }),
  );

  test(
    "a custom format with every field and the offset, years 0 to 9999",
    property((tc) => {
      const at = drawDateTime(tc, sqlYears);
      tc.assume(hasWholeMinuteOffset(at));
      const codec = dateTimeFromFormat({
        format: "yyyy-MM-dd'T'HH:mm:ss.SSSZZ",
        setZone: true,
      });

      const decoded = right(codec.decode(codec.encode(at)));

      expect(decoded.toMillis()).toBe(at.toMillis());
      expect(decoded.offset).toBe(at.offset);
    }),
  );

  test(
    "an offset with seconds is written to the minute, so decode is less than a minute off",
    property((tc) => {
      const at = drawDateTime(tc, { maxYear: 1900 }, "lmt");
      tc.assume(!hasWholeMinuteOffset(at));
      const codec = dateTimeFromFormat({ setZone: true });

      const decoded = right(codec.decode(codec.encode(at)));

      expect(Math.abs(decoded.toMillis() - at.toMillis())).toBeLessThan(60_000);
      expect(decoded.offset).toBe(Math.trunc(at.offset));
    }),
  );
});

describe("lossy formats re-encode to the same string", () => {
  test(
    "ISODate, any year",
    property((tc) => {
      const at = drawDateTime(tc);
      const codec = dateTimeFromFormat(
        { zone: at.zone },
        { format: "ISODate" },
      );

      const once = codec.encode(at);

      expect(codec.encode(right(codec.decode(once)))).toBe(once);
    }),
  );

  test(
    "custom formats in any locale and numbering system luxon reads back",
    property((tc) => {
      const at = drawDateTime(tc, fourDigitYears);
      tc.assume(luxonKeepsWallClock(at));
      const format = tc.draw(
        gs.sampledFrom([
          "yyyyMMdd",
          "dd/MM/yyyy HH:mm",
          "d MMMM yyyy",
          "d MMM yyyy, h:mm a",
          "EEEE, d MMMM yyyy HH:mm",
          "yyyy-MM-dd HH:mm:ss",
          "kkkk-'W'WW-c",
          "yyyy-ooo",
          "yyyyMMddHHmmssSSS",
        ]),
        "format",
      );
      const locale = tc.draw(roundTripLocales, "locale");
      const numberingSystem = tc.draw(
        roundTripNumberingSystems,
        "numberingSystem",
      );
      const options = { locale, numberingSystem, outputCalendar: "gregory" };
      const codec = dateTimeFromFormat({ format, zone: at.zone, ...options });

      const once = codec.encode(at.reconfigure(options));

      expect(codec.encode(right(codec.decode(once)))).toBe(once);
    }),
  );
});

describe("dateTimeFromDate", () => {
  // luxon needs the wall-clock time in range too, so the first and last day
  // of a Date's range fail in zones east or west of UTC
  const day = 86_400_000;
  const dates = gs.temporal.jsDates({
    minValue: new Date(-8.64e15 + day),
    maxValue: new Date(8.64e15 - day),
  });

  test(
    "keeps the instant of any Date, in any zone",
    property((tc) => {
      const date = tc.draw(dates, "date");
      const zone = tc.draw(gs.temporal.zones(), "zone");

      const decoded = right(dateTimeFromDate({ zone }).decode(date));

      expect(decoded.toMillis()).toBe(date.getTime());
      expect(decoded.zone.equals(Info.normalizeZone(zone))).toBe(true);
    }),
  );

  test(
    "decodes exactly the Dates luxon can represent, at the ends of the range too",
    property((tc) => {
      const date = tc.draw(gs.temporal.jsDates(), "date");
      const zone = tc.draw(gs.temporal.zones(), "zone");

      const result = dateTimeFromDate({ zone }).decode(date);

      expect(result._tag === "Right").toBe(
        DateTime.fromJSDate(date, { zone }).isValid,
      );
    }),
  );

  test(
    "encodes ISO that dateTimeFromFormat decodes to the same instant",
    property((tc) => {
      const date = tc.draw(dates, "date");
      const zone = tc.draw(gs.temporal.zones(), "zone");
      const fromDate = dateTimeFromDate({ zone });
      const fromISO = dateTimeFromFormat({ setZone: true });

      const decoded = right(fromDate.decode(date));
      tc.assume(hasWholeMinuteOffset(decoded));
      const iso = fromDate.encode(decoded);

      expect(right(fromISO.decode(iso)).toMillis()).toBe(date.getTime());
    }),
  );
});
