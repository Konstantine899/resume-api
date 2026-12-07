import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.argv[2] ?? process.cwd();
const outPath = process.argv[3] ?? join(root, 'config', 'opencode-contract.json');
const normalize = (text) => text.replace(/\r\n?/g, '\n').trimEnd();
const hash = (text) => createHash('sha256').update(normalize(text)).digest('hex');

function scalar(text, key) {
  const found = new RegExp(`^[ \\t]*${key}:[ \\t]*(.+?)[ \\t]*$`, 'm').exec(text);
  if (!found) return undefined;
  let value = found[1].trim();
  if (
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('"') && value.endsWith('"'))
  ) {
    value = value.slice(1, -1);
  }
  if (key === 'steps') return Number(value);
  return value;
}

function rules(text) {
  const out = [];
  const pattern =
    /^[ \t]*-[ \t]+action:[ \t]*(.+?)[ \t]*\r?\n[ \t]+resource:[ \t]*(.+?)[ \t]*\r?\n[ \t]+effect:[ \t]*(allow|ask|deny)[ \t]*$/gm;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const unquote = (value) => value.trim().replace(/^['"]|['"]$/g, '');
    out.push({ action: unquote(match[1]), resource: unquote(match[2]), effect: match[3] });
  }
  return out;
}

function readDir(name) {
  const dir = join(root, '.opencode', name);
  const out = {};
  const isSkills = name === 'skills';
  for (const file of readdirSync(dir).sort()) {
    const path = isSkills ? join(dir, file, 'SKILL.md') : join(dir, file);
    if (!isSkills && !file.endsWith('.md')) continue;
    if (isSkills && !existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
    if (!match) throw new Error(`${file}: missing frontmatter`);
    const front = match[1];
    const body = match[2] ?? text.slice(match[0].length);
    out[isSkills ? file : file.slice(0, -3)] = {
      description: scalar(front, 'description'),
      bodyHash: hash(body),
      front,
    };
  }
  return out;
}

const agents = readDir('agents');
const commands = readDir('commands');
const skills = readDir('skills');

const contract = {
  version: 2,
  default_agent: JSON.parse(readFileSync(join(root, 'opencode.json'), 'utf8')).default_agent,
  agents: Object.entries(agents)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, entry]) => ({
      id,
      description: entry.description,
      mode: scalar(entry.front, 'mode'),
      model: scalar(entry.front, 'model'),
      steps: scalar(entry.front, 'steps'),
      permissions: rules(entry.front),
      prompt_sha256: entry.bodyHash,
    })),
  commands: Object.entries(commands)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, entry]) => ({
      id,
      description: entry.description,
      agent: scalar(entry.front, 'agent'),
      subagent:
        scalar(entry.front, 'subagent') === 'false'
          ? false
          : ['true', true].includes(scalar(entry.front, 'subagent'))
            ? true
            : undefined,
      prompt_sha256: entry.bodyHash,
    })),
  skills: Object.entries(skills)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, entry]) => ({
      id,
      description: entry.description,
      prompt_sha256: entry.bodyHash,
    })),
  forbidden_top_level_keys: ['permissions', 'policies', 'plugins', 'providers'],
  expected_sources: {
    agents: '.opencode/agents/*.md',
    commands: '.opencode/commands/*.md',
    config: 'opencode.json',
    skills: '.opencode/skills/*/SKILL.md',
  },
};

writeFileSync(outPath, `${JSON.stringify(contract, null, 2)}\n`);
console.log(`contract written: ${relative(root, outPath)}`);
