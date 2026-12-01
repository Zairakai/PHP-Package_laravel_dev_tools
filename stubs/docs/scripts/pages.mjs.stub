// The pages that the sources of this package write by themselves: the reference of its classes, read from src/ (one page
// for each class, interface, trait and enum, grouped by folder), and an overview. The package can replace this file to
// write other pages: its default export receives { root, dataDir, site, banner, ... } and returns { pages, note }.
import { apiPages } from './api.mjs'

export default async ({ root, dataDir, site, banner }) => {
  const pages = new Map()
  const blob = site.version === 'next' ? 'main' : site.version

  for (const [path, text] of apiPages({
    root,
    repository: site.repository,
    blob,
    dataDir,
  })) {
    pages.set(path, banner ? text.replace('---\n', `---\n${banner}`) : text)
  }

  return { pages, note: `${pages.size} pages of reference` }
}
