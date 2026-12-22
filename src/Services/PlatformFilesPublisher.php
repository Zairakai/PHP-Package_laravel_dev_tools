<?php

declare(strict_types=1);

namespace Zairakai\LaravelDevTools\Services;

use FilesystemIterator;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;
use Zairakai\LaravelDevTools\Contracts\PublishOutput;

/**
 * Publishes the files of the platform from the stubs of the package into the project: the GitLab CI pipeline and the
 * governance files (CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md).
 *
 * Reached through ConfigStubPublisher, which keeps the groups and the keys.
 */
final readonly class PlatformFilesPublisher
{
    public function __construct(
        private PublishOutput $output,
        private StubWriter $writer,
    ) {}

    /**
     * Publish the template of the documentation site (stubs/docs) into docs/ of the project.
     *
     * A file that equals the stub is refreshed, and one that the project changed is left alone (--force replaces it
     * after a copy in .dev-tools-backup/). The placeholders PACKAGE_SLUG and PACKAGE_NAME are the ones of composer.json.
     * Not included in the 'all' group: the site is an opt-in of the project.
     */
    public function publishDocs(
        string $vendorPath,
        string $basePath,
        bool $force,
        bool $fullstack = false,
    ): bool {
        $stubsDir = $vendorPath . '/stubs/docs';

        if (! is_dir($stubsDir)) {
            $this->output->error('Docs stubs directory not found: ' . $stubsDir);

            return false;
        }

        // The template of the site, then (a full-stack project) the layer that adds the JavaScript, the Vue components
        // and the Sass of resources/: a file of the layer takes the place of the one of the template.
        $stubs = $this->docsStubs($stubsDir);

        if (
            $this->wantsFullstack($basePath, $fullstack)
            && is_dir($vendorPath . '/stubs/docs-fullstack')
        ) {
            $stubs = [...$stubs, ...$this->docsStubs($vendorPath . '/stubs/docs-fullstack')];
        }

        $package      = $this->packageName($basePath);
        $replacements = [
            'PACKAGE_SLUG' => $this->shortName($package),
            'PACKAGE_NAME' => $package,
        ];
        $results      = [];

        foreach ($stubs as $relative => $stubFile) {
            $target    = $basePath . '/docs/' . $relative;
            $results[] = $this->publishProcessedFile(
                stubFile: $stubFile,
                targetFile: $target,
                label: 'docs/' . $relative,
                replacements: $replacements,
                force: $force,
                basePath: $basePath,
            );

            if (
                is_file($target)
                && str_ends_with($relative, '.sh')
            ) {
                chmod($target, 0755);
            }
        }

        return ! in_array(
            false,
            $results,
            true,
        );
    }

    /**
     * Publish the GitLab CI pipeline stub (.gitlab-ci.yml) into the project root.
     *
     * The stub contains a minimal .gitlab-ci.yml that includes the centralized
     * pipeline template from zairakai/laravel-dev-tools, then the jobs of the
     * project (.gitlab/ci/project.yml, when it exists). The ref: placeholder
     * (0.0.0) is replaced with the installed package version.
     *
     * Not included in the 'all' group - the CI file sits at the project root,
     * not in config/dev-tools/, and requires intentional opt-in.
     */
    public function publishGitlabCi(
        string $vendorPath,
        string $basePath,
        bool $force,
    ): bool {
        return $this->publishGitlabCiStub(
            $vendorPath . '/stubs/gitlab-ci.yml',
            $basePath,
            $force,
        );
    }

    /**
     * Publish the full-stack GitLab CI pipeline stub (.gitlab-ci.yml) into the project root.
     *
     * Includes both PHP and JS pipelines with unified stages.
     */
    public function publishGitlabCiFullstack(
        string $vendorPath,
        string $basePath,
        bool $force,
    ): bool {
        return $this->publishGitlabCiStub(
            $vendorPath . '/stubs/gitlab-ci.fullstack.yml',
            $basePath,
            $force,
        );
    }

    /**
     * Publish governance files (CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md) to project root.
     *
     * Replaces PACKAGE_GITLAB_ISSUES placeholder with a URL derived from composer.json name.
     * Hash-protected: skips files modified by the user (use --force to overwrite).
     * Not included in 'all' - requires explicit opt-in (--publish=governance).
     */
    public function publishGovernanceFiles(
        string $vendorPath,
        string $basePath,
        bool $force,
    ): bool {
        $stubsDir = $vendorPath . '/stubs/governance';

        if (! is_dir($stubsDir)) {
            $this->output->error('Governance stubs directory not found: ' . $stubsDir);

            return false;
        }

        $issuesUrl = $this->resolveIssuesUrl($basePath);

        $files = [
            'CONTRIBUTING.md'    => $basePath . '/CONTRIBUTING.md',
            'CODE_OF_CONDUCT.md' => $basePath . '/CODE_OF_CONDUCT.md',
            'SECURITY.md'        => $basePath . '/SECURITY.md',
        ];

        $results = [];

        foreach ($files as $filename => $targetFile) {
            $results[] = $this->publishProcessedFile(
                stubFile: $stubsDir . '/' . $filename,
                targetFile: $targetFile,
                label: $filename,
                replacements: ['PACKAGE_GITLAB_ISSUES' => $issuesUrl],
                force: $force,
                basePath: $basePath,
            );
        }

        return ! in_array(
            false,
            $results,
            true,
        );
    }

    /**
     * The CI file with PHP and JS: asked for, or the project uses js-dev-tools.
     */
    public function wantsFullstack(string $basePath, bool $asked = false): bool
    {
        return $asked || is_dir($basePath . '/node_modules/@zairakai/js-dev-tools');
    }

    /**
     * The files of a folder of stubs that end with .stub: the path in docs/ (without .stub) and the file, in a stable order.
     *
     * @return array<string, string>
     */
    private function docsStubs(string $directory): array
    {
        $files    = [];
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($directory, FilesystemIterator::SKIP_DOTS),
        );

        foreach ($iterator as $file) {
            if (
                $file instanceof SplFileInfo
                && $file->isFile()
                && str_ends_with($file->getFilename(), '.stub')
            ) {
                $files[substr($file->getPathname(), strlen($directory) + 1, -strlen('.stub'))] = $file->getPathname();
            }
        }

        ksort($files);

        return $files;
    }

    /**
     * The installed version of the package, `null` when it is not a release (a branch cannot be written as a ref here).
     */
    private function installedVersion(string $basePath): ?string
    {
        $file = $basePath . '/vendor/composer/installed.php';

        if (! is_file($file)) {
            return null;
        }

        $installed = include $file;
        $versions  = is_array($installed)
            ? ($installed['versions'] ?? null)
            : null;
        $package   = is_array($versions)
            ? ($versions['zairakai/laravel-dev-tools'] ?? null)
            : null;
        $pretty    = is_array($package)
            ? ($package['pretty_version'] ?? null)
            : null;
        $version   = is_string($pretty)
            ? ltrim($pretty, 'v')
            : '';

        return 1 === preg_match('/^\d+\.\d+\.\d+$/', $version)
            ? $version
            : null;
    }

    /**
     * The jobs of a pipeline file: its top level keys that are not a keyword of GitLab.
     *
     * @return list<string>
     */
    private function jobs(string $content): array
    {
        preg_match_all('/^([^\s#\-\[{][^\n]*?):(?:[ \t]|$)/m', $content, $matches);

        return array_values(array_diff($matches[1], [
            'after_script',
            'before_script',
            'cache',
            'default',
            'image',
            'include',
            'services',
            'stages',
            'variables',
            'workflow',
        ]));
    }

    /**
     * The name of the package: the "name" of composer.json, or an empty string.
     */
    private function packageName(string $basePath): string
    {
        $file     = $basePath . '/composer.json';
        $composer = is_file($file)
            ? json_decode((string) file_get_contents($file), true)
            : null;
        $name     = is_array($composer)
            ? ($composer['name'] ?? '')
            : '';

        return is_string($name)
            ? $name
            : '';
    }

    /**
     * The .gitlab-ci.yml of the project: the stub, with the name of the package and the cache key of composer.json.
     */
    private function publishGitlabCiStub(string $stubFile, string $basePath, bool $force): bool
    {
        if (! file_exists($stubFile)) {
            $this->output->warn('Stub not found, skipping: .gitlab-ci.yml');

            return false;
        }

        $content = (string) file_get_contents($stubFile);
        $package = $this->packageName($basePath);

        if ('' !== $package) {
            $content = str_replace(
                [
                    'PACKAGIST_PACKAGE: "vendor/my-package"',
                    'CACHE_KEY: "my-package"',
                ],
                [
                    'PACKAGIST_PACKAGE: "' . $package . '"',
                    'CACHE_KEY: "' . $this->shortName($package) . '"',
                ],
                $content,
            );
        }

        $version = $this->installedVersion($basePath);

        if (null !== $version) {
            $content = str_replace('ref: 0.0.0', 'ref: ' . $version, $content);
        }

        $target = $basePath . '/.gitlab-ci.yml';
        // Read before the file is replaced
        $lost = $force && is_file($target)
            ? array_values(array_diff($this->jobs((string) file_get_contents($target)), $this->jobs($content)))
            : [];

        $generated = (string) tempnam(sys_get_temp_dir(), 'gitlabci');

        file_put_contents($generated, $content);

        $published = $this->writer->publish(
            basePath: $basePath,
            stubFile: $generated,
            targetFile: $basePath . '/.gitlab-ci.yml',
            force: $force,
            label: '.gitlab-ci.yml',
        );

        PlainFile::delete($generated);

        if ($published && [] !== $lost) {
            $this->output->warn(
                'Removed from .gitlab-ci.yml: ' . implode(', ', $lost)
                . '. Write the jobs of the project in .gitlab/ci/project.yml (the old file is in '
                . ConfigBackup::FOLDER . '/).',
            );
        }

        return $published;
    }

    /**
     * Publish a single file of the package with placeholder replacement (a governance file, a file of the docs template).
     *
     * Logic (mirrors js-dev-tools publish_governance_file):
     *  - Process stub: replace the placeholders
     *  - If target exists and no force: compare processed hash with target hash
     *      → same hash: refresh (user hasn't modified, re-copy)
     *      → different hash: skip (user has modified, protect)
     *  - If target exists and force: overwrite unconditionally
     *  - If target missing: copy
     *
     * @param array<string, string> $replacements the placeholders of the stub and what they become
     */
    private function publishProcessedFile(
        string $stubFile,
        string $targetFile,
        string $label,
        array $replacements,
        bool $force,
        string $basePath,
    ): bool {
        if (! file_exists($stubFile)) {
            $this->output->warn('Stub not found, skipping: ' . $label);

            return false;
        }

        // Replace placeholder in a temporary buffer for hash comparison
        $processed = str_replace(
            array_keys($replacements),
            array_values($replacements),
            (string) file_get_contents($stubFile),
        );
        $tempFile  = sys_get_temp_dir() . '/ldt_stub_' . md5($label);
        file_put_contents($tempFile, $processed);

        $this->writer->ensureDirectory(dirname($targetFile));

        try {
            // Target does not exist yet - just copy
            if (! file_exists($targetFile)) {
                copy($tempFile, $targetFile);
                $this->output->task('Copied: ' . $label);

                return true;
            }

            // Target exists, no force - compare processed content with target
            if (! $force) {
                $srcHash = hash_file('sha256', $tempFile);
                $tgtHash = hash_file('sha256', $targetFile);

                if ($srcHash === $tgtHash) {
                    // Identical - silently refresh
                    copy($tempFile, $targetFile);
                    $this->output->task('Refreshed: ' . $label);

                    return true;
                }

                // User has modified the file - protect it
                $this->writer->skip(
                    $label,
                    'contains user modifications (use --force to overwrite)',
                    'yellow',
                );

                return false;
            }

            // Force - overwrite unconditionally, after a copy of the file
            $this->writer->saveBeforeOverwriting($basePath, $targetFile);
            copy($tempFile, $targetFile);
            $this->output->task('Copied: ' . $label);

            return true;
        }
        finally {
            PlainFile::delete($tempFile);
        }
    }

    /**
     * Derive the GitLab issues URL from the project's composer.json name.
     *
     * Convention: zairakai/laravel-dev-tools → https://gitlab.com/zairakai/php-packages/laravel-dev-tools/-/issues
     */
    private function resolveIssuesUrl(string $basePath): string
    {
        $name = $this->packageName($basePath);

        return '' === $name
            ? 'TODO: add GitLab issues URL'
            : 'https://gitlab.com/zairakai/php-packages/' . $this->shortName($name) . '/-/issues';
    }

    /**
     * The name of a package without its vendor: zairakai/laravel-dev-tools gives laravel-dev-tools.
     */
    private function shortName(string $package): string
    {
        return str_contains($package, '/')
            ? substr($package, (int) strpos($package, '/') + 1)
            : $package;
    }
}
