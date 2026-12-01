#!/usr/bin/env bats
#
# Tests of the publication of the documentation site: the script that builds every version, and the template it comes from.
#

# Load test helpers
load '../helpers/test_helper'

setup() {
  setup_test_env

  export STUB="${PROJECT_ROOT}/stubs/docs/scripts/publish.sh.stub"
}

teardown() {
  teardown_test_env
}

@test "publish.sh of the site is the one of the template" {
  run cmp "$STUB" "${PROJECT_ROOT}/docs/scripts/publish.sh"
  [ "$status" -eq 0 ]
}

@test "publish.sh builds each version from a checkout, because git archive leaves out what is export-ignore" {
  run grep -qF "git worktree add" "$STUB"
  [ "$status" -eq 0 ]

  # The comment says why; no line of code runs it
  run grep -qE '^[^#]*git archive' "$STUB"
  [ "$status" -eq 1 ]
}

@test "publish.sh installs the dependencies of PHP with Composer and those of the site with npm" {
  run grep -qF "composer install" "$STUB"
  [ "$status" -eq 0 ]

  run grep -qF "cd docs && npm ci" "$STUB"
  [ "$status" -eq 0 ]
}

@test "publish.sh can be run: it is executable" {
  [ -x "${PROJECT_ROOT}/docs/scripts/publish.sh" ]
}
