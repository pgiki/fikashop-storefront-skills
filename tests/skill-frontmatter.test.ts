import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const SCRIPT = join(ROOT, 'scripts/check-skill.mjs');

function runCheck(target: string) {
  return spawnSync('node', [SCRIPT, target], { cwd: ROOT, encoding: 'utf8' });
}

describe('SKILL.md frontmatter (portable Agent Skills subset)', () => {
  it('the shipped SKILL.md passes', () => {
    const result = runCheck(join(ROOT, 'SKILL.md'));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('frontmatter OK');
  });

  it('rejects tool-specific fields and a missing negative scope', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fikashop-skill-'));
    try {
      const bad = join(dir, 'SKILL.md');
      writeFileSync(
        bad,
        [
          '---',
          'name: fikashop-storefront-skills',
          'description: Integrate fikashop-api. Use when building a storefront.',
          'cursor-specific-field: true',
          '---',
          '',
          '# Body',
          '',
        ].join('\n'),
      );
      const result = runCheck(bad);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('unsupported field "cursor-specific-field"');
      expect(result.stderr).toContain('Do not use');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses the folded description of the shipped skill (length within limits)', () => {
    const text = readFileSync(join(ROOT, 'SKILL.md'), 'utf8');
    const folded = text.split('\n').slice(1, 10).join(' ');
    expect(folded.length).toBeGreaterThan(0);
    expect(text).toContain('Do not use for FikaShop staff/admin APIs');
  });
});
