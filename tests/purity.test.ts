import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(REPO_ROOT, 'src');
const CORE_DIR = path.join(SRC_DIR, 'core');
const PORTALS_DIR = path.join(REPO_ROOT, 'public', 'portals');
const INDEX_HTML_PATH = path.join(REPO_ROOT, 'index.html');
const MANIFEST_PATH = path.join(REPO_ROOT, 'public', 'manifest.json');

const ALLOWED_XML_NAMESPACES = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xhtml',
]);

const FORBIDDEN_CLONE_TOKENS = [
  'txtAppNm',
  'txtFthNm',
  'ddlDist',
  'gujarat-income',
  'gujarat-712',
  'anyror',
  'esamaj',
  'waghodia',
  'limda',
  'parul',
];

const FORBIDDEN_NETWORK_PATTERNS = [
  /\b(?:window\.|globalThis\.|self\.)?fetch\s*\(/,
  /\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/,
];

const FORBIDDEN_STORAGE_PATTERNS = [
  /\b(localStorage|sessionStorage|indexedDB)\b/,
  /document\.cookie/,
];

function collectFilesRecursively(dirPath: string, extension: string): string[] {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  const results: string[] = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(fullPath, extension));
    } else if (entry.isFile() && entry.name.endsWith(extension)) {
      results.push(fullPath);
    }
  }
  return results;
}

function stripTsComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*$/gm, '');
}

function stripHtmlComments(source: string): string {
  return stripTsComments(source.replace(/<!--[\s\S]*?-->/g, ''));
}

function findDisallowedExternalUrls(content: string): string[] {
  const matches = content.match(/https?:\/\/[^\s"'`<>()\\]+/gi) ?? [];
  return matches.filter((url) => !ALLOWED_XML_NAMESPACES.has(url));
}

function getAllSourceAndHtmlFiles(): Array<{ relativePath: string; strippedContent: string }> {
  const tsFiles = collectFilesRecursively(SRC_DIR, '.ts').map((filePath) => ({
    relativePath: path.relative(REPO_ROOT, filePath),
    strippedContent: stripTsComments(fs.readFileSync(filePath, 'utf8')),
  }));

  const htmlPaths = collectFilesRecursively(PORTALS_DIR, '.html');
  if (fs.existsSync(INDEX_HTML_PATH)) {
    htmlPaths.push(INDEX_HTML_PATH);
  }

  const htmlFiles = htmlPaths.map((filePath) => ({
    relativePath: path.relative(REPO_ROOT, filePath),
    strippedContent: stripHtmlComments(fs.readFileSync(filePath, 'utf8')),
  }));

  return [...tsFiles, ...htmlFiles];
}

describe('Static purity and anti-cheat contract', () => {
  it('contains zero forbidden network APIs across src/, index.html, and public/portals/', () => {
    const violations: string[] = [];
    for (const file of getAllSourceAndHtmlFiles()) {
      for (const pattern of FORBIDDEN_NETWORK_PATTERNS) {
        const match = file.strippedContent.match(pattern);
        if (match) {
          violations.push(`${file.relativePath}: matched forbidden network API "${match[0]}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('contains zero persistent storage APIs across src/', () => {
    const violations: string[] = [];
    for (const filePath of collectFilesRecursively(SRC_DIR, '.ts')) {
      const relativePath = path.relative(REPO_ROOT, filePath);
      const stripped = stripTsComments(fs.readFileSync(filePath, 'utf8'));
      for (const pattern of FORBIDDEN_STORAGE_PATTERNS) {
        const match = stripped.match(pattern);
        if (match) {
          violations.push(`${relativePath}: matched forbidden storage API "${match[0]}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('contains zero external http/https URLs outside allowed XML namespaces', () => {
    const violations: string[] = [];
    for (const file of getAllSourceAndHtmlFiles()) {
      const disallowedUrls = findDisallowedExternalUrls(file.strippedContent);
      for (const url of disallowedUrls) {
        violations.push(`${file.relativePath}: disallowed URL "${url}"`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('contains zero clone-coupled identifiers or demo data inside src/core/', () => {
    const violations: string[] = [];
    for (const filePath of collectFilesRecursively(CORE_DIR, '.ts')) {
      const relativePath = path.relative(REPO_ROOT, filePath);
      const stripped = stripTsComments(fs.readFileSync(filePath, 'utf8'));
      const lowerContent = stripped.toLowerCase();
      for (const token of FORBIDDEN_CLONE_TOKENS) {
        if (lowerContent.includes(token.toLowerCase())) {
          violations.push(`${relativePath}: matched forbidden clone token "${token}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('enforces strict least-privilege MV3 contract in public/manifest.json', () => {
    expect(fs.existsSync(MANIFEST_PATH)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as {
      manifest_version?: unknown;
      action?: Record<string, unknown>;
      background?: Record<string, unknown>;
      permissions?: unknown;
      host_permissions?: unknown;
    };

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.action).toBeTypeOf('object');
    expect(manifest.action).not.toBeNull();
    expect(Array.isArray(manifest.action)).toBe(false);
    expect(manifest.action?.default_popup).toBeUndefined();

    expect(manifest.background).toBeTypeOf('object');
    expect(manifest.background?.type).toBe('module');

    expect(Array.isArray(manifest.permissions)).toBe(true);
    const allowedPermissions = new Set(['activeTab', 'scripting']);
    const permissions = manifest.permissions as unknown[];
    expect(permissions.every((perm) => typeof perm === 'string' && allowedPermissions.has(perm))).toBe(
      true
    );

    expect(manifest.host_permissions).toBeUndefined();
  });
});
