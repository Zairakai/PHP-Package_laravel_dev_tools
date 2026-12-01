// The reference of the public API: one page per class, interface, trait and enum, read from src/ and written as pages
// for the site. The PHP is parsed here (php-parser): no PHP is needed for this part.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Engine } from 'php-parser'

const parser = new Engine({
  parser: { php8: true, extractDoc: true, suppressErrors: true },
  ast: { withPositions: true },
})

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)

    return statSync(path).isDirectory()
      ? walk(path)
      : path.endsWith('.php')
        ? [path]
        : []
  })

/**
 * @param {{ root: string, repository: string, blob: string }} options
 * @returns {Map<string, string>} the pages, by path inside the content of the site
 */
export function apiPages({ root, repository, blob }) {
  // GitLab puts a /-/ before blob, GitHub does not.
  const blobPath = repository.includes('gitlab') ? '/-/blob/' : '/blob/'

  // A docblock as { summary, description, tags }.
  function doc(node) {
    const comment = (node.leadingComments ?? [])
      .filter(
        (item) => item.kind === 'commentblock' && item.value.startsWith('/**'),
      )
      .at(-1)

    if (!comment) {
      return { summary: '', description: '', tags: [] }
    }

    const lines = comment.value
      .replace(/^\/\*\*|\*\/$/g, '')
      .split('\n')
      .map((line) => line.replace(/^\s*\* ?/, ''))
    const tags = []
    const text = []
    let current = null

    for (const line of lines) {
      const tag = /^@(\w+)\s*(.*)$/.exec(line)

      if (tag) {
        current = { name: tag[1], text: tag[2] }
        tags.push(current)
      } else if (current && '' !== line.trim()) {
        current.text += ` ${line.trim()}`
      } else if (!current && !/^\s*[=-]{3,}\s*$/.test(line)) {
        // A line of "=====" under a title is a separator of the source, not text of the page.
        text.push(line)
      }
    }

    const paragraphs = text
      .join('\n')
      .trim()
      .split(/\n\s*\n/)

    let summary = paragraphs[0] ?? ''
    let rest = paragraphs.slice(1)
    // A list that follows the first sentence without a blank line is part of the description, not of the summary.
    const listAt = summary.search(/\n\s*[-*] /)

    if (listAt > -1) {
      rest = [summary.slice(listAt + 1), ...rest]
      summary = summary.slice(0, listAt)
    }

    return {
      summary: summary.replace(/\n/g, ' ').trim(),
      description: rest.join('\n\n'),
      tags,
    }
  }

  function type(node) {
    if (!node) {
      return ''
    }

    const nullable = node.nullable ? '?' : ''

    switch (node.kind) {
      case 'uniontype':
        return node.types.map(type).join('|')
      case 'intersectiontype':
        return node.types.map(type).join('&')
      case 'typereference':
      case 'name':
        return nullable + String(node.raw ?? node.name)
      default:
        return nullable + String(node.name ?? node.raw ?? '')
    }
  }

  function value(node) {
    if (!node) {
      return ''
    }

    switch (node.kind) {
      case 'boolean':
      case 'number':
        return String(node.raw ?? node.value)
      case 'string':
        return node.isDoubleQuote ? `"${node.value}"` : `'${node.value}'`
      case 'nullkeyword':
        return 'null'
      case 'array':
        return `[${node.items.map((item) => (item.kind === 'entry' ? `${item.key ? `${value(item.key)} => ` : ''}${value(item.value)}` : value(item))).join(', ')}]`
      case 'staticlookup':
        return `${type(node.what)}::${node.offset?.name ?? ''}`
      case 'name':
        return String(node.name)
      case 'new':
        return `new ${type(node.what)}(${(node.arguments ?? []).map(value).join(', ')})`
      default:
        return String(node.raw ?? node.name ?? '…')
    }
  }

  const visibility = (node) =>
    node.visibility === 'private'
      ? 'private'
      : node.visibility === 'protected'
        ? 'protected'
        : 'public'

  function parameter(node) {
    const promoted = node.flags ? 'promoted ' : ''

    return {
      text: `${type(node.type) ? `${type(node.type)} ` : ''}${node.variadic ? '...' : ''}${node.byref ? '&' : ''}$${node.name.name ?? node.name}${node.value ? ` = ${value(node.value)}` : ''}`,
      name: String(node.name.name ?? node.name),
      promoted: Boolean(promoted),
    }
  }

  const classes = []

  function collect(node, namespace, file) {
    if (['class', 'interface', 'trait', 'enum'].includes(node.kind)) {
      const name = String(node.name.name ?? node.name)
      const info = {
        kind: node.kind,
        name,
        namespace,
        file,
        doc: doc(node),
        final: Boolean(node.isFinal),
        abstract: Boolean(node.isAbstract),
        readonly: Boolean(node.isReadonly),
        extends: node.extends
          ? Array.isArray(node.extends)
            ? node.extends.map(type).join(', ')
            : type(node.extends)
          : '',
        implements: (node.implements ?? []).map(type),
        constants: [],
        methods: [],
        line: node.loc?.start.line,
      }

      for (const member of node.body ?? []) {
        if (
          member.kind === 'classconstant' &&
          visibility(member) !== 'private'
        ) {
          for (const constant of member.constants) {
            info.constants.push({
              name: String(constant.name.name ?? constant.name),
              value: value(constant.value),
              doc: doc(member),
            })
          }
        } else if (
          member.kind === 'method' &&
          visibility(member) !== 'private'
        ) {
          const mdoc = doc(member)
          const params = member.arguments.map(parameter)

          info.methods.push({
            name: String(member.name.name ?? member.name),
            visibility: visibility(member),
            static: Boolean(member.isStatic),
            abstract: Boolean(member.isAbstract),
            params,
            returns: type(member.type),
            doc: mdoc,
            line: member.loc?.start.line,
          })
        }
      }

      classes.push(info)
    } else if (node.kind === 'namespace') {
      for (const child of node.children ?? []) {
        collect(child, String(node.name), file)
      }
    }
  }

  const sources = existsSync(join(root, 'src'))
    ? walk(join(root, 'src')).sort()
    : []

  for (const file of sources) {
    const ast = parser.parseCode(readFileSync(file, 'utf8'), file)

    for (const node of ast.children) {
      collect(node, '', file)
    }
  }

  const rel = (file) => file.slice(root.length + 1)
  const escape = (text) =>
    String(text)
      .replace(/\|/g, '\\|')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\{/g, '&#123;')
      .replace(/\}/g, '&#125;')
  const code = (text) => String(text).replace(/\|/g, '\\|')

  function tagParam(method, name) {
    const found = method.doc.tags.find(
      (tag) =>
        tag.name === 'param' && new RegExp(`\\$${name}\\b`).test(tag.text),
    )

    return found ? found.text.replace(/^.*?\$\w+\s*/, '') : ''
  }

  // The folder of the code that a class is in: one group of the menu for each.
  const GROUPS = {
    '': ['package', 'Package'],
    Composer: ['composer-plugin', 'Composer plugin'],
    'Console\\Commands': ['artisan-commands', 'Artisan commands'],
    Contracts: ['contracts', 'Contracts'],
    Rector: ['rector', 'Rector'],
    Services: ['services', 'Services'],
    'Services\\Spread': ['spread', 'Spread'],
    Traits: ['traits', 'Traits'],
    Update: ['update', 'Update'],
  }
  const groupOf = (info) => {
    const inside = info.namespace.split('\\').slice(2).join('\\')
    const key =
      Object.keys(GROUPS)
        .filter(
          (name) => inside === name || (name && inside.startsWith(`${name}\\`)),
        )
        .sort((x, y) => y.length - x.length)[0] ?? ''

    return { key, dir: GROUPS[key][0], label: GROUPS[key][1] }
  }
  const byShort = new Map(classes.map((item) => [item.name, item]))
  const shortOf = (name) => String(name).split('\\').pop()
  const pathOf = (info) => `${groupOf(info).dir}/${info.name.toLowerCase()}`
  const linkTo = (info) => `[${info.name}](../../${pathOf(info)}/)`
  const parentsOf = (info) =>
    [
      ...(info.extends ? String(info.extends).split(', ') : []),
      ...info.implements,
    ]
      .map((name) => byShort.get(shortOf(name)))
      .filter(Boolean)
  const sourceOf = new Map(
    classes.map((item) => [item, readFileSync(item.file, 'utf8')]),
  )
  for (const info of classes) {
    info.parents = parentsOf(info)
    info.implementedBy = []
    info.usedBy = []
  }
  for (const info of classes) {
    for (const parent of info.parents) {
      parent.implementedBy.push(info)
    }
  }
  for (const info of classes) {
    for (const other of classes) {
      if (
        other === info ||
        other.parents.includes(info) ||
        info.parents.includes(other)
      ) {
        continue
      }
      const text = sourceOf.get(other)
      const imported = text.includes(`use ${info.namespace}\\${info.name};`)
      const sameNamespace =
        other.namespace === info.namespace &&
        new RegExp(`\\b${info.name}\\b`).test(text)
      if (imported || sameNamespace) {
        info.usedBy.push(other)
      }
    }
  }
  const names = (list) => list.map(linkTo).join(', ')

  // What a method says when the interface that it implements says it better: the summary, the parameters and the result.
  const inherited = (info, method) => {
    for (const parent of info.parents) {
      const from = parent.methods.find((item) => item.name === method.name)
      if (from) {
        return { parent, from }
      }
    }

    return null
  }

  const pages = new Map()

  for (const info of classes.sort((a, b) =>
    `${a.namespace}\\${a.name}`.localeCompare(`${b.namespace}\\${b.name}`),
  )) {
    const full = info.namespace ? `${info.namespace}\\${info.name}` : info.name
    const lines = []
    const modifiers = [
      info.final ? 'final' : '',
      info.abstract ? 'abstract' : '',
      info.readonly ? 'readonly' : '',
      info.kind,
    ]
      .filter(Boolean)
      .join(' ')

    lines.push(
      '```php',
      `${modifiers} ${full}${info.extends ? ` extends ${info.extends}` : ''}${info.implements.length ? ` implements ${info.implements.join(', ')}` : ''}`,
      '```',
      '',
    )

    if (info.doc.summary) {
      lines.push(escape(info.doc.summary), '')
    }

    for (const parent of info.parents) {
      lines.push(
        `**${parent.kind === 'interface' ? 'Implements' : 'Extends'}** ${linkTo(parent)}${parent.doc.summary ? `: ${escape(parent.doc.summary)}` : ''}`,
        '',
      )
    }

    if (info.doc.description) {
      lines.push(info.doc.description.replace(/^( {4}.*)$/gm, '$1'), '')
    }

    if (info.implementedBy.length) {
      lines.push(`**Implemented by** ${names(info.implementedBy)}`, '')
    }

    if (info.usedBy.length) {
      lines.push(`**Used by** ${names(info.usedBy)}`, '')
    }

    if (repository) {
      lines.push(
        `Source: [${rel(info.file)}](${repository}${blobPath}${blob}/${rel(info.file)}#L${info.line ?? 1})`,
        '',
      )
    }

    if (info.constants.length) {
      lines.push(
        '## Constants',
        '',
        '| Name | Value | Description |',
        '| :--- | :--- | :--- |',
      )
      info.constants.forEach((constant) =>
        lines.push(
          `| \`${constant.name}\` | \`${code(constant.value)}\` | ${escape(constant.doc.summary)} |`,
        ),
      )
      lines.push('')
    }

    if (info.methods.length) {
      lines.push('## Methods', '')

      for (const method of info.methods) {
        const signature = `${method.visibility}${method.static ? ' static' : ''} function ${method.name}(${method.params.map((param) => param.text).join(', ')})${method.returns ? `: ${method.returns}` : ''}`

        lines.push(`### ${method.name}()`, '', '```php', signature, '```', '')

        const up = inherited(info, method)
        let borrowed = false
        const paramText = (param) => {
          const own = tagParam(method, param.name)
          const given = up ? tagParam(up.from, param.name) : ''
          if (!own && given) {
            borrowed = true
          }

          return own || given
        }
        const summary = method.doc.summary || up?.from.doc.summary || ''
        borrowed ||= !method.doc.summary && Boolean(up?.from.doc.summary)

        if (summary) {
          lines.push(escape(summary), '')
        }

        if (method.doc.description) {
          lines.push(method.doc.description, '')
        }

        if (method.params.some(paramText)) {
          lines.push('| Parameter | Description |', '| :--- | :--- |')
          method.params.forEach(
            (param) =>
              paramText(param) &&
              lines.push(
                `| \`$${param.name}\` | ${escape(paramText(param))} |`,
              ),
          )
          lines.push('')
        }

        const tagsOf = (m) =>
          m.doc.tags.filter((item) => ['return', 'throws'].includes(item.name))
        const upTags = up ? tagsOf(up.from) : []
        for (const tag of tagsOf(method)) {
          const longer = upTags.find(
            (item) =>
              item.name === tag.name &&
              item.text.startsWith(tag.text) &&
              item.text.length > tag.text.length,
          )
          if (longer) {
            borrowed = true
          }
          lines.push(
            `**${'return' === tag.name ? 'Returns' : 'Throws'}** ${escape((longer ?? tag).text)}`,
            '',
          )
        }

        if (borrowed && up) {
          lines.push(
            `_Described by ${up.parent.kind === 'interface' ? 'the interface' : 'the parent class'} ${linkTo(up.parent)}._`,
            '',
          )
        }
      }
    }

    // The constructor of a class with promoted properties documents them with @param: they are listed there.
    const summary = info.doc.summary
      ? info.doc.summary.replace(/\s+/g, ' ').slice(0, 200)
      : `Reference of ${info.kind} ${full}.`
    pages.set(
      `reference/${pathOf(info)}.md`,
      `---\ntitle: ${info.name}\ndescription: ${JSON.stringify(summary)}\nsidebar:\n  label: ${info.name}\n---\n\n${lines.join('\n')}\n`,
    )
  }

  // The page of the whole: the classes by folder of src/, each with what it says about itself.
  const INTRO = {
    package: 'The service provider of the package.',
    'composer-plugin':
      'The plugin that runs the setup after each `composer install` and `composer update`.',
    'artisan-commands': 'The commands that the package adds to Artisan.',
    contracts:
      'What the publication of the configuration needs to tell the user. The publisher does not depend on Laravel: the console of Artisan is one implementation.',
    rector:
      'The configuration of Rector that a project calls: `RectorBaseConfig::configure()`.',
    services:
      'What the setup and the commands do to a project: publish the configuration, merge the Composer scripts, check the files of the root against `config/dev-tools/`, write the code on several lines.',
    spread:
      'Writes on several lines what the handbook asks to spread: every array that is not empty, a call of more than two arguments and a function of more than two parameters. One class finds each kind of node (`SpreadEdits`), and `CodeSpreader` applies them.',
    traits: '',
    update:
      'The automatic updates of the projects: the audit of the security advisories, the update, the tag after an update and the cascade to the projects that use the package, through the API of GitLab.',
  }
  const order = Object.values(GROUPS).map(([dir, label]) => ({ dir, label }))
  const sections = order
    .map(({ dir, label }) => {
      const members = classes
        .filter((item) => groupOf(item).dir === dir)
        .sort((x, y) => x.name.localeCompare(y.name))

      if (!members.length) {
        return ''
      }

      const rows = members.map(
        (item) =>
          `| [${item.name}](${dir}/${item.name.toLowerCase()}/) | ${escape(item.doc.summary).replace(/\n/g, ' ')} |`,
      )

      return `## ${label}\n\n${INTRO[dir] ? `${INTRO[dir]}\n\n` : ''}| Class | What it is |\n| :--- | :--- |\n${rows.join('\n')}\n`
    })
    .filter(Boolean)

  pages.set(
    'reference/index.md',
    `---\ntitle: The classes\ndescription: The classes of the package, by folder of src/, with what each one is for.\nsidebar:\n  order: 0\n---\n\nThe classes of the package, by folder of \`src/\`. Each name leads to the page of the class, with what it implements and what uses it.\n\n${sections.join('\n')}`,
  )

  return pages
}
