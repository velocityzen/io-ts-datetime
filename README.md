# io-ts-datetime

[![NPM Version](https://img.shields.io/npm/v/io-ts-datetime.svg?style=flat-square)](https://www.npmjs.com/package/io-ts-datetime)
[![NPM Downloads](https://img.shields.io/npm/dt/io-ts-datetime.svg?style=flat-square)](https://www.npmjs.com/package/io-ts-datetime)

[io-ts](https://github.com/gcanti/io-ts) codecs for dates and date-times, using the [luxon](https://moment.github.io/luxon) date-time library: from ISO, SQL, RFC 2822, HTTP and custom-format strings, `Date`s, and Unix times.

**Upgrading from 1.x?** 2.0.0 needs Node 22, `fp-ts` 2.16 and `luxon` 3.5, is imported from the package root only, and changes what `"Extended"` and a codec decoding `"Basic"` encode and what `fromNumber` accepts. The
[upgrade guide](https://github.com/velocityzen/io-ts-datetime/blob/main/UPGRADING.md)
lists every change and what to do about it.

# Install

[`luxon`](https://moment.github.io/luxon) (3.5 or later), [`fp-ts`](https://github.com/gcanti/fp-ts) (2.16 or later) and [`io-ts`](https://github.com/gcanti/io-ts) (2.2.20 or later) are peer dependencies:

`npm i io-ts-datetime luxon fp-ts io-ts`

TypeScript users also need [`@types/luxon`](https://www.npmjs.com/package/@types/luxon) 3.3.6 or later, the first release that types `DateTime<true>` (a `DateTime` known to be valid).

The package ships CommonJS and ES modules with type declarations, and needs Node 22 or later. Changes are listed in the [CHANGELOG](https://github.com/velocityzen/io-ts-datetime/blob/main/CHANGELOG.md).

# Usage

```ts
import { isRight } from "fp-ts/Either";
import { PathReporter } from "io-ts/PathReporter";
import { dateTimeFromFormat } from "io-ts-datetime";

const ISOCodec = dateTimeFromFormat({ setZone: true });
const result = ISOCodec.decode("2023-03-14T14:25:22.663-04:00");

if (isRight(result)) {
  ISOCodec.encode(result.right);
  // "2023-03-14T14:25:22.663-04:00"
}

const SQLCodec = dateTimeFromFormat({ format: "SQL" }, { format: "ISODate" });
const sql = SQLCodec.decode("2023-03-14 14:25:22");

if (isRight(sql)) {
  SQLCodec.encode(sql.right);
  // "2023-03-14"
}

PathReporter.report(ISOCodec.decode("2023-13-14"));
// ["you specified 13 (of type number) as a month, which is invalid"]
```

Every codec decodes to a valid luxon `DateTime` (typed `DateTime<true>`). The Unix-time codecs encode to a number, the others to a string. `DateTime` is re-exported from the package.

## dateTimeFromFormat(decodeOptions?, encodeOptions?)

Returns a codec that decodes a `DateTime` from a string and encodes it back to a string.

Without `decodeOptions.format` it decodes ISO 8601. Without `encodeOptions` it encodes to the format it decodes, so `dateTimeFromFormat()` decodes and encodes ISO.

### decodeOptions

- `format` - `"ISO"`, `"SQL"`, `"RFC2822"`, `"HTTP"` or a custom format such as `"yyyyMMdd"`; see luxon's [table of tokens](https://moment.github.io/luxon/#/parsing?id=table-of-tokens). Default `"ISO"`. The encode-only names `"Basic"`, `"Extended"` and `"ISODate"` decode as `"ISO"`, which reads them all, so `dateTimeFromFormat({ format: "Basic" })` decodes what it encodes.
  - `"RFC2822"` reads dates as email headers write them: `Fri, 05 Jan 2024 09:03:04 +0530`.
  - `"HTTP"` reads dates as HTTP headers such as `Last-Modified` write them: `Fri, 05 Jan 2024 03:33:04 GMT`, and the older forms (RFC 850 and `asctime`) a server must also accept.
- `zone` - string or `Zone` (default: luxon's default zone, the system zone unless changed). Input without an offset is read in this zone, and the result is converted to it. See [Zones](#zones).
- `setZone` - boolean (default `false`). Keep the fixed offset given in the input, if it has one, instead of converting.
- `locale` - string (default: luxon's default locale, the system's unless changed). The locale of the resulting `DateTime`, also used to parse custom formats with month or weekday names.
- `outputCalendar` - string. The output calendar of the resulting `DateTime`.
- `numberingSystem` - string. The numbering system of the resulting `DateTime`, also used to parse digits in custom formats.

### encodeOptions

- `format` - `"ISO"`, `"Basic"`, `"Extended"`, `"ISODate"`, `"SQL"`, `"RFC2822"`, `"HTTP"` or a custom format. Default: the decode format.
  - `"Extended"` is the same as `"ISO"`: `2024-01-05T09:03:04.005+05:30`.
  - `"Basic"` is ISO without the `-` and `:` delimiters in the date and time: `20240105T090304.005+05:30`.
  - `"ISODate"` is the date only: `2024-01-05`.
  - `"RFC2822"` writes `Fri, 05 Jan 2024 09:03:04 +0530`, without the milliseconds.
  - `"HTTP"` writes `Fri, 05 Jan 2024 03:33:04 GMT`: always in GMT, without the milliseconds.

Format names are matched case-insensitively. The option types accept each name as written above or in lowercase (`"iso"`, `"isodate"`, `"rfc2822"`). The other options depend on the format:

- `ISODate`, `RFC2822`, `HTTP` - no other options.
- `ISO`, `Basic`, `Extended` - the options of luxon's `toISO`:
  - `suppressSeconds` - boolean (default `false`). Leave out the seconds if they are 0.
  - `suppressMilliseconds` - boolean (default `false`). Leave out the milliseconds if they are 0.
  - `includeOffset` - boolean (default `true`). Include the offset, such as `Z` or `-04:00`.
  - `extendedZone` - boolean (default `false`). Add the zone name in brackets, as in `2024-01-05T09:03:04.005-05:00[America/New_York]`.
  - `precision` - `"year"`, `"month"`, `"day"`, `"hour"`, `"minute"`, `"second"` or `"millisecond"` (default `"millisecond"`; luxon 3.7 or later). The smallest unit written: `"minute"` gives `2024-01-05T09:03-05:00`. With `"year"`, `"month"` or `"day"`, also set `includeOffset: false`: luxon still appends the offset, as in `2024-05:00`, which ISO decoding rejects or reads as a time of day.
- `SQL` - the options of luxon's `toSQL`:
  - `includeZone` - boolean (default `false`). Include the zone, such as `America/New_York`. Overrides `includeOffset`.
  - `includeOffset` - boolean (default `true`). Include the offset, such as `Z` or `-04:00`.
  - `includeOffsetSpace` - boolean (default `true`). Put a space between the time and the offset, as in `05:15:16.345 -04:00`.
- Custom format - the options of luxon's `toFormat`, such as `locale`, which override the `DateTime`'s own.

The option types are exported: `DecodeOptions`; `EncodeOptions`, the union of `ISOEncodeOptions`, `ISODateEncodeOptions`, `SQLEncodeOptions`, `RFC2822EncodeOptions`, `HTTPEncodeOptions` and `FormatEncodeOptions`; `ISOFormat`; and `DateTimeCodec`, the type of the codec.

## dateTimeFromDate(decodeOptions?, encodeOptions?)

Returns a codec that decodes a `DateTime` from a `Date` and encodes it to a string. A `Date` from another realm (a `vm` context, an iframe, jsdom) is accepted too.

### decodeOptions

The options of luxon's `fromJSDate`, exported as `InstantDecodeOptions`:

- `zone` - string or `Zone` (default: luxon's default zone). The result is converted to this zone.
- `locale`, `outputCalendar`, `numberingSystem`, `weekSettings` - the `DateTime`'s, as for `dateTimeFromFormat`.

### encodeOptions

The same as for `dateTimeFromFormat`. Default `"ISO"`.

## dateTimeFromMillis(decodeOptions?) and dateTimeFromSeconds(decodeOptions?)

Return codecs between a `DateTime` and a Unix time, the number of milliseconds or seconds since 1970-01-01T00:00:00Z. `decodeOptions` are the same as for `dateTimeFromDate`.

```ts
import { dateTimeFromSeconds } from "io-ts-datetime";

const codec = dateTimeFromSeconds({ zone: "utc" });

codec.decode(1704425584.005); // Right: 2024-01-05T03:33:04.005Z
codec.decode(Number.NaN); // Left: "Input NaN is not a finite number"
```

- `dateTimeFromMillis` reads and writes what `Date#getTime` and `DateTime#toMillis` do: `1704425584005`. A fraction of a millisecond is rounded.
- `dateTimeFromSeconds` reads and writes what JWTs (`exp`, `iat`) and many APIs use: `1704425584` or, with milliseconds, `1704425584.005`. It decodes to the nearest millisecond, so what it encodes decodes to the same `DateTime`; luxon's own `DateTime.fromSeconds(dt.toSeconds())` can be a fraction of a millisecond off.

The codec type is exported as `DateTimeNumberCodec`.

## Zones

Unless `zone` or `setZone` is set, `decode` converts to luxon's default zone (`Settings.defaultZone`, the system zone unless changed), and `encode` writes the `DateTime` in its own zone. The instant is kept, but the output depends on the zone of the machine: on a host in New York, `2024-01-05T09:03:04.005+05:30` decodes and re-encodes as `2024-01-04T22:33:04.005-05:00`.

- To keep the offset of the input, set `setZone: true`.
- To work in one zone everywhere, set `zone`, such as `zone: "utc"` or `zone: "Europe/Berlin"`.

Input without an offset, such as a custom format with no zone token, is read in `zone`.

## Failures

`decode` returns `Left` and never throws, even with luxon's `Settings.throwOnInvalid` on:

- Input of the wrong type fails. For `dateTimeFromFormat`, which takes a string, and the Unix-time codecs, which take a number, the error has no message, as with io-ts's `string` and `number`, and `PathReporter` prints its default: `Invalid value 1 supplied to : DateTime from ISO to ISO`. For `dateTimeFromDate`, which takes a `Date`, the message is `Input is not an instance of Date`.
- Input luxon can't parse, or an unknown zone, fails with luxon's explanation as the message, such as `the input "nope" can't be parsed as ISO 8601`. (luxon 3.7 explains an HTTP date it can't parse as `the input "[object Object]"`; the codec names the input instead.)
- The Unix-time codecs reject `NaN` and `Infinity` (`Input NaN is not a finite number`) and times a `Date` can't hold, more than 8.64e15 milliseconds either side of 1970 (`Input 10000000000000000 is out of range: a DateTime holds at most 8640000000000000 milliseconds either side of 1970`).

Each error carries the input as its `value`, so `PathReporter` and other reporters show it.

## Limits

Decoding and encoding are luxon's, and so are these limits:

- **Years.** ISO and the Unix times read back every year luxon can represent. SQL, RFC 2822, HTTP and custom formats read back years 0 to 9999: outside them luxon writes a sign or more digits than it parses. HTTP's year is the year in GMT, so `9999-12-31T15:00-09:00` writes as year 10000 and can't be decoded.
- **Seconds.** RFC 2822 and HTTP have no milliseconds, so a `DateTime` decodes back to the start of its second. HTTP is always in GMT, so with `setZone` it decodes back in UTC, not in the offset it was encoded from.
- **Offsets with seconds.** Before standard time, zones ran on local mean time, with offsets such as `-00:16:08` (Africa/Abidjan until 1912). ISO, SQL and the `Z` tokens write the offset to the minute, so such an instant decodes up to a minute off ([luxon#1851](https://github.com/moment/luxon/issues/1851)). In the system zone, luxon reads the offset rounded to the minute but writes dates with its seconds, so a date without a time can encode as the day before: with the system zone in New York, `11/18/1883` decodes and writes back as `11/17/1883`.
- **Wall-clock times next to a transition.** A time without an offset is read in `zone` from luxon's guess of the offset. In a zone whose offset has changed since (America/Scoresbysund in 2024), a time within an hour of a past DST transition can be read an hour off, and the result can depend on the current date. A larger transition misreads by more: Pacific/Palau skipped 31 December 1844 to cross the date line, and `1845-01-01` there decodes as 1845-01-02 ([luxon#1863](https://github.com/moment/luxon/issues/1863)). Input with an offset, or `zone: "utc"`, is not affected.
- **Offsets in custom formats.** luxon writes an offset in Latin digits but reads it in the `numberingSystem`'s, so with a system other than `latn` a format with `Z`, `ZZ` or `ZZZ` can't decode what it encodes. `Z` writes minutes without padding (`+1:5` for `+01:05`) and reads only two digits, so it can't read back an offset of 1 to 9 minutes past the hour; `ZZ` and `ZZZ` can.
- **Localized macros.** luxon doesn't parse the zone name that `ttt`, `tttt`, `TTT`, `TTTT`, `fff`, `ffff`, `FFF` and `FFFF` write (`1:05:07 PM UTC`), so a codec with one of them can't decode what it encodes. Nor does it parse the `น.` that ends a Thai time, as `t`, `T`, `f` and `ff` write it (`13:05 น.`). On Node 24, some localized dates have a narrow no-break space (U+202F) in luxon's parser but a plain space in what it writes, in any zone except UTC and offsets that aren't whole hours. Russian `DD`, `DDD`, `DDDD`, `ff` and `FF` (`1 янв. 1970 г.`) are among them, so a codec with one of them can't decode what it encodes there. Node 26 writes a plain space in both.
- **Unix times as tokens.** luxon writes the tokens `X` and `x` (seconds and milliseconds since 1970) but doesn't parse them, so a custom format with either fails on every input. Use `dateTimeFromSeconds` or `dateTimeFromMillis` instead.
- **Formats without a year or date.** `MMdd` is read in the current year, so `0229` decodes only in leap years. `HHmm` is read on the current day.
- **Names in other calendars.** Month and weekday names come from the locale's default calendar. For locales whose calendar isn't Gregorian, such as Thai, set `outputCalendar: "gregory"` so that encode writes Gregorian names. luxon 3.7 can't read back the Japanese and Persian month names it writes, or fullwide digits (`２０２４`): such input fails to decode.
- **The ends of the range.** luxon needs the wall-clock time in range too, so a `Date` on the first or last day of the range JavaScript allows (years -271821 and 275760) may fail to decode, depending on the zone. Input without an offset, such as an ISO date, can fail on the first two days too: luxon guesses its offset from the zone's offset today, which can be a day away from the offset then (Pacific/Kiritimati: `+14:00` now, `-10:29` then).

## is and encode

Every codec's `is` accepts any valid luxon `DateTime`, including one created by another copy of luxon (a duplicate install, or luxon's CommonJS and ESM builds side by side). `encode` expects a valid `DateTime`, which is what `is` checks and what `decode` returns.

## Performance

A codec compiles its custom format once, the first time it decodes, and recompiles only if luxon's default locale, numbering system or output calendar change. Build a codec once and reuse it rather than building one per call.

The rest of the cost is luxon's. On Node 26, a decode of ISO, SQL or a custom format takes about 1 µs, a decode from a `Date` 0.2 µs, and an encode 0.05 to 0.4 µs. Three choices cost more:

- **A `zone` given as an IANA name** (`"America/New_York"`) adds about 2.5 µs to each decode: luxon works out the offset of each instant with `Intl`. UTC, fixed offsets, `setZone` and the system zone are fast.
- **Writing the name of the system zone** costs about 25 µs each time (`includeZone`, `extendedZone`, the `z` token): luxon asks `Intl` for the name on every call. A default decode returns DateTimes in the system zone, so decode with `zone`, or set luxon's `Settings.defaultZone` to an IANA name, if you encode zone names.
- **Month and weekday names in a locale other than English** go through `Intl`: about 1 µs more per encode.

`npm run bench` times decode, encode and `is`; `npm run bench:scaling` checks that decode time doesn't grow faster than the input; `npm run bench:memory` checks that a call leaves nothing on the heap.

## From and To Number

Two helpers wrap a codec for dates stored as numbers, such as `20240723` for `yyyyMMdd`. For Unix times, use `dateTimeFromMillis` and `dateTimeFromSeconds`.

### fromNumber(codec, nameOrOptions?)

Decodes a number: the input must be a number, which is turned into a string and passed to `codec`. Encoding is `codec`'s.

- `name` - the codec's name (a string as the second argument also sets it).
- `length` - the width of the format, such as `4` for `HHmm`. Shorter non-negative integers are left-padded with zeros, so `903` decodes as `"0903"`.

The options type is exported as `FromNumberOptions`.

`NaN`, `Infinity` and numbers beyond `Number.MAX_SAFE_INTEGER` are rejected: the last digits of such a number may already have been rounded.

### toNumber(codec, nameOrOptions?)

Encodes to a number: `Number(codec.encode(date))`. Decoding is `codec`'s, so wrap with `fromNumber` too to decode numbers.

- `name` - the codec's name (a string as the second argument also sets it).

The options type is exported as `ToNumberOptions`.

```ts
import { dateTimeFromFormat, fromNumber, toNumber } from "io-ts-datetime";

const codec = dateTimeFromFormat({ format: "yyyyMMdd" });

const dateFromNumber = fromNumber(codec); // decodes 20240723, encodes "20240723"
const dateToNumber = toNumber(codec); // decodes "20240723", encodes 20240723
const dateFromAndToNumber = toNumber(dateFromNumber); // decodes and encodes 20240723

// 09:03 encodes as 903; length pads it back to "0903" to decode
const time = toNumber(
  fromNumber(dateTimeFromFormat({ format: "HHmm" }), { length: 4 }),
);
```

### Limits

- The format must produce digits only; anything else encodes as `NaN`.
- A number holds 15 digits exactly (16 below 9007199254740991). `yyyyMMddHHmmss` (14) fits; `yyyyMMddHHmmssSSS` (17) does not, and `fromNumber` rejects it rather than decode a date a millisecond off.
- Leading zeros are lost in the number. Formats that can start with `0` (`HHmm`, `MMdd`, `ddMMyyyy`) need `fromNumber`'s `length`.

# Documentation

- [API reference](https://velocityzen.github.io/io-ts-datetime/), generated
  from the source with `npm run docs` by
  [fp-ts-docs](https://github.com/velocityzen/fp-ts-docs), with an example for
  each codec
- [Upgrading from 1.x to 2.0](https://github.com/velocityzen/io-ts-datetime/blob/main/UPGRADING.md)
- [CHANGELOG](https://github.com/velocityzen/io-ts-datetime/blob/main/CHANGELOG.md)
- [luxon's documentation](https://moment.github.io/luxon), for formats, zones
  and locales

# License

[MIT](LICENSE)
