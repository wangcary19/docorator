import { describe, expect, it } from 'vitest';
import { resolveRef } from '../../src/index.js';

const site = (file: string) => ({ file, line: 1, column: 1 });

describe('resolveRef', () => {
  it('returns URLs untouched', () => {
    expect(resolveRef({ ref: 'https://x.dev/a', kind: 'url' })).toBe('https://x.dev/a');
  });

  it('returns absolute file refs untouched', () => {
    expect(resolveRef({ ref: '/abs/doc.md', kind: 'file' })).toBe('/abs/doc.md');
    expect(resolveRef({ ref: 'C:\\docs\\a.md', kind: 'file' })).toBe('C:\\docs\\a.md');
    expect(resolveRef({ ref: 'file:///x/y.md', kind: 'file' })).toBe('file:///x/y.md');
  });

  it('resolves against an explicit baseDir', () => {
    expect(
      resolveRef({ ref: '../adr/0001.md', kind: 'file' }, { baseDir: '/repo/src/payments' }),
    ).toBe('/repo/src/adr/0001.md');
  });

  it('resolves against the capture-site directory', () => {
    expect(resolveRef({ ref: './docs/guide.md', kind: 'file', site: site('/repo/src/mod.ts') })).toBe(
      '/repo/src/docs/guide.md',
    );
  });

  it('resolves file:// sites', () => {
    expect(
      resolveRef({ ref: '../README.md', kind: 'file', site: site('file:///repo/src/mod.ts') }),
    ).toBe('file:///repo/README.md');
  });

  it('resolves windows sites with forward slashes', () => {
    expect(
      resolveRef({ ref: 'docs\\a.md', kind: 'file', site: site('C:\\repo\\src\\mod.ts') }),
    ).toBe('C:/repo/src/docs/a.md');
  });

  it('prefers baseDir over the site', () => {
    expect(
      resolveRef(
        { ref: 'a.md', kind: 'file', site: site('/repo/src/mod.ts') },
        { baseDir: '/elsewhere' },
      ),
    ).toBe('/elsewhere/a.md');
  });

  it('returns relative refs untouched without a base', () => {
    expect(resolveRef({ ref: 'docs/a.md', kind: 'file' })).toBe('docs/a.md');
  });

  it('keeps results relative when baseDir is relative', () => {
    expect(resolveRef({ ref: '../x.md', kind: 'file' }, { baseDir: 'docs' })).toBe('x.md');
    expect(resolveRef({ ref: '../../x.md', kind: 'file' }, { baseDir: 'docs' })).toBe('../x.md');
  });

  it('clamps .. at the root of absolute bases', () => {
    expect(resolveRef({ ref: '../../../x.md', kind: 'file' }, { baseDir: '/repo' })).toBe('/x.md');
  });
});
