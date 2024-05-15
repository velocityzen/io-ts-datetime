import { flow, pipe } from "fp-ts/function";
import * as t from "io-ts";
import * as E from "fp-ts/Either";

export function fromNumber<A>(
  { name: codecName, is, encode, validate }: t.Type<A, string, unknown>,
  name?: string,
) {
  return new t.Type(
    name ?? `${codecName} from Number`,
    is,
    (u, c) =>
      pipe(
        t.number.validate(u, c),
        E.map(String),
        E.flatMap((n) => validate(n, c)),
      ),
    encode,
  );
}

export function toNumber<C extends t.Mixed>(
  { name: codecName, is, encode, validate }: C,
  name?: string,
) {
  return new t.Type<t.TypeOf<C>, number, t.InputOf<C>>(
    name ?? `${codecName} to Number`,
    is,
    validate,
    flow(encode, Number),
  );
}
