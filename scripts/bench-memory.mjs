// Checks that codecs keep nothing on the heap once a call has returned, against
// the built package: `npm run bench:memory` builds it first.
//
//   npm run bench:memory -- [--filter <regex>]
//
// --filter  only cases whose "group, name" matches
//
// Each case runs in batches, with a full garbage collection after each one,
// and the table shows how many bytes the heap keeps per call: the slope of the
// heap's size over the batches. Every call gets an input of its own, so a
// cache that grows with what was decoded shows up too. A case that keeps a
// little more than LIMIT bytes per call is measured again over more batches,
// which shrinks noise but not a leak.
//
// It runs without V8's optimizing compilers. The code they compile can hold
// on to old values and drop them later, and that drop can hide a leak. What a
// codec keeps doesn't depend on them.
//
// Exits with 1 if a case leaks, and with 2 if nothing can be said: a leak
// planted on purpose went unseen, a case didn't give the result it should, or
// there is no garbage collector to call.
import { setImmediate as nextTurn } from "node:timers/promises";
import { parseArgs } from "node:util";
import {
  DateTime,
  dateTimeFromDate,
  dateTimeFromFormat,
  dateTimeFromMillis,
  dateTimeFromSeconds,
  fromNumber,
  toNumber,
} from "io-ts-datetime";

const { values: args } = parseArgs({
  options: {
    filter: { type: "string" },
  },
});

const gc = globalThis.gc;
if (!gc) {
  console.error("run with --expose-gc, as `npm run bench:memory` does");
  process.exit(2);
}

/** Bytes per call. The smallest leak, one array slot per call, is 8. */
const LIMIT = 4;
const BATCHES = 8;
const CALLS = 1_000;
/** How many batches a case is measured over again. */
const RECHECK_BATCHES = 40;
/** Bytes per call that are far beyond noise, and need no second measurement. */
const OBVIOUS = 100;

// ---------------------------------------------------------------------------
// inputs: the nth instant, in every form the codecs read

const START = Date.UTC(2024, 0, 5, 9, 3, 4, 5);
// a little over a day, so that every part of the date and time changes
const STEP = 90_061_001;

const millis = (n) => START + n * STEP;
const jsDate = (n) => new Date(millis(n));
const iso = (n) => jsDate(n).toISOString();
const sql = (n) => iso(n).slice(0, -1).replace("T", " ");
const yyyyMMdd = (n) => iso(n).slice(0, 10).replaceAll("-", "");
const http = (n) => jsDate(n).toUTCString();
const rfc2822 = (n) => http(n).replace("GMT", "+0000");
const dateTime = (n) => DateTime.fromMillis(millis(n));

// ---------------------------------------------------------------------------
// cases

const isRight = (result) => result._tag === "Right";
const isLeft = (result) => result._tag === "Left";

