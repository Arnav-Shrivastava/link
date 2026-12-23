---
description: Finish the current milestone and push it
argument-hint: [milestone-number]
---

Finish milestone $ARGUMENTS:

1. Run `npm run check`, `npm run build` and `npm run smoke`. Stop if anything fails.
2. Update `docs/PROGRESS.md` (done, next, not verified) and `CLAUDE.md`.
3. Commit with a Conventional Commits message and no attribution trailers.
4. Run `gitleaks git --redact .` and `gitleaks git --staged --redact .`. Stop on any finding.
5. Run `git log -5 --format=fuller`. Author and committer must be the repo owner, with no trailers.
6. Tag `milestone-$ARGUMENTS` and push `main` and the tag. Never force-push. The first push needs the owner's explicit yes.
7. Say in a few lines what was built, how to try it, and what is not verified.
