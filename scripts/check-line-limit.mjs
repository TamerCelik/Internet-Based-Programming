#!/usr/bin/env node
/**
 * Enforces the project's SOLID modularity rule:
 * Every source and test code file must be <= 300 lines.
 */
import fs from 'node:fs';
import path from 'node:path';

const MAX_LINES = 300;
const ROOT_DIR = process.cwd();
const TARGET_DIRS = [
  'backend/src',
  'backend/prisma',
  'frontend/src',
  'tests',
  'scripts',
  'kidcont/server/src',
  'kidcont/server/test',
  'kidcont/mobile/src',
];
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.prisma']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', '.git', 'playwright-report', 'test-results']);

function collectCodeFiles(dirPath, collected = []) {
  if (!fs.existsSync(dirPath)) {
    return collected;
  }

  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectCodeFiles(fullPath, collected);
    } else if (CODE_EXTENSIONS.has(path.extname(entry.name))) {
      collected.push(fullPath);
    }
  }
  return collected;
}

function countLines(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  if (content.length === 0) return 0;
  return content.split(/\r?\n/).length;
}

const allFiles = TARGET_DIRS.flatMap((relDir) =>
  collectCodeFiles(path.join(ROOT_DIR, relDir))
);

const violations = [];
let maxObserved = { file: 'N/A', lines: 0 };

for (const filePath of allFiles) {
  const lines = countLines(filePath);
  const relPath = path.relative(ROOT_DIR, filePath).replace(/\\/g, '/');
  if (lines > maxObserved.lines) {
    maxObserved = { file: relPath, lines };
  }
  if (lines > MAX_LINES) {
    violations.push({ file: relPath, lines });
  }
}

if (violations.length > 0) {
  console.error(`\n[LINE-LIMIT FAIL] ${violations.length} file(s) exceed ${MAX_LINES} lines:`);
  for (const v of violations) {
    console.error(`  - ${v.file}: ${v.lines} lines (limit: ${MAX_LINES})`);
  }
  process.exit(1);
}

console.log(
  `[LINE-LIMIT PASS] Checked ${allFiles.length} code files. All <= ${MAX_LINES} lines (largest: ${maxObserved.file} @ ${maxObserved.lines} lines).`
);
