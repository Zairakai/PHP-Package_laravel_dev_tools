<?php

declare(strict_types=1);

// Reads what the PHP tools of the package say about their own settings, and prints it as JSON for the generator of the
// documentation (docs/scripts/extract.mjs): the summary of each rule of Pint, the title of each insight, and the sets
// of Rector that the package turns on.
//
//   php docs/scripts/dump.php <root of the package>

use PhpCsFixer\Fixer\FixerInterface;
use PhpCsFixer\FixerFactory;
use StanislasPoisson\DevTools\Rector;

$root = rtrim($argv[1] ?? dirname(__DIR__, 2), '/');

/**
 * What PHP Insights says about its options: the comment above each one in the example of configuration that it ships
 * (stubs/config.php). The first paragraph of the comment, by the key of the option.
 *
 * @return array<string, string>
 */
function insightsOptions(string $root): array
{
    $file = $root . '/vendor/nunomaduro/phpinsights/stubs/config.php';

    if (! is_file($file)) {
        return [];
    }

    preg_match_all(
        "/\\/\\*\\R\\s*\\|-+\\R\\s*\\| [^\\n]+\\R\\s*\\|-+\\R\\s*\\|\\R(?<body>.*?)\\*\\/\\s*'(?<key>[a-z-]+)'/s",
        (string) file_get_contents($file),
        $blocks,
        PREG_SET_ORDER,
    );
    $options = [];

    foreach ($blocks as $block) {
        $paragraph = [];

        foreach (preg_split('/\\R/', $block['body']) ?: [] as $line) {
            $text = trim((string) preg_replace('/^\\s*\\|/', '', $line));

            if ('' === $text) {
                break;
            }

            $paragraph[] = $text;
        }

        $options[$block['key']] = implode(' ', $paragraph);
    }

    return $options;
}

/**
 * The rules of the prepared sets of Rector, with what each rule says about itself (its definition). The sets of the
 * levels list their rules in a constant, the others in the file of the set.
 *
 * @param list<string> $sets the names of the sets that the package turns on
 *
 * @return array<string, list<array{class: string, description: string|null}>>
 */
function rectorRules(string $root, array $sets): array
{
    $levels = [
        'dead-code'        => 'Rector\\Config\\Level\\DeadCodeLevel',
        'code-quality'     => 'Rector\\Config\\Level\\CodeQualityLevel',
        'coding-style'     => 'Rector\\Config\\Level\\CodingStyleLevel',
        'type-declaration' => 'Rector\\Config\\Level\\TypeDeclarationLevel',
    ];
    $result = [];

    foreach ($sets as $set) {
        $classes = [];

        if (isset($levels[$set])) {
            $classes = [...constant($levels[$set] . '::RULES'), ...array_keys(
                defined($levels[$set] . '::RULES_WITH_CONFIGURATION') ? constant($levels[$set] . '::RULES_WITH_CONFIGURATION') : [],
            )];
        }
        elseif (is_file($file = $root . '/vendor/rector/rector/config/set/' . $set . '.php')) {
            $source = (string) file_get_contents($file);
            preg_match_all('/^use ([\\w\\\\]+);$/m', $source, $uses);
            $imports = [];

            foreach ($uses[1] as $fullName) {
                $imports[substr(strrchr('\\' . $fullName, '\\'), 1)] = $fullName;
            }

            preg_match_all('/(\\w+)::class/', $source, $names);
            $classes = array_values(array_filter(array_map(static fn (string $name): ?string => $imports[$name] ?? null, $names[1])));
        }

        foreach ($classes as $class) {
            try {
                $description = (new ReflectionClass($class))->newInstanceWithoutConstructor()->getRuleDefinition()->getDescription();
            }
            catch (Throwable) {
                $description = null;
            }

            $result[$set][] = ['class' => $class, 'description' => $description];
        }
    }

    return $result;
}

/**
 * What a sniff says about itself: the documentation that PHP_CodeSniffer ships for its own sniffs (an XML file), or the
 * one of the Slevomat Coding Standard (the files of doc/).
 */
