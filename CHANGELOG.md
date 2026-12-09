# Changelog

## Unreleased

This release has breaking changes, listed first.

### Breaking

- Peer dependencies are now `fp-ts` 2.16 or later and `luxon` 3.5 or later (were 2.13 and 3.0). `fp-ts` below 2.14 lacked `Either.flatMap`, so every decode threw. `luxon` 3.0 to 3.2.0 carry CVE-2023-22467. TypeScript users need `@types/luxon` 3.3.6 or later.
- Node 22 or later is required.
- The package has an `exports` map, with CommonJS in `build/cjs` and ES modules in `build/esm`. Deep imports such as `io-ts-datetime/build/index.js` no longer resolve: import from `io-ts-datetime`.
- `encodeOptions.format: "Extended"` now encodes extended ISO (`2024-01-05T09:03:04.005+05:30`), as documented. It used to encode basic ISO.
- `fromNumber` rejects `NaN`, `Infinity` and numbers beyond `Number.MAX_SAFE_INTEGER` (17-digit formats such as `yyyyMMddHHmmssSSS` decoded a millisecond off). Its failures carry the number passed in as their `value`, not its string.

### Added

- `fromNumber(codec, { name, length })`: `length` left-pads shorter numbers with zeros, so `HHmm` decodes `903` as `09:03`. A string as the second argument still sets the name.
- Exported option types: `ISOFormat`, `ISOEncodeOptions`, `SQLEncodeOptions`, `FormatEncodeOptions`, `ISODateEncoderOptions` and their union `EncodeOptions`, which both codecs take; `FromNumberOptions` for `fromNumber`.
- A native ES module build.
- `npm run bench`, a benchmark of decode, encode and `is`, and `npm run bench:scaling`, which checks that decode time doesn't grow faster than the input.

### Fixed

- A codec whose decode format is `"Basic"`, `"Extended"` or `"ISODate"` (in any case) decodes ISO. It used to read the name as a luxon format, so it couldn't decode anything, its own output included.
- `dateTimeFromDate` accepts a `Date` from another realm (a `vm` context, an iframe, jsdom), as luxon's `fromJSDate` does. It used to fail with `Input is not an instance of Date`.
- `decode` returns `Left` instead of throwing when luxon's `Settings.throwOnInvalid` is on.
- `is` accepts a valid `DateTime` from another copy of luxon, such as a duplicate install or luxon's CommonJS and ESM builds side by side.
- `DecodeOptions.format` is optional, so `dateTimeFromFormat({ zone: "utc" })` compiles and decodes ISO.
- `ISOEncodeOptions` accepts `"ISO"` together with `toISO`'s options, and `SQLEncodeOptions` accepts `"sql"`.
- The package no longer ships config files and a test helper.

### Changed

- Custom formats are compiled once per codec instead of on every decode. Decoding `dd/MM/yyyy HH:mm` takes about a third of the time. Results are the same as `DateTime.fromFormat`, including after luxon's default locale changes.
- SQL encodes in about a third of the time, with the same output as luxon's `toSQL`.
- The README documents zones, failures, number limits and the limits of luxon's formats, and its examples compile.

## 1.3.2 and earlier

See the [tags on GitHub](https://github.com/velocityzen/io-ts-datetime/tags).
