#!/usr/bin/env node
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, '.luacheckrc');

function gitChangedLuaFiles() {
  const bases = ['upstream/dev', 'origin/dev', 'dev'];
  let mergeBase = null;
  for (const base of bases) {
    const probe = spawnSync('git', ['rev-parse', '--verify', base], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    if (probe.status === 0) {
      const mb = spawnSync('git', ['merge-base', 'HEAD', base], {
        cwd: repoRoot,
        encoding: 'utf8',
      });
      if (mb.status === 0) {
        mergeBase = mb.stdout.trim();
        break;
      }
    }
  }
  const args = ['diff', '--name-only', '--diff-filter=ACMR'];
  if (mergeBase) args.push(mergeBase);
  args.push('HEAD');
  const diff = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
  const unstaged = spawnSync('git', ['diff', '--name-only', '--diff-filter=ACMR'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const untracked = spawnSync('git', ['ls-files', '--others', '--exclude-standard'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const names = new Set();
  for (const chunk of [diff.stdout, unstaged.stdout, untracked.stdout]) {
    for (const line of (chunk || '').split('\n')) {
      if (line.endsWith('.lua')) names.add(line);
    }
  }
  return [...names].filter((file) => fs.existsSync(path.join(repoRoot, file))).sort();
}

const cliFiles = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const files = (cliFiles.length ? cliFiles : gitChangedLuaFiles()).filter((file) =>
  fs.existsSync(path.isAbsolute(file) ? file : path.join(repoRoot, file))
);

if (!files.length) {
  console.log('[LUACHECK] No changed Lua files to lint.');
  process.exit(0);
}

if (!fs.existsSync(configPath)) {
  console.error('[LUACHECK] Missing .tools/.luacheckrc');
  process.exit(1);
}

const luacheck = spawnSync(
  'luacheck',
  [
    '--config',
    configPath,
    '--no-global',
    '--no-unused-args',
    '--no-max-line-length',
    ...files,
  ],
  { cwd: repoRoot, encoding: 'utf8' }
);

if (luacheck.error) {
  console.error('[LUACHECK] Failed to run luacheck:', luacheck.error.message);
  process.exit(1);
}

process.stdout.write(luacheck.stdout || '');
process.stderr.write(luacheck.stderr || '');
process.exit(luacheck.status == null ? 1 : luacheck.status);
