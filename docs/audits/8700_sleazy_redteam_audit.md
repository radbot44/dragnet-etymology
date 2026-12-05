8506 Independent Blind Adversarial Red-Team Audit Report — Case 8700: sleazy (TGT-167, Drive Series 8500)
* Reviewer Identity: gemini-redteam-sleazy (4 isolated zero-POST blind judge batches 8500-RT1..8500-RT4 auditing solely from stripped Blind Brief 8506 with dossier_markdown, short_gloss, linguistic_note, analysis_notes, and all Pass 1 WebPs removed prior to dispatch)
* Companion Deliverables: Candidate Dossier 8500 · Case Monograph 8501 · Verified Ledger 8502 · RT1 Shard 8506a · RT2 Shard 8506b · RT3 Shard 8506c · RT4 Shard 8506d · Stage-B PR Pack 8507 · OED Slips 8508 · SHA-256 Claims Ledger 8509
1. Audit Summary & Quantitative Gate Verification


Audit Metric
	Result
	Verification Standard
	Total Audited Certificates
	72 / 72 (CERT-8700-101..418)
	100% promoted to agent_verified (verified_by_agent: "gemini-redteam-sleazy")
	Record Type Distribution
	35 attestation, 21 contextual_evidence, 8 hypothesis, 8 rejected_lead
	masthead_date_verified: true verified across all promoted attestations
	Scratch-Rebuilt Pre-1931 WebPs
	63 / 63 (2400x1650 RGB, <= 5 MB) + 9 post-1930 link-only
	0 / 63 SHA-256 hash overlaps against Pass 1 Proposer plates; 0 duplicate URLs
	Claim & Schema Validation
	10 / 10 active claims (CLM-8700-001..010), 10 blind reviews (REV-8700-001-01..010-01)
	0 errors, 0 warnings, 0 stale reviews across validate_claims.py, validate_submission.py, & Outbox reconciler
	2. Batch-by-Batch Forensic Corrections & Primary-Scan Upgrades
