# R8 Blind Red-Team Audit: scuttlebutt

**Run:** RUN-5500-scuttlebutt  
**Target:** TGT-119  
**Reviewer:** Codex-Scuttlebutt-Blind-RedTeam-R8  
**Disposition:** NEEDS_PHASE_2

## Method and physical checks

I began with the blind target brief, inspected primary page images and date leaves, acquired the reviewer lock, and only then opened the non-blind dossier.

- **1777, Forster, printed p. 86:** The physical page reads “scuttled-cask”; its title/imprint leaf gives London and 1777. This is a related literal cask form, not the exact compound or rumor sense. [Page image n116](https://archive.org/details/b30413849_0001/page/n116), [imprint leaf n11](https://archive.org/details/b30413849_0001/page/n11).
- **1801, Moore, PP209 and PP9:** PP209 physically prints “Scuttle-butt or cask” and defines the fresh-water cask; PP9 gives the J. Cundee London imprint and 1801. This verifies the exact compound in the literal sense. [Entry](https://books.google.com/books?id=N1BHAAAAYAAJ&pg=PP209), [imprint](https://books.google.com/books?id=N1BHAAAAYAAJ&pg=PP9).
- **1850, Melville, p. 332 and PA1:** The physical passage says sailors hear “greetings and gossipings” near the scuttle-butt; the following lines define the cask, so the word still names the cask/place. PA1 gives the 1850 Harper & Brothers imprint. [Page](https://books.google.com/books?id=2o-fYxQSTIoC&pg=PA332), [imprint](https://books.google.com/books?id=2o-fYxQSTIoC&pg=PA1).
- **1898, Doubleday, p. 86:** The page calls the Rumor Committee “Scuttle-butt Navigators” and says membership followed promulgating a rumor. The physical title page gives New York, Doubleday & McClure Co., 1898. This is a rumor-agent nickname, not an unambiguous abstract noun. [Page image](https://upload.wikimedia.org/wikipedia/commons/b/b1/A_gunner_aboard_the_%22Yankee%22%3B_from_the_diary_of_number_five_of_the_after_port_gun%3B_the_yarn_of_the_cruise_and_fights_of_the_naval_reserves_in_the_Spanish-American_war%3B_%28IA_gunneraboardyank00doubiala%29.pdf#page=118), [title page](https://archive.org/details/gunneraboardyank00doubiala/page/n9).
- **September 1910, Our Navy:** Printed p. 19 reads “scuttle butt rumors”; the physical p. 7 masthead reads Vol. IV, September 1910, No. 5. “Scuttle butt” is attributive to “rumors.” [Page](https://books.google.com/books?id=EJEmAQAAIAAJ&pg=RA4-PA19), [masthead](https://books.google.com/books?id=EJEmAQAAIAAJ&pg=RA4-PA7).
- **1912, Richmond, pp. 6–7:** The physical pages contain “Scuttle Butt News”; the title leaf identifies publication aboard the U.S.S. California in San Diego in 1912. It may name a bulletin/news vehicle, so it is not an unambiguous standalone rumor noun. [Pages](https://archive.org/details/ninemonthsoncrui00rich/page/n10), [title/imprint leaf](https://archive.org/details/ninemonthsoncrui00rich/page/n5).
- **June 1913, Our Navy:** Printed p. 23 contains “via ‘scuttle butt’”; the p. 7 masthead reads Vol. VII, June 1913, No. 2. This is a direct noun use naming an information source. [Page](https://books.google.com/books?id=XpUmAQAAIAAJ&pg=RA1-PA23), [masthead](https://books.google.com/books?id=XpUmAQAAIAAJ&pg=RA1-PA7).

## Gate findings

The dossier carefully says Moore’s 1801 witness is not being presented as a validated dictionary antedating while the sense-by-sense baseline audit is incomplete. The target record nevertheless still encodes best_verified_year 1801 against baseline_year 1805, with years_antedated 4. Moore’s source is valid for the literal cask sense, but that four-year comparison remains an antedating claim in the run metadata. The dossier records that OED access was robot-gated, Green’s returned 403, DARE full text was unavailable, and the inspected published Lighter/HDAS volumes did not include S. The mandatory Step 0 comparison is therefore incomplete. The current payload exposes a working dossier, not a finished Stage B Case File that could demonstrate the public artifact suppresses the comparison. I did not alter any citation date.

The “US Civil War usage” label is explicitly attributed to a modern secondary glossary and left as an unverified lead because no dated primary witness was found. Keep it out of asserted case prose unless a primary source is produced.

The May 1901 Smoking Lamp item is not inspected or used in the dossier. My additional Internet Archive searches returned no item; the Library of Congress query timed out. The dossier correctly treats a bibliography notice as evidence that an issue existed, not evidence of its contents, and records that human retrieval is still needed. The 1913 witness is therefore the earliest direct rumor-source noun verified in this evidence set, not a first-use claim. Wordorigins (2021) already published the 1913 passage and discusses several other examples; credit it and make no novelty claim.

## Required next step

Keep NEEDS_PHASE_2. Before clearance, either complete the authorized sense/POS baseline audit or remove the four-year antedating comparison from both the target state and the eventual Stage B artifact, then submit the revised artifact for a fresh gate review. Preserve the 1801 publication date as printed; do not change citation dates to force clearance.

## Coordinator manual-override addendum

At the user’s explicit direction to get a draft PR opened, the coordinator used DRAgNEt’s manual override path to advance this packet to PR creation. This does **not** reverse or supersede the independent R8 disposition of NEEDS_PHASE_2. The 1801/1805 target metadata comparison remains unresolved; direct OED, Green’s, and DARE entry checks remain pending authorized access. Moore’s printed 1801 date is unchanged, and no new first-use claim is made. Treat the PR as a working-paper draft; do not merge until the baseline issue is resolved.