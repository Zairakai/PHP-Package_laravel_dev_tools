// What every documentation site says about its package, read from composer.json and the assets: the name as it is written
// on the banner, where the repository lives, who made the package, and the banner of a page of another version.
// The generator of the site and the pages of a package both use it, so that the facts are written once.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

// The name of the package as it is written on its banner: the largest text of the SVG, then the title of the README.
const displayName = (root, manifest) => {
  const banner = join(root, 'assets/banner.svg')
  if (existsSync(banner)) {
    const texts = [
      ...readFileSync(banner, 'utf8').matchAll(
        /<text[^>]*font-size="(\d+)"[^>]*>([^<]+)</g,
      ),
    ].map((match) => ({
      size: Number(match[1]),
      text: match[2].trim(),
    }))
    const biggest = texts.sort((a, b) => b.size - a.size)[0]
    if (biggest) return biggest.text
  }
  return (
    /^# (.+)$/m.exec(readFileSync(join(root, 'README.md'), 'utf8'))?.[1] ??
    manifest.name
  )
}

/**
 * @param {string} root the root of the package (the folder of its composer.json)
 * @param {{ dataDir: string, latest?: string, siteRoot?: string, version?: string }} options
 */
export function readSite(
  root,
  { dataDir, latest = '', siteRoot = '/', version: given },
) {
  const manifest = readJson(join(root, 'composer.json'))
  // The version of the documentation: a released version, or "next" for the state of main (Composer has no version).
  const version = given ?? 'next'
  // What the site says about itself and that composer.json does not: the page the name of the author links to.
  const siteData = existsSync(join(dataDir, 'site.json'))
    ? readJson(join(dataDir, 'site.json'))
    : {}
  const repositoryUrl = String(
    manifest.support?.source ?? manifest.homepage ?? '',
  ).replace(/\.git$/, '')
  const host = /gitlab/i.test(repositoryUrl) ? 'GitLab' : 'GitHub'
  const platform = host === 'GitLab' ? '/-' : ''

  // A page of another version says so, and points to the latest one.
  let banner = ''
  if (latest && latest !== version) {
    const text =
      version === 'next'
        ? 'This is the documentation of the <strong>unreleased</strong> state of the package.'
        : `You are reading the documentation of <strong>${version}</strong>.`
    banner = `banner:\n  content: '${`${text} <a href="${siteRoot}">Go to the latest version (${latest})</a>.`.replaceAll("'", "''")}'\n`
  }

  // Who made the package, from composer.json. The email of the author is never published.
  const author = manifest.authors?.[0] ?? {}

  return {
    manifest,
    version,
    display: displayName(root, manifest),
    repositoryUrl,
    host,
    issuesUrl: manifest.support?.issues ?? `${repositoryUrl}${platform}/issues`,
    releasesUrl: `${repositoryUrl}${platform}/releases`,
    banner,
    site: {
      title: displayName(root, manifest),
      package: manifest.name,
      version,
      description: manifest.description,
      repository: repositoryUrl,
      host,
      issues: manifest.support?.issues ?? `${repositoryUrl}${platform}/issues`,
      registry: {
        label: 'Packagist',
        url: `https://packagist.org/packages/${manifest.name}`,
      },
      license: manifest.license ?? '',
      author: {
        name: author.name ?? '',
        url: siteData.author?.url ?? author.homepage ?? '',
      },
    },
  }
}
