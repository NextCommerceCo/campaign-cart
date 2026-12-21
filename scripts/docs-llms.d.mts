import type { DocsVersion } from './docs-versions.mjs';

export function writeVersionLlms(versionDir: string, folder: string, docGroups?: string[]): { pages: number };

export function renderRootLlms(
  versions: DocsVersion[],
  homeFolder: string,
  homeLlmsTxt?: string,
  availableLlms?: ReadonlySet<string>,
): string;

export function writeRootLlms(root: string, versions: DocsVersion[], home?: string): void;
