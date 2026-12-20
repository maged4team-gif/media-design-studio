import type { Asset, AssetSection } from '@/lib/supabase/database.types';

/** Sections inside a project (migration 015). Client-safe. */

export const SECTION_TITLE_MAX_LENGTH = 150;

export interface SectionGroup {
  section: AssetSection;
  assets: Asset[];
  /** The file whose picture represents the section, or null when none has one. */
  cover: Asset | null;
}

/** The chosen cover when it is in the list, otherwise the first video or image. */
export function resolveSectionCover(section: Pick<AssetSection, 'cover_asset_id'>, assets: Asset[]): Asset | null {
  return (
    assets.find((a) => a.id === section.cover_asset_id) ||
    assets.find((a) => a.file_type === 'video' || a.file_type === 'image') ||
    null
  );
}

/** Splits a project's files into its non-empty sections plus the files outside any section. */
export function groupAssetsBySection(
  sections: AssetSection[],
  assets: Asset[]
): { groups: SectionGroup[]; unsectioned: Asset[] } {
  const known = new Set(sections.map((s) => s.id));
  const groups = [...sections]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((section) => {
      const own = assets.filter((a) => a.section_id === section.id);
      return { section, assets: own, cover: resolveSectionCover(section, own) };
    })
    .filter((g) => g.assets.length > 0);

  return { groups, unsectioned: assets.filter((a) => !a.section_id || !known.has(a.section_id)) };
}

/** Trims a section title and collapses whitespace. Throws a VALIDATION error when it is unusable. */
export function normalizeSectionTitle(raw: unknown): string {
  const title = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!title) throw new Error('VALIDATION: اسم القسم مطلوب');
  if (title.length > SECTION_TITLE_MAX_LENGTH) {
    throw new Error(`VALIDATION: اسم القسم أطول من ${SECTION_TITLE_MAX_LENGTH} حرفاً`);
  }
  return title;
}
