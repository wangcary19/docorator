// Compiled with experimentalDecorators: true (see vitest.config.ts) —
// exercises @Doc under TypeScript's legacy decorator semantics.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearDocRegistry,
  Doc,
  doc,
  getAllDocs,
  getDocs,
  getMemberDocs,
  getTaggedMembers,
  hasDocs,
} from '../../src/index.js';

beforeEach(() => {
  clearDocRegistry();
});

describe('@Doc with legacy (experimentalDecorators) semantics', () => {
  it('tags classes', () => {
    @Doc('https://wiki.internal/payments', { title: 'Payments runbook', tags: ['runbook'] })
    class PaymentProcessor {}

    const [tag] = getDocs(PaymentProcessor);
    expect(tag).toMatchObject({
      ref: 'https://wiki.internal/payments',
      kind: 'url',
      title: 'Payments runbook',
    });
    expect(tag?.tags).toEqual(['runbook']);
    expect(tag?.site?.file).toMatch(/decorators\.test\.ts/);
  });

  it('reads stacked decorators in declaration order', () => {
    @Doc('./first.md')
    @Doc('./second.md')
    class Multi {}

    expect(getDocs(Multi).map((t) => t.ref)).toEqual(['./first.md', './second.md']);
  });

  it('tags instance methods, static methods, properties, and getters', () => {
    class Service {
      @Doc('./run.md') run() {}
      @Doc('./create.md') static create() {}
      @Doc('./limit.md') limit = 10;
      @Doc('./name.md') get name() {
        return 'svc';
      }
    }

    expect(getMemberDocs(Service, 'run')[0]?.ref).toBe('./run.md');
    const createTag = getMemberDocs(Service, 'create')[0];
    expect(createTag?.ref).toBe('./create.md');
    expect(createTag?.static).toBe(true);
    expect(getMemberDocs(Service, 'run')[0]?.static).toBe(false);
    expect(getMemberDocs(Service, 'limit')[0]?.ref).toBe('./limit.md');
    expect(getMemberDocs(Service, 'name')[0]?.ref).toBe('./name.md');
    expect(new Set(getTaggedMembers(Service))).toEqual(
      new Set(['run', 'create', 'limit', 'name']),
    );
  });

  it('supports instances and inheritance', () => {
    @Doc('./base.md')
    class Base {
      @Doc('./ping.md') ping() {}
    }

    @Doc('./child.md')
    class Child extends Base {}

    expect(getDocs(new Child())[0]?.ref).toBe('./child.md');
    expect(getDocs(Child, { inherited: true }).map((t) => t.ref)).toEqual([
      './base.md',
      './child.md',
    ]);
    expect(getMemberDocs(Child, 'ping')).toHaveLength(0);
    expect(getMemberDocs(Child, 'ping', { inherited: true })[0]?.ref).toBe('./ping.md');
    expect(hasDocs(Child)).toBe(true);
  });

  it('feeds getAllDocs enumeration without needing instantiation', () => {
    @doc('./enumerated.md')
    class Enumerated {
      @doc('./m.md') m() {}
    }

    const entries = getAllDocs();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.target).toBe(Enumerated);
    expect(entries[0]?.docs[0]?.ref).toBe('./enumerated.md');
    expect(entries[0]?.members.get('m')?.[0]?.ref).toBe('./m.md');
  });
});
