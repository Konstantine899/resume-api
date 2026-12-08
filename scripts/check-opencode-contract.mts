#!/usr/bin/env node
/**
 * Machine check for the agent/command contract (plan §12, follow-up plan §3).
 *
 * Two views are compared against config/opencode-contract.json:
 *   1. files   — `.opencode/*.md` frontmatter + prompt hashes + root opencode.json
 *                (exact sets, ordered permissions, fields, forbidden keys,
 *                V2 config/frontmatter shape, and the absence of agents/commands
 *                in the root config).
 *   2. dynamic — `opencode debug agents` = the effective config as OpenCode
 *                sees it (presence, mode/model/steps, ordered permission rules).
 *                Global/built-in rules are merged in by OpenCode, so the
 *                contract rules are matched as an ordered subsequence and
 *                `~/` resources are expanded to the home directory.
 *
 * The dynamic view is mandatory: a files-only result is not reported as a pass.
 * `/api/config` is not used as the primary source: in this version it returns
 * only `{ type, path }` (config sources), not the merged config. `debug agents`
 * is the fallback documented in §12.3 and does expose permissions.
 *
 * `--self-test` runs fixtures for the V2 shape rules and cross-file invariants
 * and exits without spawning OpenCode; the normal run executes them first.
 *
 * No new dependencies. Run with `npm run check:opencode-contract`.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CONTRACT_FILE = join(ROOT, 'config', 'opencode-contract.json');
const ROOT_CONFIG = join(ROOT, 'opencode.json');
const AGENTS_DIR = join(ROOT, '.opencode', 'agents');
const COMMANDS_DIR = join(ROOT, '.opencode', 'commands');
const SKILLS_DIR = join(ROOT, '.opencode', 'skills');
const FORBIDDEN = ['permissions', 'policies', 'plugins', 'providers'];
const ROOT_DEFINITIONS = ['agents', 'commands'];
const CONTRACT_VERSION = 2;
const SCHEMA_URL = 'https://opencode.ai/config.json';
const DEPRECATED_AGENT_KEYS = ['tools', 'temperature', 'permission'];
const DEAD_ACTIONS = new Set(['lsp', 'doom_loop']);
// @invariant:effects
const VALID_EFFECTS = new Set(['allow', 'deny', 'ask']);

// Prompt hashes are computed over the Markdown body after frontmatter (or the
// whole command file), with CRLF normalized and trailing whitespace removed.
const normalizePrompt = (text) => text.replace(/\r\n?/g, '\n').trimEnd();
const promptHash = (text) => createHash('sha256').update(normalizePrompt(text)).digest('hex');
const markdownBody = (text) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  return match ? text.slice(match[0].length) : text;
};

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`cannot read/parse ${relative(ROOT, path)}: ${error.message}`, {
      cause: error,
    });
  }
}

const norm = (value) => (value === undefined || value === null ? '' : String(value));
const fmt = (value) => (value === undefined || value === null ? '<absent>' : JSON.stringify(value));
const unquote = (value) => {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
};

function parseFrontmatterText(text, label) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) throw new Error(`${label}: missing YAML frontmatter`);
  const frontmatter = match[1];
  const out: Record<string, any> = { body: text.slice(match[0].length).trim(), raw: frontmatter };

  const scalar = (key) => {
    const found = new RegExp(`^[ \\t]*${key}:[ \\t]*(.+?)[ \\t]*$`, 'm').exec(frontmatter);
    if (!found) return undefined;
    const value = unquote(found[1]);
    if (key === 'steps') return Number(value);
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  };

  for (const key of ['description', 'mode', 'model', 'steps', 'agent', 'subagent']) {
    const value = scalar(key);
    if (value !== undefined) out[key] = value;
  }

  // Ordered rules, written by Prettier with single quotes:
  //   - action: edit
  //     resource: '*'
  //     effect: deny
  const permissionPattern =
    /^[ \t]*-[ \t]+action:[ \t]*([A-Za-z0-9_*]+)[ \t]*\r?\n[ \t]+resource:[ \t]*("[^"]*"|'[^']*')[ \t]*\r?\n[ \t]+effect:[ \t]*(allow|ask|deny)[ \t]*$/gm;
  const permissions = [];
  let permission;
  while ((permission = permissionPattern.exec(frontmatter)) !== null) {
    permissions.push({
      action: permission[1],
      resource: unquote(permission[2]),
      effect: permission[3],
    });
  }
  if (permissions.length) out.permissions = permissions;
  return out;
}

function parseFrontmatter(file) {
  return parseFrontmatterText(readFileSync(file, 'utf8'), relative(ROOT, file));
}

// V2 shape rules that were previously silent: an array `references` is dropped
// by OpenCode 2.2.6, and deprecated frontmatter keys / dead permission actions
// are accepted but no longer mean what older configs intended.
function validateRootShape(cfg, label = 'opencode.json') {
  const problems = [];
  if (cfg.$schema !== SCHEMA_URL) {
    problems.push(`${label}: $schema must be ${SCHEMA_URL}`);
  }
  if (Object.hasOwn(cfg, 'reference')) {
    problems.push(`${label}: legacy singular "reference" is invalid in V2; use "references"`);
  }
  if (Object.hasOwn(cfg, 'references')) {
    const refs = cfg.references;
    if (refs === null || typeof refs !== 'object' || Array.isArray(refs)) {
      problems.push(
        `${label}: references must be an object map alias -> { path, description }; array form is silently ignored by V2`,
      );
    } else {
      for (const [alias, value] of Object.entries(refs)) {
        if (alias.trim() === '') problems.push(`${label}: references has an empty alias`);
        if (typeof value === 'string') {
          if (value.trim() === '') problems.push(`${label}: references.${alias} is an empty path`);
          continue;
        }
        if (value === null || typeof value !== 'object' || Array.isArray(value)) {
          problems.push(`${label}: references.${alias} must be a path string or an object`);
          continue;
        }
        const record = value as Record<string, any>;
        if (typeof record.path !== 'string' || record.path.trim() === '') {
          problems.push(`${label}: references.${alias}.path must be a non-empty string`);
        }
        if (record.description !== undefined && typeof record.description !== 'string') {
          problems.push(`${label}: references.${alias}.description must be a string`);
        }
      }
    }
  }
  return problems;
}

function validateFrontmatterText(text, label) {
  const parsed = parseFrontmatterText(text, label);
  const problems = [];
  const lines = parsed.raw.split(/\r?\n/);
  for (const key of DEPRECATED_AGENT_KEYS) {
    if (lines.some((line) => line.trim().startsWith(`${key}:`))) {
      problems.push(`${label}: deprecated frontmatter key "${key}" (V2 uses permissions/disabled)`);
    }
  }
  for (const rule of parsed.permissions ?? []) {
    if (DEAD_ACTIONS.has(rule.action)) {
      problems.push(`${label}: action "${rule.action}" is not a V2 permission action`);
    }
  }
  return problems;
}

// Cross-file invariants that cannot be expressed by comparing a single file
// with the contract: every reference must resolve, every permission rule must
// be well-formed, and the orchestration topology must stay explicit.
function validateInvariants(view, contract) {
  const problems = [];
  const agents = view.agents ?? new Map();
  const commands = view.commands ?? new Map();
  const skills = view.skills ?? new Map();
  const skillIds = new Set(skills.keys());
  const hasRule = (perms, action, resource, effect) =>
    perms.some(
      (rule) =>
        rule && rule.action === action && rule.resource === resource && rule.effect === effect,
    );
  const denied = (perms, action, resource) => hasRule(perms, action, resource, 'deny');

  // @invariant:default-agent
  if (!agents.has(contract.default_agent)) {
    problems.push(`invariants: default_agent "${contract.default_agent}" is not a defined agent`);
  }

  // @invariant:description
  for (const [kind, map] of [
    ['agent', agents],
    ['command', commands],
    ['skill', skills],
  ]) {
    for (const [id, entry] of map) {
      if (!norm(entry?.description).trim()) {
        problems.push(`invariants: ${kind} ${id} has an empty description`);
      }
    }
  }

  // @invariant:command-agent
  for (const [id, command] of commands) {
    if (!norm(command?.agent).trim()) {
      problems.push(`invariants: command ${id} has no agent binding`);
    } else if (!agents.has(command.agent)) {
      problems.push(`invariants: command ${id}.agent "${command.agent}" is not a defined agent`);
    }
  }

  const secretDenials = [
    ['read', '.env'],
    ['read', '.env.*'],
    ['edit', '.env'],
    ['edit', '.env.*'],
    ['edit', '**/*.key'],
    ['edit', '**/*.pem'],
  ];
  const dangerousShell = [
    'git push *',
    'git push --force*',
    'git reset --hard*',
    'git clean -fd*',
    'git rebase*',
    'git commit --amend*',
    'gh *',
    'npm publish*',
    'docker push*',
    'prisma migrate reset*',
    'prisma db push*',
    'restore-db.sh*',
    'pg_restore*',
    'pkill*',
    'killall*',
    'docker compose down*',
  ];

  for (const [id, agent] of agents) {
    const perms = Array.isArray(agent?.permissions) ? agent.permissions : [];
    for (const rule of perms) {
      // @invariant:rule-shape
      if (!rule || typeof rule !== 'object') {
        problems.push(`invariants: agent ${id} has a non-object permission rule`);
        continue;
      }
      if (typeof rule.action !== 'string' || !rule.action.trim()) {
        problems.push(`invariants: agent ${id} has a permission rule with no action`);
      }
      if (typeof rule.resource !== 'string' || !rule.resource.trim()) {
        problems.push(`invariants: agent ${id} has a permission rule with no resource`);
      }
      // @invariant:effect-enum
      if (!VALID_EFFECTS.has(rule.effect)) {
        problems.push(
          `invariants: agent ${id} has invalid effect ${fmt(rule.effect)} (expected allow/deny/ask)`,
        );
      }
      // @invariant:skill-exists
      if (rule.action === 'skill' && rule.resource !== '*' && !skillIds.has(rule.resource)) {
        problems.push(
          `invariants: agent ${id} allows skill "${rule.resource}" which is not defined`,
        );
      }
    }
    // @invariant:worker-subagent
    if (
      ['backend-plan', 'backend-build', 'reviewer', 'tester'].includes(id) &&
      !hasRule(perms, 'subagent', '*', 'deny')
    ) {
      problems.push(`invariants: worker ${id} must deny all subagent delegation`);
    }
    // @invariant:readonly-edit
    if (['reviewer', 'tester'].includes(id) && !hasRule(perms, 'edit', '*', 'deny')) {
      problems.push(`invariants: read-only agent ${id} must deny all edits`);
    }
    for (const [action, resource] of secretDenials) {
      if (!denied(perms, action, resource)) {
        problems.push(`invariants: agent ${id} must deny ${action} ${resource}`);
      }
    }
    for (const resource of dangerousShell) {
      if (!denied(perms, 'shell', resource)) {
        problems.push(`invariants: agent ${id} must deny shell ${resource}`);
      }
    }
  }

  const build = agents.get('backend-build');
  if (build) {
    const perms = Array.isArray(build.permissions) ? build.permissions : [];
    for (const resource of [
      'src/generated/**',
      '.git/**',
      '.opencode/**',
      'config/opencode-contract.json',
      '.github/workflows/release.yml',
      'prisma/migrations/**/*.sql',
    ]) {
      if (!denied(perms, 'edit', resource)) {
        problems.push(`invariants: backend-build must deny edit ${resource}`);
      }
    }
  }

  const tester = agents.get('tester');
  if (tester) {
    const perms = Array.isArray(tester.permissions) ? tester.permissions : [];
    for (const rule of perms) {
      if (
        rule &&
        rule.action === 'shell' &&
        rule.effect === 'allow' &&
        /test:e2e|npm run validate|migrate|seed:admin/.test(rule.resource)
      ) {
        problems.push(`invariants: tester must not allow mutating shell ${rule.resource}`);
      }
    }
  }

  // @invariant:backend-plan-no-delegation
  const plan = agents.get('backend-plan');
  if (plan) {
    const perms = Array.isArray(plan.permissions) ? plan.permissions : [];
    // @invariant:plan-subagent
    if (!hasRule(perms, 'subagent', '*', 'deny')) {
      problems.push('invariants: backend-plan must deny subagent delegation by default');
    }
    const allowed = new Set(
      perms
        .filter((rule) => rule && rule.action === 'subagent' && rule.effect === 'allow')
        .map((rule) => rule.resource),
    );
    for (const target of allowed) {
      problems.push(`invariants: backend-plan must not allow subagent "${target}"`);
    }
    // @invariant:plan-shell
    if (!hasRule(perms, 'edit', '*', 'deny')) {
      problems.push('invariants: backend-plan must deny all edits');
    }
    if (!hasRule(perms, 'shell', '*', 'deny')) {
      problems.push('invariants: backend-plan must deny all shell commands');
    }
  }

  // @invariant:backend-orchestrator-topology
  const orchestrator = agents.get('backend-orchestrator');
  if (orchestrator) {
    const perms = Array.isArray(orchestrator.permissions) ? orchestrator.permissions : [];
    if (!hasRule(perms, 'edit', '*', 'deny')) {
      problems.push('invariants: backend-orchestrator must deny all edits');
    }
    if (!hasRule(perms, 'shell', '*', 'deny')) {
      problems.push('invariants: backend-orchestrator must deny all shell commands');
    }
    if (!hasRule(perms, 'subagent', '*', 'deny')) {
      problems.push(
        'invariants: backend-orchestrator must deny all subagent delegation by default',
      );
    }
    const expectedDelegates = new Set([
      'backend-plan',
      'backend-build',
      'reviewer',
      'tester',
      'git-closeout',
    ]);
    const allowed = new Set(
      perms
        .filter((rule) => rule && rule.action === 'subagent' && rule.effect === 'allow')
        .map((rule) => rule.resource),
    );
    for (const target of expectedDelegates) {
      if (!allowed.has(target)) {
        problems.push(`invariants: backend-orchestrator must allow subagent "${target}"`);
      }
    }
    for (const target of allowed) {
      if (!expectedDelegates.has(target)) {
        problems.push(`invariants: backend-orchestrator must not allow subagent "${target}"`);
      }
    }
  }

  // @invariant:git-closeout-no-delegation
  const closeout = agents.get('git-closeout');
  if (closeout) {
    const perms = Array.isArray(closeout.permissions) ? closeout.permissions : [];
    if (!hasRule(perms, 'subagent', '*', 'deny')) {
      problems.push('invariants: git-closeout must deny subagent delegation by default');
    }
    const delegated = perms.filter(
      (rule) => rule && rule.action === 'subagent' && rule.effect === 'allow',
    );
    for (const rule of delegated) {
      problems.push(`invariants: git-closeout must not allow subagent "${rule.resource}"`);
    }
  }

  // @invariant:git-closeout-readonly
  if (closeout) {
    const perms = Array.isArray(closeout.permissions) ? closeout.permissions : [];
    if (!hasRule(perms, 'edit', '*', 'deny')) {
      problems.push('invariants: git-closeout must deny all edits');
    }
  }

  // @invariant:git-closeout-shell
  if (closeout) {
    const perms = Array.isArray(closeout.permissions) ? closeout.permissions : [];
    if (!hasRule(perms, 'shell', '*', 'deny')) {
      problems.push('invariants: git-closeout must deny all shell commands');
    }
    const allowedShells = new Set(
      perms
        .filter((rule) => rule && rule.action === 'shell' && rule.effect === 'allow')
        .map((rule) => rule.resource),
    );
    const expectedShells = new Set([
      'node scripts/git-closeout-report.mts --mode start',
      'node scripts/git-closeout-report.mts --mode closeout',
    ]);
    for (const cmd of expectedShells) {
      if (!allowedShells.has(cmd)) {
        problems.push(`invariants: git-closeout must allow shell "${cmd}"`);
      }
    }
    for (const cmd of allowedShells) {
      if (!expectedShells.has(cmd as string)) {
        problems.push(`invariants: git-closeout must not allow shell "${cmd}"`);
      }
    }
  }
  return problems;
}

