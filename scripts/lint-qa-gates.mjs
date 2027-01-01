#!/usr/bin/env node
/**
 * Automated Static Lint & TÜBİTAK 2209-A / KVKK Policy Gate (Zero external deps).
 * Checks:
 *  1. Valid JSON across package.json, Postman collection, and PWA manifest.
 *  2. Zero forbidden 3rd-party ad/analytics/tracker SDKs in dependencies.
 *  3. Static hygiene in backend/src and frontend/src (no debugger;, no leaked JWT/private keys).
 *  4. KVKK static schema check (no Bytes/audio/video/recording/PII columns in Prisma schema).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const violations = [];

const JSON_FILES = [
  'backend/package.json',
  'frontend/package.json',
  'tests/package.json',
  'kidcont/server/package.json',
  'kidcont/mobile/package.json',
  'docs/postman_collection.json',
  'frontend/public/manifest.json',
];

const PACKAGE_FILES = [
  'backend/package.json',
  'frontend/package.json',
  'tests/package.json',
  'kidcont/server/package.json',
  'kidcont/mobile/package.json',
];

const FORBIDDEN_SDKS = [
  'google-analytics',
  'react-ga',
  'firebase-analytics',
  '@firebase/analytics',
  'mixpanel',
  'amplitude',
  '@amplitude/analytics',
  'segment',
  '@segment/analytics',
  'admob',
  'facebook-pixel',
  'hotjar',
  'sentry',
  '@sentry/',
  'posthog',
  'plausible',
  'matomo',
  'clarity',
  'appsflyer',
  'adjust',
];

const FORBIDDEN_SCHEMA_PATTERNS = [
  { regex: /\bBytes\b/, label: 'Binary media column (Bytes)' },
  { regex: /\b(videoUrl|audioUrl|recordingUrl|audioBlob|videoBlob)\b/i, label: 'Media recording field' },
  { regex: /\b(voice_notes|audio\s+TEXT|video\s+TEXT)\b/i, label: 'Server-side audio/video recording table or column' },
  { regex: /\b(tcKimlik|nationalId|phoneNumber|gpsLocation)\b/i, label: 'Forbidden PII field' },
];

const SOURCE_HYGIENE_PATTERNS = [
  { regex: /\bdebugger\s*;/, label: 'Forgotten debugger statement' },
  { regex: /eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/, label: 'Hardcoded JWT token' },
  { regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, label: 'Hardcoded private key' },
];

function collectSourceFiles(dirPath, collected = []) {
  if (!fs.existsSync(dirPath)) return collected;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'build') continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, collected);
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      collected.push(full);
    }
  }
  return collected;
}

// 1. Validate JSON files
let jsonChecked = 0;
const parsedPackages = new Map();
for (const relPath of JSON_FILES) {
  const fullPath = path.join(ROOT_DIR, relPath);
  if (!fs.existsSync(fullPath)) continue;
  jsonChecked += 1;
  try {
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    if (PACKAGE_FILES.includes(relPath)) {
      parsedPackages.set(relPath, parsed);
    }
  } catch (err) {
    violations.push(`[JSON] Invalid JSON in ${relPath}: ${err.message}`);
  }
}

// 2. Check forbidden 3rd-party ad/tracker SDKs
let depsScanned = 0;
for (const [relPath, pkg] of parsedPackages.entries()) {
  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
  };
  for (const depName of Object.keys(allDeps)) {
    depsScanned += 1;
    const lower = depName.toLowerCase();
    const matched = FORBIDDEN_SDKS.find((bad) => lower === bad || lower.startsWith(bad));
    if (matched) {
      violations.push(`[TRACKER-POLICY] Forbidden ad/tracker SDK "${depName}" found in ${relPath}`);
    }
  }
}

// 3. Static source hygiene in backend/src, frontend/src, and kidcont/
const sourceFiles = [
  ...collectSourceFiles(path.join(ROOT_DIR, 'backend/src')),
  ...collectSourceFiles(path.join(ROOT_DIR, 'frontend/src')),
  ...collectSourceFiles(path.join(ROOT_DIR, 'kidcont/server/src')),
  ...collectSourceFiles(path.join(ROOT_DIR, 'kidcont/mobile/src')),
];
for (const filePath of sourceFiles) {
  const relPath = path.relative(ROOT_DIR, filePath).replace(/\\/g, '/');
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rule of SOURCE_HYGIENE_PATTERNS) {
    if (rule.regex.test(content)) {
      violations.push(`[HYGIENE] ${rule.label} detected in ${relPath}`);
    }
  }
}

// 4. Static KVKK schema check (Prisma + KidCont SQL)
const SCHEMA_FILES = ['backend/prisma/schema.prisma', 'kidcont/server/schema.sql'];
let schemasChecked = 0;
for (const schemaRel of SCHEMA_FILES) {
  const schemaPath = path.join(ROOT_DIR, schemaRel);
  if (!fs.existsSync(schemaPath)) continue;
  schemasChecked += 1;
  const schemaContent = fs.readFileSync(schemaPath, 'utf8');
  for (const rule of FORBIDDEN_SCHEMA_PATTERNS) {
    if (rule.regex.test(schemaContent)) {
      violations.push(`[KVKK-SCHEMA] ${rule.label} detected in ${schemaRel}`);
    }
  }
}

if (violations.length > 0) {
  console.error(`\n[QA-LINT FAIL] Found ${violations.length} policy/lint violation(s):`);
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log(
  `[QA-LINT PASS] JSON valid: ${jsonChecked} files | Tracker/Ad SDK scan: ${depsScanned} deps (0 forbidden) | Source hygiene: ${sourceFiles.length} files (0 issues) | KVKK schemas: ${schemasChecked} VERIFIED`
);
