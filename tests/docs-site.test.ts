import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeRootLlms, writeVersionLlms } from '../scripts/docs-llms.mjs';
import { countFiles, render404, renderRobots } from '../scripts/docs-site.mjs';
import { buildVersionIndex } from '../scripts/docs-versions.mjs';

describe('docs site root files', () => {
  it('blocks crawlers until a public domain is set, then indexes only latest/', () => {
    expect(renderRobots(null)).toBe('User-agent: *\nDisallow: /\n');
    expect(renderRobots('https://docs.example.com')).toBe('User-agent: *\nAllow: /latest/\nDisallow: /\n');
  });

  it('links every version and main/ root-absolutely from the 404 page', () => {
    const html = render404([
      { version: '0.5.0', tag: 'v0.5.0', path: 'v0.5.0', current: true },
      { version: '0.4.40', tag: 'v0.4.40', path: 'v0.4.40', current: false },
    ]);
    expect(html).toContain('<a href="/v0.5.0/">0.5.0</a> (current)');
    expect(html).toContain('<a href="/v0.4.40/">0.4.40</a></li>');
    expect(html).toContain('<a href="/main/">main</a>');
  });

  it('counts files in nested folders', () => {
    const root = mkdtempSync(join(tmpdir(), 'docs-site-'));
    mkdirSync(join(root, 'latest/a'), { recursive: true });
    writeFileSync(join(root, 'index.html'), '');
    writeFileSync(join(root, 'latest/a/page.html'), '');
    expect(countFiles(root)).toBe(2);
  });

  it('writes versioned and root llms.txt and llms-full.txt plain-text indexes', () => {
    const root = mkdtempSync(join(tmpdir(), 'docs-llms-'));
    const latest = join(root, 'latest');
    mkdirSync(join(latest, 'quickstart'), { recursive: true });
    mkdirSync(join(latest, 'building-pages/testing-and-verifying-orders'), { recursive: true });
    writeFileSync(join(latest, 'index.md'), '---\ntitle: Home\n---\n\n# Campaign Cart SDK\n\nOverview body.\n');
    writeFileSync(
      join(latest, 'quickstart/index.md'),
      '---\ntitle: Quickstart\nkind: guide\ngroup: Start Here\norder: 0\n---\n\n# Quickstart\n\nQuickstart body.\n',
    );
    writeFileSync(
      join(latest, 'building-pages/testing-and-verifying-orders/index.md'),
      '---\ntitle: Testing and Verifying Orders\nkind: guide\ngroup: Building Pages\n---\n\n# Testing and Verifying Orders\n\nVerify body.\n',
    );

    const { pages } = writeVersionLlms(latest, 'latest', ['Start Here', 'Building Pages']);
    expect(pages).toBe(2);
    const versionLlms = readFileSync(join(latest, 'llms.txt'), 'utf8');
    expect(versionLlms).toContain('[Quickstart](/latest/quickstart/index.md)');
    expect(versionLlms).toContain(
      '[Testing and Verifying Orders](/latest/building-pages/testing-and-verifying-orders/index.md)',
    );
    const versionFull = readFileSync(join(latest, 'llms-full.txt'), 'utf8');
    expect(versionFull).toContain('Quickstart body.');
    expect(versionFull).toContain('Verify body.');

    mkdirSync(join(root, 'v0.5.4'), { recursive: true });
    writeFileSync(join(root, 'v0.5.4/llms.txt'), versionLlms);
    mkdirSync(join(root, 'v0.5.3'), { recursive: true });

    writeRootLlms(
      root,
      [
        { version: '0.5.4', tag: 'v0.5.4', path: 'v0.5.4', current: true },
        { version: '0.5.3', tag: 'v0.5.3', path: 'v0.5.3', current: false },
        { version: '0.4.43', tag: 'v0.4.43', path: 'v0.4.43', current: false },
      ],
      'latest/',
    );
    const rootLlms = readFileSync(join(root, 'llms.txt'), 'utf8');
    expect(rootLlms).toContain('[latest (current release alias)](/latest/llms.txt)');
    expect(rootLlms).toContain('[v0.5.4 (current)](/v0.5.4/) — Markdown index: /v0.5.4/llms.txt');
    expect(rootLlms).toContain('[v0.5.3](/v0.5.3/)');
    expect(rootLlms).not.toContain('/v0.5.3/llms.txt');
    expect(rootLlms).not.toContain('/v0.4.43/llms.txt');
    expect(rootLlms).toContain('[Quickstart](/latest/quickstart/index.md)');
    expect(readFileSync(join(root, 'llms-full.txt'), 'utf8')).toBe(versionFull);

    // When /latest/ predates llms.txt generation, root /llms.txt links /latest/ rather than a 404.
    const legacyRoot = mkdtempSync(join(tmpdir(), 'docs-llms-legacy-'));
    mkdirSync(join(legacyRoot, 'latest'), { recursive: true });
    mkdirSync(join(legacyRoot, 'main'), { recursive: true });
    writeFileSync(join(legacyRoot, 'main/llms.txt'), versionLlms);
    writeRootLlms(
      legacyRoot,
      [
        { version: '0.5.3', tag: 'v0.5.3', path: 'v0.5.3', current: true },
        { version: 'main', tag: 'main', path: 'main', current: false },
      ],
      'latest/',
    );
    const legacyRootLlms = readFileSync(join(legacyRoot, 'llms.txt'), 'utf8');
    expect(legacyRootLlms).toContain('[latest (current release alias)](/latest/)');
    expect(legacyRootLlms).not.toContain('/latest/llms.txt');
    expect(legacyRootLlms).toContain('[main](/main/) — Markdown index: /main/llms.txt');
  });
});

