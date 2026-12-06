import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
const outPath = process.argv[3];
const normalize = (text) => text.replace(/\r\n?/g, '\n').trimEnd();
const hash = (text) => createHash('sha256').update(normalize(text)).digest('hex');

const base = join(root, '.opencode', 'skills');
const out = {};
for (const dir of readdirSync(base)) {
  const file = join(base, dir, 'SKILL.md');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  const fm = m ? m[1] : '';
  const body = m ? text.slice(m[0].length) : text;
  const dm = /^description:\s*(.+)$/m.exec(fm);
  out[dir] = {
    description: dm ? dm[1].trim().replace(/^['"]|['"]$/g, '') : '',
    prompt_sha256: hash(body),
  };
}
writeFileSync(outPath, `${JSON.stringify(out, null, 2)}\n`);
