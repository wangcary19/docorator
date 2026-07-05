import type { DocEntry, DocTag, QueryOptions } from './types.js';

/**
 * Key under which member docs are stored on TC39 decorator-metadata objects
 * (`context.metadata`, reachable as `Class[Symbol.metadata]`). Registered via
 * `Symbol.for` so independent copies of docorator interoperate on that channel.
 */
const METADATA_STORE_KEY = Symbol.for('docorator:member-docs');

type MemberStore = Map<PropertyKey, DocTag[]>;

let targetDocs = new WeakMap<object, DocTag[]>();
let memberDocs = new WeakMap<object, MemberStore>();
let functionDocs = new WeakMap<object, DocTag[]>();
let tracked: WeakRef<object>[] = [];
let trackedSeen = new WeakSet<object>();

// Declaration-order bookkeeping, kept outside the (frozen) tags themselves.
// Doc()/tagDoc() factory calls evaluate top-to-bottom in source order, so
// sorting by this sequence returns tags in declaration order even though
// stacked decorators APPLY bottom-to-top.
const tagSeq = new WeakMap<DocTag, number>();
let seqCounter = 0;

/** Reserve the next declaration-order slot. One per Doc()/tagDoc() call. */
export function reserveSeq(): number {
  return seqCounter++;
}

export function setTagSeq(tag: DocTag, seq: number): void {
  tagSeq.set(tag, seq);
}

function bySeq(tags: Iterable<DocTag>): DocTag[] {
  return [...tags].sort((a, b) => (tagSeq.get(a) ?? 0) - (tagSeq.get(b) ?? 0));
}

function assertTarget(target: unknown): asserts target is object {
  if ((typeof target !== 'object' || target === null) && typeof target !== 'function') {
    throw new TypeError('docorator: target must be an object, class, or function');
  }
}

function track(target: object): void {
  if (trackedSeen.has(target)) return;
  trackedSeen.add(target);
  tracked.push(new WeakRef(target));
}

export function addTargetDocs(target: object, tag: DocTag): void {
  const list = targetDocs.get(target);
  if (list === undefined) targetDocs.set(target, [tag]);
  else list.push(tag);
  track(target);
}

export function addMemberDocs(owner: object, member: PropertyKey, tag: DocTag): void {
  let store = memberDocs.get(owner);
  if (store === undefined) {
    store = new Map();
    memberDocs.set(owner, store);
  }
  const list = store.get(member);
  if (list === undefined) store.set(member, [tag]);
  else if (!list.includes(tag)) list.push(tag);
  track(owner);
}

/**
 * Tags keyed by the member's function identity (method/getter/setter). This
 * is what makes stage-3 instance members queryable before any instance
 * exists: `getMemberDocs` resolves the current property descriptor and looks
 * the functions up here.
 */
export function addFunctionDocs(fn: object, tag: DocTag): void {
  const list = functionDocs.get(fn);
  if (list === undefined) functionDocs.set(fn, [tag]);
  else list.push(tag);
}

/** Get (or create) docorator's member store on a decorator-metadata object. */
export function metadataStore(metadata: object): MemberStore {
  if (!Object.hasOwn(metadata, METADATA_STORE_KEY)) {
    // Subclass metadata objects prototypically inherit the parent's, so an
    // own store must be created rather than mutating the inherited one.
    Object.defineProperty(metadata, METADATA_STORE_KEY, {
      value: new Map<PropertyKey, DocTag[]>(),
      configurable: true,
    });
  }
  return Reflect.get(metadata, METADATA_STORE_KEY) as MemberStore;
}

function symbolMetadata(): symbol | undefined {
  const sm = (Symbol as { metadata?: symbol }).metadata;
  return typeof sm === 'symbol' ? sm : undefined;
}

function protoChain(start: object): object[] {
  const chain: object[] = [];
  let current: object | null = start;
  while (current !== null && current !== Object.prototype && current !== Function.prototype) {
    chain.push(current);
    current = Object.getPrototypeOf(current) as object | null;
  }
  return chain;
}

/**
 * The objects a query may be keyed under: the target itself, plus its
 * constructor when the target is an instance or a prototype object.
 */
function candidateOwners(target: object): object[] {
  if (typeof target === 'function') return [target];
  const ctor = (target as { constructor?: unknown }).constructor;
  if (typeof ctor === 'function' && (ctor as unknown) !== target) return [target, ctor];
  return [target];
}

/** Where member property descriptors live for an owner. */
function descriptorHolders(owner: object): object[] {
  if (typeof owner !== 'function') return [owner];
  const holders: object[] = [];
  const proto: unknown = (owner as { prototype?: unknown }).prototype;
  if (proto !== null && proto !== undefined && (typeof proto === 'object' || typeof proto === 'function')) {
    holders.push(proto as object);
  }
  holders.push(owner);
  return holders;
}

function collectTargetDocs(target: object, inherited: boolean, out: Set<DocTag>): void {
  for (const t of inherited ? protoChain(target) : [target]) {
    const list = targetDocs.get(t);
    if (list !== undefined) for (const tag of list) out.add(tag);
  }
}

function collectRegistryMemberDocs(
  owner: object,
  member: PropertyKey,
  inherited: boolean,
  out: Set<DocTag>,
): void {
  for (const o of inherited ? protoChain(owner) : [owner]) {
    const list = memberDocs.get(o)?.get(member);
    if (list !== undefined) for (const tag of list) out.add(tag);
  }
}

