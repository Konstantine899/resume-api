#!/usr/bin/env node
// Read-only git/PR report for the git-closeout worker. Two modes, no mutations.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, openSync, appendFileSync, closeSync, readFileSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const modeArg = process.argv.find((a) => a.startsWith('--mode'));
const mode = modeArg
  ? modeArg.startsWith('--mode=')
    ? modeArg.slice(7)
    : process.argv[process.argv.indexOf(modeArg) + 1] || ''
  : '';
if (mode !== 'start' && mode !== 'closeout') {
  console.error('usage: git-closeout-report.mts --mode start|closeout');
  process.exit(1);
}

const run = (cmd, args, timeout = 15000) => {
  const out = execFileSync(cmd, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout,
  });
  return out.trim();
};

const lines = [];
const commands = [];
const exitCodes = [];
const record = (cmd, args, timeout = 15000) => {
  commands.push(`${cmd} ${args.join(' ')}`.trim());
  try {
    const out = run(cmd, args, timeout);
    exitCodes.push(0);
    return { ok: true, out };
  } catch (error) {
    exitCodes.push(error.status ?? 1);
    return { ok: false, out: '', error };
  }
};

const repo = basenameSafe(process.cwd());
function basenameSafe(dir) {
  const parts = dir.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] || 'unknown';
}

