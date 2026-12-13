#!/bin/bash
# Prüfen, committen, Branch pushen und main per Fast-Forward nachziehen (Cloudflare deployt main automatisch).
# Usage: scripts/ship.sh "Commit-Nachricht"
cd "$(dirname "$0")/.." || exit 1
npx tsc --noEmit -p . || { echo "TSC FAILED"; exit 1; }
npm test > /tmp/test.log 2>&1; if ! grep -q "Tests .*passed" /tmp/test.log || grep -qE "Tests .*failed" /tmp/test.log; then grep -E "AssertionError|FAIL|Tests " /tmp/test.log | head -20; echo "TESTS FAILED"; exit 1; fi
grep -E "Tests " /tmp/test.log
npm run build > /tmp/build.log 2>&1 || { tail -5 /tmp/build.log; echo "BUILD FAILED"; exit 1; }
BR=$(git rev-parse --abbrev-ref HEAD)
git add -A && git commit -qm "$1" || exit 1
for i in 1 2 3; do git push -q origin "$BR" && git push -q origin "$BR:main" && break; sleep $((i*3)); done
git log --oneline -1
