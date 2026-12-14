import { cp, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('../', import.meta.url))
await mkdir(new URL('../public/generated/', import.meta.url), { recursive: true })
await Promise.all([
  cp(
    new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url),
    new URL('../public/generated/wasm/', import.meta.url),
    { recursive: true },
  ),
  build({
    absWorkingDir: root,
    entryPoints: ['./src/tracking.worker.ts'],
    outfile: 'public/generated/tracking-worker.js',
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2022',
  }),
])