function eachMetadataStore(
  owner: object,
  inherited: boolean,
  visit: (store: MemberStore) => void,
): void {
  const sm = symbolMetadata();
  if (sm === undefined) return;
  if (!inherited && !Object.hasOwn(owner, sm)) return;
  const metadata: unknown = Reflect.get(owner, sm);
  if (metadata === null || typeof metadata !== 'object') return;
  // Metadata objects chain prototypically along the class hierarchy; visit
  // own stores level by level.
  let current: object | null = metadata;
  while (current !== null) {
    if (Object.hasOwn(current, METADATA_STORE_KEY)) {
      visit(Reflect.get(current, METADATA_STORE_KEY) as MemberStore);
    }
    if (!inherited) break;
    current = Object.getPrototypeOf(current) as object | null;
  }
}

function collectFunctionMemberDocs(
  owner: object,
  member: PropertyKey,
  inherited: boolean,
  out: Set<DocTag>,
): void {
  for (const holder of descriptorHolders(owner)) {
    for (const h of inherited ? protoChain(holder) : [holder]) {
      const desc = Object.getOwnPropertyDescriptor(h, member);
      if (desc === undefined) continue;
      for (const fn of [desc.value, desc.get, desc.set]) {
        if (typeof fn === 'function') {
          const list = functionDocs.get(fn);
          if (list !== undefined) for (const tag of list) out.add(tag);
        }
      }
    }
  }
}

/**
 * Docs attached to a class, function, or object, in declaration order.
 * When `target` is an instance with no docs of its own, falls back to the
 * docs of its constructor.
 */
export function getDocs(target: object, options: QueryOptions = {}): DocTag[] {
  assertTarget(target);
  const inherited = options.inherited === true;
  const out = new Set<DocTag>();
  collectTargetDocs(target, inherited, out);
  if (out.size === 0 && typeof target !== 'function') {
    const ctor = (target as { constructor?: unknown }).constructor;
    if (typeof ctor === 'function') collectTargetDocs(ctor, inherited, out);
  }
  return bySeq(out);
}

/**
 * Docs attached to a member of a class or object, in declaration order.
 * Accepts the class itself, an instance, or the prototype object.
 */
export function getMemberDocs(
  target: object,
  member: PropertyKey,
  options: QueryOptions = {},
): DocTag[] {
  assertTarget(target);
  const inherited = options.inherited === true;
  const out = new Set<DocTag>();
  for (const owner of candidateOwners(target)) {
    collectRegistryMemberDocs(owner, member, inherited, out);
    eachMetadataStore(owner, inherited, (store) => {
      const list = store.get(member);
      if (list !== undefined) for (const tag of list) out.add(tag);
    });
    collectFunctionMemberDocs(owner, member, inherited, out);
  }
  return bySeq(out);
}

const SKIPPED_KEYS = new Set<PropertyKey>([
  'constructor',
  'prototype',
  'length',
  'name',
  'caller',
  'arguments',
]);

/** All member names of `target` that carry docs. */
export function getTaggedMembers(target: object, options: QueryOptions = {}): PropertyKey[] {
  assertTarget(target);
  const inherited = options.inherited === true;
  const keys = new Set<PropertyKey>();
  for (const owner of candidateOwners(target)) {
    for (const o of inherited ? protoChain(owner) : [owner]) {
      const store = memberDocs.get(o);
      if (store !== undefined) for (const key of store.keys()) keys.add(key);
    }
    eachMetadataStore(owner, inherited, (store) => {
      for (const key of store.keys()) keys.add(key);
    });
    for (const holder of descriptorHolders(owner)) {
      for (const h of inherited ? protoChain(holder) : [holder]) {
        for (const key of Reflect.ownKeys(h)) {
          if (SKIPPED_KEYS.has(key) || keys.has(key)) continue;
          const desc = Object.getOwnPropertyDescriptor(h, key);
          if (desc === undefined) continue;
          if (
            [desc.value, desc.get, desc.set].some(
              (fn) => typeof fn === 'function' && functionDocs.has(fn),
            )
          ) {
            keys.add(key);
          }
        }
      }
    }
  }
  return [...keys];
}

/** Whether any docs are attached to the target (or one of its members). */
export function hasDocs(target: object, member?: PropertyKey, options: QueryOptions = {}): boolean {
  return member === undefined
    ? getDocs(target, options).length > 0
    : getMemberDocs(target, member, options).length > 0;
}

/**
 * Enumerate every tagged target still alive, in registration order. Targets
 * are held via WeakRef, so tagging never prevents garbage collection.
 *
 * Note: stage-3 INSTANCE members register on first instantiation, so a class
 * tagged only through such members appears here after it is first constructed
 * (tag the class itself, or instantiate it once, for immediate listing).
 */
export function getAllDocs(): DocEntry[] {
  const entries: DocEntry[] = [];
  const live: WeakRef<object>[] = [];
  for (const ref of tracked) {
    const target = ref.deref();
    if (target === undefined) continue;
    live.push(ref);
    const docs = bySeq(new Set(targetDocs.get(target) ?? []));
    const members = new Map<PropertyKey, DocTag[]>();
    for (const key of getTaggedMembers(target)) {
      const tags = getMemberDocs(target, key);
      if (tags.length > 0) members.set(key, tags);
    }
    if (docs.length === 0 && members.size === 0) continue;
    entries.push({ target, docs, members });
  }
  tracked = live;
  return entries;
}

/**
 * Reset the registry. Intended for tests. Does not touch stores that live on
 * decorator-metadata objects (`Class[Symbol.metadata]`), which belong to the
 * classes themselves.
 */
export function clearDocRegistry(): void {
  targetDocs = new WeakMap();
  memberDocs = new WeakMap();
  functionDocs = new WeakMap();
  tracked = [];
  trackedSeen = new WeakSet();
}
