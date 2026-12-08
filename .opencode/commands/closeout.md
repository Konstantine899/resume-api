---
description: 'Read-only git closeout report: prints branch/PR state and exact human commands'
agent: git-closeout
subagent: true
---

Run the git-closeout worker for $ARGUMENTS. If $ARGUMENTS contains `start`, set `mode: start`; otherwise set `mode: closeout`. Pass the current goal and repository context in the prompt, never as shell arguments. Return the worker's packet verbatim. Never commit, push, create a PR or merge.
