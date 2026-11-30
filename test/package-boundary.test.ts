import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { hostBoundary, hostPackages } from '../scripts/build-boundary'
import pkg from '../package.json'

test('the actual library entry has no runtime host dependency', async () => {
  const result = await build({
    entryPoints: ['src/index.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    external: [...Object.keys(pkg.dependencies), ...hostPackages],
    // The dependency graph is independent of the stylesheet contents.
    loader: { '.scss': 'text' },
    define: { __VERSION__: JSON.stringify(pkg.version) },
    plugins: [hostBoundary()],
  })
  assert.ok(result.metafile?.inputs['src/QuillEditor.ts'])
})

test('a type-only host import is erased without resolving or installing the host', async () => {
  await build({
    stdin: { contents: "import type { AppContext } from '@netless/window-manager'; export const useContext = (context: AppContext) => context;", loader: 'ts' },
    bundle: true,
    write: false,
    plugins: [hostBoundary()],
  })
})

test('bare and subpath runtime host imports fail even when marked external', async () => {
  for (const name of hostPackages) {
    for (const path of [name, `${name}/dist/index.js`]) {
      await assert.rejects(build({
        stdin: { contents: `import '${path}';`, loader: 'ts' },
        bundle: true,
        write: false,
        external: hostPackages,
        logLevel: 'silent',
        plugins: [hostBoundary()],
      }), /Quill must use import type for host package/)
    }
  }
})

test('resolved host code is rejected before it can be embedded in a bundle', async () => {
  for (const name of hostPackages) {
    await assert.rejects(build({
      stdin: { contents: `import { value } from '${name}'; console.log(value);`, loader: 'ts' },
      bundle: true,
      write: false,
      logLevel: 'silent',
      plugins: [hostBoundary(), {
        name: 'host-fixture',
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, () => ({ path: `/fixture/node_modules/${name}/index.js`, namespace: 'host-fixture' }))
          builder.onLoad({ filter: /.*/, namespace: 'host-fixture' }, () => ({ contents: 'export const value = 1;' }))
        },
      }],
    }), /Quill must not bundle host package/)
  }
})
