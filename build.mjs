// Puts the finished extension in `unpacked/`, ready for brave://extensions.
import { build } from 'esbuild'
import { cpSync, rmSync, writeFileSync } from 'node:fs'

const out = 'unpacked'
rmSync(out, { recursive: true, force: true })
cpSync('static', out, { recursive: true })
cpSync('LICENSE', `${out}/LICENSE`)
for (const name of ['popup', 'ask', 'page']) {
  writeFileSync(
    `${out}/${name}.html`,
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>hal</title>
    <link rel="icon" href="icons/32.png" />
    <link rel="stylesheet" href="${name}.css" />
    <script src="${name}.js" defer></script>
  </head>
  <body><div id="root"></div></body>
</html>
`
  )
}
await build({
  entryPoints: {
    background: 'src/background.ts',
    provider: 'src/provider.ts',
    content: 'src/content.ts',
    popup: 'src/ui/popup.tsx',
    ask: 'src/ui/ask.tsx',
    page: 'src/ui/page.tsx'
  },
  outdir: out,
  bundle: true,
  format: 'iife',
  target: 'chrome116',
  jsx: 'automatic',
  // Left readable on purpose: anybody can check what runs.
  minify: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'inline',
  logLevel: 'warning'
})
console.log(`hal is in ${out}/`)
