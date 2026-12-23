#!/bin/sh
# Commits, scans, tags and pushes a milestone. Usage: ship-milestone.sh N "commit message"
# Run scripts/check-all.sh first.
set -e
git add -A
gitleaks git --staged --redact --no-banner .
git commit -q -m "$2"
gitleaks git --redact --no-banner .
git log -5 --format='%h %an <%ae> / %cn <%ce> [%(trailers)] %s'
if git log --format='%an %cn' | grep -Eiq 'claude|anthropic'; then echo 'Wrong identity' >&2; exit 1; fi
git tag "milestone-$1"
git push origin main "milestone-$1"
