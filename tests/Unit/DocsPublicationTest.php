<?php

declare(strict_types=1);

namespace Zairakai\LaravelDevTools\Tests\Unit;

use FilesystemIterator;
use Illuminate\Console\View\Components\Factory;
use Illuminate\Support\Facades\File;
use PHPUnit\Framework\Attributes\Test;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use ReflectionClassConstant;
use Symfony\Component\Console\Output\BufferedOutput;
use Zairakai\LaravelDevTools\Services\ConfigStubPublisher;
use Zairakai\LaravelDevTools\Services\LaravelPublishOutput;
use Zairakai\LaravelDevTools\Tests\TestCase;

/**
 * The publication of the template of the documentation site (the group "docs"): the files go in docs/ of the project, a
 * file that equals the stub is refreshed, one that the project changed is left alone, and --force replaces it.
 */
final class DocsPublicationTest extends TestCase
{
    private string $project;

    private ConfigStubPublisher $publisher;

    private string $vendorPath;

    protected function setUp(): void
    {
        parent::setUp();

        $this->vendorPath = dirname(__DIR__, 2);
        $this->project    = sys_get_temp_dir() . '/ldt_docs_' . bin2hex(random_bytes(4));

        mkdir($this->project, 0755, true);
        file_put_contents($this->project . '/composer.json', '{"name": "zairakai/laravel-example"}');

        $this->publisher = new ConfigStubPublisher(new LaravelPublishOutput(new Factory(new BufferedOutput())));
    }

    protected function tearDown(): void
    {
        $this->remove($this->project);

        parent::tearDown();
    }

    #[Test]
    public function it_adds_no_tool_of_javascript_to_a_package_without_javascript(): void
    {
        $this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false);

        self::assertFileDoesNotExist($this->project . '/docs/scripts/vue.mjs');
        self::assertFileDoesNotExist($this->project . '/docs/astro.extend.mjs');
        self::assertStringNotContainsString('typedoc', (string) file_get_contents($this->project . '/docs/package.json'));
    }

    #[Test]
    public function it_adds_the_javascript_the_vue_components_and_the_sass_for_a_full_stack_project(): void
    {
        self::assertTrue($this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false, true));

        foreach (['scripts/vue.mjs', 'scripts/scss.mjs', 'astro.extend.mjs'] as $file) {
            self::assertFileExists($this->project . '/docs/' . $file);
        }

        $package = (string) file_get_contents($this->project . '/docs/package.json');
        $pages   = (string) file_get_contents($this->project . '/docs/scripts/pages.mjs');

        self::assertStringContainsString('"starlight-typedoc"', $package);
        self::assertStringContainsString('"vue-docgen-api"', $package);
        self::assertStringContainsString('vuePages', $pages);
        self::assertStringContainsString('scssPages', $pages);
    }

    #[Test]
    public function it_has_the_docs_group_and_key_and_keeps_them_out_of_the_all_group(): void
    {
        self::assertContains('docs', $this->publisher->availableGroups());
        self::assertContains('docs', $this->publisher->availableKeys());
        self::assertNotContains('docs', $this->groupAll());
    }

    #[Test]
    public function it_keeps_a_file_that_the_project_changed_and_says_so(): void
    {
        $this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false);
        file_put_contents($this->project . '/docs/astro.config.mjs', "// the project's own\n");

        // The key says that a file was left alone (false); a group does not count it as an error.
        self::assertFalse($this->publisher->publishByKey('docs', $this->vendorPath, $this->project, false));
        self::assertTrue($this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false));
        self::assertSame("// the project's own\n", file_get_contents($this->project . '/docs/astro.config.mjs'));
    }

    #[Test]
    public function it_publishes_no_file_that_is_not_a_stub(): void
    {
        $this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false);

        foreach ($this->files($this->project . '/docs') as $file) {
            self::assertStringEndsNotWith('.stub', $file);
        }
    }

    #[Test]
    public function it_publishes_the_template_in_docs_with_the_name_of_the_package(): void
    {
        self::assertTrue($this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false));

        foreach ([
            'astro.config.mjs',
            'package.json',
            'scripts/generate.mjs',
            'scripts/site.mjs',
            'scripts/api.mjs',
            'scripts/pages.mjs',
            'scripts/publish.sh',
            'src/components/Footer.astro',
            'src/route-middleware.ts',
        ] as $file) {
            self::assertFileExists($this->project . '/docs/' . $file);
        }

        $package = (string) file_get_contents($this->project . '/docs/package.json');

        self::assertStringContainsString('"name": "laravel-example-docs"', $package);
        self::assertStringContainsString('laravel-example', $package);
        self::assertStringNotContainsString('PACKAGE_SLUG', $package);
        self::assertStringNotContainsString('PACKAGE_NAME', $package);
        self::assertTrue(is_executable($this->project . '/docs/scripts/publish.sh'));
    }

    #[Test]
    public function it_refreshes_the_files_that_equal_the_stubs_without_complaining(): void
    {
        $this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false);

        self::assertTrue($this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false));
    }

    #[Test]
    public function it_replaces_a_changed_file_with_force_and_keeps_a_copy(): void
    {
        $this->publisher->publishGroup('docs', $this->vendorPath, $this->project, false);
        file_put_contents($this->project . '/docs/astro.config.mjs', "// the project's own\n");

        self::assertTrue($this->publisher->publishGroup('docs', $this->vendorPath, $this->project, true));
        self::assertStringNotContainsString("the project's own", (string) file_get_contents($this->project . '/docs/astro.config.mjs'));
        self::assertDirectoryExists($this->project . '/.dev-tools-backup');
    }

    #[Test]
    public function it_ships_php_parser_for_the_reference_and_no_vue(): void
    {
        $package = (string) file_get_contents($this->vendorPath . '/stubs/docs/package.json.stub');

        self::assertStringContainsString('"php-parser"', $package);
        self::assertStringNotContainsString('"vue"', $package);
    }

    /**
     * @return list<string>
     */
    private function files(string $directory): array
    {
        $files    = [];
        $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($directory, FilesystemIterator::SKIP_DOTS));

        foreach ($iterator as $file) {
            $files[] = (string) $file;
        }

        return $files;
    }

    /**
     * The keys that the group "all" publishes.
     *
     * @return list<string>
     */
    private function groupAll(): array
    {
        $groups = new ReflectionClassConstant(ConfigStubPublisher::class, 'GROUPS')->getValue();

        if (
            ! is_array($groups)
            || ! is_array($groups['all'] ?? null)
        ) {
            return [];
        }

        return array_values($groups['all']);
    }

    private function remove(string $path): void
    {
        if (! file_exists($path)) {
            return;
        }

        if (
            is_file($path)
            || is_link($path)
        ) {
            File::delete($path);

            return;
        }

        foreach ((array) scandir($path) as $entry) {
            if (
                '.'     !== $entry
                && '..' !== $entry
            ) {
                $this->remove($path . '/' . $entry);
            }
        }

        rmdir($path);
    }
}
