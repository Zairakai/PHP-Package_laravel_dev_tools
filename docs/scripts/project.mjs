// The pages about what the package adds to a project besides the configuration of the tools: the Makefile targets, the Git
// hooks and the jobs of the GitLab CI templates. Each one is read from the real files of the package, so that the pages
// cannot drift from them.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const escapeHtml = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
// The text of a Makefile or of a pipeline may hold a symbol: the pages have none.
const plain = (text) =>
  text
    .replace(/[\u{1F300}-\u{1FAFF}☀-➿️]/gu, '')
    .replace(new RegExp('[\\u2014\\u2013]+', 'g'), ' ')
    .replace(/\s+/g, ' ')
    .trim()
const code = (text) => escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>')

const table = (caption, heads, rows) =>
  `<div class="settings">\n<table>\n<caption class="sr-only">${caption}</caption>\n<thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead>\n<tbody>\n${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('\n')}\n</tbody>\n</table>\n</div>\n`

const page = ({ title, order, description, banner, body }) =>
  `---\ntitle: ${title}\nsidebar:\n  label: ${title}\n  order: ${order}\ntableOfContents:\n  minHeadingLevel: 2\n  maxHeadingLevel: 2\ndescription: ${description}\n${banner}---\n\n${body}`

// MAKEFILE TARGETS
// ================
const makePage = (root) => {
  const dir = join(root, 'tools/make')
  const groups = []
  const byTitle = new Map()
  const open = (title, file) => {
    if (!byTitle.has(title)) {
      const group = { title, file, targets: [] }
      byTitle.set(title, group)
      groups.push(group)
    }
    return byTitle.get(title)
  }
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.mk'))
    .sort()) {
    let group = null
    for (const line of readFileSync(join(dir, file), 'utf8').split('\n')) {
      const heading = /^##\s*(.+?)\s*$/.exec(line)
      if (heading && !/^[\w.-]+:/.test(line)) {
        group = open(plain(heading[1]), file)
        continue
      }
      const target = /^([A-Za-z0-9_.-]+):{1,2}(?!=)[^#=\n]*##\s*(.+)$/.exec(
        line,
      )
      if (target) {
        if (!group || group.files?.at(-1) !== file) {
          group =
            group && group.file === file
              ? group
              : open(
                  file
                    .replace(/\.mk$/, '')
                    .replace(/^./, (c) => c.toUpperCase()),
                  file,
                )
        }
        group.targets.push([target[1], target[2].trim(), file])
      }
    }
  }
  const sections = groups
    .filter((g) => g.targets.length > 0)
    .map(
      (g) =>
        `## ${g.title}\n\n${table(
          `The targets of ${g.title}`,
          ['Target', 'What it does', 'File'],
          g.targets.map(([name, text, file]) => [
            `<code>make ${escapeHtml(name)}</code>`,
            code(text),
            `<code>tools/make/${file}</code>`,
          ]),
        )}`,
    )
  return { sections, count: groups.reduce((n, g) => n + g.targets.length, 0) }
}

