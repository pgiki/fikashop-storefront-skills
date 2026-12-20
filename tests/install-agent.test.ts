import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const SCRIPT = join(ROOT, 'scripts/install-agent.mjs');
const SKILL_DIR = join('.agents', 'skills', 'fikashop-storefront-skills');

function runInstall(args: string[]) {
  return spawnSync('node', [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8' });
}

describe('install-agent', () => {
  it('--dry-run --tool all lists each tool directory without installing', () => {
    const result = runInstall(['--tool', 'all', '--dry-run']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(
      `.claude${sep}skills${sep}fikashop-storefront-skills`,
    );
    expect(result.stdout).toContain(SKILL_DIR.split('/').join(sep));
    expect(result.stdout).toContain('[dry-run] would');
  });

  it('project-scope copy install populates the target and excludes .git/node_modules', () => {
    const target = mkdtempSync(join(tmpdir(), 'fikashop-install-'));
    try {
      const result = runInstall([
        '--tool', 'codex',
        '--scope', 'project',
        '--target', target,
        '--mode', 'copy',
      ]);
      expect(result.status, result.stderr).toBe(0);
      const dest = join(target, SKILL_DIR);
      expect(existsSync(join(dest, 'SKILL.md'))).toBe(true);
      expect(existsSync(join(dest, 'contracts', 'INTEGRATION.md'))).toBe(true);
      expect(readFileSync(join(dest, 'SKILL.md'), 'utf8')).toContain('name: fikashop-storefront-skills');
      expect(existsSync(join(dest, '.git'))).toBe(false);
      expect(existsSync(join(dest, 'node_modules'))).toBe(false);
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  });

  it('project-scope link install is a symlink and is idempotent', () => {
    const target = mkdtempSync(join(tmpdir(), 'fikashop-install-'));
    try {
      const args = [
        '--tool', 'codex',
        '--scope', 'project',
        '--target', target,
        '--mode', 'link',
      ];
      const first = runInstall(args);
      expect(first.status, first.stderr).toBe(0);
      const dest = join(target, SKILL_DIR);
      expect(lstatSync(dest).isSymbolicLink()).toBe(true);
      expect(existsSync(join(dest, 'SKILL.md'))).toBe(true);

      const second = runInstall(args);
      expect(second.status, second.stderr).toBe(0);
      expect(second.stdout).toContain('already installed');
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  });

  it('refuses to install inside the pack itself', () => {
    const result = runInstall([
      '--tool', 'codex',
      '--scope', 'project',
      '--target', ROOT,
      '--mode', 'copy',
    ]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Refusing to install into the skill pack itself');
  });

  it('rejects an unknown tool', () => {
    const result = runInstall(['--tool', 'no-such-tool', '--dry-run']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unknown --tool');
  });
});
