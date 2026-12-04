import type { Plugin } from 'esbuild'

/** The host initializes these packages. Quill consumes its injected AppContext. */
export const hostPackages = [
  'white-web-sdk',
  '@netless/appliance-plugin',
  '@netless/window-manager',
]

export function matchesPackage(id: string, packages: readonly string[]) {
  return packages.some(name => id === name || id.startsWith(`${name}/`))
}

/** Reject runtime host imports, including imports through a bundled dependency. */
export function hostBoundary(): Plugin {
  return {
    name: 'quill-host-boundary',
    setup(build) {
      build.initialOptions.metafile = true
      build.onEnd(result => {
        if (!result.metafile) return
        const errors: { text: string }[] = []
        for (const [input, metadata] of Object.entries(result.metafile.inputs)) {
          const normalized = `/${input.replace(/\\/g, '/')}`
          if (hostPackages.some(name => normalized.includes(`/node_modules/${name}/`))) {
            errors.push({ text: `Quill must not bundle host package: ${input}` })
          }
          for (const dependency of metadata.imports) {
            if (matchesPackage(dependency.path, hostPackages)) {
              errors.push({ text: `Quill must use import type for host package ${dependency.path} (from ${input})` })
            }
          }
        }
        return { errors }
      })
    },
  }
}
