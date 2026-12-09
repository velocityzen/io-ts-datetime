# Upgrading from 1.x to 2.0

2.0.0 keeps every export of 1.3.2, so most code compiles and runs as it is.
What changed:

- the peer dependencies, Node and how the package is imported;
- what two ISO spellings encode: `"Extended"`, and a codec that decodes
  `"Basic"`;
- what `fromNumber` accepts and what its failures report.

Each section below says what changed, how to spot affected code and what to
write instead. The 1.3.2 and 2.0.0 results quoted were produced by running
both versions.

The examples use these imports:

```ts
import {
  DateTime,
  dateTimeFromFormat,
  dateTimeFromSeconds,
  fromNumber,
  ISODateEncodeOptions,
  toNumber,
} from "io-ts-datetime";

const at = DateTime.fromISO("2024-01-05T09:03:04.005+05:30", {
  setZone: true,
}) as DateTime<true>;
```

## Checklist

1. Run on Node.js 22 or later, with `fp-ts` 2.16, `luxon` 3.5 and, for
   TypeScript, `@types/luxon` 3.3.6 or later.
2. Import from `io-ts-datetime`, not from a path inside the package.
3. `format: "Extended"`, capitalized, in encode options now writes extended
   ISO.
4. A codec with decode format `"Basic"` and no encode options now writes basic
   ISO.
5. `fromNumber` fails on `NaN`, `Infinity` and numbers beyond
   `Number.MAX_SAFE_INTEGER`, and a failure's `value` is the number.
6. Replace `ISODateEncoderOptions` with `ISODateEncodeOptions` before 3.0.0.

## Requirements

- **Node.js 22 or later.** 1.x declared no `engines`.
- **fp-ts 2.16 or later.** 1.x asked for 2.13, but every decode threw below
  2.14, which added `Either.flatMap`.
- **luxon 3.5 or later.** 1.x asked for 3.0; luxon 3.0 to 3.2.0 carry
  CVE-2023-22467.
- **io-ts 2.2.20 or later**, as before.
- **TypeScript:** `@types/luxon` 3.3.6 or later, the first release that types
  `DateTime<true>`.

```bash
npm i io-ts-datetime@2 luxon@^3.5 fp-ts@^2.16 io-ts@^2.2.20
```

```bash
npm i -D @types/luxon@^3.3.6
```

## Imports

1.x shipped one CommonJS bundle, `build/index.js`, and any path inside the
package resolved. 2.0.0 ships CommonJS and ES modules behind an `exports` map,
so only the package root resolves, from either module system:

```ts
// 1.x also resolved "io-ts-datetime/build/index.js"
import { dateTimeFromFormat } from "io-ts-datetime";
```

**How to spot it:** search for `io-ts-datetime/`.

## `"Extended"` writes extended ISO

In 1.x, `format: "Extended"` in encode options, capitalized as the README
spelled it, wrote basic ISO: luxon's `toISO` only knows the lowercase
`"extended"`. 2.0.0 writes extended ISO, as documented.

```ts
dateTimeFromFormat(undefined, { format: "Extended" }).encode(at);
// 1.3.2: "20240105T090304.005+05:30"
// 2.0.0: "2024-01-05T09:03:04.005+05:30"
```

**How to spot it:** search for `"Extended"` in encode options. The lowercase
`"extended"` wrote extended ISO in 1.x too.

**What to write:** nothing, unless something reads the basic form you stored or
sent. Then encode with `"Basic"`, which writes what `"Extended"` used to:

```ts
dateTimeFromFormat(undefined, { format: "Basic" }).encode(at);
// "20240105T090304.005+05:30"
```

## A codec that decodes `"Basic"` writes basic ISO

A codec encodes with its decode format unless it's given encode options. In
1.x, a codec whose decode format was `"Basic"` decoded nothing (luxon read the
name as a format of tokens) and encoded extended ISO. 2.0.0 decodes ISO and
encodes basic ISO, the format it's named for.

```ts
const basic = dateTimeFromFormat({ format: "Basic" });

basic.decode("20240105T090304.005+05:30");
// 1.3.2: Left, the input "20240105T090304.005+05:30" can't be parsed as format Basic
// 2.0.0: Right

basic.encode(at);
// 1.3.2: "2024-01-05T09:03:04.005+05:30"
// 2.0.0: "20240105T090304.005+05:30"
```

**How to spot it:** a decode format of `"Basic"` in any case, with no encode
options. Such a codec could only encode in 1.x.

**What to write:** to keep writing extended ISO, give it encode options:

```ts
const iso = dateTimeFromFormat({ format: "Basic" }, { format: "ISO" });
```

The decode formats `"Extended"` and `"ISODate"` decode ISO too, and encode as
they did.

## `fromNumber` rejects numbers it can't trust

