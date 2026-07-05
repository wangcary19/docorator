// Compiled WITHOUT experimentalDecorators (see vitest.config.ts) — exercises
// @Doc under real TC39 stage-3 decorator semantics as emitted by esbuild.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearDocRegistry,
  Doc,
  getAllDocs,
  getDocs,
  getMemberDocs,
  getTaggedMembers,
} from '../../src/index.js';

beforeEach(() => {
  clearDocRegistry();
});

describe('@Doc with TC39 stage-3 semantics', () => {
  it('tags classes', () => {
    @Doc('https://wiki.internal/orders', { title: 'Orders' })
    class Orders {}

    const [tag] = getDocs(Orders);
    expect(tag).toMatchObject({ ref: 'https://wiki.internal/orders', kind: 'url', title: 'Orders' });
  });

  it('exposes instance method docs before any instantiation', () => {
    class Service {
      @Doc('./run.md', { title: 'Run loop' })
      run() {}
    }

    const [tag] = getMemberDocs(Service, 'run');
    expect(tag).toMatchObject({ ref: './run.md', title: 'Run loop', static: false });
    expect(getTaggedMembers(Service)).toContain('run');
  });

  it('tags static methods immediately', () => {
    class Service {
      @Doc('./create.md')
      static create() {
        return new Service();
      }
    }

    const [tag] = getMemberDocs(Service, 'create');
    expect(tag?.ref).toBe('./create.md');
    expect(tag?.static).toBe(true);
  });

  it('tags getters and setters', () => {
    // TypeScript disallows decorating both accessors of one name (TS1207),
    // so exercise a decorated getter and a decorated setter separately.
    class Service {
      #v = 0;
      #l = 0;
      @Doc('./get.md') get value() {
        return this.#v;
      }
      set value(v: number) {
        this.#v = v;
      }
      get level() {
        return this.#l;
      }
      @Doc('./set.md') set level(l: number) {
        this.#l = l;
      }
    }

    expect(getMemberDocs(Service, 'value').map((t) => t.ref)).toEqual(['./get.md']);
    expect(getMemberDocs(Service, 'level').map((t) => t.ref)).toEqual(['./set.md']);
  });

  it('tags auto-accessors', () => {
    class Service {
      @Doc('./mode.md') accessor mode = 'idle';
    }

    expect(getMemberDocs(Service, 'mode')[0]?.ref).toBe('./mode.md');
  });

  it('tags fields no later than first construction', () => {
    class Service {
      @Doc('./limit.md') limit = 10;
    }

    // Visible immediately when the runtime/transpiler provides decorator
    // metadata; otherwise it lands on first instantiation.
    expect([0, 1]).toContain(getMemberDocs(Service, 'limit').length);
    void new Service();
    expect(getMemberDocs(Service, 'limit')).toHaveLength(1);
  });

  it('enumerates instance members after first construction', () => {
    class Audited {
      @Doc('./audit.md') audit() {}
    }

    expect(getMemberDocs(Audited, 'audit')).toHaveLength(1);
    void new Audited();
    const entry = getAllDocs().find((e) => e.target === Audited);
    expect(entry?.members.get('audit')?.[0]?.ref).toBe('./audit.md');
  });

  it('supports inheritance queries', () => {
    class Base {
      @Doc('./ping.md') ping() {}
    }
    class Child extends Base {}

    expect(getMemberDocs(Child, 'ping')).toHaveLength(0);
    expect(getMemberDocs(Child, 'ping', { inherited: true })[0]?.ref).toBe('./ping.md');
  });

  it('keeps stacked decorators in declaration order', () => {
    class Multi {
      @Doc('./first.md')
      @Doc('./second.md')
      go() {}
    }

    expect(getMemberDocs(Multi, 'go').map((t) => t.ref)).toEqual(['./first.md', './second.md']);
  });

  it('captures the declaration site', () => {
    @Doc('./here.md')
    class Located {}

    expect(getDocs(Located)[0]?.site?.file).toMatch(/decorators\.test\.ts/);
  });
});
