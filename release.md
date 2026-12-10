io-ts-datetime 2.0.0 adds codecs for Unix times and for RFC 2822 and HTTP dates, makes the API's names consistent, and ships an [API reference](https://velocityzen.github.io/io-ts-datetime/). It has breaking changes: the [upgrade guide](https://github.com/velocityzen/io-ts-datetime/blob/main/UPGRADING.md) lists each one and what to do about it.

## Breaking

- Node 22, `fp-ts` 2.16 and `luxon` 3.5 or later, and `@types/luxon` 3.3.6 or later for TypeScript.
- Import from the package root: deep imports such as `io-ts-datetime/build/index.js` no longer resolve. CommonJS and ES modules are both shipped.
- `format: "Extended"` encodes extended ISO, as documented; it used to encode basic ISO. A codec whose decode format is `"Basic"`, with no encode options, encodes basic ISO; it used to encode extended ISO.
- `fromNumber` rejects `NaN`, `Infinity` and numbers beyond `Number.MAX_SAFE_INTEGER`, whose digits may already be rounded. Its failures carry the number passed in as their `value`.

## New

- `dateTimeFromMillis` and `dateTimeFromSeconds`: codecs between a `DateTime` and a Unix time. `dateTimeFromSeconds` decodes to the nearest millisecond, so what it encodes decodes to the same `DateTime`.
- The format names `"RFC2822"` and `"HTTP"`, for email and HTTP header dates.
- `dateTimeFromDate` takes all of luxon's `fromJSDate` options, not only `zone`.
- `toNumber(codec, { name })`, as `fromNumber` takes it.
- Every format name is typed as written and in lowercase, and every option type is exported.

## Fixed

- `decode` returns `Left` instead of throwing when luxon's `Settings.throwOnInvalid` is on.
- `dateTimeFromDate` accepts a `Date` from another realm, and `is` accepts a `DateTime` from another copy of luxon.
- The decode formats `"Basic"`, `"Extended"` and `"ISODate"` decode ISO; they decoded nothing.

## Faster

- Custom formats are compiled once per codec: decoding `dd/MM/yyyy HH:mm` takes about a third of the time.
- SQL encodes in about a third of the time.

## Deprecated

- `ISODateEncoderOptions` is now `ISODateEncodeOptions`. The old name works in 2.x and will be removed in 3.0.0.

The [CHANGELOG](https://github.com/velocityzen/io-ts-datetime/blob/main/CHANGELOG.md) lists every change.
