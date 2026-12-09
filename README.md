# io-ts-datetime

[![NPM Version](https://img.shields.io/npm/v/io-ts-datetime.svg?style=flat-square)](https://www.npmjs.com/package/io-ts-datetime)
[![NPM Downloads](https://img.shields.io/npm/dt/io-ts-datetime.svg?style=flat-square)](https://www.npmjs.com/package/io-ts-datetime)

[io-ts](https://github.com/gcanti/io-ts) codecs for dates and date-times, using the [luxon](https://moment.github.io/luxon) date-time library.

# Install

[`luxon`](https://moment.github.io/luxon) (3.5 or later), [`fp-ts`](https://github.com/gcanti/fp-ts) (2.16 or later) and [`io-ts`](https://github.com/gcanti/io-ts) (2.2.20 or later) are peer dependencies:

`npm i io-ts-datetime luxon fp-ts io-ts`

TypeScript users also need [`@types/luxon`](https://www.npmjs.com/package/@types/luxon) 3.3 or later, which types `DateTime<true>` (a `DateTime` known to be valid).

The package ships CommonJS and ES modules with type declarations, and needs Node 22 or later. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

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

Every codec decodes to a valid luxon `DateTime` (typed `DateTime<true>`) and encodes to a string. `DateTime` is re-exported from the package.

## dateTimeFromFormat(decodeOptions?, encodeOptions?)

Returns a codec that decodes a `DateTime` from a string and encodes it back to a string.

Without `decodeOptions.format` it decodes ISO 8601. Without `encodeOptions` it encodes to the format it decodes, so `dateTimeFromFormat()` decodes and encodes ISO.

### decodeOptions

- `format` - `"ISO"`, `"SQL"` or a custom format such as `"yyyyMMdd"`; see luxon's [table of tokens](https://moment.github.io/luxon/#/parsing?id=table-of-tokens). Default `"ISO"`.
- `zone` - string or `Zone` (default: luxon's default zone, the system zone unless changed). Input without an offset is read in this zone, and the result is converted to it. See [Zones](#zones).
- `setZone` - boolean (default `false`). Keep the fixed offset given in the input, if it has one, instead of converting.
- `locale` - string (default: the system's locale). The locale of the resulting `DateTime`, also used to parse custom formats with month or weekday names.
- `outputCalendar` - string. The output calendar of the resulting `DateTime`.
- `numberingSystem` - string. The numbering system of the resulting `DateTime`, also used to parse digits in custom formats.

### encodeOptions

- `format` - `"ISODate"`, `"ISO"`, `"Basic"`, `"Extended"`, `"SQL"` or a custom format. Default: the decode format.
  - `"Extended"` is the same as `"ISO"`: `2024-01-05T09:03:04.005+05:30`.
  - `"Basic"` is ISO without the `-` and `:` delimiters in the date and time: `20240105T090304.005+05:30`.

Format names are matched case-insensitively, so `"iso"` and `"sql"` work too. The other options depend on the format:

- `ISODate` - no other options.
- `ISO`, `Basic`, `Extended` - the options of luxon's `toISO`:
  - `suppressSeconds` - boolean (default `false`). Leave out the seconds if they are 0.
  - `suppressMilliseconds` - boolean (default `false`). Leave out the milliseconds if they are 0.
  - `includeOffset` - boolean (default `true`). Include the offset, such as `Z` or `-04:00`.
  - `extendedZone` - boolean (default `false`). Add the time zone format extension.
- `SQL` - the options of luxon's `toSQL`:
  - `includeZone` - boolean (default `false`). Include the zone, such as `America/New_York`. Overrides `includeOffset`.
  - `includeOffset` - boolean (default `true`). Include the offset, such as `Z` or `-04:00`.
  - `includeOffsetSpace` - boolean (default `true`). Put a space between the time and the offset, as in `05:15:16.345 -04:00`.
- Custom format - the options of luxon's `toFormat`, such as `locale`, which override the `DateTime`'s own.

The option types are exported: `DecodeOptions`, `EncodeOptions` (the union of `ISOEncodeOptions`, `SQLEncodeOptions`, `FormatEncodeOptions` and `ISODateEncoderOptions`), `ISOFormat` and `DateTimeCodec`.

## dateTimeFromDate(decodeOptions?, encodeOptions?)

Returns a codec that decodes a `DateTime` from a `Date` instance and encodes it to a string.

### decodeOptions

- `zone` - string or `Zone` (default: luxon's default zone). The result is converted to this zone.

### encodeOptions

The same as for `dateTimeFromFormat`. Default `"ISO"`.

## Zones

Unless `zone` or `setZone` is set, `decode` converts to luxon's default zone (`Settings.defaultZone`, the system zone unless changed), and `encode` writes the `DateTime` in its own zone. The instant is kept, but the output depends on the zone of the machine: on a host in New York, `2024-01-05T09:03:04.005+05:30` decodes and re-encodes as `2024-01-04T22:33:04.005-05:00`.

- To keep the offset of the input, set `setZone: true`.
- To work in one zone everywhere, set `zone`, such as `zone: "utc"` or `zone: "Europe/Berlin"`.

Input without an offset, such as a custom format with no zone token, is read in `zone`.

## Failures

`decode` returns `Left` and never throws, even with luxon's `Settings.throwOnInvalid` on:

- Input of the wrong type (not a string for `dateTimeFromFormat`, not a `Date` for `dateTimeFromDate`) fails with io-ts's message, or `Input is not an instance of Date`.
- Input luxon can't parse, or an unknown zone, fails with luxon's explanation as the message, such as `the input "nope" can't be parsed as ISO 8601`.

Each error carries the input as its `value`, so `PathReporter` and other reporters show it.

## is and encode

Every codec's `is` accepts any valid luxon `DateTime`, including one created by another copy of luxon (a duplicate install, or luxon's CommonJS and ESM builds side by side). `encode` expects a valid `DateTime`, which is what `is` checks and what `decode` returns.

## Performance

A codec compiles its custom format once, the first time it decodes, and recompiles only if luxon's default locale, numbering system or output calendar change. Build a codec once and reuse it rather than building one per call. `npm run bench` times decode, encode and `is`.

## From and To Number

Two helpers wrap a codec for dates stored as numbers, such as `20240723` for `yyyyMMdd`.

### fromNumber(codec, nameOrOptions?)

Decodes a number: the input must be a number, which is turned into a string and passed to `codec`. Encoding is `codec`'s.

- `name` - the codec's name (a string as the second argument also sets it).
- `length` - the width of the format, such as `4` for `HHmm`. Shorter non-negative integers are left-padded with zeros, so `903` decodes as `"0903"`.

`NaN`, `Infinity` and numbers beyond `Number.MAX_SAFE_INTEGER` are rejected: the last digits of such a number may already have been rounded.

### toNumber(codec, name?)

Encodes to a number: `Number(codec.encode(date))`. Decoding is `codec`'s, so wrap with `fromNumber` too to decode numbers.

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

# License

[MIT](LICENSE)
