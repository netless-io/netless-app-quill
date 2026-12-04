import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const hosts = ['white-web-sdk', '@netless/appliance-plugin', '@netless/window-manager']
const artifacts = ['dist/index.js', 'dist/index.mjs', 'dist/index.global.js', 'dist/index.global.es5.js']
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex')
// Fail before packing if the library has not been built.
const artifactHashes = Object.fromEntries(artifacts.map(file => [file, sha256(path.join(root, file))]))
const output = path.join(root, 'output/package-boundary')
mkdirSync(output, { recursive: true })
const run = mkdtempSync(path.join(output, 'check-'))
const npm = (args, cwd) => execFileSync('npm', args, { cwd, encoding: 'utf8', timeout: 120_000 })
const [packed] = JSON.parse(npm(['pack', '--json', '--ignore-scripts', '--pack-destination', run], root))
const tarball = path.join(run, packed.filename)
const manifest = JSON.parse(execFileSync('tar', ['-xOf', tarball, 'package/package.json'], { encoding: 'utf8' }))
const files = packed.files.map(file => file.path)
for (const artifact of artifacts) assert.ok(files.includes(artifact), `Missing packed artifact: ${artifact}`)
assert.ok(files.includes('scripts/build-boundary.ts'), 'The shipped build script needs its helper')
assert.ok(!files.some(file => /^(example|output|node_modules)\//.test(file) || /(^|\/)\.env/.test(file)), 'Development files must not be packed')
for (const name of hosts) {
  assert.ok(!manifest.dependencies?.[name] && !manifest.optionalDependencies?.[name], `Unexpected runtime host dependency: ${name}`)
  assert.equal(typeof manifest.peerDependencies?.[name], 'string', `Missing host peer: ${name}`)
  assert.equal(manifest.peerDependenciesMeta?.[name]?.optional, true, `Host peer must be optional: ${name}`)
}
for (const field of ['bundleDependencies', 'bundledDependencies']) {
  assert.ok(!manifest[field] || Array.isArray(manifest[field]) && manifest[field].length === 0, 'Do not bundle installed node_modules')
}
// Public declarations must not reference a dev-only module. In particular,
// inferred import("@wopjs/disposable") types must work for production consumers.
const declared = new Set([
  ...Object.keys(manifest.dependencies || {}),
  ...Object.keys(manifest.optionalDependencies || {}),
  ...Object.keys(manifest.peerDependencies || {}),
])
const declarationImports = new Set()
for (const file of files.filter(file => file.endsWith('.d.ts'))) {
  const source = execFileSync('tar', ['-xOf', tarball, `package/${file}`], { encoding: 'utf8' })
  for (const { fileName } of ts.preProcessFile(source).importedFiles) {
    if (fileName.startsWith('.') || fileName.startsWith('node:')) continue
    const name = fileName.startsWith('@') ? fileName.split('/').slice(0, 2).join('/') : fileName.split('/')[0]
    assert.ok(declared.has(name), `Undeclared public type dependency ${name} in ${file}`)
    declarationImports.add(name)
  }
}

const consumers = []
for (const [directory, name] of [['standalone', 'quill-consumer'], ['host', '@netless/window-manager']]) {
  const cwd = path.join(run, directory)
  mkdirSync(cwd)
  writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({
    name, version: '1.0.25', private: true, dependencies: { '@netless/app-quill': `file:${tarball}` },
  }, null, 2))
  // Resolve only production dependencies, with normal npm peer handling.
  // A host named window-manager checks the host -> Quill integration direction.
  npm(['install', '--package-lock-only', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--fetch-retries=0', '--registry=https://registry.npmjs.org'], cwd)
  const lock = JSON.parse(readFileSync(path.join(cwd, 'package-lock.json'), 'utf8'))
  const resolved = Object.keys(lock.packages)
  const resolvedHosts = resolved.filter(key => hosts.some(host => key === `node_modules/${host}` || key.endsWith(`/node_modules/${host}`)))
  assert.deepEqual(resolvedHosts, [], `Host packages were pulled into ${name}`)
  assert.ok(resolved.includes('node_modules/@netless/app-quill'))
  consumers.push({ name, packages: resolved.length - 1, resolvedHosts })
}
const report = {
  package: `${manifest.name}@${manifest.version}`,
  tarball, tarballSha256: sha256(tarball), files: files.length, artifactHashes,
  runtimeDependencies: manifest.dependencies,
  declarationImports: [...declarationImports].sort(),
  optionalHostPeers: Object.fromEntries(hosts.map(name => [name, manifest.peerDependencies[name]])),
  exampleDevDependencies: Object.fromEntries(hosts.map(name => [name, manifest.devDependencies[name]])),
  consumers,
}
writeFileSync(path.join(output, 'verification.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
