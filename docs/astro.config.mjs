import starlight from '@astrojs/starlight'
import { defineConfig } from 'astro/config'
import { readFileSync } from 'node:fs'
import rehypeExternalLinks from 'rehype-external-links'

// The name and the description come from the package: src/site.json is written by scripts/generate.mjs.
const site = JSON.parse(
  readFileSync(new URL('./src/site.json', import.meta.url), 'utf8'),
)

// Where the site is served ("/" on a domain, "/php-dev-tools/" on GitHub Pages), and the folder of this version in it
// ("" for the latest, "1.2.3/" for a release, "next/" for main).
const siteRoot = process.env.DOCS_SITE_ROOT ?? '/'
const folder = process.env.DOCS_FOLDER ?? ''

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
    define: {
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
      customCss: ['./src/styles/custom.css'],
      sidebar: [
        { label: 'Guides', items: [{ autogenerate: { directory: 'guides' } }] },
        { label: 'Tools', items: [{ autogenerate: { directory: 'tools' } }] },
        {
          label: 'Project',
          items: [{ autogenerate: { directory: 'project' } }],
        },
        {
          label: 'Reference',
          items: [
            { label: 'The classes', link: 'reference/' },
            {
              label: 'Package',
              collapsed: true,
              items: [{ autogenerate: { directory: 'reference/package' } }],
            },
            {
              label: 'Composer plugin',
              collapsed: true,
              items: [
                { autogenerate: { directory: 'reference/composer-plugin' } },
              ],
            },
            {
              label: 'Artisan commands',
              collapsed: true,
              items: [
                { autogenerate: { directory: 'reference/artisan-commands' } },
              ],
            },
            {
              label: 'Contracts',
              collapsed: true,
              items: [{ autogenerate: { directory: 'reference/contracts' } }],
            },
            {
              label: 'Rector',
              collapsed: true,
              items: [{ autogenerate: { directory: 'reference/rector' } }],
            },
            {
              label: 'Services',
              collapsed: true,
              items: [{ autogenerate: { directory: 'reference/services' } }],
            },
            {
              label: 'Spread',
              collapsed: true,
              items: [{ autogenerate: { directory: 'reference/spread' } }],
            },
            {
              label: 'Traits',
              collapsed: true,
              items: [{ autogenerate: { directory: 'reference/traits' } }],
            },
            {
              label: 'Update',
              collapsed: true,
              items: [{ autogenerate: { directory: 'reference/update' } }],
            },
          ],
        },
      ],
    }),
  ],
})
