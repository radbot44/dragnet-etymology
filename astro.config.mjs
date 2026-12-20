import { defineConfig } from 'astro/config';
import { validateSite } from './scripts/validate-site.mjs';
import rehypeCitations from './src/lib/rehypeCitations.mjs';

// Update SITE_URL via environment variable or edit directly once your Cloudflare domain is live.
const siteUrl = process.env.SITE_URL || 'https://dragnet.callahan.here';

function dragnetBuildGate() {
  return {
    name: 'dragnet-schema-and-rights-gate',
    hooks: {
      'astro:build:start': () => {
        const result = validateSite();
        if (!result.ok) {
          const msg = result.errors.map((e) => `  - ${e}`).join('\n');
          throw new Error(`DRAgNEt pre-build validation failed (${result.errors.length} error(s)):\n${msg}`);
        }
        console.log(
          `[DRAgNEt Gate] Verified ${result.stats.cases} case files, ${result.stats.publishedSlips ?? 0} published slips, ${result.stats.citations + (result.stats.slipCitations ?? 0)} citations, ${result.stats.claims ?? 0} claims, and ${result.stats.hostedScans + (result.stats.slipHostedScans ?? 0)} pre-1931 scans.`
        );
      },
    },
  };
}

export default defineConfig({
  site: siteUrl,
  output: 'static',
  // Keep the old shared URLs pointing to the citation they rendered before the slug repair.
  redirects: {
    '/citations/bogus/': '/citations/cert-3300-412/',
    '/citations/gadget/': '/citations/cert-3400-418/',
    '/citations/joystick/': '/citations/cert-4100-211/',
    '/citations/the-whole-nine-yards/': '/citations/cert-3600-205/',
  },
  integrations: [dragnetBuildGate()],
  markdown: {
    rehypePlugins: [rehypeCitations],
    shikiConfig: {
      theme: 'github-dark',
    },
  },
});