let branch = 'HEAD';
{
  const r = record('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (r.ok && r.out) branch = r.out;
}
lines.push(`branch: ${branch}`);

if (mode === 'start') {
  const d = record('git', ['rev-parse', '--verify', 'refs/remotes/origin/dev']);
  lines.push(`origin-dev: ${d.ok ? d.out : 'unknown'}`);
  lines.push('advisory: create feature branch from fresh dev');
} else {
  let head = 'none';
  const h = record('git', ['rev-parse', 'HEAD']);
  if (h.ok) head = h.out;
  lines.push(`commit: ${head}`);

  let blocker = 'none';
  if (branch === 'HEAD') blocker = 'branch-missing';
  else if (head === 'none') blocker = 'commit-missing';

  let tip = 'unknown';
  const t = record('git', [
    'for-each-ref',
    '--format=%(creatordate:iso8601)',
    `refs/heads/${branch}`,
  ]);
  if (t.ok && t.out) tip = t.out.split(/\r?\n/)[0];
  lines.push(`tip_commit_date: ${tip}`);

  let created = 'unknown';
  const c = record('git', ['reflog', 'show', '--format=%cd', '--date=iso', branch]);
  if (c.ok && c.out) created = c.out.split(/\r?\n/)[0];
  lines.push(`branch_created_at: ${created}`);

  const d = record('git', ['rev-parse', '--verify', 'refs/remotes/origin/dev']);
  let base = 'unknown';
  if (d.ok && head !== 'none') {
    const m = record('git', ['merge-base', 'HEAD', 'origin/dev']);
    if (!m.ok) base = 'no-common-history';
    else if (m.out === d.out) base = 'up-to-date-with-dev';
    else base = 'behind-dev';
  }
  lines.push(`base: ${base}`);
  if (base === 'unknown' || base === 'no-common-history') blocker = 'base-unknown';

  let dirty = 0;
  const s = record('git', ['status', '--porcelain=v1']);
  if (s.ok && s.out) dirty = s.out.split(/\r?\n/).filter(Boolean).length;
  lines.push(`dirty files: ${dirty}`);

  let remote = 'absent';
  const ru = record('git', ['remote', 'get-url', 'origin']);
  if (ru.ok) {
    const ls = record('git', ['ls-remote', '--heads', 'origin', branch], 20000);
    if (!ls.ok) remote = 'unreachable';
    else if (ls.out.includes(`refs/heads/${branch}`)) remote = 'present';
  }
  lines.push(`remote: ${remote}`);
  let remoteHead = '';
  if (remote === 'present') {
    const ls2 = record('git', ['ls-remote', '--heads', 'origin', branch], 20000);
    const m = ls2.out.match(/^([0-9a-f]{40})\s+refs\/heads\//m);
    if (m) remoteHead = m[1];
  }
  const pushed = remote === 'present' && !!remoteHead && remoteHead === head ? 'yes' : 'no';
  lines.push(`pushed: ${pushed}`);

  let prState = 'none';
  let baseRef = 'unknown';
  const pv = record('gh', [
    'pr',
    'view',
    branch,
    '--json',
    'number,state,url,headRefName,baseRefName',
  ]);
  if (pv.ok) {
    try {
      const j = JSON.parse(pv.out);
      baseRef = j.baseRefName || 'unknown';
      prState = String(j.number || j.url || 'present');
    } catch {
      prState = 'partial';
    }
  } else if (exitCodes[exitCodes.length - 1] === 127 || /not found/i.test(String(pv.error))) {
    prState = 'unavailable';
  }
  lines.push(`base_ref: ${baseRef}`);

  const pl = record('gh', [
    'pr',
    'list',
    '--head',
    branch,
    '--state',
    'open',
    '--limit',
    '100',
    '--json',
    'number,url',
  ]);
  let primary = 'none';
  if (pl.ok) {
    try {
      const j = JSON.parse(pl.out);
      if (Array.isArray(j) && j.length) primary = j.map((x) => x.url || `#${x.number}`).join(', ');
    } catch {
      primary = 'partial';
    }
  } else if (prState !== 'unavailable') primary = 'partial';

  const slug = branch.startsWith('feature/') ? branch.slice('feature/'.length) : '';
  let related = 'none';
  if (slug && prState !== 'unavailable') {
    const ps = record('gh', [
      'pr',
      'list',
      '--search',
      `head:${branch} OR ${slug} in:title`,
      '--state',
      'open',
      '--limit',
      '100',
      '--json',
      'number,url,headRefName,baseRefName',
    ]);
    if (ps.ok) {
      try {
        const j = JSON.parse(ps.out);
        if (Array.isArray(j) && j.length)
          related = j.map((x) => x.url || `#${x.number}`).join(', ');
      } catch {
        related = 'partial';
      }
    } else related = 'partial';
  } else if (!slug) related = 'partial';

  const openPRs = [primary, related].filter((x) => x !== 'none').join(', ') || 'none';
  if (prState === 'unavailable' || primary === 'partial' || related === 'partial') {
    lines.push(`open PRs: ${openPRs === 'none' ? 'partial' : openPRs}`);
    lines.push('PR search incomplete — verify with gh pr list --state open');
  } else lines.push(`open PRs: ${openPRs}`);
  lines.push(`blocker: ${blocker}`);
}

// Structured audit, one line per invocation.
const auditDir = join(homedir(), '.opencode', 'orchestration');
mkdirSync(auditDir, { recursive: true });
const logPath = join(auditDir, 'git-closeout.log');
const lockPath = `${logPath}.lock`;
const deadline = Date.now() + 5000;
let lock;
while (Date.now() < deadline) {
  try {
    lock = openSync(lockPath, 'wx');
    break;
  } catch {
    /* wait */
  }
}
if (!lock) {
  console.error('audit lock timeout');
  process.exit(1);
}
try {
  const body = lines.join('\n');
  const entry = {
    timestamp: new Date().toISOString(),
    mode,
    repo,
    branch,
    commands,
    exit_codes: exitCodes,
    output_sha256: createHash('sha256').update(body).digest('hex'),
    pr_state: prStateForAudit(),
  };
  appendFileSync(logPath, JSON.stringify(entry) + '\n', 'utf8');
  const raw = readFileSync(logPath, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  if (raw.length > 1000) writeFileSync(logPath, raw.slice(-1000).join('\n') + '\n', 'utf8');
} finally {
  closeSync(lock);
  try {
    unlinkSync(lockPath);
  } catch {
    /* ignore */
  }
}
function prStateForAudit() {
  return mode === 'start' ? 'start' : 'closeout';
}
function writeFileSync(p, data) {
  const f = openSync(p, 'w');
  try {
    appendFileSync(f, data);
  } finally {
    closeSync(f);
  }
}

console.log(lines.join('\n'));
