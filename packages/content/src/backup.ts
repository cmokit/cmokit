// The nightly backup (NFR-07, ADR-0030): every brand's records and the issuer's, copied once a day to an
// R2 bucket whose lock keeps each copy from being changed or deleted for its retention period.
//
// The brands are the ones the issuer lists a person under, read from the issuer's own copy, with the
// brand that runs CMOKit's waitlist besides. A brand that fails to copy does not stop the others; the
// run writes what it copied, then fails, so the cron shows it. Before copying a brand it records the
// brand's restore point (restore.ts), so a restore can go back to that night exactly.
//
// Each night writes, under its date (YYYY-MM-DD, UTC):
//   issuer.json          the issuer's tables, as `{ tables }`
//   brands/<slug>.json   one brand's tables, as `{ version, tables }`
//   manifest.json        what was copied, with row counts, and what failed
//
// Each brand's uploads, its people's clips and voiceovers, are copied once beside the nights, under
// uploads/<slug>/ (ADR-0087), and the manifest counts them.

import type { StoreBackup } from './customer.ts';
import type { Row } from './sql.ts';

/** The part of an R2 bucket the backup writes with. */
export interface BackupBucket {
  put(
    key: string,
    value: string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
}

export interface NightlyDeps {
  bucket: BackupBucket;
  /** The issuer's tables. */
  issuer(): Promise<{ tables: Record<string, Row[]> }>;
  /** One brand's tables, from its own store. */
  brand(slug: string): Promise<StoreBackup>;
  /** Brands to copy besides those the issuer lists, as the one that runs CMOKit's waitlist. */
  also?: string[];
  /** Records a brand's restore point before it is copied. */
  mark(slug: string): Promise<unknown>;
  /** Copies a brand's uploads the bucket doesn't hold yet (ADR-0087); absent with no media bucket. */
  uploads?: (slug: string) => Promise<{ uploads: number; copied: number }>;
  /** When the run started. */
  at: Date;
}

export interface Manifest {
  at: string;
  issuer: Record<string, number>;
  brands: {
    slug: string;
    version: number;
    rows: Record<string, number>;
    uploads?: { uploads: number; copied: number };
  }[];
  failed: { slug: string; error: string }[];
}

const json = { httpMetadata: { contentType: 'application/json' } };
const counts = (tables: Record<string, Row[]>) =>
  Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length]));

/** The brands the issuer's copy lists, with any besides, sorted. */
export function brandsOf(issuer: { tables: Record<string, Row[]> }, also: string[] = []): string[] {
  return [
    ...new Set([...(issuer.tables.brand ?? []).map((row) => String(row.slug)), ...also]),
  ].sort();
}

/** Copies the issuer and every brand to the bucket under the run's date, and returns the manifest it wrote. */
export async function backUp(deps: NightlyDeps): Promise<Manifest> {
  const day = deps.at.toISOString().slice(0, 10);
  const issuer = await deps.issuer();
  await deps.bucket.put(`${day}/issuer.json`, JSON.stringify(issuer), json);
  const manifest: Manifest = {
    at: deps.at.toISOString(),
    issuer: counts(issuer.tables),
    brands: [],
    failed: [],
  };
  for (const slug of brandsOf(issuer, deps.also)) {
    try {
      await deps.mark(slug);
      const store = await deps.brand(slug);
      await deps.bucket.put(`${day}/brands/${slug}.json`, JSON.stringify(store), json);
      const uploads = deps.uploads ? await deps.uploads(slug) : undefined;
      manifest.brands.push({
        slug,
        version: store.version,
        rows: counts(store.tables),
        ...(uploads ? { uploads } : {}),
      });
    } catch (error) {
      manifest.failed.push({ slug, error: error instanceof Error ? error.message : String(error) });
    }
  }
  await deps.bucket.put(`${day}/manifest.json`, JSON.stringify(manifest, null, 2), json);
  if (manifest.failed.length) {
    throw new Error(
      `The backup of ${day} copied ${manifest.brands.length} brands and failed ${manifest.failed.length}: ${manifest.failed.map((f) => f.slug).join(', ')}`,
    );
  }
  return manifest;
}
