import starlight from '@astrojs/starlight'
import { defineConfig } from 'astro/config'
import { existsSync, readFileSync } from 'node:fs'
import rehypeExternalLinks from 'rehype-external-links'

// The name and the description come from the package: src/site.json is written by scripts/generate.mjs.
const site = JSON.parse(
  readFileSync(new URL('./src/site.json', import.meta.url), 'utf8'),
)

// What this package adds to the site, in docs/astro.extend.mjs (optional), all of it optional too:
//   plugins       Starlight plugins (a library adds the reference of its API with TypeDoc)
//   sidebar       groups of the menu, after the ones of the folders of pages
//   customCss     style sheets, after the one of the site
//   integrations  Astro integrations (a library of components adds the one of Vue, to show its examples)
//   vite          the Vite options of the package (plugins, aliases, preprocessors), merged with the ones of the site
// The file is the project's: the setup does not publish it.
const extension = new URL('./astro.extend.mjs', import.meta.url)
const extend = existsSync(extension)
  ? (await import(/* @vite-ignore */ extension.href)).default
  : {}

// Where the site is served ("/" on a domain, "/js-dev-tools/" on GitHub Pages), and the folder of this version in it
// ("" for the latest, "1.2.3/" for a release, "next/" for main).
const siteRoot = process.env.DOCS_SITE_ROOT ?? '/'
const folder = process.env.DOCS_FOLDER ?? ''

const vite = extend.vite ?? {}

export default defineConfig({
  // A link to another site opens in a new tab, in the pages as well as in the tables of the settings.
  markdown: {
    // No typographic substitution: "--publish" must stay two hyphens, and the quotes stay straight.
    smartypants: false,
    rehypePlugins: [
      [
        rehypeExternalLinks,
        {
          target: '_blank',
          rel: ['noopener'],
          // Read by the screen readers, hidden on the screen.
          content: {
            type: 'element',
            tagName: 'span',
            properties: { className: ['sr-only'], dataPagefindIgnore: '' },
            children: [{ type: 'text', value: ' (opens in a new tab)' }],
          },
        },
      ],
    ],
  },
  site: process.env.DOCS_SITE_URL ?? 'https://stanislas-poisson.github.io',
  base: `${siteRoot}${folder}`,
  outDir: process.env.DOCS_OUT ?? './dist',
  vite: {
    ...vite,
    plugins: vite.plugins ?? [],
    define: {
      ...vite.define,
      'import.meta.env.PUBLIC_DOCS_VERSION': JSON.stringify(
        process.env.DOCS_VERSION ?? site.version,
      ),
      'import.meta.env.PUBLIC_DOCS_ROOT': JSON.stringify(siteRoot),
      'import.meta.env.PUBLIC_DOCS_FOLDER': JSON.stringify(folder),
      'import.meta.env.PUBLIC_DOCS_LATEST': JSON.stringify(
        process.env.DOCS_LATEST ?? '',
      ),
      'import.meta.env.PUBLIC_DOCS_SITE_URL': JSON.stringify(
        process.env.DOCS_SITE_URL ?? 'https://stanislas-poisson.github.io',
      ),
    },
  },
  integrations: [
    starlight({
      title: site.title,
      description: site.description,
      // Decorative: the title next to it says the same.
      logo: { src: './src/assets/icon.svg', alt: '' },
      favicon: '/favicon.svg',
      components: {
        ThemeSelect: './src/components/VersionSelect.astro',
        Footer: './src/components/Footer.astro',
        SocialIcons: './src/components/RepositoryLink.astro',
      },
      routeMiddleware: './src/route-middleware.ts',
      customCss: ['./src/styles/custom.css', ...(extend.customCss ?? [])],
      // One group for each folder of pages: scripts/generate.mjs writes the list in src/site.json.
      plugins: extend.plugins ?? [],
      sidebar: [
        ...site.sidebar.map(({ label, directory }) => ({
          label,
          items: [{ autogenerate: { directory } }],
        })),
        ...(extend.sidebar ?? []),
      ],
    }),
    ...(extend.integrations ?? []),
  ],
})
