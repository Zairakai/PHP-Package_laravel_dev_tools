---
title: Install and setup
description: Requirements, installation, and what the Composer plugin sets up in a project.
sidebar:
  order: 0
---

## Requirements

PHP 8.4 or higher and Laravel 12 or 13.

## Install

```bash
composer require --dev zairakai/laravel-dev-tools
```

For full-stack Laravel and Vue projects, add the JS tools, then publish the full-stack setup:

```bash
npm install --save-dev @zairakai/js-dev-tools
php artisan dev-tools:publish --fullstack
```

## What the Composer plugin does on install

The plugin adds a `setup-dev-tools` script to `composer.json` and runs it after each `composer install` and `composer update` (`scripts/setup-package.sh`). It also synchronizes the `ref` tags of the GitLab CI includes with the installed version. The setup:

- creates the `Makefile` (PHP only, or full-stack when `package.json` is found), which delegates to `vendor/zairakai/laravel-dev-tools/tools/make/core.mk`,
- creates `.editorconfig`, `config/dev-tools/baseline.neon` (the PHPStan baseline) and the PHPStan configuration of the project (`config/dev-tools/phpstan.neon`),
- merges the Composer scripts of the package (`composer cs`, `composer analyse`, `composer quality`, `composer spread:fix`...) into `composer.json`, without replacing the ones the project has.

## The documentation site of a package

`php artisan dev-tools:publish --publish=docs` publishes the template of the documentation site into `docs/` (Astro and Starlight). It is an opt-in. The site is generated from the package: the reference of the classes is read from `src/`, with the folder of each class as its group in the menu, and the guides are the Markdown files of `docs/data/guides/`. A file that equals the template is refreshed, and one that the project changed is left alone (`--force` replaces it, after a copy in `.dev-tools-backup/`).

### In a full-stack project

`js-dev-tools` publishes the same site: for a Laravel application, `bash node_modules/@zairakai/js-dev-tools/scripts/setup-project.sh --publish=docs` (and `--publish`) hands the publication over to this package, which tells it so in `scripts/setup-package.sh --help`. The site then has the front end too, and nothing has to be written by hand. It is read from the code:

| What | Read from | By | Where in the site |
| :--- | :--- | :--- | :--- |
| The PHP classes | `app/` (a package: `src/`) | the generator of this package | Reference |
| The Vue components: props, events, slots | `resources/**/*.vue` | `vue-docgen-api` | Components |
| The documented Sass: functions, mixins, variables, placeholders | `resources/**/*.scss` (the lines that start with `///`) | the generator of this package | Styles |
| The JavaScript and the TypeScript | `resources/js` and `resources/ts` (the files `.ts`) | TypeDoc | JavaScript |

A slot of a Vue component is described by a comment in its template, in the form `<!-- @slot what it holds -->`. The files that the full-stack part adds are published like the others: one that the project changed is left alone.

The site shows `assets/banner.png` and `assets/icon.svg` of the project, which every project of the group has.
