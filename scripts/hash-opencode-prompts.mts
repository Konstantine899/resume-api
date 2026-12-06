import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
const outPath = process.argv[3];
if (!root || !outPath) {
  console.error('Usage: node scripts/hash-opencode-prompts.mts <project-root> <output-json>');
  process.exit(1);
}

const normalize = (text) => text.replace(/\r\n?/g, '\n').trimEnd();
const hash = (text) => createHash('sha256').update(normalize(text)).digest('hex');

const out = { agents: {}, commands: {} };
for (const dir of ['agents', 'commands']) {
  const full = join(root, '.opencode', dir);
  for (const name of readdirSync(full).sort()) {
    if (!name.endsWith('.md')) continue;
    const text = readFileSync(join(full, name), 'utf8');
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
    const body = match ? text.slice(match[0].length) : text;
    out[dir][name.slice(0, -3)] = hash(body);
  }
}

writeFileSync(outPath, `${JSON.stringify(out, null, 2)}\n`);
