import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearDocRegistry,
  getAllDocs,
  getDocs,
  getMemberDocs,
  getTaggedMembers,
  hasDocs,
  tagDoc,
  tagMemberDoc,
} from '../../src/index.js';

beforeEach(() => {
  clearDocRegistry();
});

describe('tagDoc', () => {
  it('tags plain objects and returns them', () => {
    const config = tagDoc({ retries: 3 }, './docs/config.md', { title: 'Config' });
    const docs = getDocs(config);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ ref: './docs/config.md', kind: 'file', title: 'Config' });
  });

  it('tags standalone functions', () => {
    function handler() {}
    tagDoc(handler, 'https://wiki.internal/handlers');
    expect(getDocs(handler)[0]?.kind).toBe('url');
  });

  it('accumulates multiple tags in call order', () => {
    const target = {};
    tagDoc(target, 'a.md');
    tagDoc(target, 'b.md');
    expect(getDocs(target).map((t) => t.ref)).toEqual(['a.md', 'b.md']);
  });

  it('freezes tags and carries meta through', () => {
    const target = tagDoc({}, 'x.md', {
      description: 'desc',
      tags: ['runbook'],
      data: { owner: 'payments' },
    });
    const tag = getDocs(target)[0];
    expect(tag).toBeDefined();
    expect(Object.isFrozen(tag)).toBe(true);
    expect(tag?.description).toBe('desc');
    expect(tag?.tags).toEqual(['runbook']);
    expect(tag?.data).toEqual({ owner: 'payments' });
  });

  it('honors an explicit kind override', () => {
    const target = tagDoc({}, 'custom-scheme:thing', { kind: 'file' });
    expect(getDocs(target)[0]?.kind).toBe('file');
  });

  it('rejects empty refs', () => {
    expect(() => tagDoc({}, '')).toThrow(TypeError);
    expect(() => tagDoc({}, '   ')).toThrow(TypeError);
  });

  it('rejects non-object targets', () => {
    expect(() => tagDoc('nope' as never, 'x.md')).toThrow(TypeError);
  });
});

describe('tagMemberDoc', () => {
  it('tags members of plain objects', () => {
    const api = { fetch() {} };
    tagMemberDoc(api, 'fetch', './docs/fetch.md');
    expect(getMemberDocs(api, 'fetch')).toHaveLength(1);
    expect(getTaggedMembers(api)).toEqual(['fetch']);
  });

  it('tags members of classes, queryable via instances too', () => {
    class Service {
      run() {}
    }
    tagMemberDoc(Service, 'run', 'https://wiki.internal/run');
    expect(getMemberDocs(Service, 'run')).toHaveLength(1);
    expect(getMemberDocs(new Service(), 'run')).toHaveLength(1);
  });

  it('records the static flag from meta', () => {
    class Service {
      static create() {}
    }
    tagMemberDoc(Service, 'create', './create.md', { static: true });
    expect(getMemberDocs(Service, 'create')[0]?.static).toBe(true);
  });
});

describe('getDocs', () => {
  it('falls back from instances to their class docs', () => {
    class Widget {}
    tagDoc(Widget, './widget.md');
    expect(getDocs(new Widget())[0]?.ref).toBe('./widget.md');
  });

  it('collects inherited docs only when asked', () => {
    class Base {}
    class Child extends Base {}
    tagDoc(Base, './base.md');
    tagDoc(Child, './child.md');
    expect(getDocs(Child).map((t) => t.ref)).toEqual(['./child.md']);
    expect(getDocs(Child, { inherited: true }).map((t) => t.ref)).toEqual([
      './base.md',
      './child.md',
    ]);
  });

  it('returns empty for untagged targets', () => {
    expect(getDocs({})).toEqual([]);
  });

  it('rejects primitive targets', () => {
    expect(() => getDocs(42 as never)).toThrow(TypeError);
  });
});

describe('hasDocs / getAllDocs / clearDocRegistry', () => {
  it('reports presence for targets and members', () => {
    const target = tagDoc({}, 'x.md');
    expect(hasDocs(target)).toBe(true);
    expect(hasDocs({})).toBe(false);
    const api = tagMemberDoc({ go() {} }, 'go', './go.md');
    expect(hasDocs(api, 'go')).toBe(true);
    expect(hasDocs(api, 'stop')).toBe(false);
  });

  it('enumerates every tagged target in registration order', () => {
    class A {}
    tagDoc(A, './a.md');
    const obj = tagMemberDoc({ go() {} }, 'go', './go.md');
    const entries = getAllDocs();
    expect(entries).toHaveLength(2);
    expect(entries[0]?.target).toBe(A);
    expect(entries[0]?.docs[0]?.ref).toBe('./a.md');
    expect(entries[1]?.target).toBe(obj);
    expect(entries[1]?.members.get('go')?.[0]?.ref).toBe('./go.md');
  });

  it('clearDocRegistry empties the registry', () => {
    tagDoc({}, 'x.md');
    clearDocRegistry();
    expect(getAllDocs()).toEqual([]);
  });
});