function listMarkdown(directory) {
  const found = new Map();
  const walk = (current) => {
    if (!existsSync(current)) return;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && entry.name.endsWith('.md')) {
        found.set(entry.name.slice(0, -3), path);
      }
    }
  };
  walk(directory);
  return found;
}

function buildFileView() {
  const rootConfig = readJson(ROOT_CONFIG);
  const shape = validateRootShape(rootConfig);
  const agents = new Map();
  for (const [id, path] of listMarkdown(AGENTS_DIR)) {
    shape.push(...validateFrontmatterText(readFileSync(path, 'utf8'), relative(ROOT, path)));
    const frontmatter = parseFrontmatter(path);
    agents.set(id, {
      description: frontmatter.description,
      mode: frontmatter.mode,
      model: frontmatter.model,
      steps: frontmatter.steps,
      permissions: frontmatter.permissions ?? [],
      prompt_sha256: promptHash(markdownBody(readFileSync(path, 'utf8'))),
    });
  }
  const commands = new Map();
  for (const [id, path] of listMarkdown(COMMANDS_DIR)) {
    shape.push(...validateFrontmatterText(readFileSync(path, 'utf8'), relative(ROOT, path)));
    const frontmatter = parseFrontmatter(path);
    commands.set(id, {
      description: frontmatter.description,
      agent: frontmatter.agent,
      subagent: frontmatter.subagent,
      prompt_sha256: promptHash(markdownBody(readFileSync(path, 'utf8'))),
    });
  }
  const skills = new Map();
  if (existsSync(SKILLS_DIR)) {
    for (const dir of readdirSync(SKILLS_DIR, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const path = join(SKILLS_DIR, dir.name, 'SKILL.md');
      if (!existsSync(path)) continue;
      const text = readFileSync(path, 'utf8');
      const frontmatter = parseFrontmatter(path);
      skills.set(dir.name, {
        id: dir.name,
        description: frontmatter.description,
        prompt_sha256: promptHash(markdownBody(text)),
      });
    }
  }
  return {
    agents,
    commands,
    skills,
    shape,
    default_agent: rootConfig.default_agent,
    forbidden: FORBIDDEN.filter((key) => Object.hasOwn(rootConfig, key) && rootConfig[key] != null),
    rootDefinitions: ROOT_DEFINITIONS.filter(
      (key) => Object.hasOwn(rootConfig, key) && rootConfig[key] != null,
    ),
  };
}

function fetchDynamicView() {
  const result = spawnSync('opencode', ['debug', 'agents'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 25000,
  });
  if (result.error || result.status !== 0) return null;
  const output = result.stdout || '';
  const start = output.indexOf('[');
  const end = output.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  try {
    const list = JSON.parse(output.slice(start, end + 1));
    if (!Array.isArray(list)) return null;
    return new Map(list.map((agent) => [agent.id, agent]));
  } catch {
    return null;
  }
}

function compareFiles(view, contract) {
  const problems = [];
  const expectedAgents = new Map<string, any>(contract.agents.map((agent) => [agent.id, agent]));
  const expectedCommands = new Map<string, any>(
    contract.commands.map((command) => [command.id, command]),
  );

  if (contract.version !== CONTRACT_VERSION) {
    problems.push(
      `files: contract.version: expected ${CONTRACT_VERSION}, got ${fmt(contract.version)}`,
    );
  }
  for (const key of view.rootDefinitions) {
    problems.push(`files: root config defines ${key}; definitions must live in .opencode/*.md`);
  }

  for (const id of expectedAgents.keys()) {
    if (!view.agents.has(id)) problems.push(`files: - agent ${id} (missing)`);
  }
  for (const id of view.agents.keys()) {
    if (!expectedAgents.has(id)) problems.push(`files: + agent ${id} (unexpected)`);
  }
  for (const id of expectedCommands.keys()) {
    if (!view.commands.has(id)) problems.push(`files: - command ${id} (missing)`);
  }
  for (const id of view.commands.keys()) {
    if (!expectedCommands.has(id)) problems.push(`files: + command ${id} (unexpected)`);
  }

  const expectedSkills = new Map<string, any>(
    (contract.skills ?? []).map((skill) => [skill.id, skill]),
  );
  for (const id of expectedSkills.keys()) {
    if (!view.skills.has(id)) problems.push(`files: - skill ${id} (missing)`);
  }
  for (const id of view.skills.keys()) {
    if (!expectedSkills.has(id)) problems.push(`files: + skill ${id} (unexpected)`);
  }
  for (const [id, expected] of expectedSkills) {
    const actual = view.skills.get(id);
    if (!actual) continue;
    for (const key of ['description', 'prompt_sha256']) {
      if (norm(expected[key]) !== norm(actual[key])) {
        problems.push(
          `files: skill ${id}.${key}: expected ${fmt(expected[key])}, got ${fmt(actual[key])}`,
        );
      }
    }
  }

  for (const [id, expected] of expectedAgents) {
    const actual = view.agents.get(id);
    if (!actual) continue;
    for (const key of ['description', 'mode', 'model', 'steps']) {
      if (norm(expected[key]) !== norm(actual[key])) {
        problems.push(
          `files: agent ${id}.${key}: expected ${fmt(expected[key])}, got ${fmt(actual[key])}`,
        );
      }
    }
    const expectedPermissions = expected.permissions ?? [];
    const actualPermissions = actual.permissions ?? [];
    if (JSON.stringify(actualPermissions) !== JSON.stringify(expectedPermissions)) {
      problems.push(
        `files: agent ${id}.permissions: expected ${fmt(expectedPermissions)}, got ${fmt(actualPermissions)}`,
      );
    }
    if (!expected.prompt_sha256) {
      problems.push(`files: agent ${id}.prompt_sha256 missing in contract`);
    } else if (norm(expected.prompt_sha256) !== norm(actual.prompt_sha256)) {
      problems.push(
        `files: agent ${id}.prompt_sha256: expected ${expected.prompt_sha256}, got ${actual.prompt_sha256}`,
      );
    }
  }

  for (const [id, expected] of expectedCommands) {
    const actual = view.commands.get(id);
    if (!actual) continue;
    for (const key of ['description', 'agent', 'subagent']) {
      if (norm(expected[key]) !== norm(actual[key])) {
        problems.push(
          `files: command ${id}.${key}: expected ${fmt(expected[key])}, got ${fmt(actual[key])}`,
        );
      }
    }
    if (!expected.prompt_sha256) {
      problems.push(`files: command ${id}.prompt_sha256 missing in contract`);
    } else if (norm(expected.prompt_sha256) !== norm(actual.prompt_sha256)) {
      problems.push(
        `files: command ${id}.prompt_sha256: expected ${expected.prompt_sha256}, got ${actual.prompt_sha256}`,
      );
    }
  }

  if (norm(contract.default_agent) !== norm(view.default_agent)) {
    problems.push(
      `files: default_agent: expected ${fmt(contract.default_agent)}, got ${fmt(view.default_agent)}`,
    );
  }
  for (const key of view.forbidden) {
    problems.push(`files: forbidden top-level key present: ${key}`);
  }
  return problems;
}

function compareDynamic(dynamic, contract) {
  const problems = [];
  const home = homedir();
  const expand = (resource) =>
    resource.startsWith('~/') ? join(home, resource.slice(2)) : resource;

  for (const expected of contract.agents) {
    const actual = dynamic.get(expected.id);
    if (!actual) {
      problems.push(`dynamic: - agent ${expected.id} (not in effective config)`);
      continue;
    }
    if (norm(expected.mode) !== norm(actual.mode)) {
      problems.push(
        `dynamic: agent ${expected.id}.mode: expected ${fmt(expected.mode)}, got ${fmt(actual.mode)}`,
      );
    }
    const model = actual.model;
    const actualModel = model
      ? `${model.providerID}/${model.id}${model.variant ? `#${model.variant}` : ''}`
      : undefined;
    if (norm(expected.model) !== norm(actualModel)) {
      problems.push(
        `dynamic: agent ${expected.id}.model: expected ${fmt(expected.model)}, got ${fmt(actualModel)}`,
      );
    }
    if (norm(expected.steps) !== norm(actual.steps)) {
      problems.push(
        `dynamic: agent ${expected.id}.steps: expected ${fmt(expected.steps)}, got ${fmt(actual.steps)}`,
      );
    }

    // OpenCode merges global/built-in rules into each agent. Match the
    // contract's ordered rules as a subsequence of the effective rules.
    const effective = (actual.permissions ?? []).map((rule) => ({
      action: rule.action,
      resource: expand(rule.resource),
      effect: rule.effect,
    }));
    let cursor = 0;
    for (const rule of expected.permissions ?? []) {
      const target = { ...rule, resource: expand(rule.resource) };
      let found = false;
      while (cursor < effective.length) {
        const candidate = effective[cursor++];
        if (
          candidate.action === target.action &&
          candidate.resource === target.resource &&
          candidate.effect === target.effect
        ) {
          found = true;
          break;
        }
      }
      if (!found) {
        problems.push(
          `dynamic: agent ${expected.id}: rule ${fmt(rule)} missing/out of order in effective config`,
        );
      }
    }
  }
  return problems;
}

function shapeSelfTest() {
  const withSchema = (cfg) => ({ $schema: SCHEMA_URL, ...cfg });
  const fm = (body) => `---\n${body}\n---\nbody\n`;
  const cases = [
    {
      name: 'references-object-map',
      expect: 0,
      cfg: withSchema({ references: { a: { path: '/a', description: 'A' }, b: '/b' } }),
    },
    {
      name: 'references-array',
      expect: 1,
      cfg: withSchema({ references: [{ name: 'a', path: '/a' }] }),
    },
    {
      name: 'legacy-singular-reference',
      expect: 1,
      cfg: withSchema({ reference: { path: '/a' } }),
    },
    {
      name: 'references-empty-path',
      expect: 1,
      cfg: withSchema({ references: { a: { path: '', description: 'A' } } }),
    },
    { name: 'references-bad-value', expect: 1, cfg: withSchema({ references: { a: 42 } }) },
    {
      name: 'frontmatter-v2',
      expect: 0,
      text: fm(
        'description: x\npermissions:\n  - action: edit\n    resource: "*"\n    effect: deny',
      ),
    },
    { name: 'frontmatter-deprecated-key', expect: 1, text: fm('description: x\ntools: read') },
    {
      name: 'frontmatter-dead-action',
      expect: 1,
      text: fm('permissions:\n  - action: lsp\n    resource: "*"\n    effect: allow'),
    },
  ];
  const problems = [];
  for (const testCase of cases) {
    const found = testCase.cfg
      ? validateRootShape(testCase.cfg, testCase.name)
      : validateFrontmatterText(testCase.text, testCase.name);
    if (found.length !== testCase.expect) {
      problems.push(
        `self-test ${testCase.name}: expected ${testCase.expect} problem(s), got ${JSON.stringify(found)}`,
      );
    }
  }
  return { count: cases.length, problems };
}

function invariantSelfTest() {
  const rule = (action, resource, effect) => ({ action, resource, effect });
  const common = () => {
    const r = [];
    for (const [action, resource] of [
      ['read', '.env'],
      ['read', '.env.*'],
      ['edit', '.env'],
      ['edit', '.env.*'],
      ['edit', '**/*.key'],
      ['edit', '**/*.pem'],
    ])
      r.push(rule(action, resource, 'deny'));
    for (const resource of [
      'git push *',
      'git push --force*',
      'git reset --hard*',
      'git clean -fd*',
      'git rebase*',
      'git commit --amend*',
      'gh *',
      'npm publish*',
      'docker push*',
      'prisma migrate reset*',
      'prisma db push*',
      'restore-db.sh*',
      'pg_restore*',
      'pkill*',
      'killall*',
      'docker compose down*',
    ])
      r.push(rule('shell', resource, 'deny'));
    return r;
  };
  const makeView = ({
    broken = false,
    closeout,
    commandAgent = 'tester',
    unknownSkill = false,
    badEffect = false,
  } = {}) => {
    const base = broken ? [] : common();
    const closeoutPerms = closeout ?? [
      rule('subagent', '*', 'deny'),
      rule('edit', '*', 'deny'),
      rule('shell', '*', 'deny'),
      rule('shell', 'node scripts/git-closeout-report.mts --mode start', 'allow'),
      rule('shell', 'node scripts/git-closeout-report.mts --mode closeout', 'allow'),
      ...base,
    ];
    const planPerms = broken
      ? base
      : [
          rule('subagent', '*', 'deny'),
          rule('edit', '*', 'deny'),
          rule('shell', '*', 'deny'),
          ...base,
        ];
    const orchestratorPerms = broken
      ? base
      : [
          rule('subagent', '*', 'deny'),
          rule('subagent', 'backend-plan', 'allow'),
          rule('subagent', 'backend-build', 'allow'),
          rule('subagent', 'reviewer', 'allow'),
          rule('subagent', 'tester', 'allow'),
          rule('subagent', 'git-closeout', 'allow'),
          rule('edit', '*', 'deny'),
          rule('shell', '*', 'deny'),
          ...base,
        ];
    const worker = (extra = []) =>
      broken ? [...base] : [rule('subagent', '*', 'deny'), ...extra, ...base];
    const agents = new Map([
      ['backend-orchestrator', { description: 'o', permissions: orchestratorPerms }],
      ['git-closeout', { description: 'g', permissions: closeoutPerms }],
      ['backend-plan', { description: 'p', permissions: planPerms }],
      [
        'backend-build',
        {
          description: 'w',
          permissions: worker([
            rule('edit', 'src/generated/**', 'deny'),
            rule('edit', '.git/**', 'deny'),
            rule('edit', '.opencode/**', 'deny'),
            rule('edit', 'config/opencode-contract.json', 'deny'),
            rule('edit', '.github/workflows/release.yml', 'deny'),
            rule('edit', 'prisma/migrations/**/*.sql', 'deny'),
          ]),
        },
      ],
      [
        'reviewer',
        {
          description: 'r',
          permissions: worker([rule('edit', '*', 'deny')]),
        },
      ],
      [
        'tester',
        {
          description: 't',
          permissions: worker([rule('edit', '*', 'deny')]),
        },
      ],
    ]);
    if (unknownSkill) planPerms.push(rule('skill', 'missing-skill', 'allow'));
    if (badEffect) planPerms.push(rule('read', '*', 'maybe'));
    return {
      agents,
      commands: new Map([['verify', { description: 'c', agent: commandAgent }]]),
      skills: new Map([['backend-testing', { description: 's' }]]),
    };
  };
  const contract = { default_agent: 'backend-orchestrator' };
  const cases = [
    { name: 'invariants-valid', ok: true, view: makeView() },
    {
      name: 'invariants-bad-command-agent',
      ok: false,
      view: makeView({ commandAgent: 'missing-agent' }),
    },
    { name: 'invariants-unknown-skill', ok: false, view: makeView({ unknownSkill: true }) },
    { name: 'invariants-worker-delegation', ok: false, view: makeView({ broken: true }) },
    { name: 'invariants-bad-effect', ok: false, view: makeView({ badEffect: true }) },
    {
      name: 'invariants-git-closeout-delegates',
      ok: false,
      view: makeView({
        closeout: [
          rule('subagent', '*', 'deny'),
          rule('subagent', 'backend-build', 'allow'),
          rule('edit', '*', 'deny'),
          rule('shell', '*', 'deny'),
          rule('shell', 'node scripts/git-closeout-report.mts --mode start', 'allow'),
          rule('shell', 'node scripts/git-closeout-report.mts --mode closeout', 'allow'),
        ],
      }),
    },
    {
      name: 'invariants-git-closeout-shell-escape',
      ok: false,
      view: makeView({
        closeout: [
          rule('subagent', '*', 'deny'),
          rule('edit', '*', 'deny'),
          rule('shell', '*', 'deny'),
          rule('shell', 'node scripts/git-closeout-report.mts --mode start', 'allow'),
          rule('shell', 'node scripts/git-closeout-report.mts --mode closeout', 'allow'),
          rule('shell', 'git push', 'allow'),
        ],
      }),
    },
  ];
  const problems = [];
  for (const testCase of cases) {
    const found = validateInvariants(testCase.view, contract);
    const passed = testCase.ok ? found.length === 0 : found.length > 0;
    if (!passed) {
      problems.push(
        `self-test ${testCase.name}: expected ${testCase.ok ? 'no' : 'some'} problem(s), got ${JSON.stringify(found)}`,
      );
    }
  }
  return { count: cases.length, problems };
}

function main() {
  const shape = shapeSelfTest();
  const invariants = invariantSelfTest();
  const selfTest = {
    count: shape.count + invariants.count,
    problems: [...shape.problems, ...invariants.problems],
  };
  if (selfTest.problems.length) {
    console.error(`self-test FAIL: ${selfTest.problems.length} mismatch(es)`);
    for (const problem of selfTest.problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`self-test: ${selfTest.count} fixtures passed`);
  if (process.argv.includes('--self-test')) return;

  let contract;
  try {
    contract = readJson(CONTRACT_FILE);
  } catch (error) {
    console.error(`contract FAIL: ${error.message}`);
    process.exit(1);
  }

  const problems = [];
  for (const name of ['opencode.json', 'opencode.jsonc']) {
    const path = join(ROOT, '.opencode', name);
    if (existsSync(path))
      problems.push(`${relative(ROOT, path)} exists (overrides the root config)`);
  }

  let fileView;
  try {
    fileView = buildFileView();
  } catch (error) {
    console.error(`contract FAIL: ${error.message}`);
    process.exit(1);
  }
  problems.push(...compareFiles(fileView, contract));
  problems.push(...validateInvariants(fileView, contract));
  problems.push(...fileView.shape);

  const dynamic = fetchDynamicView();
  if (dynamic) {
    problems.push(...compareDynamic(dynamic, contract));
    console.log('source: files (exact) + opencode debug agents (effective config)');
  } else {
    problems.push('dynamic: `opencode debug agents` unavailable — files-only result is not a pass');
  }

  if (problems.length) {
    console.error(`contract FAIL: ${problems.length} mismatch(es)`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `contract OK: ${contract.agents.length} agents, ${contract.commands.length} commands, ${contract.skills.length} skills`,
  );
}

main();
