import { transform } from 'esbuild';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Vite 8 transforms TypeScript with oxc, which (as of rolldown 1.x) lowers
// legacy decorators but passes TC39 stage-3 decorator syntax through
// untouched. Node has no native decorator support, so the stage3 project
// pre-transforms its test files with esbuild, which fully implements the
// stage-3 proposal (including Symbol.metadata when the runtime provides it).
const esbuildStage3Decorators: Plugin = {
  name: 'docorator:esbuild-stage3-decorators',
  enforce: 'pre',
  async transform(code, id) {
    if (!/test\/stage3\/.*\.ts$/.test(id)) return null;
    const result = await transform(code, {
      loader: 'ts',
      target: 'es2022',
      sourcemap: true,
      sourcefile: id,
      tsconfigRaw: '{"compilerOptions":{}}',
    });
    return { code: result.code, map: result.map };
  },
};

// Three projects so @Doc is exercised under BOTH decorator systems:
//  - core:   plain API tests (no decorator syntax)
//  - legacy: TypeScript experimentalDecorators semantics (oxc transform)
//  - stage3: TC39 stage-3 decorator semantics (esbuild transform)
export default defineConfig({
  test: {
    projects: [
      {
        test: { name: 'core', include: ['test/core/**/*.test.ts'] },
      },
      {
        oxc: { decorator: { legacy: true } },
        test: { name: 'legacy', include: ['test/legacy/**/*.test.ts'] },
      },
      {
        plugins: [esbuildStage3Decorators],
        test: { name: 'stage3', include: ['test/stage3/**/*.test.ts'] },
      },
    ],
  },
});
