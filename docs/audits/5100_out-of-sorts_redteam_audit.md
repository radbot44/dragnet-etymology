# Red-Team source audit: “out of sorts” (RUN-5100-out-of-sorts)

## Scope and disposition

The independent source-first pass visually checked the original 62 locators plus two added alternate carriers. I used source page images, not OCR alone, to check printed date or wrapper, printed page, phrase ink, sense, and reprint context. The final D1 upsert contains 64 citations: 51 agent-verified and 13 still discovered; record types are 19 attestations, 43 contextual records, and two rejected leads.

Promoted rows: 103–105, 110–115, 117–118, 121–124; 201–202, 204–208, 210–215; 301–306, 308; 401–415; and 142. The two rejected leads, 116 and 141, remain discovered. The ten Papers Past raster failures (130–137, 139, 140) and unresolved CERT-5100-203 also remain discovered.

## Trap A: date, edition, and pagination

- CERT-5100-207: the Columbia PDF leaf at page 425 is printed p.418. The replacement plate shows the 1894 imprint, full printed p.418, and the technical definition. The old p.413 label was wrong.
- CERT-5100-406: the matched title page says “New Edition,” London, John Murray, 1879. Printed p.30 contains the Cornwallis passage and footnote. The 5 September 1801 date belongs to the attributed letter; the original letter was not inspected. The earlier p.354 locator is a rejected mismatch, not the verified 1862 witness.
- CERT-5100-404: alternate IA scan littledorrit00dickrich p.435 matches the No. XIV, January 1857 wrapper and contains “for, I am weary and out of sorts to-night.” January 1857 precision is retained.
- CERT-5100-123: the former Wikimedia carrier failed; IA leaf n6 is printed p.7 of the 29 November 1897 issue and matches the proof composite.
- CERT-5100-215: the alternate IA scan confirms printed p.20 of the 12 August 1922 Editor & Publisher issue and the Ludlow Typograph ad.
- CERT-5100-401: the corrected IA identifier’s leaf n135 is printed p.98 and matches the quote and plate.
- CERT-5100-403: the corrected IA identifier’s leaf n50 is printed p.42 and visibly carries the [1775] entry heading and phrase.
- CERT-5100-213: an IA-hosted Gutenberg page image confirms printed p.92 and the glossary definition; the title and copyright pages establish the 1919 print date. This replaces the e-text-only locator.
- CERT-5100-301: the 1890 bound volume includes separate dialect works. Printed p.27 has the Gloucester running head and COMICAL entry; the later Hartland section is distinct.
- CERT-5100-308: p.114’s phrase-bearing sentence appears under PEART. The Warner 1592 attribution belongs to a separate example, not that sentence; no earlier composition date is assigned.

The document dates on 403 ([1775] diary entry in an 1889 edition), 406 (1801 letter printed 1879), and 415 (1784 letter printed 1874) remain separate from their inspected print dates.

## Trap B: OCR ghosts

- CERT-5100-116: the 1929 OCR hit does not appear in the printed p.4 image; the row remains rejected_lead/discovered.
- CERT-5100-141: The Riponshire Advocate, no.117, Beaufort, Saturday 5 August 1876, printed p.3, is a second false hit. The ink reads “cut of sorts,” not “out of sorts.” It is retained as rejected_lead/discovered with a proof plate.
- CERT-5100-142: the Highland News masthead reads Saturday, 27 September 1913; printed p.3 contains a legible Beecham’s Pills advertisement using the phrase for digestive symptoms. It is contextual evidence and may be part of a recurring/reprinted campaign.

## Trap C: sense and transmission controls

The records distinguish health or low spirits from spiritual distress (401), temporary lack of clothes or resources (402, 407), local dialect glosses (301–306, 308), and technical or metaphorical printing usage. CERT-5100-408 is contextual theological wordplay on “sorts” as kinds. CERT-5100-411 defines the technical noun “sorts” but contains no idiom token, so it remains contextual background.

CERT-5100-201’s 1866 p.123 passage records Gibbons’s claim that the phrase was originally a technical printing term. Its title page identifies selections from New Orleans Crescent columns; the original column date is unknown. The statement is retained as Gibbons’s reported account, not established etymology or independent coinage.

Reprint and copy relationships are preserved: 104 is reprinted from the Albany Democrat; 124 from the Cassopolis Democrat; 121 and 122 are a repeated Dr. Pierce copy family; 202 and 203 are related printing-office dialogue versions with direction unresolved; 205 and 206 are separate pages in one 1890 anthology with source dates unknown. Beecham’s advertisements are evidence of copy circulation, not new coinages.

## Trap D: chronology and attribution boundaries

The inherited OED3 1621 Ward health/spirits baseline remains year-precision. Its source page was not inspected; the OED p.48 locator conflicts with WEHD p.46. No packet item antedates that baseline. The 1592 attribution on Kentish p.114 is not extended to the phrase-bearing sentence. Later printing evidence, including Moxon’s definition and Franklin’s dated pun, does not establish a printer-first origin.

## Remaining access limits

Papers Past text locators CERT-5100-130 through 137, plus 139 and 140, remained without accessible raster images or alternate visual carriers. They stay discovered. CERT-5100-203 remains unpromoted solely because the issue-level Maryland scan did not yield a recoverable printed page number and phrase-bearing ink; its date/page/token are unverified. The Ward 1621 page is an inherited cited baseline with an image-access gap, not a newly checked source.

## Proof uploads and D1 receipt

- CERT-5100-141: /scans/out-of-sorts/CERT-5100-141.webp — 936,434 bytes; SHA-256 1e5f887d73167c79df54c8494871c93bdebbfd14c129438789238d8bc4bc2b84
- CERT-5100-142: /scans/out-of-sorts/CERT-5100-142.webp — 823,188 bytes; SHA-256 a598e92fa48ba74850d2c2d4aa5d48f722a0814dce71d1a447ad99a97028825e
- CERT-5100-207: /scans/out-of-sorts/CERT-5100-207.webp — 531,338 bytes; SHA-256 3515233e4158c5a6bd8c5eda1f7d308604eebe173de450c423b672852d69ea20
- CERT-5100-213: /scans/out-of-sorts/CERT-5100-213.webp — 453,526 bytes; SHA-256 2def84e902fd6c1685fb7207f5fe571337633c507467f87b7c518bb049d5e83f
- CERT-5100-406: /scans/out-of-sorts/CERT-5100-406.webp — 236,380 bytes; SHA-256 40f0422749787548e071a3b87b810d1defef24b82f3674e6e7041b7e0659b6f2

D1 upsert receipt: 64 citations; target TGT-025; enforced role redteam.