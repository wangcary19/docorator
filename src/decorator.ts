import { captureSite } from './site.js';
import {
  addFunctionDocs,
  addMemberDocs,
  addTargetDocs,
  metadataStore,
  reserveSeq,
} from './registry.js';
import { makeTag, validateRef } from './tag.js';
import type { DocMeta, DocSite, DocTag } from './types.js';

/** Structural view of a TC39 (stage-3) decorator context. */
interface Stage3Context {
  kind: string;
  name?: string | symbol | undefined;
  static?: boolean | undefined;
  private?: boolean | undefined;
  metadata?: unknown;
  addInitializer?: ((initializer: (this: any) => void) => void) | undefined;
}

/**
 * A decorator usable under BOTH decorator systems: TC39 stage-3 decorators
 * (the TypeScript 5 default) and TypeScript's legacy `experimentalDecorators`.
 * The call signatures below make the same value type-check in either mode;
 * the actual mode is detected at runtime from the arguments.
 */
export interface DocDecorator {
  // TC39 stage-3: class, method, getter, setter, field, and auto-accessor.
  (
    value: unknown,
    context: {
      kind: 'class' | 'method' | 'getter' | 'setter' | 'field' | 'accessor';
      name?: string | symbol | undefined;
      static?: boolean;
      private?: boolean;
      metadata?: unknown;
      addInitializer?(initializer: (this: any) => void): void;
    },
  ): void;
  // Legacy class decorator.
  <T extends Function>(target: T): void;
  // Legacy method / accessor decorator.
  (target: object, propertyKey: string | symbol, descriptor: PropertyDescriptor): void;
  // Legacy property decorator.
  (target: object, propertyKey: string | symbol): void;
}

/** Everything needed to materialize tags when the decorator is applied. */
interface PendingTag {
  ref: string;
  meta: DocMeta;
  site: DocSite | undefined;
  seq: number;
}

/**
 * Attach a document — a URL or a file path — to a class or class member.
 *
 *     @Doc('https://wiki.internal/payments/runbook', { title: 'Runbook' })
 *     class PaymentProcessor {
 *       @Doc('./docs/retry-policy.md')
 *       retry() { … }
 *     }
 *
 * Works with both TC39 stage-3 decorators and legacy experimentalDecorators.
 * Stack multiple `@Doc`s to attach multiple documents. For plain objects and
 * standalone functions, use `tagDoc` / `tagMemberDoc` instead.
 */
export function Doc(ref: string, meta: DocMeta = {}): DocDecorator {
  validateRef(ref);
  const pending: PendingTag = { ref, meta, site: captureSite(), seq: reserveSeq() };

  const decorator = (...args: unknown[]): void => {
    const second = args.length > 1 ? args[1] : undefined;
    if (isStage3Context(second)) {
      applyStage3(args[0], second, pending);
      return;
    }
    applyLegacy(args[0], second, args.length > 2 ? args[2] : undefined, pending);
  };

  return decorator as unknown as DocDecorator;
}

/** Lowercase alias for those who prefer `@doc('...')`. */
export const doc: typeof Doc = Doc;

function isStage3Context(value: unknown): value is Stage3Context {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { kind?: unknown }).kind === 'string'
  );
}

function materialize(pending: PendingTag, isStatic?: boolean): DocTag {
  return makeTag(pending.ref, pending.meta, {
    site: pending.site,
    seq: pending.seq,
    isStatic,
  });
}

function applyLegacy(target: unknown, key: unknown, third: unknown, pending: PendingTag): void {
  if (key === undefined || key === null) {
    if (typeof target !== 'function') {
      throw new TypeError(
        'docorator: @Doc must decorate a class or class member; use tagDoc() for plain objects',
      );
    }
    addTargetDocs(target, materialize(pending));
    return;
  }
  if (typeof key !== 'string' && typeof key !== 'symbol') {
    throw new TypeError('docorator: unsupported decorator invocation');
  }
  if (typeof third === 'number') {
    throw new TypeError('docorator: @Doc cannot be used as a parameter decorator');
  }
  if ((typeof target !== 'object' || target === null) && typeof target !== 'function') {
    throw new TypeError('docorator: unsupported decorator invocation');
  }
  // Legacy passes the constructor for static members and the prototype for
  // instance members; key both under the constructor.
  const isStatic = typeof target === 'function';
  const owner = isStatic ? target : ownerFromPrototype(target);
  addMemberDocs(owner, key, materialize(pending, isStatic));
}

function ownerFromPrototype(proto: object): object {
  const ctor = (proto as { constructor?: unknown }).constructor;
  return typeof ctor === 'function' ? ctor : proto;
}

function applyStage3(value: unknown, context: Stage3Context, pending: PendingTag): void {
  switch (context.kind) {
    case 'class': {
      if (typeof value !== 'function') {
        throw new TypeError('docorator: expected a class value for a class decorator');
      }
      addTargetDocs(value, materialize(pending));
      return;
    }
    case 'method':
    case 'getter':
    case 'setter': {
      const tag = materialize(pending, context.static === true);
      if (typeof value === 'function') addFunctionDocs(value, tag);
      registerMemberTag(context, tag);
      return;
    }
    case 'accessor': {
      const tag = materialize(pending, context.static === true);
      const accessor = value as { get?: unknown; set?: unknown } | null | undefined;
      if (typeof accessor?.get === 'function') addFunctionDocs(accessor.get, tag);
      if (typeof accessor?.set === 'function') addFunctionDocs(accessor.set, tag);
      registerMemberTag(context, tag);
      return;
    }
    case 'field': {
      registerMemberTag(context, materialize(pending, context.static === true));
      return;
    }
    default:
      throw new TypeError(`docorator: @Doc does not support "${context.kind}" decorators`);
  }
}

function registerMemberTag(context: Stage3Context, tag: DocTag): void {
  const name = context.name;
  if (name === undefined) return;

  // Channel 1 — decorator metadata (when the runtime provides Symbol.metadata,
  // e.g. Node ≥22). Records against the DECLARING class and is visible the
  // moment the class is defined, including for fields.
  if (context.metadata !== null && typeof context.metadata === 'object') {
    const store = metadataStore(context.metadata);
    const list = store.get(name);
    if (list !== undefined) list.push(tag);
    else store.set(name, [tag]);
  }

  // Channel 2 — initializer registration. Static members register while the
  // class is being defined; instance members register on first instantiation.
  // This also feeds getAllDocs() enumeration. Queries deduplicate the overlap
  // with channel 1 by tag identity.
  if (typeof context.addInitializer === 'function') {
    let registered = false;
    context.addInitializer(function (this: unknown) {
      if (registered) return;
      registered = true;
      const owner =
        context.static === true
          ? this
          : (this as { constructor?: unknown } | null | undefined)?.constructor;
      if ((typeof owner === 'object' && owner !== null) || typeof owner === 'function') {
        addMemberDocs(owner as object, name, tag);
      }
    });
  }
}