Batch 1 (8500-RT1: CERT-8700-101..118 — Baselines & 1644–1755 Early Modern Imprints)
* Ward 1648 Exact Subscription & Imprimatur Recovery (CERT-8700-111): Inspection of leaf n36 (p. (31), sig. [D4r]) of Nathaniel Ward's To the High and Honorable Parliament of England recovered the printed subscription "April. 12. 1648." and "Imprimatur, Ja. Cranford. May 2. 1648.", upgrading sort_date from 1648-01-01 to 1648-05-02.
* OED1 Fascicle Date & Unspliced Forms (CERT-8700-103): Verified from Preface p. vi (leaf n11) of N.E.D. Vol. IX, Pt. I that W. A. Craigie's fascicle Simple–Sleep issued on October 2, 1911 (sort_date: "1911-10-02"), and restored unspliced α/β form-history text on p. 189, col. 1, sig. [25_3r].
* Diplomatic & Unnumbered-Page Calibrations (CERT-8700-109, 110, 112, 113, 114, 115, 117, 118): Restored printed terminal colons on Digby 1644 p. 288 and Howell 1650 Vol. 1, Letter 1, p. 2; restored [Thomas Blount] ('By T. B.') and 'sold by John Martyn' on Blount 1670 p. 595; removed ellipsis splices on Phillips 1678 sig. [Tt3r]; restored unaccented printed 'mal-travaille' on Bailey 1727 Vol. II Pt. II sig. [Uu4v]; and supplied exact [p. N] counts across unpaginated lexicon gathers including Wellcome's rubricated April 15, 1755 Johnson Vol. II, [p. 696], sig. [24G1v].
Batch 2 (8500-RT2: CERT-8700-201..218 — The 1757–1929 Textile-to-Moral Pejoration Hinge)
* Column, Credit & Gutter-Ink Fixes on Osceola Times (CERT-8700-207): Re-collated Nov. 18, 1876 Osceola Times, [p. 4]: fixed column from col. 2 to col. 1 [of 6], restored worn left-margin ink ("I [ca]me", "[sa]me", "[her]"), and traced the "—Harper's" credit to Rebecca Harding Davis's "Marcia" in Harper's New Monthly Magazine, Nov. 1876, p. 925.
* Wire Datelines, Jump-Heads & Post-March 4, 1909 TPQ (CERT-8700-208, 210, 211, 213, 214, 215, 218): Restored "NEW YORK, June 7.—The Sun will say:" on June 8, 1888 St. Paul Daily Globe, [p. 1], col. 7; fixed [p. 4], col. 3 [of 7] and "Deadheads and Excursionists" on Aug. 7, 1904 NY Sun; upgraded Dialect Notes Vol. III, Pt. V, p. 404, sig. [27_7v] (CERT-8700-213) sort_date to 1909-03-04 from the fascicle's obituary notice for co-author Prof. Joseph William Carr (d. March 4, 1909); verified p. 12 opening headline and p. 21, col. 4 [of 8] jump-head on Feb. 1, 1921 Washington Times ("some sleazy movie queen"); verified masthead subtitles on Nov. 14, 1926 Sunday Star and July 1, 1929 Evening Star; and updated OED Online sleaze, n. (CERT-8700-218) revision metadata to March 2026.
Batch 3 (8500-RT3: CERT-8700-301..318 — Pre-1644 Controls, Books of Rates, & Donor Lexicons)
* Elimination of Post-1930 Facsimile Wrappers on 1530 & 1552 Folios (CERT-8700-301, 302): Replaced 1972 Slatkine and 1970 Scolar Press modern facsimile containers with authentic pre-1931 EEBO originals for John Palsgrave (July 18, 1530, STC 19166, Fo. CCC.lxiii.r, sig. [GG.iii.r]) and Richard Huloet (Sept. 1552, STC 13940, [p. 336], sig. [Ee.vi.v], fixing Eee.vi.v).
* Statutory Tariff & Blackletter Paleography Fixes (CERT-8700-305, 306, 308, 309, 311, 316): Verified September 5, 1610 Letters Patent and dual Subſidie / Impoſt columns (iij.s. iiij.d.) on [1611] Rates, [p. 39], sig. E4r; upgraded 1657 Rates (p. 65) sort_date to 1657-06-26 (statutory TPQ on p. 144); recovered facing p. 117 duty columns on 1702 Act of Tonnage & Poundage; fixed blackletter 'a Slice, Spatha' (misread as 'Slive') across all five alphabets of Skinner 1671; fixed long-s 'a ſlattering Woman' in Kersey 1706; and corrected Webster 1828 Vol. II, [p. 582] from sig. [73_4r] (2-col.) to sig. [73_3v], col. 2 [of 3] (S. Converse sole publisher).
Batch 4 (8500-RT4: CERT-8700-401..418 — Derivatives & Eight Trap A–D Shields)
* Six IA BookReader Leaf-Offset Corrections (CERT-8700-403, 405, 407, 411, 412, 417): Pinned source_url directly to the exact target leaf on Jan. 1869 NY Cattle Commissioners p. 960 (leaf n25), [1895] Century Dictionary p. 5688, col. 3 (leaf n383), Robertson 1890 p. 141 (leaf n156), Argonaut June 16, 1890 p. 3 (leaf n312, quoting Elaine Goodale), Hale May 25, 1929 Scrapbook p. 132 (leaf n147, quoting Melville 1855 Israel Potter), and Bausman 1904 Vol. II p. 757 (leaf n206, Rev. W. D. Slease).
* Broadsheet Volume/Column & Bleed-Through Coordinates (CERT-8700-406, 408, 410, 413, 415, 416): Fixed Idaho Springs Siftings-News (March 15, 1913, [p. 7], col. 4) from Vol. 30 to Vol. 8, No. 47 (A. C. McClurg 1912 copyright); fixed Arizona Republican (Sept. 21, 1918, p. 4) to col. 3 [of 8]; fixed NY Sun (June 10, 1915, p. 8) to col. 2 [of 8]; fixed col. 6 [of 7] on Red Wing Sentinel (Dec. 24, 1859) and New Orleans Republican (Aug. 30, 1873); and verified that "slesie" in Parkinson 1629 (leaf n524, p. 515, sig. [Vv6r], fixing p. 514) is reverse bleed-through from p. 516 (Potatoes).
3. Claim-Level Review Disposition (CLM-8700-001 through CLM-8700-010)
All ten claims in SHA-256 Claims Ledger 8509 (CLM-8700-001..008 and 010 supported; CLM-8700-009 partially_supported) were independently audited across REV-8700-001-01..010-01 (recommendation: "uphold", review_status: "independently_agent_reviewed", 0 stale fingerprints). Stage-B promotion is UNCONDITIONALLY APPROVED.