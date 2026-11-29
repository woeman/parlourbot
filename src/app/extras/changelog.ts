/**
 * The in-app changelog, parsed from CHANGELOG.md in the repository root (bundled as text at build time).
 * Format: `## Unreleased` or `## <version> — <date>`, then `### <group>` and `- <entry>` lines. Anything else is ignored.
 */
import raw from '../../../CHANGELOG.md?raw';

export interface ChangeGroup { title: string; items: string[] }
export interface Release { version: string; date: string | null; unreleased: boolean; groups: ChangeGroup[] }

export function parseChangelog(text: string): Release[] {
  const out: Release[] = [];
  let rel: Release | null = null;
  let group: ChangeGroup | null = null;
  for (const line of text.split(/\r?\n/)) {
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h2 && !line.startsWith('###')) {
      const head = h2[1];
      const unreleased = /^unreleased$/i.test(head);
      const [version, date] = unreleased ? ['Unreleased', null] : head.split(/\s+[—–-]\s+/);
      rel = { version: version.trim(), date: date?.trim() || null, unreleased, groups: [] };
      group = null;
      out.push(rel);
      continue;
    }
    if (!rel) continue;
    const h3 = /^###\s+(.+?)\s*$/.exec(line);
    if (h3) { group = { title: h3[1], items: [] }; rel.groups.push(group); continue; }
    const li = /^\s*[-*]\s+(.+?)\s*$/.exec(line);
    if (li) {
      if (!group) { group = { title: '', items: [] }; rel.groups.push(group); }
      group.items.push(li[1]);
    }
  }
  for (const r of out) r.groups = r.groups.filter((g) => g.items.length);
  return out.filter((r) => r.groups.length);
}

export const RELEASES: Release[] = parseChangelog(raw);

/**
 * A short key for the newest news: the top section's name and how many entries it has, so the dot comes back
 * both for a new release and for new lines under Unreleased.
 */
export function newsKey(releases: Release[] = RELEASES): string {
  const top = releases[0];
  if (!top) return '';
  return `${top.version}:${top.groups.reduce((n, g) => n + g.items.length, 0)}`;
}

const SEEN_KEY = 'pb-changelog-seen';

/** true when the newest changelog entries have not been opened on this device. Never throws. */
export function hasUnseenNews(): boolean {
  const k = newsKey();
  if (!k) return false;
  try {
    return localStorage.getItem(SEEN_KEY) !== k;
  } catch {
    return false;
  }
}

export function markNewsSeen() {
  try {
    localStorage.setItem(SEEN_KEY, newsKey());
  } catch {
    /* private window or storage blocked: the dot just stays */
  }
}
