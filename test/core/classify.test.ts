import { describe, expect, it } from 'vitest';
import { classifyRef } from '../../src/index.js';

describe('classifyRef', () => {
  const urls = [
    'https://example.com/docs',
    'http://internal.wiki/page',
    '//cdn.example.com/spec.pdf',
    'notion://workspace/page',
    's3://bucket/key.md',
    'mailto:docs@example.com',
  ];

  const files = [
    './docs/guide.md',
    '../adr/0001.md',
    'README.md',
    'docs/nested/file.txt',
    '/abs/path/doc.md',
    'C:\\docs\\guide.md',
    'C:/docs/guide.md',
    '\\\\server\\share\\doc.md',
    'file:///Users/me/doc.md',
  ];

  it.each(urls)('classifies %s as url', (ref) => {
    expect(classifyRef(ref)).toBe('url');
  });

  it.each(files)('classifies %s as file', (ref) => {
    expect(classifyRef(ref)).toBe('file');
  });

  it('trims surrounding whitespace', () => {
    expect(classifyRef('  https://x.dev  ')).toBe('url');
  });
});
