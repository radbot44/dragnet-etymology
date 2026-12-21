import { z } from 'zod';

// Shared by Astro, the offline packer, the build gate and the publishing Worker.
export const articleSchema = z.object({
  title: z.string(),
  deck: z.string(),
  caseSlug: z.string(),
  headword: z.string(),
  pubDate: z.coerce.date(),
  updatedDate: z.coerce.date().optional(),
  author: z.string().default('Joshua Callahan'),
  authorCitation: z.string().default('Callahan, Joshua'),
  readingMinutes: z.number().int().positive().default(4),
  heroCertId: z.string(),
  featuredCertIds: z.array(z.string()).default([]),
  claimRefs: z.array(z.string()).min(1),
  atAGlanceStrip: z
    .array(
      z.object({
        year: z.string(),
        label: z.string(),
        detail: z.string(),
        certId: z.string().optional(),
        isBaseline: z.boolean().default(false),
      })
    )
    .min(2),
  mythsTested: z
    .array(
      z.object({
        title: z.string(),
        verdict: z.string(),
        summary: z.string(),
        certId: z.string(),
      })
    )
    .default([]),
});
