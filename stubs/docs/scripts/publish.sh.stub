#!/usr/bin/env bash
# Builds the documentation of every released version and of main, and puts them in one site (./public):
#
#   /               the latest released version
#   /1.2.3/         each released version, built from its own tag (its sources, its docs)
#   /next/          main, the unreleased state
#   /versions.json  what the version selector lists
#
# GitLab Pages has one site per project, so this runs in the pipeline of a release tag (after the publication) and
# rebuilds every version from its tag:
# nothing has to be kept between two runs. A tag that has no docs/package.json predates the documentation and is skipped.
#
# Environment (all optional):
#   DOCS_SITE_ROOT  where the site is served: "/" on the domain of GitLab Pages (default "/")
#   DOCS_SITE_URL   the origin of the site, for the sitemap and the canonical links (default CI_PAGES_URL)
#   DOCS_NEXT_DIR   a folder to document as "next" instead of HEAD (to try the site with uncommitted work)
set -euo pipefail

cd "$(dirname "$0")/../.."

# In CI the checkout belongs to another user than the one of the job: git refuses it otherwise. This comes before any git
# command, or the first one fails.
if [ -n "${CI:-}" ]; then
  git config --global --add safe.directory "$PWD"
fi
root=$(git rev-parse --show-toplevel)
out="$root/public"
work=$(mktemp -d)
trap 'rm -rf "$work"; git worktree prune' EXIT
export npm_config_cache="${npm_config_cache:-$root/.npm}"

# What built main, to give back to the versions before the current site (they show it in their footer).
main_ref="${CI_COMMIT_REF_NAME-}"
main_sha="${CI_COMMIT_SHA-}"
main_short="${CI_COMMIT_SHORT_SHA-}"
main_time="${CI_COMMIT_TIMESTAMP-}"
export DOCS_SITE_URL="${DOCS_SITE_URL:-${CI_PAGES_URL:-}}"
DOCS_SITE_URL="${DOCS_SITE_URL%/}"

site_root="${DOCS_SITE_ROOT:-/}"

rm -rf "$out"
mkdir -p "$out"
git fetch --quiet --tags origin 2>/dev/null || true

# The released versions that have a documentation, oldest first.
versions=()
for tag in $(git tag -l | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V); do
  if git cat-file -e "$tag:docs/package.json" 2>/dev/null; then
    versions+=("$tag")
  fi
done
latest=""
[ "${#versions[@]}" -gt 0 ] && latest="${versions[${#versions[@]} - 1]}"

# build <source directory> <version> <folder of the site> <destination> <source ref>
build() {
  (
    cd "$1"
    # The site reads the sources of the package, and the tools it installs: Composer installs them at the root (no
    # script: the setup of the package must not write in the checkout), then npm installs the ones of the site.
    composer install --no-interaction --no-progress --prefer-dist --no-scripts --quiet
    # A project with JavaScript has its own dependencies too (the TypeScript of the project, for the reference of the JS)
    [ -f package.json ] && npm ci --ignore-scripts --no-audit --no-fund --silent
    (cd docs && npm ci --no-audit --no-fund --silent)
    cd docs
    # The versions before the current site (VitePress) read DOCS_BASE, DOCS_ROOT and DOCS_SOURCE_REF: both sets are given.
    DOCS_VERSION="$2" DOCS_LATEST="$latest" DOCS_SITE_ROOT="$site_root" DOCS_FOLDER="$3" DOCS_OUT="$work/dist-$2-$3" \
      DOCS_BASE="${site_root}$3" DOCS_ROOT="$site_root" DOCS_SOURCE_REF="$5" npm run build --silent
    built="$work/dist-$2-$3"
    [ -d .vitepress/dist ] && built=.vitepress/dist
    # A build that is not one of production ships the warning of the search instead of the search.
    if grep -rq "Search is only available in production builds" "$built"; then
      echo "docs: the site of $2 was not built for production (NODE_ENV)." >&2
      exit 1
    fi
    rm -rf "$4"
    mkdir -p "$4"
    cp -R "$built/." "$4/"
  )
}

for tag in "${versions[@]}"; do
  echo "== documentation of $tag"
  # A checkout, not git archive: the archive leaves out what .gitattributes marks export-ignore (docs, assets).
  git worktree add --quiet --detach "$work/$tag" "$tag"
  export CI_COMMIT_REF_NAME="$tag"
  CI_COMMIT_SHA=$(git rev-parse "$tag^{commit}")
  CI_COMMIT_SHORT_SHA=$(git rev-parse --short "$tag^{commit}")
  CI_COMMIT_TIMESTAMP=$(git log -1 --format=%cI "$tag")
  export CI_COMMIT_SHA CI_COMMIT_SHORT_SHA CI_COMMIT_TIMESTAMP
  build "$work/$tag" "$tag" "$tag/" "$out/$tag" "$tag"
done

# main: what built it, then HEAD, or a folder given to try the site.
for name in CI_COMMIT_REF_NAME CI_COMMIT_SHA CI_COMMIT_SHORT_SHA CI_COMMIT_TIMESTAMP; do
  unset "$name"
done
[ -n "$main_ref" ] && export CI_COMMIT_REF_NAME="$main_ref"
[ -n "$main_sha" ] && export CI_COMMIT_SHA="$main_sha"
[ -n "$main_short" ] && export CI_COMMIT_SHORT_SHA="$main_short"
[ -n "$main_time" ] && export CI_COMMIT_TIMESTAMP="$main_time"
if [ -n "${DOCS_NEXT_DIR:-}" ]; then
  mkdir -p "$work/next"
  (cd "$DOCS_NEXT_DIR" && tar -c --exclude=./.git --exclude=node_modules --exclude=./docs/dist --exclude=./docs/.astro --exclude=./public .) | tar -x -C "$work/next"
else
  git worktree add --quiet --detach "$work/next" HEAD
fi
echo "== documentation of main (next)"
build "$work/next" next "next/" "$out/next" main

# The root is the latest version, or main when nothing is released with a documentation yet.
if [ -n "$latest" ]; then
  echo "== root is $latest"
  build "$work/$latest" "$latest" "" "$work/root" "$latest"
else
  echo "== root is main"
  build "$work/next" next "" "$work/root" main
fi
cp -R "$work/root/." "$out/"

# The sitemap is the one of the build of the root: only the latest version is indexed, at the root of the site.

# The selector reads this file (the format of the versions before the current site is kept, so that their selector still works).
LATEST="$latest" VERSIONS="${versions[*]:-}" node -e '
  const latest = process.env.LATEST
  const versions = process.env.VERSIONS.split(" ").filter(Boolean).reverse()
  process.stdout.write(`${JSON.stringify({ latest: latest || null, versions, next: true })}\n`)
' >"$out/versions.json"

echo "== site written in $out"
cat "$out/versions.json"
