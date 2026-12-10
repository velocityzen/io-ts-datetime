io-ts-datetime 2.0.0 adds codecs for Unix times and for RFC 2822 and HTTP dates, makes the API's names consistent, and ships an [API reference](https://velocityzen.github.io/io-ts-datetime/). It has breaking changes, listed first.

## ⚠️ Breaking changes

- **Newer requirements**: Node 22, `fp-ts` 2.16 and `luxon` 3.5 or later. TypeScript users need `@types/luxon` 3.3.6 or later. `fp-ts` before 2.14 lacked `Either.flatMap`, so every decode threw, and `luxon` 3.0 to 3.2.0 carry CVE-2023-22467.
- **Import from the package root**: The package now has an `exports` map, so deep imports such as `io-ts-datetime/build/index.js` no longer resolve.
- **`"Extended"` writes extended ISO**: `format: "Extended"` now encodes `2024-01-05T09:03:04.005+05:30`, as documented. It used to write basic ISO.
- **`"Basic"` codecs write basic ISO**: A codec that decodes `"Basic"`, with no encode options, now encodes `20240105T090304.005+05:30`. It used to write extended ISO.
- **Stricter `fromNumber`**: It rejects `NaN`, `Infinity` and numbers beyond `Number.MAX_SAFE_INTEGER`, whose last digits may already be rounded. Its failures carry the number you passed as their `value`, not its string.

## ✨ New features

- **Unix-time codecs**: `dateTimeFromMillis` and `dateTimeFromSeconds` convert between a `DateTime` and a Unix time. They reject `NaN`, `Infinity` and times a `Date` can't hold. `dateTimeFromSeconds` rounds to the nearest millisecond, so what it encodes decodes back to the same `DateTime`.
- **RFC 2822 and HTTP dates**: `format: "RFC2822"` reads and writes email dates, and `format: "HTTP"` reads and writes HTTP header dates. An HTTP date that can't be parsed fails with a message naming the input.
- **Zero-padded numbers**: `fromNumber(codec, { length })` pads shorter numbers with zeros, so with the format `HHmm`, `903` decodes as `09:03`.
- **All of `fromJSDate`'s options**: `dateTimeFromDate` takes `locale`, `outputCalendar`, `numberingSystem` and `weekSettings` as well as `zone`.
- **API reference**: [Docs for every export](https://velocityzen.github.io/io-ts-datetime/), whose examples are type-checked and run on every build.

## 🔧 Improvements

- **Faster custom formats**: A format is compiled once per codec instead of on every decode, so decoding `dd/MM/yyyy HH:mm` takes about a third of the time. Results match `DateTime.fromFormat`.
- **Faster SQL**: SQL encodes in about a third of the time, with the same output as luxon's `toSQL`.
- **ES modules**: A native ES module build ships next to CommonJS.
- **Consistent names and types**: Every format name is typed as written and in lowercase (`"ISO"` or `"iso"`, `"SQL"` or `"sql"`, and so on), as the codecs always accepted at runtime. `toNumber` takes `{ name }`, as `fromNumber` does. Every option type is exported.
- **Smaller package**: It no longer ships config files and a test helper.

## 🐛 Fixes

- `decode` returns a `Left` instead of throwing when luxon's `Settings.throwOnInvalid` is on.
- `dateTimeFromDate` accepts a `Date` from another realm, such as a `vm` context, an iframe or jsdom.
- `is` accepts a valid `DateTime` from another copy of luxon, such as a duplicate install.
- A codec whose decode format is `"Basic"`, `"Extended"` or `"ISODate"` decodes ISO. Before, it couldn't decode anything, not even its own output.
- `dateTimeFromFormat({ zone: "utc" })` compiles: the decode `format` is optional and defaults to ISO.
- `ISOEncodeOptions` accepts `"ISO"` together with `toISO`'s options, and `SQLEncodeOptions` accepts `"sql"`.

## 🗑️ Deprecated

- `ISODateEncoderOptions` is renamed `ISODateEncodeOptions`, like the other option types. The old name works throughout 2.x and will be removed in 3.0.0.

---

**Upgrading from 1.x?** The [upgrade guide](https://github.com/velocityzen/io-ts-datetime/blob/main/UPGRADING.md) walks through each breaking change and what to do about it. The [CHANGELOG](https://github.com/velocityzen/io-ts-datetime/blob/main/CHANGELOG.md) lists every change.
