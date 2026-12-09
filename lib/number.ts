import { flow, pipe } from "fp-ts/lib/function.js";
import * as t from "io-ts";
import * as E from "fp-ts/lib/Either.js";

export interface FromNumberOptions {
  /** The codec's name. Defaults to `"<codec name> from Number"`. */
  name?: string;
  /**
   * The width of the wrapped codec's format, such as 4 for "HHmm". A shorter
   * non-negative integer is left-padded with zeros before parsing, so 903
   * decodes as "0903". Without it, leading zeros lost when the date became a
   * number can't be recovered.
   */
  length?: number;
}

/**
 * Wraps a codec that decodes strings so it decodes numbers: the input must be
 * a number, which is turned into a string and passed to `codec`.
 *
 * Numbers above `Number.MAX_SAFE_INTEGER` (9007199254740991) are rejected:
 * their last digits may already have been rounded, which would decode to a
 * different date without an error.
 */
export function fromNumber<A>(
  codec: t.Type<A, string>,
  options?: string | FromNumberOptions,
) {
  const { name, length } =
    typeof options === "string" ? { name: options } : (options ?? {});
  const { is, encode, validate } = codec;

  const toDigits =
    length === undefined
      ? String
      : (n: number) =>
          Number.isInteger(n) && n >= 0
            ? String(n).padStart(length, "0")
            : String(n);

  return new t.Type<A, string>(
    name ?? `${codec.name} from Number`,
    is,
    (u, c) => {
      if (typeof u !== "number") {
        return t.failure(u, c);
      }

      if (!Number.isFinite(u)) {
        return t.failure(u, c, `Input ${u} is not a finite number`);
      }

      if (Math.abs(u) > Number.MAX_SAFE_INTEGER) {
        return t.failure(
          u,
          c,
          `Input ${u} is beyond Number.MAX_SAFE_INTEGER, so its digits may have been rounded`,
        );
      }

      // report the number the caller passed, not the string made from it
      return pipe(
        validate(toDigits(u), c),
        E.mapLeft((errors) => errors.map((error) => ({ ...error, value: u }))),
      );
    },
    encode,
  );
}

/**
 * Wraps a codec so it encodes to a number: `Number(codec.encode(a))`.
 * Decoding is unchanged; wrap with `fromNumber` too to decode numbers.
 *
 * The codec's output must be a numeric string of at most 15 digits (16 below
 * 9007199254740991): anything else encodes as NaN, or as a rounded number.
 * Leading zeros are dropped; `fromNumber`'s `length` option restores them.
 */
export function toNumber<C extends t.Mixed>(codec: C, name?: string) {
  const { is, encode, validate } = codec;

  return new t.Type<t.TypeOf<C>, number, t.InputOf<C>>(
    name ?? `${codec.name} to Number`,
    is,
    validate,
    flow(encode, Number),
  );
}
