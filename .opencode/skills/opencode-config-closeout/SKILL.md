---
description: 'Synchronize the OpenCode contract after intentional config edits'
---

Use only after human approval and only for intentional changes to `.opencode/**` or `config/opencode-contract.json`. Regenerate prompt hashes with `node scripts/hash-opencode-prompts.mts . /tmp/opencode/prompt-hashes.json` and `node scripts/hash-opencode-skills.mts . /tmp/opencode/skill-hashes.json`, rebuild `config/opencode-contract.json`, then run `npm run check:opencode-contract` and `npm run opencode:doctor`. Never use this skill to bypass a failing check.
