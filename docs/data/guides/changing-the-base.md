---
title: Changing the base
description: How a project changes the rules of the tools without copying them.
---

A project does not copy the rules of the tools. It configures each tool in `config/dev-tools/`, in a file that **extends** the rules of the installed version, so the rules are always the ones of this package and the project only writes what is its own. That file is committed.

The root of the project holds only what an editor or an extension reads, because they look for the standard names at the root and never in `config/`. Such a file points at the one of `config/dev-tools/`, and at nothing else. A tool that no editor reads has no file at the root.

`make config-check` checks that the thin file points there and that no file is where no tool reads it (it is part of `make quality`).

## PHPStan

The `phpstan.neon` of `config/dev-tools/` includes the base and sets the paths of the project:

```yaml
includes:
  - vendor/zairakai/laravel-dev-tools/config/library.neon

parameters:
  paths:
    - src
    - tests
```

An application includes `config/app.neon` instead of `config/library.neon`. The errors that PHPStan accepts are in `baseline.neon`, and a local override can be written in `phpstan-local.neon`, read before `phpstan.neon` when it exists.

## Rector

```php
<?php

declare(strict_types=1);

use Zairakai\LaravelDevTools\Rector\RectorBaseConfig;

require __DIR__ . '/vendor/autoload.php';

return RectorBaseConfig::configure(projectRoot: __DIR__);
```

## PHP Insights

```php
<?php

declare(strict_types=1);

$baseConfig = require __DIR__ . '/vendor/zairakai/laravel-dev-tools/config/phpinsights.php';

// What is specific to the project goes here. Use the spread operator for the lists (remove, add, exclude).

return $baseConfig;
```

## Pint and PHPUnit

Pint cannot extend a file: the `pint.json` of the project is complete, and generated once from the rules of `php-dev-tools` and the Laravel layer of this package. PHPUnit cannot extend a file either, and reads its paths from the folder of the file.

## markdownlint

`.markdownlint.json` of `config/dev-tools/` extends `config/.markdownlint.json` of this package, which extends the one of `php-dev-tools`. An ignore file cannot extend another and the tool reads it from the root: `.markdownlintignore` is the only file of this tool at the root.
