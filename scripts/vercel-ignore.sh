#!/bin/bash
# Vercel "Ignored Build Step": exit 0 = skip this build, exit 1 = build it.
#
# Skips only a PREVIEW build whose commits touched nothing the app is built from
# (docs, .github, root markdown). Anything uncertain builds:
#   - production (main) always builds
#   - no previous deployment of the branch, or the old commit isn't in the clone
#   - git fails for any reason
# The build reads only client/, server/, shared/, scripts/ and vercel.json
# (scripts/vercel-build.mjs), so those are the paths that count.

set -u

if [ "${VERCEL_ENV:-}" = "production" ] || [ "${VERCEL_GIT_COMMIT_REF:-}" = "main" ]; then
  echo "vercel-ignore: production build - building"
  exit 1
fi

prev="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [ -z "$prev" ]; then
  echo "vercel-ignore: first build of this branch - building"
  exit 1
fi

if ! git cat-file -e "$prev^{commit}" 2>/dev/null; then
  echo "vercel-ignore: previous commit not in the clone - building"
  exit 1
fi

git diff --quiet "$prev" HEAD -- client server shared scripts vercel.json
code=$?

if [ "$code" -eq 0 ]; then
  echo "vercel-ignore: no app files changed since $prev - skipping"
  exit 0
fi

# 1 = files differ, anything else = git failed: both mean build.
echo "vercel-ignore: app files changed (or git failed) - building"
exit 1
