#!/usr/bin/env bash
# Shrani posnetek napovedi na vejo forecast-archive (main in gh-pages ostaneta nedotaknjena).
set -euo pipefail
BRANCH=forecast-archive
DIR="$(mktemp -d)/data"

status=0
git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null || status=$?
if [ "$status" -eq 0 ]; then
  git fetch --depth=1 origin "$BRANCH"
  git worktree add -B "$BRANCH" "$DIR" FETCH_HEAD
elif [ "$status" -eq 2 ]; then
  # veje še ni: ustvari prazno, brez zgodovine kode
  git worktree add --detach "$DIR"
  git -C "$DIR" checkout --orphan "$BRANCH"
  git -C "$DIR" rm -rfq .
else
  echo "Oddaljenega repozitorija ni mogoče prebrati" >&2
  exit 1
fi

node scripts/archive-forecast.mjs "$DIR"

git -C "$DIR" add -A
if git -C "$DIR" diff --cached --quiet; then
  exit 0
fi
git -C "$DIR" commit -qm "Napoved $(date -u +%Y-%m-%dT%H:%MZ)"
git -C "$DIR" push origin "$BRANCH"
