#!/usr/bin/env bash
# Finish a Blighthold step: checks, tracker, commit, push.
# tools/blight/ship.sh <step> "<title>" "<STATUS>" "<note>" ["<extra commit text>"]
set -euo pipefail
cd "$(dirname "$0")/../.."
N="$1"; TITLE="$2"; STATUS="$3"; NOTE="$4"; EXTRA="${5:-}"
npm run check 2>&1 | tail -2
npm test 2>&1 | tail -2
npm run build 2>&1 | grep -E "built in|error" | tail -2
if grep -q '"size"' package.json; then npm run size 2>&1 | tail -6; fi
node tools/blight/progress.mjs "$N" "$STATUS" "$NOTE"
git add -A
git commit -q -m "Blighthold Step $N: $TITLE

$EXTRA

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AMYuNFoCfXF3ibMrdCWpUd"
# Blighthold pushes go to the blighthold branch, never main: a push to main deploys the live site (pages.yml), and
# Blighthold must never deploy. main's own changes (WW1 work) are merged in so the branch stays current.
BR=blighthold
for i in 1 2 3 4; do
  if git fetch -q origin main:refs/remotes/origin/main && { git fetch -q origin $BR:refs/remotes/origin/$BR 2>/dev/null && git merge -q --no-edit origin/$BR || true; } \
     && git merge -q --no-edit origin/main && git -c push.negotiate=true push -q origin HEAD:$BR 2>/dev/null; then break; fi
  sleep $((i * 4))
done
git log --oneline -1
