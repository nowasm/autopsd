import { defineConfig } from 'tsup'

/**
 * 把 src/cli 入口打成单文件 ESM bundle，输出到 dist/cli.js。
 *
 * - 把 src/core / src/prompts 一起 inline（这样 npm 包里只有一个 cli.js）
 * - 把 @napi-rs/canvas / ag-psd / commander / playwright 留给 npm 运行时按需 require
 *   （playwright 会 spawn 浏览器进程，不能被 bundle）
 * - 顶部加 shebang，package.json 的 "bin" 直接指向 dist/cli.js
 *
 * 不需要 source map / dts —— 这是个 CLI 二进制不是库。
 */
export default defineConfig({
  entry: { cli: 'src/cli/index.ts' },
  format: ['esm'],
  target: 'node20',
  outDir: 'dist-cli',
  banner: { js: '#!/usr/bin/env node' },
  shims: false,
  splitting: false,
  clean: true,
  dts: false,
  sourcemap: false,
  external: ['@napi-rs/canvas', 'ag-psd', 'commander', 'playwright'],
})
