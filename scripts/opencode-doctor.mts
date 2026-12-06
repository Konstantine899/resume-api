import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const globalRepo =
  process.env.OPENCODE_CONFIG_HOME ??
  join(homedir(), '.local/share/opencode-references/opencode-config');
const checker = join(globalRepo, 'shared', 'scripts', 'check-config.mjs');

const steps = [
  ['project self-test', 'node', ['scripts/check-opencode-contract.mts', '--self-test']],
  ['project contract', 'node', ['scripts/check-opencode-contract.mts']],
  ['global self-test', 'node', [checker, '--self-test']],
  ['global static', 'node', [checker, '--static-only']],
  ['prisma validate', 'npx', ['prisma', 'validate']],
  ['type-check', 'npm', ['run', 'type-check']],
  ['lint', 'npm', ['run', 'lint']],
  ['git whitespace', 'git', ['diff', '--check']],
];

let passed = 0;
for (const [name, command, args] of steps) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
  const ok = result.status === 0;
  if (ok) passed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) {
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    if (output)
      console.log(
        output
          .split('\n')
          .map((line) => `      ${line}`)
          .join('\n'),
      );
  }
}
const total = steps.length;
console.log(`opencode doctor: ${passed}/${total} steps passed`);
if (!existsSync(checker)) {
  console.log(`note: global checker not found at ${checker}; run setup-opencode-portable first`);
}
process.exitCode = passed === total ? 0 : 1;
