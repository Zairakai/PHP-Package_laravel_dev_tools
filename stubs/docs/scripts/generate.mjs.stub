// Writes the pages of the documentation, then the assets that the site shows. This file is the same in every package: it
// is published by the setup (`setup-project.sh --publish=docs`) and a project does not edit it.
//
//   node docs/scripts/generate.mjs
//
// The pages come from three places, in this order:
//   docs/scripts/pages.mjs      the pages that this package alone can write (optional): its default export receives
//                               { root, dataDir, site, banner, highlight, version, latest, siteRoot } and returns
//                               { pages: Map<path, Markdown>, note?: string, skipMenu?: string[] }
//                               (skipMenu: folders of pages whose group of the menu the package writes itself)
//   docs/data/guides/*.md       the guides, written by hand, with their own front matter
//   a home page                 docs/data/index.md if there is one, else made from composer.json, unless pages.mjs wrote one
//
// Environment (all optional):
//   DOCS_VERSION    the version this build documents; "next" for the state of main (default: "next")
//   DOCS_LATEST     the latest released version, so that the other versions say so
//   DOCS_SITE_ROOT  where the site is served: "/" on a domain, "/my-package/" on GitHub Pages
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHighlighter } from 'shiki'
import { readSite } from './site.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const docs = resolve(here, '..')
const root = resolve(docs, '..')
const dataDir = join(docs, 'data')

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

const options = {
  version: process.env.DOCS_VERSION,
  latest: process.env.DOCS_LATEST ?? '',
  siteRoot: process.env.DOCS_SITE_ROOT ?? '/',
}
const {
  site,
  banner,
  manifest,
  version,
  repositoryUrl,
  releasesUrl,
  issuesUrl,
  host,
} = readSite(root, { dataDir, ...options })

// 1. What this package alone can write.
let pages = new Map()
let note = ''
// The folders of pages whose group of the menu the package writes itself, in docs/astro.extend.mjs
let skipMenu = []
const hook = join(docs, 'scripts/pages.mjs')
if (existsSync(hook)) {
  const result = await (
    await import(pathToFileURL(hook).href)
  ).default({
    root,
    dataDir,
    site,
    banner,
    highlight,
    ...options,
  })
  pages = result.pages
  note = result.note ?? ''
  skipMenu = result.skipMenu ?? []
}

// 2. The guides.
const guides = join(dataDir, 'guides')
if (existsSync(guides)) {
  for (const file of readdirSync(guides).filter((f) => f.endsWith('.md'))) {
    pages.set(`guides/${file}`, readFileSync(join(guides, file), 'utf8'))
  }
}

// 3. The home page, unless the package wrote its own.
if (!pages.has('index.md') && existsSync(join(dataDir, 'index.md'))) {
  pages.set('index.md', readFileSync(join(dataDir, 'index.md'), 'utf8'))
}
if (!pages.has('index.md')) {
  pages.set(
    'index.md',
    `---
title: Documentation
description: ${String(site.description ?? '').replaceAll(':', ' -')}
${banner}---

![${site.title}](../../assets/banner.png)

${site.description ?? ''}

## Install

\`\`\`bash
composer require --dev ${manifest.name}
\`\`\`

This is the documentation of version **${version}**.

## Links

- [Source code on ${host}](${repositoryUrl})
- [The package on Packagist](https://packagist.org/packages/${manifest.name})
- [Releases](${releasesUrl})
- [Report a problem](${issuesUrl})
`,
  )
}

// The pages and the assets are generated: nothing of it is committed.
const content = join(docs, 'src/content/docs')
rmSync(content, { recursive: true, force: true })
for (const [name, text] of pages) {
  mkdirSync(dirname(join(content, name)), { recursive: true })
  writeFileSync(join(content, name), text)
}

// The menu: one group for each folder of pages, in this order.
const order = [
  'guides',
  'project',
  'tools',
  'reference',
  'components',
  'styles',
]
const folders = new Set(
  [...pages.keys()]
    .filter((n) => n.includes('/'))
    .map((n) => n.split('/')[0])
    .filter((folder) => !skipMenu.includes(folder)),
)
site.sidebar = [...folders]
  .sort((a, b) => order.indexOf(a) - order.indexOf(b))
  .map((directory) => ({
    label: directory.charAt(0).toUpperCase() + directory.slice(1),
    directory,
  }))
writeFileSync(join(docs, 'src/site.json'), `${JSON.stringify(site, null, 2)}\n`)

mkdirSync(join(docs, 'src/assets'), { recursive: true })
mkdirSync(join(docs, 'public'), { recursive: true })
cpSync(join(root, 'assets/banner.png'), join(docs, 'src/assets/banner.png'))
cpSync(join(root, 'assets/icon.svg'), join(docs, 'src/assets/icon.svg'))
cpSync(join(root, 'assets/icon.svg'), join(docs, 'public/favicon.svg'))

console.log(
  `${pages.size} pages${note ? `, ${note}` : ''}, version ${site.version}`,
)
