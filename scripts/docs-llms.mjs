/**
 * Generates agent-readable plain-text documentation indexes (`llms.txt` and `llms-full.txt`)
 * for each built version folder (`docs/site/<folder>/`) and for the site root (`docs/site/`).
 *
 * clean-jsdoc-theme already writes an `index.md` beside every page's `index.html`. This module
 * indexes those Markdown files with explicit versioned paths (`/latest/…`, `/v0.5.2/…`) so
 * agents never hit the root HTML redirect stub or guess unprefixed version folders.
 */

import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix, relative } from 'node:path';

const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---\n*/;

function parseFrontmatter(raw) {
  const match = FRONTMATTER_RE.exec(raw);
  if (!match) return { meta: {}, body: raw.trim() };
  const meta = {};
  for (const line of match[1].split('\n')) {
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    const val = line
      .slice(colon + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
    meta[key] = val;
  }
  return { meta, body: raw.slice(match[0].length).trim() };
}

function collectMarkdownPages(dir, current = dir) {
  const pages = [];
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const full = join(current, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith('_') || entry.name === 'pagefind' || entry.name === 'source') continue;
      pages.push(...collectMarkdownPages(dir, full));
    } else if (entry.name === 'index.md') {
      const relDir = relative(dir, current).split('\\').join('/');
      pages.push({ route: relDir, file: full });
    }
  }
  return pages;
}

function topGroupOf(group, kind) {
  if (group) return group.split('/')[0];
  if (kind && kind !== 'guide') return 'JavaScript API';
  return 'Other';
}

function sortPages(a, b) {
  const subA = a.subGroup ?? '';
  const subB = b.subGroup ?? '';
  if (subA !== subB) return subA.localeCompare(subB);
  const orderA = a.order ?? Number.POSITIVE_INFINITY;
  const orderB = b.order ?? Number.POSITIVE_INFINITY;
  if (orderA !== orderB) return orderA - orderB;
  return a.title.localeCompare(b.title);
}

/**
 * Builds `llms.txt` and `llms-full.txt` inside a single version folder (`docs/site/<folder>`).
 */
export function writeVersionLlms(versionDir, folder, docGroups = []) {
  const rawPages = collectMarkdownPages(versionDir);
  let homeBody = '';
  const entries = [];

  for (const { route, file } of rawPages) {
    const raw = readFileSync(file, 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    if (route === '') {
      homeBody = body;
      continue;
    }
    const group = meta.group || '';
    const parts = group ? group.split('/') : [];
    entries.push({
      route,
      mdPath: `/${posix.join(folder, route, 'index.md')}`,
      htmlPath: `/${posix.join(folder, route)}/`,
      title: meta.title || route.split('/').pop() || route,
      topGroup: topGroupOf(group, meta.kind),
      subGroup: parts.length > 1 ? parts.slice(1).join(' / ') : '',
      order: meta.order !== undefined && meta.order !== '' ? Number(meta.order) : undefined,
      body,
    });
  }

  const groupOrder = [...docGroups];
  for (const entry of entries) {
    if (!groupOrder.includes(entry.topGroup)) groupOrder.push(entry.topGroup);
  }

  const lines = [
    `# Campaign Cart SDK (/${folder}/)`,
    '',
    `Plain-text documentation index for Campaign Cart SDK version folder \`/${folder}/\`.`,
    `Every page is available as Markdown at \`/${folder}/<route>/index.md\` (overview: \`/${folder}/index.md\`) and as combined plain text at \`/${folder}/llms-full.txt\`.`,
    'Version folders use the git release tag with a leading `v` (for example `/v0.5.3/`, `/v0.4.43/`); `/latest/` aliases the current full release and `/versions.json` lists all published versions.',
    '',
    `- [Overview](/${folder}/index.md)`,
    `- [Full documentation (single file)](/${folder}/llms-full.txt)`,
  ];

  const fullBlocks = [];
  if (homeBody) {
    fullBlocks.push(`<!-- Source: /${folder}/index.md -->\n\n${homeBody}`);
  }

  for (const groupName of groupOrder) {
    const groupEntries = entries.filter((e) => e.topGroup === groupName).sort(sortPages);
    if (groupEntries.length === 0) continue;
    lines.push('', `## ${groupName}`, '');
    for (const entry of groupEntries) {
      const prefix = entry.subGroup ? `${entry.subGroup}: ` : '';
      lines.push(`- [${prefix}${entry.title}](${entry.mdPath})`);
      if (entry.body) {
        fullBlocks.push(`<!-- Source: ${entry.mdPath} -->\n\n${entry.body}`);
      }
    }
  }

  const llmsTxt = `${lines.join('\n')}\n`;
  const llmsFullTxt = `${fullBlocks.join('\n\n---\n\n')}\n`;
  writeFileSync(join(versionDir, 'llms.txt'), llmsTxt);
  writeFileSync(join(versionDir, 'llms-full.txt'), llmsFullTxt);
  return { pages: entries.length };
}

/**
 * Renders the root `docs/site/llms.txt` index, naming available version folders and embedding
 * the default folder's (`latest` or `main`) page list. Only folders whose `llms.txt` file
 * exists in the assembled site receive a Markdown index link.
 */
export function renderRootLlms(versions, homeFolder, homeLlmsTxt = '', availableLlms = new Set()) {
  const activeFolder = homeFolder.replace(/\/+$/, '') || 'latest';
  const latestLink = availableLlms.has('latest') ? '/latest/llms.txt' : '/latest/';
  const versionLines = [
    `- [latest (current release alias)](${latestLink})`,
    ...versions
      .filter((v) => v.path !== 'latest')
      .map(
        (v) =>
          `- [${v.tag}${v.current ? ' (current)' : ''}](/${v.path}/)${availableLlms.has(v.path) ? ` — Markdown index: /${v.path}/llms.txt` : ''}`,
      ),
    '- [Version directory JSON](/versions.json)',
  ];

  const strippedHome = homeLlmsTxt.replace(/^# Campaign Cart SDK[^\n]*\n+/, '').trim();
  const lines = ['# Campaign Cart SDK Documentation', '', '## Versions', '', ...versionLines];
  if (strippedHome) {
    lines.push('', `## Pages in /${activeFolder}/`, '', strippedHome);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Writes `docs/site/llms.txt` and (when present in the home folder) `docs/site/llms-full.txt`.
 */
export function writeRootLlms(root, versions, home = 'latest/') {
  const folder = home.replace(/\/+$/, '') || 'latest';
  const availableLlms = new Set();
  for (const candidate of ['latest', folder, ...versions.map((v) => v.path)]) {
    if (candidate && existsSync(join(root, candidate, 'llms.txt'))) {
      availableLlms.add(candidate);
    }
  }
  const homeLlmsPath = join(root, folder, 'llms.txt');
  const homeFullPath = join(root, folder, 'llms-full.txt');
  const homeLlmsTxt = existsSync(homeLlmsPath) ? readFileSync(homeLlmsPath, 'utf8') : '';
  writeFileSync(join(root, 'llms.txt'), renderRootLlms(versions, folder, homeLlmsTxt, availableLlms));
  if (existsSync(homeFullPath)) {
    copyFileSync(homeFullPath, join(root, 'llms-full.txt'));
  }
}