describe('docs version index', () => {
  it('keeps current on the newest full release when a beta is newer', () => {
    const repo = mkdtempSync(join(tmpdir(), 'docs-versions-'));
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], { cwd: repo });
    writeFileSync(join(repo, 'package.json'), '{"version":"0.5.1-beta.10"}');
    git('init', '--quiet');
    git('add', 'package.json');
    git('commit', '--quiet', '--no-gpg-sign', '-m', 'init');
    const tags = ['v0.5.0', 'v0.5.1-beta.2', 'v0.5.1-beta.10'];
    for (const tag of tags) {
      git('tag', tag);
      mkdirSync(join(repo, 'site', tag), { recursive: true });
    }

    const { versions } = buildVersionIndex({ cwd: repo, root: join(repo, 'site') });
    expect(versions.map((v) => [v.tag, v.current])).toEqual([
      ['v0.5.1-beta.10', false],
      ['v0.5.1-beta.2', false],
      ['v0.5.0', true],
    ]);
  });
});

describe('docs sidebar sections', () => {
  it('puts every sidebar group in a section, so none shows in all of them', () => {
    const { docGroups } = JSON.parse(readFileSync('typedoc.json', 'utf8')).cleanJsdocTheme;
    const sectioned = [...readFileSync('docs/assets/site.js', 'utf8').matchAll(/groups: \[([^\]]*)\]/g)].flatMap(
      ([, list]) => [...list!.matchAll(/'([^']+)'/g)].map(([, name]) => name),
    );
    expect(docGroups.filter((group: string) => !sectioned.includes(group))).toEqual([]);
  });
});

describe('docs loader examples', () => {
  it('load the SDK from the CDN at the version the docs are built for', () => {
    const pages = [
      'docs/site-home.md',
      ...readdirSync('docs/guides', { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.md'))
        .map((name) => join('docs/guides', name)),
    ];
    const sources = pages.flatMap((page) =>
      [...readFileSync(page, 'utf8').matchAll(/<script[^>]*src="([^"]*loader\.js)"/g)].map(([, src]) => src),
    );
    expect(sources.length).toBeGreaterThan(0);
    expect([...new Set(sources)]).toEqual([
      'https://cdn.jsdelivr.net/gh/NextCommerceCo/campaign-cart@v{{SDK_VERSION}}/dist/loader.js',
    ]);
  });
});
