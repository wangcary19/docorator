// Exercises the stage-3 code paths with hand-built decorator contexts so the
// exact semantics (metadata channel, initializer channel, dedupe) are pinned
// down independently of what the test-time transpiler emits.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearDocRegistry,
  Doc,
  getDocs,
  getMemberDocs,
  getTaggedMembers,
} from '../../src/index.js';

beforeEach(() => {
  clearDocRegistry();
});

type Initializer = (this: unknown) => void;
type AnyDecorator = (value: unknown, context: unknown) => void;

const asRuntime = (decorator: unknown): AnyDecorator => decorator as AnyDecorator;

function memberContext(
  kind: 'method' | 'getter' | 'setter' | 'field' | 'accessor',
  name: string,
  opts: { static?: boolean; metadata?: object } = {},
) {
  const initializers: Initializer[] = [];
  return {
    context: {
      kind,
      name,
      static: opts.static ?? false,
      private: false,
      metadata: opts.metadata,
      addInitializer: (fn: Initializer) => initializers.push(fn),
    },
    initializers,
  };
}

function ensureSymbolMetadata(): symbol {
  const holder = Symbol as unknown as { metadata?: symbol };
  holder.metadata ??= Symbol.for('Symbol.metadata');
  return holder.metadata;
}

describe('stage-3 semantics (mock contexts)', () => {
  it('registers class docs immediately', () => {
    class Svc {}
    asRuntime(Doc('https://wiki.internal/svc'))(Svc, { kind: 'class', name: 'Svc' });
    expect(getDocs(Svc)[0]?.ref).toBe('https://wiki.internal/svc');
  });

  it('exposes instance method docs through the function value before instantiation', () => {
    class Svc {
      run() {}
    }
    const { context } = memberContext('method', 'run');
    asRuntime(Doc('./run.md'))(Svc.prototype.run, context);
    expect(getMemberDocs(Svc, 'run')[0]?.ref).toBe('./run.md');
    expect(getTaggedMembers(Svc)).toContain('run');
  });

  it('registers instance members via addInitializer on first construction, once', () => {
    class Svc {
      run() {}
    }
    const { context, initializers } = memberContext('method', 'run');
    asRuntime(Doc('./run.md'))(function detached() {}, context);
    expect(getMemberDocs(Svc, 'run')).toHaveLength(0);
    for (const init of initializers) init.call(new Svc());
    expect(getMemberDocs(Svc, 'run')).toHaveLength(1);
    for (const init of initializers) init.call(new Svc());
    expect(getMemberDocs(Svc, 'run')).toHaveLength(1);
  });

  it('registers static members against the class itself', () => {
    class Svc {
      static make() {}
    }
    const { context, initializers } = memberContext('method', 'make', { static: true });
    asRuntime(Doc('./make.md'))(function detached() {}, context);
    for (const init of initializers) init.call(Svc);
    const tag = getMemberDocs(Svc, 'make')[0];
    expect(tag?.ref).toBe('./make.md');
    expect(tag?.static).toBe(true);
  });

  it('stores docs on context.metadata, readable via Symbol.metadata', () => {
    const sm = ensureSymbolMetadata();
    const metadata = {};
    const { context } = memberContext('method', 'run', { metadata });
    asRuntime(Doc('./run.md'))(function detached() {}, context);
    class Svc {}
    Object.defineProperty(Svc, sm, { value: metadata, configurable: true });
    expect(getMemberDocs(Svc, 'run')[0]?.ref).toBe('./run.md');
    expect(getTaggedMembers(Svc)).toContain('run');
  });

  it('deduplicates tags arriving via both metadata and initializers', () => {
    const sm = ensureSymbolMetadata();
    const metadata = {};
    const { context, initializers } = memberContext('method', 'run', { metadata });
    asRuntime(Doc('./run.md'))(function detached() {}, context);
    class Svc {}
    Object.defineProperty(Svc, sm, { value: metadata, configurable: true });
    for (const init of initializers) init.call(new Svc());
    expect(getMemberDocs(Svc, 'run')).toHaveLength(1);
  });

  it('walks inherited metadata chains only when asked', () => {
    const sm = ensureSymbolMetadata();
    const baseMetadata = {};
    const { context } = memberContext('method', 'run', { metadata: baseMetadata });
    asRuntime(Doc('./base-run.md'))(function detached() {}, context);
    class Base {}
    Object.defineProperty(Base, sm, { value: baseMetadata, configurable: true });
    class Child extends Base {}
    Object.defineProperty(Child, sm, {
      value: Object.create(baseMetadata),
      configurable: true,
    });
    expect(getMemberDocs(Child, 'run')).toHaveLength(0);
    expect(getMemberDocs(Child, 'run', { inherited: true })[0]?.ref).toBe('./base-run.md');
  });

  it('supports field contexts through initializers', () => {
    const { context, initializers } = memberContext('field', 'limit');
    asRuntime(Doc('./limit.md'))(undefined, context);
    class Svc {
      limit = 10;
    }
    for (const init of initializers) init.call(new Svc());
    expect(getMemberDocs(Svc, 'limit')[0]?.ref).toBe('./limit.md');
  });

  it('supports accessor contexts by tagging get/set functions', () => {
    class Svc {}
    const get = function get() {};
    const set = function set() {};
    const { context } = memberContext('accessor', 'value');
    asRuntime(Doc('./value.md'))({ get, set }, context);
    Object.defineProperty(Svc.prototype, 'value', { get, set, configurable: true });
    expect(getMemberDocs(Svc, 'value')[0]?.ref).toBe('./value.md');
  });

  it('rejects unsupported kinds and parameter positions', () => {
    expect(() => asRuntime(Doc('x.md'))(undefined, { kind: 'wat' })).toThrow(TypeError);
    expect(() => (Doc('x.md') as unknown as (...args: unknown[]) => void)({}, 'method', 0)).toThrow(
      TypeError,
    );
  });

  it('rejects @Doc without arguments at declaration time', () => {
    expect(() => (Doc as unknown as (ref: unknown) => void)(class {})).toThrow(TypeError);
  });
});
