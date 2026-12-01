// Writes the pages of the documentation from the package, then the assets that the site shows.
//
//   node docs/scripts/generate.mjs
//
// Environment (all optional):
//   DOCS_VERSION    the version this build documents; "next" for the state of main (default: the one of package.json)
//   DOCS_LATEST     the latest released version, so that the other versions say so
//   DOCS_SITE_ROOT  where the site is served: "/" on a domain, "/js-dev-tools/" on GitHub Pages
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHighlighter } from 'shiki'
import { extract } from './extract.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const docs = resolve(here, '..')
const root = resolve(docs, '..')

const highlighter = await createHighlighter({
  themes: ['github-light', 'github-dark'],
  langs: ['jsonc'],
})

// One block of the theme of the site: the colors are CSS variables, light and dark.
const highlight = async (code) =>
  highlighter
    .codeToHtml(code, {
      lang: 'jsonc',
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
    })
    .replace('<pre class="shiki', '<pre class="long-value shiki')

const { site, rows, orphans, pages } = await extract(root, {
  dataDir: join(docs, 'data'),
  highlight,
  version: process.env.DOCS_VERSION,
  latest: process.env.DOCS_LATEST ?? '',
  siteRoot: process.env.DOCS_SITE_ROOT ?? '/',
})

if (orphans.length > 0) {
  throw new Error(
    `reasons without a setting in docs/data/reasons.json: ${orphans.join(', ')}`,
  )
}

// The guides are written by hand in docs/data/guides, with their own front matter.
const guides = join(docs, 'data/guides')
for (const file of readdirSync(guides).filter((f) => f.endsWith('.md'))) {
  pages.set(`guides/${file}`, readFileSync(join(guides, file), 'utf8'))
}

// The pages and the assets are generated: nothing of it is committed.
const content = join(docs, 'src/content/docs')
rmSync(content, { recursive: true, force: true })
for (const [name, text] of pages) {
  mkdirSync(dirname(join(content, name)), { recursive: true })
  writeFileSync(join(content, name), text)
}
writeFileSync(join(docs, 'src/site.json'), `${JSON.stringify(site, null, 2)}\n`)

mkdirSync(join(docs, 'src/assets'), { recursive: true })
mkdirSync(join(docs, 'public'), { recursive: true })
cpSync(join(root, 'assets/banner.png'), join(docs, 'src/assets/banner.png'))
cpSync(join(root, 'assets/icon.svg'), join(docs, 'src/assets/icon.svg'))
cpSync(join(root, 'assets/icon.svg'), join(docs, 'public/favicon.svg'))

console.log(
  `${pages.size} pages, ${rows.length} settings, version ${site.version}`,
)