const codecs = {
  ISO: [dateTimeFromFormat(), iso],
  "ISO, zone America/New_York": [
    dateTimeFromFormat({ zone: "America/New_York" }),
    iso,
  ],
  "ISO, setZone": [dateTimeFromFormat({ setZone: true }), iso],
  "ISO, locale fr": [dateTimeFromFormat({ locale: "fr" }), iso],
  Basic: [dateTimeFromFormat({ format: "Basic" }), iso],
  ISODate: [dateTimeFromFormat({ format: "ISODate" }), iso],
  SQL: [dateTimeFromFormat({ format: "SQL" }), sql],
  RFC2822: [dateTimeFromFormat({ format: "RFC2822" }), rfc2822],
  HTTP: [dateTimeFromFormat({ format: "HTTP" }), http],
  yyyyMMdd: [dateTimeFromFormat({ format: "yyyyMMdd" }), yyyyMMdd],
  "yyyyMMdd, locale de": [
    dateTimeFromFormat({ format: "yyyyMMdd", locale: "de" }),
    yyyyMMdd,
  ],
  "d MMMM yyyy, encoded in de": [
    dateTimeFromFormat(
      { format: "yyyyMMdd" },
      { format: "d MMMM yyyy", locale: "de" },
    ),
    yyyyMMdd,
  ],
  "a Date": [dateTimeFromDate(), jsDate],
  "Unix milliseconds": [dateTimeFromMillis(), millis],
  "Unix seconds": [dateTimeFromSeconds(), (n) => Math.floor(millis(n) / 1000)],
  "fromNumber and toNumber, yyyyMMdd": [
    toNumber(fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" }))),
    (n) => Number(yyyyMMdd(n)),
  ],
};

/** The same case for every codec. */
const each = (run) =>
  Object.fromEntries(
    Object.entries(codecs).map(([name, [codec, input]]) => [
      name,
      (n) => run(codec, input, n),
    ]),
  );

const groups = [
  {
    title: "decode",
    gives: isRight,
    cases: each((codec, input, n) => codec.decode(input(n))),
  },
  {
    title: "decode, invalid input",
    gives: isLeft,
    // the input is new too: an error holds on to it
    cases: each((codec, _, n) => codec.decode({ invalid: n })),
  },
  {
    title: "decode, unparsable input",
    gives: isLeft,
    cases: {
      ISO: (n) => codecs.ISO[0].decode(`2024-13-45 ${n}`),
      SQL: (n) => codecs.SQL[0].decode(`2024-13-45 ${n}`),
      yyyyMMdd: (n) => codecs.yyyyMMdd[0].decode(`2024-13-45 ${n}`),
      "a Date": () => codecs["a Date"][0].decode(new Date(NaN)),
      "fromNumber, yyyyMMdd": (n) =>
        codecs["fromNumber and toNumber, yyyyMMdd"][0].decode(-1 - n),
    },
  },
  {
    title: "encode",
    gives: (result) => result !== undefined && !Number.isNaN(result),
    cases: each((codec, _, n) => codec.encode(dateTime(n))),
  },
  {
    title: "is",
    gives: (result) => result,
    cases: { ISO: (n) => codecs.ISO[0].is(dateTime(n)) },
  },
  {
    title: "build a codec, then decode once",
    gives: isRight,
    cases: {
      ISO: (n) => dateTimeFromFormat().decode(iso(n)),
      yyyyMMdd: (n) =>
        dateTimeFromFormat({ format: "yyyyMMdd" }).decode(yyyyMMdd(n)),
      "fromNumber, yyyyMMdd": (n) =>
        fromNumber(dateTimeFromFormat({ format: "yyyyMMdd" })).decode(
          Number(yyyyMMdd(n)),
        ),
    },
  },
];

// ---------------------------------------------------------------------------
// harness

/** The heap's size once everything that can be collected is. */
async function heapUsed() {
  await nextTurn();
  gc();
  return process.memoryUsage().heapUsed;
}

/**
 * The median of the slopes between every two points, which one jump of the
 * heap, from a table that grows for example, moves less than it moves a mean.
 */
function slope(sizes) {
  const slopes = [];
  for (let i = 0; i < sizes.length; i++) {
    for (let j = i + 1; j < sizes.length; j++) {
      slopes.push((sizes[j] - sizes[i]) / (j - i));
    }
  }
  slopes.sort((a, b) => a - b);
  return slopes[Math.floor(slopes.length / 2)];
}

/** Counts up over all the calls of a case, so that no input comes twice. */
let call = 0;

/** How many bytes the heap keeps per call of `run`. */
async function keptPerCall(run, batches) {
  // allocated up front, so that measuring doesn't grow the heap
  const sizes = new Float64Array(batches);
  // the first batches fill V8's caches, and those of the libraries
  for (let batch = -2; batch < batches; batch++) {
    for (let i = 0; i < CALLS; i++) {
      run(call++);
    }
    const size = await heapUsed();
    if (batch >= 0) {
      sizes[batch] = size;
    }
  }
  return slope(sizes) / CALLS;
}

/**
 * `keptPerCall`, measured again if it is over the limit but could be noise. A
 * big leak is not, and many batches of it could fill the heap.
 */
async function check(run) {
  call = 0;
  const kept = await keptPerCall(run, BATCHES);
  return kept > LIMIT && kept < OBVIOUS
    ? keptPerCall(run, RECHECK_BATCHES)
    : kept;
}

// A check that can't fail shows nothing, so first it has to find the smallest
// leak there is: one number per call, in an array that is never emptied.
const leaked = [];
const control = await check(() => {
  leaked.push(1);
});
if (control <= LIMIT) {
  console.error(
    `a planted leak of 8 B per call measured ${control.toFixed(1)} B: ` +
      "this check can't be trusted here",
  );
  process.exit(2);
}
leaked.length = 0;

const filter = args.filter ? new RegExp(args.filter, "i") : undefined;
const nameWidth = Math.max(
  ...groups.flatMap(({ cases }) => Object.keys(cases).map((s) => s.length)),
);
// adding 0 turns -0 into 0
const show = (bytes) => (Math.round(bytes * 10) / 10 + 0).toFixed(1);

console.log(
  `bytes kept per call, limit ${LIMIT} ` +
    `(planted leak of 8: ${control.toFixed(1)})`,
);

let measured = 0;
const leaks = [];
for (const { title, gives, cases } of groups) {
  const chosen = Object.entries(cases).filter(
    ([name]) => !filter || filter.test(`${title}, ${name}`),
  );
  if (chosen.length > 0) {
    console.log(`\n${title}`);
  }
  for (const [name, run] of chosen) {
    const result = run(0);
    if (!gives(result)) {
      console.error(`${title}, ${name} gave ${JSON.stringify(result)}`);
      process.exit(2);
    }

    const kept = await check(run);
    measured += 1;
    console.log(`  ${name.padEnd(nameWidth)}  ${show(kept).padStart(7)}`);
    if (kept > LIMIT) {
      leaks.push(`${title}, ${name}: ${kept.toFixed(1)} B per call`);
    }
  }
}

if (measured === 0) {
  console.error(`no case matches ${args.filter}`);
  process.exit(2);
}
if (leaks.length > 0) {
  console.error(
    `\n${leaks.length} of ${measured} cases leak:\n  ${leaks.join("\n  ")}`,
  );
  process.exit(1);
}
console.log(`\nno leaks in ${measured} cases`);