function sniffSummary(string $class, string $root): ?string
{
    $parts = explode('\\', $class);
    $name  = preg_replace('/Sniff$/', '', end($parts));

    if ('PHP_CodeSniffer' === $parts[0] && 'Standards' === ($parts[1] ?? '')) {
        $path = $root . '/vendor/squizlabs/php_codesniffer/src/Standards/' . $parts[2] . '/Docs/' . $parts[4]
            . '/' . $name . 'Standard.xml';

        if (! is_file($path)) {
            return null;
        }

        $standard = simplexml_load_file($path)?->standard;

        return null === $standard ? null : trim((string) preg_replace('/\s+/', ' ', (string) $standard));
    }

    if ('SlevomatCodingStandard' === $parts[0]) {
        $code = 'SlevomatCodingStandard.' . $parts[2] . '.' . $name;

        foreach (glob($root . '/vendor/slevomat/coding-standard/doc/*.md') ?: [] as $file) {
            if (preg_match('/^#### ' . preg_quote($code, '/') . '[^\n]*(?:\R####[^\n]*)*\R\R(?<text>[^\n]+)/m', (string) file_get_contents($file), $found)) {
                // Plain text: no link, no list marker. Then the first sentence: the rest lists the settings of the sniff.
                $text = (string) preg_replace(['/\[([^\]]+)\]\([^)]*\)/', '/^[*-]\s+/'], ['$1', ''], $found['text']);
                preg_match('/^.*?\.(?=\s|$)/', $text, $sentence);

                return trim($sentence[0] ?? $text);
            }
        }
    }

    return null;
}

require $root . '/vendor/autoload.php';

// PHP_CodeSniffer loads its own classes: the sniffs of PHP Insights need it.
if (is_file($root . '/vendor/squizlabs/php_codesniffer/autoload.php')) {
    require_once $root . '/vendor/squizlabs/php_codesniffer/autoload.php';
}

// A path of the machine never goes in the output.
$relative = static fn (string $path): string => str_starts_with($path, $root . '/')
    ? substr($path, strlen($root) + 1)
    : $path;

// 1. The rules of Pint are the fixers of PHP-CS-Fixer: a name, a summary and a group (the folder of the class).
$factory = new FixerFactory();
$factory->registerBuiltInFixers();
$fixers = [];

foreach ($factory->getFixers() as $fixer) {
    $namespace                 = explode('\\', $fixer::class);
    $fixers[$fixer->getName()] = [
        'summary' => $fixer->getDefinition()->getSummary(),
        'group'   => strtolower((string) preg_replace('/(?<!^)[A-Z]/', '_$0', $namespace[count($namespace) - 2])),
        'class'   => $fixer::class,
    ];
}

// 2. The insights that the package removes or sets: a title when the class has one.
$insights = require $root . '/config/phpinsights.php';
$classes  = array_merge(
    array_values(array_filter($insights['remove'] ?? [], is_string(...))),
    array_keys($insights['add'] ?? []),
    array_keys($insights['config'] ?? []),
);
$describe = [];

foreach (array_unique($classes) as $class) {
    if (! is_string($class) || ! class_exists($class)) {
        continue;
    }

    $reflection = new ReflectionClass($class);
    $entry      = ['title' => null, 'summary' => null, 'kind' => 'other'];

    if (is_subclass_of($class, FixerInterface::class)) {
        $entry['summary'] = (new $class())->getDefinition()->getSummary();
        $entry['kind']    = 'fixer';
    }
    elseif ($reflection->hasMethod('getTitle') && ! $reflection->isAbstract()) {
        try {
            $entry['title'] = $reflection->newInstanceWithoutConstructor()->getTitle();
            $entry['kind']  = 'insight';
        }
        catch (Throwable) {
        }
    }
    elseif (str_contains($class, 'Sniff')) {
        $entry['kind']    = 'sniff';
        $entry['summary'] = sniffSummary($class, $root);
    }

    $describe[$class] = $entry;
}

// 3. The sets of Rector that Rector::configure() turns on, read from the builder.
$builder = Rector::configure($root, '8.4', ['src']);
$object  = new ReflectionObject($builder);
$read    = static function (string $name) use ($object, $builder): mixed {
    $property = $object->getProperty($name);

    return $property->getValue($builder);
};
$sets = array_map(static fn (string $path): string => basename($path, '.php'), $read('sets'));

echo json_encode([
    'fixers'   => $fixers,
    'insights' => ['config' => $insights, 'described' => $describe, 'options' => insightsOptions($root)],
    'rector'   => [
        'sets'           => array_values($sets),
        'rules'          => rectorRules($root, array_values(array_filter($sets, static fn (string $set): bool => 'php-version-based' !== $set))),
        'cacheDirectory' => $relative((string) $read('cacheDirectory')),
        'parallel'       => $read('parallel'),
    ],
], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), "\n";
