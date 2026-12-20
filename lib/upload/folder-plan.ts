/**
 * Turns a dropped or picked folder into project sections: each folder that holds files
 * becomes a section, in the folders' own (numbered) order.
 */

export interface FolderEntry<T> {
  file: T;
  /** Path including the file name, e.g. "Videos/01 - الأخبار/10 - شارة.mp4". */
  path: string;
}

export interface FolderPlan<T> {
  /** Section titles in display order. */
  sectionTitles: string[];
  /** Files in display order; null means directly in the project. */
  items: { file: T; sectionTitle: string | null }[];
}

const naturalOrder = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });

/** "01 - هوية القناة" → "هوية القناة". A name that is only a number is kept. */
export function sectionTitleFromFolder(folderName: string): string {
  const cleaned = folderName.replace(/^\s*[\d\u0660-\u0669]+\s*[-–—_.)]+\s*/, '').replace(/\s+/g, ' ').trim();
  return cleaned || folderName.trim();
}

function startsWithNumber(name: string): boolean {
  return /^\s*[\d\u0660-\u0669]/.test(name);
}

/** Numbered names first in numeric order, then the rest alphabetically. */
function compareNames(a: string, b: string): number {
  const numbered = Number(startsWithNumber(b)) - Number(startsWithNumber(a));
  return numbered || naturalOrder.compare(a, b);
}

export function planFolderUpload<T>(entries: FolderEntry<T>[]): FolderPlan<T> {
  const parsed = entries.map(({ file, path }) => {
    const parts = path.split('/').filter(Boolean);
    return { file, name: parts[parts.length - 1] || '', dirs: parts.slice(0, -1) };
  });

  // One dropped folder that contains folders is only a wrapper, not a section itself
  const roots = new Set(parsed.map((p) => p.dirs[0] ?? ''));
  const hasWrapper = roots.size === 1 && !roots.has('') && parsed.some((p) => p.dirs.length > 1);

  const placed = parsed.map((p) => {
    const inSection = p.dirs.length > (hasWrapper ? 1 : 0);
    return { ...p, folder: inSection ? p.dirs[p.dirs.length - 1] : null };
  });

  placed.sort((a, b) => {
    if (a.folder !== b.folder) {
      if (a.folder === null) return 1;
      if (b.folder === null) return -1;
      return compareNames(a.folder, b.folder);
    }
    return compareNames(a.name, b.name);
  });

  const items = placed.map((p) => ({
    file: p.file,
    sectionTitle: p.folder === null ? null : sectionTitleFromFolder(p.folder),
  }));

  return {
    sectionTitles: [...new Set(items.map((i) => i.sectionTitle).filter((t): t is string => t !== null))],
    items,
  };
}
