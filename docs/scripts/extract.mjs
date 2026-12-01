// Reads the real configuration of the package and describes it: one row per setting (tool, name, value, what it does,
// why, link, file), then one Markdown page per tool and the home page. Nothing here is written by hand: the values come
// from the configuration files, what a setting does comes from the tool itself, and the reasons come from
// docs/data/reasons.json. A reason without a setting is reported, so the documentation cannot drift from the code.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { apiPages } from './api.mjs'
import { projectPages } from './project.mjs'

// A value longer than this is folded in its row.
const LONG = 60

const TITLES = {
  pint: 'Pint',
  phpstan: 'PHPStan',
  rector: 'Rector',
  phpinsights: 'PHP Insights',
  markdownlint: 'markdownlint',
}

// What the package publishes for each tool: the thin files to copy.
const STUBS = {
  pint: ['pint.json'],
  phpstan: ['phpstan.neon'],
  rector: ['rector.php'],
  phpinsights: ['phpinsights.php'],
  markdownlint: ['.markdownlint.json', '.markdownlintignore'],
}
// The package of each tool: a Composer package, or an npm package for markdownlint.
const TOOL_PACKAGE = {
  pint: 'laravel/pint',
  phpstan: 'phpstan/phpstan',
  rector: 'rector/rector',
  phpinsights: 'nunomaduro/phpinsights',
  markdownlint: 'markdownlint',
}
// How a thin file is highlighted in the page.
const LANGUAGE = {
  json: 'json',
  neon: 'yaml',
  php: 'php',
  '.markdownlint.json': 'json',
  '.markdownlintignore': 'text',
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const escapeHtml = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

// The plain block that a test or a build without Shiki uses.
export const plainHighlight = async (code) =>
  `<pre class="long-value"><code>${escapeHtml(code)}</code></pre>`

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

// The first sentences of a description that do not name a flag of the command line.
const withoutFlags = (text) =>
  text
    ? String(text)
        .split(/(?<=\.)\s+/)
        .filter((sentence) => !sentence.includes('--'))
        .join(' ') || null
    : null

// The first line of text of a README, for the rules of the plugins that have one.
const firstLine = (text) =>
  text
    .split('\n')
    .find(
      (line) => line.trim() && !line.startsWith('#') && !line.startsWith('```'),
    )
    ?.trim() ?? null

/**
 * Describes the package at `root`.
 *
 * @param {string} root the root of the package (the folder of its package.json)
 * @param {{ dataDir: string, highlight?: (code: string) => Promise<string>, latest?: string, siteRoot?: string, version?: string }} options
 * @returns {Promise<{ site: object, rows: object[], orphans: string[], pages: Map<string, string> }>}
 */
export async function extract(
  root,
  {
    dataDir,
    highlight = plainHighlight,
    latest = '',
    siteRoot = '/',
    version: given,
  },
) {
  const manifest = readJson(join(root, 'composer.json'))
  // The version of the documentation: a released version, or "next" for the state of main (Composer has no version).
  const version = given ?? 'next'
  const reasons = readJson(join(dataDir, 'reasons.json'))
  const intros = readJson(join(dataDir, 'intros.json'))
  const annotations = readJson(join(dataDir, 'annotations.json'))
  // What the documentation of a tool says about a setting, when the tool does not describe it itself (with its source).
  const descriptions = readJson(join(dataDir, 'descriptions.json'))
  // What the site says about itself and that composer.json does not: the page the name of the author links to.
  const siteData = existsSync(join(dataDir, 'site.json'))
    ? readJson(join(dataDir, 'site.json'))
    : {}
  const display = displayName(root, manifest)
  const repositoryUrl = String(
    manifest.support?.source ?? manifest.homepage ?? '',
  ).replace(/\.git$/, '')
  // GitLab puts /-/ before the paths of the project (issues, releases), GitHub does not.
  const host = repositoryUrl.includes('gitlab') ? 'GitLab' : 'GitHub'
  const projectPath = host === 'GitLab' ? '/-' : ''
  const origin = (file) => `${manifest.name}@${version} ${file}`

  // A path of the machine never goes in a page: a class of a package is shown by its name, a file by its path in the package.
  const shown = (key, value) => {
    if (typeof value !== 'string') return value
    return value.startsWith(`${root}/`) ? value.slice(root.length + 1) : value
  }
  const show = (value, space) => JSON.stringify(value, shown, space)

  // What the PHP tools say about themselves (the rules of Pint, the insights, the sets of Rector).
  // DOCS_DUMP is the result of docs/scripts/dump.php, made beforehand: for a machine where PHP is not next to Node.
  const dump = JSON.parse(
    process.env.DOCS_DUMP
      ? readFileSync(process.env.DOCS_DUMP, 'utf8')
      : execFileSync('php', [join(root, 'docs/scripts/dump.php'), root], {
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        }),
  )
  const requireFromDocs = createRequire(join(root, 'docs/package.json'))
  const neon = requireFromDocs('neon-js')
  const markdownlintRules = (
    await import(
      pathToFileURL(join(root, 'docs/node_modules/markdownlint/lib/rules.mjs'))
        .href
    )
  ).default
  // The version of each package that is installed, and its description.
  const installed = Object.fromEntries(
    (readJson(join(root, 'vendor/composer/installed.json')).packages ?? []).map(
      (item) => [item.name, item],
    ),
  )
  const shortName = (name) => String(name).split('\\').pop()

  const rows = []
  const add = (row) =>
    rows.push({
      ...row,
      key: `${row.tool}.${row.path}`,
      origin: origin(row.file),
      reason: null,
    })
  const flatten = (tool, value, path, file, describe) => {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      for (const [key, inner] of Object.entries(value))
        flatten(tool, inner, [...path, key], file, describe)
      return
    }
    add({ tool, path: path.join('.'), value, file, ...describe(path) })
  }

  // Pint: the preset, the options, then each rule (a rule of PHP-CS-Fixer) with its summary.
  // The configuration that a project receives: the base of php-dev-tools, then the layer of this package on top of it.
  const baseConfig = join(root, 'vendor/stanislas-poisson/php-dev-tools/config')
  const readBase = (file, read) =>
    existsSync(join(baseConfig, file)) ? read(join(baseConfig, file)) : {}
  const pintBase = readBase('pint.json', readJson)
  const pintOwn = readJson(join(root, 'config/pint.json'))
  const pintConfig = {
    ...pintBase,
    ...pintOwn,
    rules: { ...pintBase.rules, ...pintOwn.rules },
  }
  const { rules: pintRules = {}, ...pintOptions } = pintConfig
  for (const [option, value] of Object.entries(pintOptions)) {
    add({
      tool: 'pint',
      path: option,
      value,
      file: 'config/pint.json',
      description:
        option === 'preset'
          ? 'The set of rules that Pint starts from: the rules below are applied on top of it.'
          : null,
      url: 'https://laravel.com/docs/pint#configuring-pint',
    })
  }
  for (const [rule, value] of Object.entries(pintRules)) {
    const fixer = dump.fixers[rule]
    add({
      tool: 'pint',
      path: rule,
      value,
      file: 'config/pint.json',
      description: fixer?.summary ?? null,
      url: fixer
        ? `https://cs.symfony.com/doc/rules/${fixer.group}/${rule}.html`
        : 'https://cs.symfony.com/doc/rules/index.html',
    })
  }

  // PHPStan: the files it includes, and the parameters of the package.
  const readNeon = (file) =>
    neon.decode(readFileSync(file, 'utf8'), neon.OUTPUT_OBJECT)
  const phpstanBase = readBase('phpstan.neon', readNeon)
  const phpstanOwn = readNeon(join(root, 'config/phpstan.neon'))
  const phpstanParameters = {
    ...(phpstanBase.parameters ?? {}),
    ...(phpstanOwn.parameters ?? {}),
  }
  for (const [parameter, value] of Object.entries(phpstanParameters)) {
    add({
      tool: 'phpstan',
      path: parameter,
      value,
      file: 'config/phpstan.neon',
      description: null,
      url: `https://phpstan.org/config-reference#${parameter.toLowerCase()}`,
    })
  }

  // Rector: the sets that Rector::configure() turns on, read from the builder.
  for (const set of dump.rector.sets) {
    add({
      tool: 'rector',
      path: `sets.${set}`,
      label: set,
      value: true,
      file: 'src/Rector.php',
      description: null,
      url: 'https://getrector.com/documentation',
    })
  }
  add({
    tool: 'rector',
    path: 'cacheDirectory',
    value: dump.rector.cacheDirectory,
    file: 'src/Rector.php',
    description: null,
    url: 'https://getrector.com/documentation',
  })
  add({
    tool: 'rector',
    path: 'parallel',
    value: dump.rector.parallel,
    file: 'src/Rector.php',
    description: null,
    url: 'https://getrector.com/documentation',
  })

  // PHP Insights: the options, the insights that are removed or set, with the title that the tool gives them.
  const insights = dump.insights.config
  const described = dump.insights.described
  const insightUrl = (class_) =>
    described[class_]?.kind === 'fixer'
      ? `https://cs.symfony.com/doc/rules/index.html`
      : 'https://phpinsights.com/insights/code.html'
  for (const [option, value] of Object.entries(insights)) {
    if (['remove', 'config', 'add'].includes(option)) continue
    add({
      tool: 'phpinsights',
      path: option,
      value,
      file: 'config/phpinsights.php',
      description:
        option === 'exclude' ? null : (dump.insights.options[option] ?? null),
      url: 'https://phpinsights.com/get-started.html#configuration',
    })
  }
  for (const class_ of insights.remove ?? []) {
    add({
      tool: 'phpinsights',
      path: `remove.${shortName(class_)}`,
      label: shortName(class_),
      sub: class_,
      value: 'removed',
      file: 'config/phpinsights.php',
      description:
        described[class_]?.title ?? described[class_]?.summary ?? null,
      url: insightUrl(class_),
    })
  }
  for (const [class_, value] of Object.entries(insights.config ?? {})) {
    add({
      tool: 'phpinsights',
      path: `config.${shortName(class_)}`,
      label: shortName(class_),
      sub: class_,
      value,
      file: 'config/phpinsights.php',
      description:
        described[class_]?.title ?? described[class_]?.summary ?? null,
      url: insightUrl(class_),
    })
  }

  // markdownlint: the code of the rule, its name and what it checks.
  // The file of the package only extends the one of the base: the rules are the two files together, without "extends".
  const markdownlintRulesOfProject = Object.fromEntries(
    Object.entries({
      ...readBase('.markdownlint.json', readJson),
      ...readJson(join(root, 'config/.markdownlint.json')),
    }).filter(([code]) => code !== 'extends'),
  )
  for (const [code, value] of Object.entries(markdownlintRulesOfProject)) {
    const rule = markdownlintRules.find((item) => item.names.includes(code))
    add({
      tool: 'markdownlint',
      path: code,
      label: rule
        ? `${rule.names[0]} (${rule.names[1] ?? ''})`.replace(' ()', '')
        : code,
      value,
      file: 'config/.markdownlint.json',
      description: rule
        ? `${rule.description}${rule.tags?.length ? ` (${rule.tags.join(', ')})` : ''}`
        : null,
      url: rule
        ? `https://github.com/DavidAnson/markdownlint/blob/main/doc/${rule.names[0].toLowerCase()}.md`
        : null,
    })
  }

  // The sets of Rector are groups of rules on a topic (the documentation of Rector); the others come from descriptions.json.
  for (const row of rows) {
    if (row.description) continue
    if (row.tool === 'rector' && row.path.startsWith('sets.')) {
      row.description =
        row.label === 'php-version-based'
          ? 'The sets that upgrade the code to the version of PHP of the project (`withPhpSets()`).'
          : `A prepared set of Rector: a group of ${dump.rector.rules?.[row.label]?.length ?? ''} rules that focus on one topic (${row.label.replaceAll('-', ' ')}). It enables every rule of the set at once, and they are listed below.`
      row.url = 'https://getrector.com/documentation/set-lists'
      row.fromDocs = true
    } else if (descriptions[row.key]) {
      row.description = descriptions[row.key].description
      row.url = descriptions[row.key].url ?? row.url
      row.fromDocs = true
    }
  }

  // A reason goes on the row that wins: the last one that applies to every file (a rule is set by the presets of the
  // plugins, then by the package). A reason for a layer that targets some files is written "tool.rule [files]".
  const claimed = new Set()
  for (const [key, reason] of Object.entries(reasons)) {
    const scoped = /^(.*) \[(.*)\]$/.exec(key)
    const candidates = scoped
      ? rows.filter((row) => row.key === scoped[1] && row.scope === scoped[2])
      : rows.filter(
          (row) => row.key === key && (!row.scope || row.scope === '*'),
        )
    const target = candidates.at(-1)
    if (target) {
      target.reason = reason
      claimed.add(key)
    }
  }
  const orphans = Object.keys(reasons).filter((key) => !claimed.has(key))

  // A long value is shown as JSONC. When the package names the groups a list is made of (annotations.json), each group
  // gets a comment: the structure is in the code, it is not guessed from the text of the file.
  const jsonc = (value, flat, depth = 0) => {
    const pad = '  '.repeat(depth + 1)
    const close = '  '.repeat(depth)
    if (Array.isArray(value)) {
      if (value.length === 0) return '[]'
      if (
        flat &&
        JSON.stringify(value) ===
          JSON.stringify(flat.flatMap(([, items]) => items))
      ) {
        const lines = []
        for (const [name, items] of flat) {
          items.forEach((item, index) =>
            lines.push(
              `${index === 0 ? `${pad}// ${name} (${items.length})\n` : ''}${pad}${JSON.stringify(item)}`,
            ),
          )
        }
        return `[\n${lines.join(',\n')}\n${close}]`
      }
      return `[\n${value.map((item) => pad + jsonc(item, flat, depth + 1)).join(',\n')}\n${close}]`
    }
    if (value !== null && typeof value === 'object') {
      const entries = Object.entries(value)
      if (entries.length === 0) return '{}'
      return `{\n${entries.map(([key, item]) => `${pad}${JSON.stringify(key)}: ${jsonc(item, flat, depth + 1)}`).join(',\n')}\n${close}}`
    }
    return JSON.stringify(value)
  }
  for (const row of rows) {
    const text = show(row.value)
    if (text.length <= LONG) continue
    const note = annotations[row.key]
    const exported = note
      ? (await import(pathToFileURL(join(root, note.module)).href))[note.groups]
      : null
    // An older version without the export gets the list without the comments of the groups.
    const groups = exported ? Object.entries(exported) : null
    row.html = await highlight(jsonc(JSON.parse(text), groups))
  }

  const folded = (row) => {
    const name = escapeHtml(row.label ?? row.path)
    const value = row.value
    const hint = Array.isArray(value)
      ? `${value.length} items`
      : value !== null && typeof value === 'object'
        ? `${Object.keys(value).length} keys`
        : `${String(value).length} characters`
    return `<details><summary aria-label="Show the value of ${name}, ${hint}">${hint}</summary>${row.html}</details>`
  }
  // The table of the settings is raw HTML: Markdown would collapse the indentation of a value and turn its quotes into
  // typographic ones. No blank line inside, or the block ends.
  const html = (text) =>
    escapeHtml(text ?? '').replace(/`([^`]+)`/g, '<code>$1</code>')
  const inline = (text) => String(text).replace(/\s+/g, ' ')

  // A page of another version says so, and points to the latest one.
  const bannerFor = () => {
    if (!latest || latest === version) return ''
    const text =
      version === 'next'
        ? 'This is the documentation of the <strong>unreleased</strong> state of the package.'
        : `You are reading the documentation of <strong>${version}</strong>.`
    return `banner:\n  content: '${`${text} <a href="${siteRoot}">Go to the latest version (${latest})</a>.`.replaceAll("'", "''")}'\n`
  }

  // The package behind a tool: its name, the installed version and its description.
  const dependencyOf = (tool) => {
    const name = TOOL_PACKAGE[tool]
    const composerPackage = installed[name]
    if (composerPackage) {
      return {
        name,
        version: String(composerPackage.version).replace(/^v/, ''),
        description: composerPackage.description,
      }
    }
    const npmPackage = readJson(
      join(root, 'docs/node_modules', name, 'package.json'),
    )
    return {
      name: npmPackage.name,
      version: npmPackage.version,
      description: npmPackage.description,
    }
  }
  // How a project uses the base of each tool (the table of the principle in the README of the package).
  // The section of the guide "Changing the base" that each tool has.
  const CHANGING = {
    pint: 'pint-and-phpunit',
    phpstan: 'phpstan',
    rector: 'rector',
    phpinsights: 'php-insights',
    markdownlint: 'markdownlint',
  }

  const HOW = {
    pint: 'Pint cannot extend another file, so the `pint.json` of a project is complete: it is generated once from the rules of `php-dev-tools` and the Laravel layer of this package, then the project edits it.',
    phpstan:
      '`config/dev-tools/phpstan.neon` includes `config/library.neon` (packages) or `config/app.neon` (applications), and the baseline, then sets the paths of the project.',
    rector:
      '`config/dev-tools/rector.php` calls `RectorBaseConfig::configure()` with the root of the project.',
    phpinsights:
      '`config/dev-tools/phpinsights.php` starts from `config/phpinsights.php` of this package, then adds the overrides of the project.',
    markdownlint:
      '`config/dev-tools/.markdownlint.json` extends the one of this package. `.markdownlint.json` at the root is thin: it extends the one of `config/dev-tools/`. `.markdownlintignore` is the only file of the tool at the root, because an ignore file cannot extend another.',
  }
  const BASE = {
    pint: 'config/pint.json',
    phpstan: 'config/phpstan.neon',
    rector: 'RectorBaseConfig::configure()',
    phpinsights: 'config/phpinsights.php',
    markdownlint: 'config/.markdownlint.json',
  }

  const pages = new Map()
  const toolNames = Object.keys(TITLES)
  for (const [tool, title] of Object.entries(TITLES)) {
    const all = rows.filter((row) => row.tool === tool)
    const own = all.filter((row) => !row.compat)
    const compat = all.filter((row) => row.compat)
    // The id of the heading of a setting: unique in the page (a rule can be set by several layers).
    const seen = new Map()
    const idOf = (row) => {
      const base = String(row.path)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
      const count = (seen.get(base) ?? 0) + 1
      seen.set(base, count)
      return count === 1 ? base : `${base}-${count}`
    }
    const lines = own.map((row) => {
      const text = show(row.value)
      const value =
        text.length > LONG ? folded(row) : `<code>${html(text)}</code>`
      const name = html(row.label ?? row.path).replace(/<\/?code>/g, '')
      const heading = row.url
        ? `<a href="${row.url}" target="_blank" rel="noopener"><code>${name}</code><span class="sr-only" data-pagefind-ignore> (opens in a new tab)</span></a>`
        : `<code>${name}</code>`
      // The scope stays out of the heading: the search lists the heading as the title of the result.
      const scope = row.sub
        ? `<small>${html(row.sub)}</small>`
        : row.scope && row.scope !== '*'
          ? `<small>in ${html(row.scope)}</small>`
          : ''
      return `<tr><td><h3 id="${idOf(row)}" class="setting-name">${heading}</h3>${scope}</td><td>${html(row.description)}</td><td>${value}</td><td>${html(row.reason)}</td></tr>`
    })
    const described = own.filter((row) => row.description).length
    const reasoned = own.filter((row) => row.reason).length

    const dependency = dependencyOf(tool)
    const stubBlocks = STUBS[tool]
      .map((file) => {
        const path = join(root, 'stubs', file)
        if (!existsSync(path)) return ''
        const language =
          LANGUAGE[file] ?? LANGUAGE[file.split('.').pop()] ?? 'text'
        return `**\`${file}\`**, published in \`config/dev-tools/\`:\n\n\`\`\`${language}\n${readFileSync(path, 'utf8').trim()}\n\`\`\`\n`
      })
      .join('\n')
    let structure = ''
    if (tool === 'phpstan') {
      structure = `## What it includes\n\n${Object.values(
        phpstanOwn.includes ?? {},
      )
        .map((name) => `- \`${name}\``)
        .join(
          '\n',
        )}\n\nThe parameters below are added to the ones of these files.\n\n`
    } else if (tool === 'pint') {
      structure = `## The preset\n\nThe rules below are applied on top of the \`${pintConfig.preset}\` preset of Pint.\n\n`
    }
    // The rules of the sets of Rector, each with what it says about itself (read by docs/scripts/dump.php).
    const kebab = (name) =>
      String(name)
        .split('\\')
        .pop()
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
        .toLowerCase()
    let ruleSections = ''
    if (tool === 'rector') {
      const sets = Object.entries(dump.rector.rules ?? {})
      const sections = sets.map(([set, list]) => {
        const name = set.replaceAll('-', ' ')
        const ruleRows = list
          .map((item) => {
            const short = item.class.split('\\').pop()
            return `<tr><td><h4 id="${idOf({ path: `rule-${kebab(short)}` })}" class="setting-name"><a href="https://getrector.com/rule-detail/${kebab(short)}" target="_blank" rel="noopener"><code>${short}</code><span class="sr-only" data-pagefind-ignore> (opens in a new tab)</span></a></h4></td><td>${html(item.description)}</td></tr>`
          })
          .join('\n')
        return `<div class="rules-set">\n<h3 id="rules-${set}">${name} (${list.length} rules)</h3>\n<details><summary aria-label="Show the ${list.length} rules of the set ${name}">${list.length} rules</summary>\n<div class="rules">\n<table>\n<caption class="sr-only">The rules of the set ${name}</caption>\n<thead><tr><th>Rule</th><th>What it does</th></tr></thead>\n<tbody>\n${ruleRows}\n</tbody>\n</table>\n</div>\n</details>\n</div>\n`
      })
      ruleSections = `\n## The rules of the sets\n\nThe sets above turn on these rules. Each one says what it does itself, and links to its page on the site of Rector. The rules that upgrade the code to a version of PHP depend on the version of the project: they are not listed.\n\n${sections.join('\n')}`
    }
    const explained =
      described === 0
        ? 'The tool describes none of them: each line links to its documentation'
        : own.some((row) => row.fromDocs)
          ? `${described - own.filter((row) => row.fromDocs).length} are explained by the tool itself and ${own.filter((row) => row.fromDocs).length} by its documentation`
          : `${described} ${described === 1 ? 'is' : 'are'} explained by the tool itself`
    const header = `${dependency.description ? `> ${dependency.name} ${dependency.version}: ${dependency.description}\n\n` : ''}${intros[tool]?.about ?? ''}

${CHANGING[tool] ? `:::tip[Changing a rule for one project]\nThe rules below are the base. To change one in a project, see [Changing the base](../../guides/changing-the-base/#${CHANGING[tool]}).\n:::\n\n` : ''}## Use it in a project

${HOW[tool]} The package publishes the configuration of a project in \`config/dev-tools/\` (\`dev-tools:publish\`), from these files:

${stubBlocks}
${structure}## The settings

${own.length} settings${compat.length ? ` (and ${compat.length} rules that Prettier makes useless, at the end of the page)` : ''}, in the base that a project receives. ${explained}. ${reasoned === 0 ? 'None carries a reason of the package yet.' : `${reasoned} ${reasoned === 1 ? 'carries' : 'carry'} the reason why the package chose it.`}

| Column | Meaning |
| :--- | :--- |
| Setting | The name in the configuration, linked to the documentation of the tool |
| What it does | The description given by the tool |
| Value | What this package sets. A long value is folded: open it to read it all |
| Why | The reason of the package, when it differs from the default of the tool |

`
    const rules = compat.length
      ? `\n## Rules switched off for Prettier\n\n${compat.length} rules of ESLint and of its plugins are turned off by \`eslint-config-prettier\`, because Prettier formats the code. They are not choices of this package.\n\n<details>\n<summary>The ${compat.length} rules</summary>\n\n${compat
          .map(
            (row) =>
              `- \`${row.path}\`${row.description ? `: ${inline(row.description)}` : ''}`,
          )
          .join('\n')}\n\n</details>\n`
      : ''
    pages.set(
      `tools/${tool}.md`,
      `---
