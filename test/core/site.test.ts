import { beforeEach, describe, expect, it } from 'vitest';
import { clearDocRegistry, Doc, getDocs, tagDoc } from '../../src/index.js';

beforeEach(() => {
  clearDocRegistry();
});

describe('site capture', () => {
  it('records the file where tagDoc was called', () => {
    const target = tagDoc({}, './guide.md');
    const site = getDocs(target)[0]?.site;
    expect(site).toBeDefined();
    expect(site?.file).toMatch(/site\.test\.ts/);
    expect(site?.line).toBeGreaterThan(0);
    expect(site?.column).toBeGreaterThan(0);
  });

  it('records the file where Doc() was called', () => {
    const decorate = Doc('./guide.md');
    class Target {}
    decorate(Target); // manual legacy-style application
    const site = getDocs(Target)[0]?.site;
    expect(site).toBeDefined();
    expect(site?.file).toMatch(/site\.test\.ts/);
  });
});