// GIT HOOKS
// ================
const hooksPage = (root) => {
  const dir = join(root, 'stubs/githooks')
  return readdirSync(dir)
    .sort()
    .map((name) => {
      const header = []
      for (const line of readFileSync(join(dir, name), 'utf8')
        .split('\n')
        .slice(1)) {
        if (!line.startsWith('#')) break
        header.push(line.replace(/^# ?/, ''))
      }
      const text = header.join('\n').trim()
      return `## ${name}\n\nRead in place from \`stubs/githooks/${name}\` by Git (\`core.hooksPath\`, set by \`make install-hooks\`). What its own header says:\n\n\`\`\`text\n${text}\n\`\`\`\n`
    })
}

// GITLAB CI
// ================
const ciPage = (root) => {
  const dir = join(root, '.gitlab/ci')
  const files = readdirSync(dir)
    .filter((f) => /^pipeline-.+\.yml$/.test(f))
    .sort()
  const skipped = new Set([
    'include',
    'variables',
    'stages',
    'default',
    'workflow',
  ])
  const sections = []
  for (const file of files) {
    const jobs = []
    let comment = []
    let current = null
    let inScript = false
    for (const line of readFileSync(join(dir, file), 'utf8').split('\n')) {
      if (/^#\s*=+\s*$/.test(line)) {
        comment = []
        continue
      }
      const note = /^#\s?(.*)$/.exec(line)
      if (note) {
        comment.push(note[1])
        continue
      }
      const key = /^([A-Za-z0-9_.:-]+):\s*$/.exec(line)
      if (key) {
        current =
          key[1].startsWith('.') || skipped.has(key[1])
            ? null
            : {
                name: key[1],
                stage: '',
                note: plain(comment.join(' ')),
                runs: '',
              }
        if (current) jobs.push(current)
        comment = []
        continue
      }
      const stage = /^ {2}stage:\s*(\S+)/.exec(line)
      if (stage && current && !current.stage) current.stage = stage[1]
      const run = /^ {4}- (?!\|)(.+)$/.exec(line)
      if (run && current && !current.runs && inScript)
        current.runs = run[1].trim()
      inScript = /^ {2}script:/.test(line) || (inScript && /^ {4}/.test(line))
      if (line.trim() === '') comment = []
    }
    if (jobs.length > 0) sections.push({ file, jobs })
  }
  return sections.map(
    ({ file, jobs }) =>
      `## ${file
        .replace('pipeline-', '')
        .replace('.yml', '')
        .replace(/-/g, ' ')
        .replace(/^./, (c) => c.toUpperCase())
        .replace(
          /^Php\b/,
          'PHP',
        )}\n\nThe jobs of \`.gitlab/ci/${file}\`:\n\n${table(
        `The jobs of ${file}`,
        ['Job', 'Stage', 'What it says, or what it runs'],
        jobs.map((j) => [
          `<code>${escapeHtml(j.name)}</code>`,
          j.stage ? `<code>${escapeHtml(j.stage)}</code>` : '',
          j.note
            ? code(j.note)
            : j.runs
              ? `<code>${escapeHtml(j.runs)}</code>`
              : '',
        ]),
      )}`,
  )
}

// INSTALL AND SETUP
// ================
// The page is written by hand (docs/data/project/install.md).
const installPage = (root, banner) => {
  const text = readFileSync(join(root, 'docs/data/project/install.md'), 'utf8')
  // The banner of a page of another version goes in its front matter.
  return banner ? text.replace(/\n---\n/, `\n${banner}---\n`) : text
}

export const projectPages = (root, { name, banner }) => {
  const pages = new Map()
  pages.set('project/install.md', installPage(root, banner))
  const make = makePage(root)
  pages.set(
    'project/make.md',
    page({
      title: 'Makefile targets',
      order: 1,
      description: `The make targets that ${name} gives to a project, as make help lists them.`,
      banner,
      body: `The Makefile of a project includes the targets of the package. Run \`make help\` to list them. ${make.count} targets, read from \`tools/make/\`.\n\n${make.sections.join('\n')}`,
    }),
  )
  pages.set(
    'project/hooks.md',
    page({
      title: 'Git hooks',
      order: 2,
      description: `The Git hooks that ${name} installs, and what each one checks.`,
      banner,
      body: `\`make install-hooks\` points Git at these hooks. They are bypassed in an emergency with \`git commit --no-verify\` (or \`git push --no-verify\`).\n\n${hooksPage(root).join('\n')}`,
    }),
  )
  if (existsSync(join(root, '.gitlab/ci'))) {
    pages.set(
      'project/ci.md',
      page({
        title: 'GitLab CI',
        order: 3,
        description: `The jobs of the GitLab CI pipeline templates of ${name}.`,
        banner,
        body: `A project includes a pipeline template (package, application or full-stack) in its \`.gitlab-ci.yml\`. There is one file for each kind of project. Each job below says what its own comment in the file says.\n\n${ciPage(root).join('\n')}`,
      }),
    )
  }
  return pages
}
