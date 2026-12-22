<?php

declare(strict_types=1);

namespace Zairakai\LaravelDevTools\Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Zairakai\LaravelDevTools\Contracts\PublishOutput;
use Zairakai\LaravelDevTools\Services\ConfigStubPublisher;
use Zairakai\LaravelDevTools\Services\PlainFile;

/**
 * The .gitlab-ci.yml that the package publishes: the installed version in its ref, and what becomes of the jobs of the
 * project.
 */
final class PublishGitlabCiTest extends TestCase
{
    private string $project = '';

    /**
     * @var list<string>
     */
    private array $warnings = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->project = sys_get_temp_dir() . '/ldt-ci-' . bin2hex(random_bytes(6));
        mkdir($this->project . '/vendor/composer', 0755, true);
    }

    protected function tearDown(): void
    {
        PlainFile::deleteDirectory($this->project);

        parent::tearDown();
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function versions(): iterable
    {
        yield 'a release' => ['5.12.0', '5.12.0'];

        yield 'a release with a v' => ['v5.12.0', '5.12.0'];

        yield 'a branch' => ['dev-main', '0.0.0'];
    }

    #[Test]
    public function it_includes_the_jobs_of_the_project_when_the_file_exists(): void
    {
        $this->publish(false);

        self::assertStringContainsString("- local: '.gitlab/ci/project.yml'", $this->published());
        self::assertStringContainsString('- exists:', $this->published());
    }

    #[Test]
    public function it_keeps_the_placeholder_when_nothing_is_installed(): void
    {
        $this->publish(false);

        self::assertStringContainsString('ref: 0.0.0', $this->published());
    }

    #[Test]
    public function it_names_the_jobs_that_a_forced_publication_removes(): void
    {
        file_put_contents(
            $this->project . '/.gitlab-ci.yml',
            "include:\n  - local: x.yml\n\nvariables:\n  A: \"1\"\n\ntwitch:watch:\n  script: [ 'true' ]\n\n# a comment\ndeps:audit:\n  rules: []\n.hidden:\n  image: php\n",
        );

        $this->publish(true);

        self::assertCount(1, $this->warnings);
        self::assertStringContainsString('twitch:watch, deps:audit, .hidden.', $this->warnings[0]);
        self::assertStringContainsString('.gitlab/ci/project.yml', $this->warnings[0]);
    }

    #[Test]
    public function it_says_nothing_when_no_job_is_removed(): void
    {
        $this->publish(false);
        $this->publish(true);

        self::assertSame([], $this->warnings);
    }

    #[Test]
    #[DataProvider('versions')]
    public function it_writes_the_installed_release_as_the_ref(string $installed, string $ref): void
    {
        $this->install($installed);

        $this->publish(false);

        self::assertStringContainsString('ref: ' . $ref, $this->published());
    }

    private function install(string $version): void
    {
        file_put_contents(
            $this->project . '/vendor/composer/installed.php',
            "<?php return ['versions' => ['zairakai/laravel-dev-tools' => ['pretty_version' => '{$version}']]];",
        );
    }

    private function publish(bool $force): void
    {
        $publishOutput = self::createStub(PublishOutput::class);
        $publishOutput->method('warn')->willReturnCallback(function (string $message): void {
            $this->warnings[] = $message;
        });

        new ConfigStubPublisher($publishOutput)->publishGitlabCi(dirname(__DIR__, 2), $this->project, $force);
    }

    private function published(): string
    {
        return (string) file_get_contents($this->project . '/.gitlab-ci.yml');
    }
}
