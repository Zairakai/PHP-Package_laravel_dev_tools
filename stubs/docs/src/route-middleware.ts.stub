// Only the latest version is indexed, at the root of the site, so that a search engine finds one page for one subject.
//   - the root shows the latest version and is the canonical page;
//   - the address of the latest version (/x.y.z/) is the same page, so its canonical link points to the root;
//   - the older versions and the unreleased state of main stay readable, but are not indexed.
// Without a released version, the root is main itself and nothing changes.
import { defineRouteMiddleware } from '@astrojs/starlight/route-data'

const version = import.meta.env.PUBLIC_DOCS_VERSION
const latest = import.meta.env.PUBLIC_DOCS_LATEST
const root = import.meta.env.PUBLIC_DOCS_ROOT
const folder = import.meta.env.PUBLIC_DOCS_FOLDER
const origin = import.meta.env.PUBLIC_DOCS_SITE_URL

export const onRequest = defineRouteMiddleware((context) => {
  if (!latest || folder === '') return

  const { head } = context.locals.starlightRoute

  if (version === latest) {
    // The path of the page inside its version, with a single slash between the parts.
    const base = `${root}${folder}`
    const { pathname } = context.url
    const page = (pathname.startsWith(base) ? pathname.slice(base.length) : '')
      .replace(/\/+/g, '/')
      .replace(/^\//, '')
    const canonical = head.find(
      (entry) => entry.tag === 'link' && entry.attrs?.rel === 'canonical',
    )
    if (canonical?.attrs) {
      canonical.attrs.href = new URL(`${root}${page}`, origin).href
    }
    return
  }

  head.push({
    tag: 'meta',
    attrs: { name: 'robots', content: 'noindex, follow' },
  })
})
