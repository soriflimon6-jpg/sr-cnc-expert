// Shared design-row helpers (Phase 4): the 7 categories with their
// Bengali/English names (matching the seed), design id/slug generation, and
// inserting a private design row. Used by uploads + generate.
import type { Env } from './env';
import { newId } from './crypto';

export const CATEGORIES: Record<string, { bn: string; en: string }> = {
  almari: { bn: 'আলমারি', en: 'Almari' },
  dressing: { bn: 'ড্রেসিং টেবিল', en: 'Dressing Table' },
  kabinet: { bn: 'ক্যাবিনেট', en: 'Cabinet' },
  karniss: { bn: 'কার্নিশ', en: 'Cornice' },
  khat: { bn: 'খাট', en: 'Bed' },
  showcase: { bn: 'শোকেস', en: 'Showcase' },
  wordoff: { bn: 'ওয়ার্ডরোব', en: 'Wardrobe' },
};

export function isValidCategory(c: unknown): c is keyof typeof CATEGORIES {
  return typeof c === 'string' && c in CATEGORIES;
}

/** Guess a category from a filename (e.g. CNC_EXPERT_KHAT_775.dxf -> khat). */
export function inferCategoryFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  for (const cat of Object.keys(CATEGORIES)) {
    if (lower.includes(cat)) return cat;
  }
  return 'khat';
}

/** New design id/slug: 'gen' + 8 hex chars. Matches /^[a-z0-9_]+$/. */
export function newDesignId(): string {
  return `gen${newId().replace(/-/g, '').slice(0, 8)}`;
}

export interface InsertDesignInput {
  id: string;
  nameBn: string;
  nameEn: string;
  category: string;
  sourceFile: string | null;
  sourceSha256: string | null;
  units: string;
  bounds: [number, number, number, number];
  entityCounts: Record<string, number>;
  geometryJson: string;
  parentId?: string | null;
  thickness?: number | null;
  provenance?: string | null;
}

export async function insertDesignRow(env: Env, d: InsertDesignInput): Promise<void> {
  const cat = CATEGORIES[d.category] ?? CATEGORIES.khat;
  await env.DB.prepare(
    `INSERT INTO designs
       (id, slug, name_bn, name_en, category, category_bn, category_en,
        source_file, source_sha256, units, bounds_json, entity_counts_json,
        geometry_json, parent_id, thickness, visibility, provenance)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'private', ?)`,
  )
    .bind(
      d.id,
      d.id,
      d.nameBn,
      d.nameEn,
      d.category,
      cat.bn,
      cat.en,
      d.sourceFile,
      d.sourceSha256,
      d.units,
      JSON.stringify(d.bounds),
      JSON.stringify(d.entityCounts),
      d.geometryJson,
      d.parentId ?? null,
      d.thickness ?? null,
      d.provenance ?? null,
    )
    .run();
}