title: ${title} settings
sidebar:
  label: ${title}
  order: ${toolNames.indexOf(tool) + 1}
tableOfContents:
  minHeadingLevel: 2
  maxHeadingLevel: 2
description: Every ${title} setting of ${manifest.name} ${version}, what it does, its value, the reason for it and the file that sets it.
${bannerFor()}---

${header}<div class="settings">
<table>
<caption class="sr-only">${title} settings of ${manifest.name}</caption>
<thead><tr><th>Setting</th><th>What it does</th><th>Value</th><th>Why</th></tr></thead>
<tbody>
${lines.join('\n')}
</tbody>
</table>
</div>
${ruleSections}${rules}`,
    )
  }

  const toolRows = Object.entries(TITLES)
    .map(
      ([tool, title]) =>
        `| [${title}](tools/${tool}/) | \`${BASE[tool]}\` | ${rows.filter((row) => row.tool === tool && !row.compat).length} |`,
    )
    .join('\n')
  pages.set(
    'index.md',
    `---
title: The settings of the quality tools
description: What ${manifest.name} sets for Pint, PHPStan, Rector, PHP Insights and markdownlint, what each setting does and why.
${bannerFor()}---

![${display}](../../assets/banner.png)

${manifest.description}

## The idea

A project does not copy the rules of its tools. It configures each tool in \`config/dev-tools/\`, in a file that **extends** the rules of the installed version, so the rules are always the ones of this package and the project only writes what is its own.

This site is the reference of those rules. For each tool, it lists every setting of the base with:

- its **value**, read from the real configuration file, so the page cannot drift from the code;
- **what it does**, as the tool itself describes it;
- **why** the package chose it, written next to the configuration in the package;
- the **file** that sets it, and a link to the documentation of the tool.

## The guides

- [Changing the base](guides/changing-the-base/): how a project changes the rules of the tools without copying them.

## The tools

| Tool | Base | Settings |
| :--- | :--- | :--- |
${toolRows}

## The project

- [Install and setup](project/install/): the requirements and what the Composer plugin sets up.
- [Makefile targets](project/make/), [Git hooks](project/hooks/) and [GitLab CI](project/ci/): what the package adds to a project besides the configuration of the tools.

## Install

\`\`\`bash
composer require --dev ${manifest.name}
\`\`\`

Requires PHP ${String(manifest.require?.php ?? '').replace('>=', '')} or later. This is the documentation of version **${version}**.

## Links

- [Source code on ${host}](${repositoryUrl})
- [The package on Packagist](https://packagist.org/packages/${manifest.name})
- [Releases](${repositoryUrl}${projectPath}/releases)
- [Report a problem](${manifest.support?.issues ?? `${repositoryUrl}${projectPath}/issues`})
`,
  )

  // What the package adds to a project besides the configuration: the Makefile targets, the Git hooks, the CI jobs.
  for (const [path, text] of projectPages(root, {
    name: manifest.name,
    banner: bannerFor(),
  })) {
    pages.set(path, text)
  }

  // The reference of the API, read from src/.
  const blob = version === 'next' ? 'main' : version
  for (const [path, text] of apiPages({
    root,
    repository: repositoryUrl,
    blob,
  })) {
    pages.set(
      path,
      bannerFor() ? text.replace('---\n', `---\n${bannerFor()}`) : text,
    )
  }

  // The guard: a page with a path of the machine is a bug, not a result.
  for (const [name, text] of pages) {
    if (text.includes(`${root}/`) || text.includes('/home/')) {
      throw new Error(`a path of the machine is in ${name}`)
    }
  }

  // Who made the package, from composer.json. The email of the author is never published.
  const author = manifest.authors?.[0] ?? {}

  return {
    site: {
      title: display,
      package: manifest.name,
      version,
      description: manifest.description,
      repository: repositoryUrl,
      host,
      issues:
        manifest.support?.issues ?? `${repositoryUrl}${projectPath}/issues`,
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
    rows,
    orphans,
    pages,
  }
}