In 1.x, `fromNumber` turned any number into a string and passed it on. A
number beyond `Number.MAX_SAFE_INTEGER` (9007199254740991) may already have
been rounded, so a 17-digit format decoded a different date without an error.
2.0.0 fails instead, and fails on `NaN` and `Infinity` with a message of its
own.

```ts
const millis = fromNumber(
  dateTimeFromFormat({ format: "yyyyMMddHHmmssSSS", zone: "utc" }),
);

// the literal is already 20240105090304004 as a number
millis.decode(20240105090304005);
// 1.3.2: Right, 2024-01-05T09:03:04.004Z
// 2.0.0: Left, Input 20240105090304004 is beyond Number.MAX_SAFE_INTEGER, so its digits may have been rounded

fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" })).decode(Number.NaN);
// 1.3.2: Left, the input "NaN" can't be parsed as format yyyyMMdd
// 2.0.0: Left, Input NaN is not a finite number
```

A failure's `value` is now the number passed in, not the string made from it:
`20241305` instead of `"20241305"`. Reporters that print the value, such as
`PathReporter` for a failure without a message, print it without quotes.

**What to write:** a format of 16 or more digits doesn't fit in a number. Store
it as a string and decode it with the codec itself, without `fromNumber`.

## Types

- **`dateTimeFromFormat` has one signature.** It had four overloads, one per
  kind of encode options. It now takes their union, `EncodeOptions`, so an
  options value typed as the union compiles. `Parameters<typeof
dateTimeFromFormat>` now gives the whole union instead of the last
  overload's `ISODateEncoderOptions`.
- **Format names are typed as written and in lowercase,** so a format's options
  compile with either: `{ format: "sql", includeZone: true }`. In 1.x the
  lowercase names compiled only without options.
- **`{ format: "ISO", suppressMilliseconds: true }` compiles.** In 1.x the ISO
  options compiled only with `"basic"` or `"extended"`.
- **`DecodeOptions.format` is optional,** so `dateTimeFromFormat({ zone: "utc"
})` compiles and decodes ISO.
- **The option types are exported:** `ISOFormat`, `ISOEncodeOptions` and
  `SQLEncodeOptions` were internal in 1.x.

## Deprecations

The old name still works in 2.x as an alias. It will be removed in 3.0.0.

| Deprecated              | Use                                   |
| ----------------------- | ------------------------------------- |
| `ISODateEncoderOptions` | `ISODateEncodeOptions`, the same type |

```ts
const date: ISODateEncodeOptions = { format: "ISODate" };
```

## Fixes

These failed in 1.x and work in 2.0.0 without a change:

- **`Settings.throwOnInvalid`.** With luxon's `throwOnInvalid` on, 1.3.2's
  `decode` threw `Invalid DateTime: unparsable: the input "nope" can't be
parsed as ISO 8601`. 2.0.0 returns `Left` with that message.
- **`Date`s from another realm.** A `Date` made in a `vm` context, an iframe or
  jsdom failed with `Input is not an instance of Date`. 2.0.0 decodes it.
- **`DateTime`s from another copy of luxon.** `is` rejected a valid `DateTime`
  from a duplicate install, or from luxon's CommonJS and ES module builds side
  by side. 2.0.0 accepts it.
- **The decode formats `"Basic"`, `"Extended"` and `"ISODate"`** decoded
  nothing. 2.0.0 decodes ISO with them.

## New in 2.0

- **Unix times.** luxon doesn't parse the `X` and `x` tokens, so a 1.x codec
  with them decoded nothing. `dateTimeFromSeconds` (JWT `exp` and `iat`, many
  APIs) and `dateTimeFromMillis` (`Date#getTime`) encode to a number:

  ```ts
  const expiresAt = dateTimeFromSeconds({ zone: "utc" });

  expiresAt.decode(1704425584);
  // Right, 2024-01-05T03:33:04.000Z
  ```

- **RFC 2822 and HTTP dates.** `format: "HTTP"` replaces a custom format such
  as `"EEE, dd MMM yyyy HH:mm:ss 'GMT'"`, and reads the older forms (RFC 850
  and `asctime`) an HTTP server must accept. `format: "RFC2822"` reads and
  writes email dates.

  ```ts
  const lastModified = dateTimeFromFormat({ format: "HTTP" });
  ```

- **More options for `Date`s.** `dateTimeFromDate` takes `locale`,
  `numberingSystem`, `outputCalendar` and `weekSettings` as well as `zone`.
- **Options for `toNumber`.** `toNumber(codec, { name })` matches
  `fromNumber(codec, { name, length })`. A string as the second argument still
  sets the name.

  ```ts
  const day = toNumber(
    fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" }), { length: 8 }),
    { name: "Day" },
  );
  ```

The [CHANGELOG](https://github.com/velocityzen/io-ts-datetime/blob/main/CHANGELOG.md)
lists every change, and the [API reference](https://velocityzen.github.io/io-ts-datetime/)
documents every export.
