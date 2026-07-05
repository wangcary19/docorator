# docorator

**Attach documentation to code.** `docorator` gives you an `@Doc` decorator (plus a plain-function API) for tagging classes, methods, fields, and arbitrary objects with the documents that describe them — wiki pages, runbooks, ADRs, design docs, or Markdown files sitting right in your repo — and a runtime registry to query, enumerate, and resolve those references.

[![CI](https://github.com/wangcary19/docorator/actions/workflows/ci.yml/badge.svg)](https://github.com/wangcary19/docorator/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/docorator)](https://www.npmjs.com/package/docorator)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

```ts
import { Doc, getDocs, getMemberDocs } from 'docorator';

@Doc('https://wiki.internal/payments/runbook', { title: 'Payments runbook', tags: ['runbook'] })
@Doc('./adr/0042-idempotency-keys.md', { title: 'ADR-42: Idempotency keys' })
class PaymentProcessor {
  @Doc('./docs/retry-policy.md')
  retry(paymentId: string) {
    /* … */
  }
}

getDocs(PaymentProcessor);
// [
//   { ref: 'https://wiki.internal/payments/runbook', kind: 'url',  title: 'Payments runbook', … },
//   { ref: './adr/0042-idempotency-keys.md',         kind: 'file', title: 'ADR-42: Idempotency keys', … },
// ]

getMemberDocs(PaymentProcessor, 'retry');
// [{ ref: './docs/retry-policy.md', kind: 'file', site: { file: '…/payment-processor.ts', line: 7, … } }]
```

## Why

Documentation that lives far from the code it describes drifts. Keeping the **link** in the code — while the document lives wherever it lives — means:

- the runbook/ADR/spec for a class is one hop away, in the file you're already reading;
- the association is **machine-readable at runtime**, so you can generate documentation indexes, lint for undocumented services, or build "open the runbook for this handler" tooling;
- references are classified (`url` vs `file`) and relative file refs can be resolved against the module that declared them.

Zero dependencies. Works in Node, browsers, and bundlers.

## Install

```sh
npm install docorator
```

TypeScript 5+ recommended. `@Doc` works under **both** decorator systems — TC39 stage-3 decorators (the TS 5 default) *and* legacy `experimentalDecorators` — with no configuration; the mode is detected at runtime per call.

## Usage

### Decorating classes and members

`@Doc(ref, meta?)` goes on classes, methods, static methods, getters/setters, fields, and auto-accessors. Stack multiple `@Doc`s to attach multiple documents; they read back in declaration order.

```ts
import { Doc } from 'docorator';

@Doc('https://wiki.internal/orders')
class OrderService {
  @Doc('./docs/create-order.md', { description: 'Validation and persistence flow' })
  static create(input: OrderInput) { /* … */ }

  @Doc('./docs/pricing.md', { tags: ['adr'] })
  get total() { /* … */ }

  @Doc('https://dashboards.internal/orders-slo')
  accessor sloTarget = 0.999;
}
```

The second argument is optional metadata:

```ts
interface DocMeta {
  title?: string;
  description?: string;
  tags?: readonly string[];          // free-form labels: 'runbook', 'adr', …
  kind?: 'url' | 'file';             // override auto-detection
  data?: Record<string, unknown>;    // anything else you want to carry
}
```

### Tagging things decorators can't reach

Decorators only apply to classes and their members. For object literals, standalone functions, and other code blocks, use `tagDoc` / `tagMemberDoc` — same registry, same queries:

```ts
import { tagDoc, tagMemberDoc } from 'docorator';

export const rateLimits = tagDoc(
  { perUser: 100, perOrg: 10_000 },
  './docs/rate-limits.md',
  { title: 'Rate limit policy' },
);

export const onPayment = tagDoc(async function onPayment(event: PaymentEvent) {
  /* … */
}, 'https://wiki.internal/payments/webhook-runbook');

const api = { fetchUser() { /* … */ } };
tagMemberDoc(api, 'fetchUser', './docs/users-api.md');
```

### Querying

```ts
import { getDocs, getMemberDocs, getTaggedMembers, hasDocs, getAllDocs } from 'docorator';

getDocs(PaymentProcessor);                        // docs on the class itself
getDocs(processorInstance);                       // instances fall back to their class
getDocs(Child, { inherited: true });              // include superclass docs

getMemberDocs(PaymentProcessor, 'retry');         // docs on one member
getMemberDocs(Child, 'ping', { inherited: true });// include inherited members
getTaggedMembers(PaymentProcessor);               // every member name carrying docs
hasDocs(PaymentProcessor);                        // boolean convenience

getAllDocs();
// [{ target, docs: DocTag[], members: Map<PropertyKey, DocTag[]> }, …]
// every tagged target still alive, in registration order (WeakRef-based —
// tagging never prevents garbage collection)
```

Each result is a frozen `DocTag`:

```ts
interface DocTag {
  ref: string;                    // exactly what you passed in
  kind: 'url' | 'file';
  title?: string;
  description?: string;
  tags?: readonly string[];
  data?: Readonly<Record<string, unknown>>;
  site?: { file: string; line: number; column: number }; // where the tag was declared
  static?: boolean;               // member tags only
}
```

### URL or file path?

`classifyRef` (applied automatically) uses these rules, in order:

| Reference                                    | Kind   |
| -------------------------------------------- | ------ |
| `C:\docs\a.md`, `C:/docs/a.md`, `\\srv\share` | `file` |
| `//cdn.example.com/spec.pdf`                  | `url`  |
| `https:…`, `notion:…`, `s3:…`, `mailto:…`     | `url`  |
| `file:///…`                                   | `file` |
| everything else (`./x.md`, `/abs/x.md`, `README.md`) | `file` |

Bare hostnames like `example.com/docs` classify as `file` — write the scheme (`https://example.com/docs`) or pass `{ kind: 'url' }`.

### Resolving file references

When a tag is created, docorator captures the **declaration site** from the stack (best-effort), so relative file refs stay meaningful no matter where they're read from:

```ts
import { resolveRef } from 'docorator';

// declared in /repo/src/payments/processor.ts as @Doc('../../docs/retry.md')
resolveRef(tag);                            // '/repo/docs/retry.md'
resolveRef(tag, { baseDir: '/other/root' }); // resolve against an explicit base instead
```

URLs and absolute paths pass through unchanged. Resolution is pure string manipulation — no filesystem access — and emits forward slashes.

### Building a docs index

Because the registry is enumerable, a documentation index is a short script:

```ts
// scripts/docs-index.ts
import { getAllDocs, resolveRef } from 'docorator';
import './load-all-modules.js'; // import your app so the decorators run

for (const { target, docs, members } of getAllDocs()) {
  const name = typeof target === 'function' ? target.name : '(object)';
  for (const tag of docs) {
    console.log(`${name} → ${tag.title ?? tag.ref} (${resolveRef(tag)})`);
  }
  for (const [member, tags] of members) {
    for (const tag of tags) {
      console.log(`${name}.${String(member)} → ${tag.title ?? tag.ref} (${resolveRef(tag)})`);
    }
  }
}
```

## Decorator systems: support matrix

| Placement          | Legacy (`experimentalDecorators`) | TC39 stage-3 |
| ------------------ | --------------------------------- | ------------ |
| Class              | ✅ immediate                       | ✅ immediate |
| Static member      | ✅ immediate                       | ✅ immediate |
| Instance method / getter / setter / accessor | ✅ immediate | ✅ queryable immediately¹ |
| Instance field     | ✅ immediate                       | ✅ immediate with `Symbol.metadata`², else on first instantiation |

¹ Method/getter/setter/accessor lookups work before any instance exists (tags follow function identity). Enumeration via `getAllDocs()` picks instance members up on first instantiation.
² `Symbol.metadata` ships natively in Node ≥ 22 and modern browsers; with it, everything registers the moment the class is defined, attributed to the declaring class.

## API

- **`Doc(ref, meta?)`** / **`doc`** — the decorator factory.
- **`tagDoc(target, ref, meta?)`** — tag any object/class/function; returns `target`.
- **`tagMemberDoc(target, member, ref, meta?)`** — tag a member without decorator syntax.
- **`getDocs(target, { inherited? })`** — tags on a target (instances fall back to their class).
- **`getMemberDocs(target, member, { inherited? })`** — tags on one member.
- **`getTaggedMembers(target, { inherited? })`** — member names carrying tags.
- **`hasDocs(target, member?, { inherited? })`** — boolean convenience.
- **`getAllDocs()`** — enumerate every tagged target (`{ target, docs, members }[]`).
- **`classifyRef(ref)`** — `'url' | 'file'` detection used by everything above.
- **`resolveRef(tag, { baseDir? })`** — resolve a file tag to an absolute-ish path.
- **`clearDocRegistry()`** — reset the registry (test helper).

## Caveats

- **Stage-3 instance members and `getAllDocs()`** — instance-member registrations complete on first instantiation (or immediately when `Symbol.metadata` is available). Direct lookups via `getMemberDocs` work regardless. Tagging the class itself guarantees immediate enumeration.
- **Site capture is best-effort.** It parses `Error.stack` (V8 / JavaScriptCore / SpiderMonkey formats). If the format is unrecognized, tags simply have no `site` and relative refs resolve only via `baseDir`.
- **`clearDocRegistry()`** resets docorator's own stores but not data on `Class[Symbol.metadata]` objects, which belong to the classes themselves.
- **Duplicated installs** of docorator keep separate registries (the `Symbol.metadata` channel interoperates via `Symbol.for`).

## License

MIT © Cary Wang
