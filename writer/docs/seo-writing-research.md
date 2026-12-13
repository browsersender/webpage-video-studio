> Historical research retained for provenance. The current standalone writing rules and their evidence limits are documented in [AUDIT-DESIGN.md](AUDIT-DESIGN.md). Patent-derived formulas and earlier scoring claims below are not verified current search-engine behavior.

# Google's War on Unhelpful Content
## The Complete Reference + SEO Writing Playbook (August 2022 – July 2026)

**Prepared:** July 7, 2026 · **Method:** 37 research agents (15 topic researchers + 15 adversarial fact-checkers + completeness critic + 3 gap-fillers + 4 re-runs), ~380 sourced claims, ~130 independently verified via second-pass refutation attempts. Every non-obvious claim below carries a source. Contested or vendor-only claims are flagged as such — several widely-circulated "facts" failed verification and are corrected here.

**How to read confidence flags:** Unflagged = confirmed by Google primary sources and/or 2+ independent outlets. ⚠️ = contested/single-source/vendor-only — attribute, don't state as fact.

---

# PART A — THE REFERENCE

## A1. The Big Picture: What Google Actually Did, 2022–2026

The four-year arc is one continuous project: **kill content written for search engines, reward content written from real experience for real people** — and then extend the same standard into AI search.

1. **Aug 2022 — The Helpful Content Update (HCU) launches.** A sitewide machine-learning classifier that runs continuously, demoting entire domains with a high proportion of "search-engine-first" content. Google's phrase: content "by people, for people." ([Google, Aug 18 2022](https://developers.google.com/search/blog/2022/08/helpful-content-update))
2. **Sept 2023 — The HCU becomes devastating.** The third HCU crushes small/independent publishers (129 of 130 hardest-hit sites tracked by Lily Ray were *still declining* months later). Recovery becomes the industry's open wound.
3. **March 2024 — The merge.** The standalone HCU classifier is retired and folded into core ranking as multiple interlocking signals. Simultaneously, three named spam policies land: **scaled content abuse**, **site reputation abuse** ("parasite SEO"), and **expired domain abuse**. Google projects a 40% cut in low-quality/unoriginal content, later self-reports **45%**. ([Google](https://blog.google/products-and-platforms/products/search/google-search-update-march-2024/))
4. **2024–2025 — Enforcement era.** Manual actions gut big-publisher affiliate sections (Forbes Advisor, CNN Underscored, WSJ Buy Side). Spam updates hit scaled AI content. Forums (Reddit/Quora) surge, then get unwound. AI Overviews launch and suppress clicks.
5. **2025–2026 — The primary-source era.** Core updates progressively reward first-party, original, experience-backed content and punish aggregators, comparison farms, and scaled AI output. May 2026: spam policy explicitly extends to **manipulating AI Overviews/AI Mode responses**. The EU opens a DMA investigation into the parasite-SEO policy (Nov 13, 2025 — still unresolved as of July 2026).

**The single most important structural fact:** since March 2024 there is no "Helpful Content Update" to wait for or recover from as a discrete event. Helpfulness assessment runs continuously inside core ranking. Anyone talking about "the next HCU" in 2026 is out of date.

---

## A2. Master Timeline (every confirmed update, Aug 2022 – July 2026)

Source of truth for dates: [Google Search Status Dashboard](https://status.search.google.com/products/rGHU1u87FJnkP6W2GwMi/history). Secondary blogs frequently disagree by days; the dashboard wins.

| Update | Start | End | Days | What it did |
|---|---|---|---|---|
| **Helpful Content Update #1** | Aug 25, 2022 | Sep 9, 2022 | 15 | New sitewide classifier; English only. "People-first content." |
| Sept 2022 core | Sep 12, 2022 | Sep 26, 2022 | 14 | Overlapped Product Reviews Update (Sep 20–26) — attribution chaos |
| Oct 2022 spam | Oct 19, 2022 | Oct 21, 2022 | 2 | SpamBrain global pass |
| **HCU #2** | Dec 5–6, 2022 | Jan 12, 2023 | 38 | New signals; classifier goes **global, all languages** |
| Dec 2022 link spam | Dec 14, 2022 | Jan 12, 2023 | 29 | First SpamBrain use vs. link spam (both directions: buyers + sellers) |
| Dec 2022 QRG update | Dec 15, 2022 | — | — | **E-A-T becomes E-E-A-T** — "Experience" added |
| March 2023 core | Mar 15, 2023 | Mar 28, 2023 | 13 | Broad; all content types incl. YMYL |
| April 2023 Reviews | Apr 12, 2023 | Apr 25, 2023 | 13 | "Product Reviews"→"Reviews": expands to services, media, destinations |
| Aug 2023 core | Aug 22, 2023 | Sep 7, 2023 | 16 | Reddit biggest winner (+64.7% visibility); Amazon/eBay/Etsy lost |
| **HCU #3** | Sep 14, 2023 | Sep 28, 2023 | 14 | The devastating one. "Personal or expert point of view" classifier; third-party-content warnings; small sites crushed |
| Oct 2023 spam | Oct 4, 2023 | Oct 19, 2023 | 15 | Cloaking, hacked, auto-generated, scraped spam (TR/VI/ID/HI/ZH focus) |
| Oct 2023 core | Oct 5, 2023 | Oct 19, 2023 | 14 | Ran concurrently with spam update |
| ~Oct 2023 "hidden gems" | unannounced | — | — | Origin of the forum surge (Reddit +378%, Quora +332% per Semrush data) |
| Nov 2023 core | Nov 2, 2023 | Nov 28, 2023 | 26 | "Different core system than last month" — Google |
| Nov 2023 Reviews | Nov 8, 2023 | ~Dec 7, 2023 | 29 | **Last announced Reviews update** — now continuous |
| Nov 2023 QRG update | Nov 16, 2023 | — | — | Needs Met scale simplified; forum guidance |
| **March 2024 core + spam policies** | Mar 5, 2024 | Apr 19, 2024 | **45** | HCU merged into core. 3 new spam policies. 40%→45% low-quality reduction claim. Longest core rollout to date. Mass deindexings |
| March 2024 spam | Mar 5, 2024 | Mar 20, 2024 | 15 | Concurrent enforcement component (scaled content + expired domain abuse) |
| Site reputation abuse enforcement | May 5–6, 2024 | — | — | Manual actions wave 1: CNN, USA Today, LA Times coupon sections |
| **AI Overviews launch (US)** | May 14, 2024 | — | — | Glue-on-pizza era; later 100+ countries (Oct 2024), 200+ (May 2025) |
| ~May 27, 2024 | — | — | — | **Content Warehouse API leak** goes public (Fishkin/King) |
| June 2024 spam | Jun 20, 2024 | Jun 27, 2024 | 7 | Broad; no blog post, announced via X |
| Aug 2024 core | Aug 15, 2024 | Sep 3, 2024 | 19 | Pitched as response to HCU-hit small creators; only ~22% of ~400 tracked sites saw 20%+ lift |
| Nov 2024 core | Nov 11, 2024 | Dec 5, 2024 | 24 | — |
| **Nov 19, 2024 policy tightening** | — | — | — | Site reputation abuse: first-party oversight no longer exempts. Manual actions days before Black Friday (Forbes Advisor, CNN Underscored, WSJ Buy Side…) |
| Dec 2024 core | Dec 12, 2024 | Dec 18, 2024 | 6 | Shortest recent core rollout |
| Dec 2024 spam | Dec 19, 2024 | Dec 26, 2024 | 7 | Most aggressive 2024 spam update: scaled/AI content, doorways, no-authorship articles (Gabe's case studies) |
| Jan 23, 2025 QRG update | — | — | — | +11 pages; 3 spam policies integrated; **unedited AI content = "Lowest" rating** |
| March 2025 core | Mar 13, 2025 | Mar 27, 2025 | 14 | Forum pullback begins: Quora big loser (−22% UK visibility); Reddit largely spared |
| June 2025 core | Jun 30, 2025 | Jul 17, 2025 | 17 | Big. First real partial HCU recoveries (Gabe's "HCU(X)" surges from ~Jul 6–9). 16% of new top-10 URLs hadn't been top-20 before — "biggest in 4 years" (Semrush) |
| Aug 2025 spam | Aug 26, 2025 | Sep 22, 2025 | 27 | Only 2025 spam update. Scaled/AI content, cloaking. Explicitly NOT site reputation abuse or link spam |
| Sept 11, 2025 QRG update | — | — | — | AI Overview rating examples; "YMYL Government, Civics & Society" |
| ⚠️ Unconfirmed update | ~Oct 15–18, 2025 | — | ~3 | Tracker/analyst-detected only; Google never confirmed. Same themes: scaled AI content, templated local pages, thin affiliate roundups |
| **Nov 13, 2025** | — | — | — | **EU opens DMA investigation** into site reputation abuse policy; Google (Pandu Nayak) publishes same-day defense |
| Dec 2025 core | Dec 11, 2025 | Dec 29, 2025 | 18 | Quora decline accelerates; Marie Haynes documents 4 recoveries (trust fixes, original photos, firsthand content) |
| Feb 2026 Discover core | Feb 5, 2026 | ~Feb 26, 2026 | 21 | Discover-specific |
| March 2026 spam | Mar 24, 2026 | Mar 25, 2026 | <1 | **Fastest spam update ever** (~19.5h). "Normal" per Google; not link spam / not site rep abuse |
| **March 2026 core** | Mar 27, 2026 | Apr 8, 2026 | 12 | Most volatile per SERP trackers (only 20.5% of top-3 held position; 24.1% of top-10 fell out of top 100). ⚠️ Glenn Gabe disputes: "March was meh." First-party/official-source correction; YouTube −567 SISTRIX pts, Reddit/Quora/Instagram/X down |
| May 2026 core | May 21, 2026 | Jun 2, 2026 | 12 | "May is big" — Gabe; more typical powerful core update |
| **May 15–16, 2026 policy** | — | — | — | Spam policies explicitly extended to **manipulating generative AI responses** (AI Overviews/AI Mode) |
| June 2026 spam | Jun 24, 2026 | Jun 26, 2026 | 2 | No new policies; not site rep abuse / link spam |

Also in the record: Feb 2022 Page Experience desktop rollout; three 2022 Product Reviews Updates (Mar, Jul, Sep); April 2026 **back button hijacking** policy (announced ~Apr 13–23, enforced Jun 15, 2026); April 2026 doc update — user spam reports can now directly trigger manual actions.

---

## A3. The Helpful Content Era (Aug 2022 – Sept 2023)

**What the HCU was.** A continuously-running ML classifier producing a **sitewide** signal: if a relatively high proportion of a site's content was judged "search-engine-first," *all* content on the site — including genuinely good pages — became less likely to rank. Google's own words: "any content — not just unhelpful content — on sites determined to have relatively high amounts of unhelpful content overall is less likely to perform well." ([Google](https://developers.google.com/search/blog/2022/08/helpful-content-update)) Google later softened this in docs ("having some poor site-wide signals does not mean all the content… will rank poorly").

**What it targeted** (Google's own red-flag list — still the canonical anti-checklist):
- Content made primarily to attract search traffic, not for an existing/intended audience
- Mass-producing content across many topics hoping some ranks
- Heavy automation without value added
- Summarizing what others say without adding anything
- Trend-chasing outside your site's actual focus
- Writing to a word count "because you've heard Google prefers it" (it doesn't — no word-count factor exists)
- Covering niche topics without real expertise
- Promising answers to questions that have no answer (e.g., fake release dates)

**Reality check on the August 2022 launch:** the "big bang" never happened. Search Engine Land's critical recap found measurable impact concentrated in ringtone, coding, and lyrics sites — and characterized the launch as functioning more like a PR campaign than a seismic event ([SEL](https://searchengineland.com/googles-helpful-content-update-a-critical-recap-387884)). The real damage came later.

**Dec 2022 (HCU #2):** same classifier, new signals, expanded to **all languages**. Less volatile than the original.

**Sept 2023 (HCU #3) — the one that mattered:**
- Improved classifier aimed at recognizing "content created from a personal or expert point of view."
- **Language shift:** "written by people, for people" → "created for people." Google deleted "written by people" — widely read as accommodating AI-assisted content. Simultaneously added the **Who / How / Why** framework.
- **Third-party content warning:** content hosted on your domain/subdomain that's unrelated or unsupervised can drag sitewide signals; Google recommended blocking it from indexing. This was the seed of the parasite-SEO policy.
- **New self-assessment questions** on faking freshness: "Are you changing the date of pages to make them seem fresh when the content has not substantially changed?" and "Are you adding a lot of new content or removing older content primarily because you believe it will help your search rankings… by somehow making your site seem 'fresh'? (No, it won't)."
- **The aftermath:** HouseFresh dropped ~4,000 → ~200 daily Google visitors (−91–95%) across the HCU and March 2024 hits and became the movement's case study ("How Google is killing independent sites like ours"). Lily Ray: 129/130 hardest-hit sites still declining months later. Digitaloft: 32% of 671 travel publishers lost >90% of traffic. Glenn Gabe tracked ~400 hit sites for years — the recovery data is in §A11.

**Recovery reality (Google's own words):** John Mueller — reassessment takes "sometimes months," may require another update cycle, no single fixable action. Danny Sullivan (re: Aug 2024): changes "have helped some of those sites but generally have not brought those sites all the way back."

---

## A4. March 2024: The Merge + Three Spam Policies

The pivotal event of the whole period. Announced **March 5, 2024**; core update rolled out **45 days** (Mar 5 – Apr 19), the longest to date; Google called it its largest/most complex core update, touching multiple core systems at once. ([Google](https://developers.google.com/search/blog/2024/03/core-update-spam-policies))

**1. The HCU is dead; long live helpfulness.** The standalone classifier was retired; helpfulness is now assessed by "a variety of signals and approaches" inside core ranking, with assessment shifting from purely sitewide toward more page-level. No more separate HCU announcements — ever.

**2. The numbers.** Google projected the combined work would reduce low-quality, unoriginal content in results by **40%**; after rollout it appended to its own blog post: "You'll now see **45%** less low-quality, unoriginal content in search results versus the 40% improvement we expected." Both figures are Google's own (the 45% is self-reported, never independently audited — cite it as "Google claims").

**3. Three new spam policies (March 5, 2024):**

| Policy | Definition | Enforcement |
|---|---|---|
| **Scaled content abuse** | "Many pages generated for the primary purpose of manipulating Search rankings and not helping users" — **regardless of whether produced by automation, humans, or a combination**. Replaced/expanded the old "spammy automatically-generated content" policy | Immediate (algorithmic + manual) |
| **Site reputation abuse** | Third-party pages published to exploit the host site's ranking signals ("parasite SEO") | Delayed to **May 5, 2024** (2 months' notice) |
| **Expired domain abuse** | Buying lapsed domains and repurposing them with low-value content to exploit residual signals | Immediate |

**4. The bloodbath.** Manual actions began within a day or two of the announcement. Originality.ai's study (⚠️ single vendor, self-interested methodology, widely cited): ~1,446 of ~79,000 monetized sites (~1.9%) received manual actions, cumulatively losing an estimated 20M+ monthly visits; in a 175-site deindexed sample, 151 had detectable AI content and ~30% were "pure AI." Treat the AI percentages as directional — AI-detection tooling is itself contested.

**5. Winners/losers.** Reddit (+1,000+ visibility pts across 2024) and Amazon (+531) were the big winners per tracker data (⚠️ proprietary indices); losers concentrated among ad/affiliate-monetized informational sites (travel, gaming, lyrics, pets, reviews), frequently −80% or worse. Gabe's 380-site HCU cohort saw **zero recoveries** during the rollout; some worsened (one hit −97%).

---

## A5. The Parasite SEO Saga (Site Reputation Abuse)

The most dramatic policy story of the period — now a live EU antitrust matter.

**Definition (Google, verbatim):** "Site reputation abuse is the practice of publishing third-party pages on a site in an attempt to abuse search rankings by taking advantage of the host site's ranking signals." ([spam policies](https://developers.google.com/search/docs/essentials/spam-policies))

**Explicitly NOT violations:** wire services/syndication, forums/UGC, opinion columns, properly-disclosed native advertising aimed at readers, **properly qualified affiliate content**, merchant-sourced coupons. Google's own violation examples: payday-loan reviews on an educational site, casino pages on a medical site, white-label coupons on news sites.

**Timeline:**
- **Mar 5, 2024** — announced, with 2 months' notice.
- **May 5–7, 2024** — Wave 1 manual actions: coupon/promo sections at CNN, USA Today, LA Times, Fortune, Daily Mail, Outlook India, TimesUnion, Post and Courier, SFGATE.
- **Sullivan, May 2024:** "we're only doing manual actions right now. The algorithmic component will indeed come… but that's not live yet."
- **Sept 25, 2024** — Forbes Advisor hit (Gabe: visibility lost on ~1.7M queries — note this predates the November wave; sources often conflate the two).
- **Nov 19, 2024** — **the loophole closes:** policy applies "regardless of whether there is first-party involvement or oversight of the content." Google reviewed white-label, licensing, and partial-ownership arrangements and found none changed the exploitative nature. Manual actions landed days before Black Friday with **no grace period**: Forbes Advisor, CNN Underscored, WSJ Buy Side, Fortune Recommends, Time Stamped, USA Today's Reviewed, Newsweek Vault, US News 360 Reviews. Sistrix: cumulative lost traffic value ≥ **$7.5M** across Forbes/WSJ/CNN/Fortune/Time.
- **Lily Ray's documented criticism:** manual actions hit fully first-party, staff-written content simply for containing affiliate links; reconsideration requests rejected despite demonstrated in-house authorship. "Pretty wild how Google waited until days before Black Friday & Cyber Monday."
- **Jan 21, 2025 / Mar 2025** — documentation clarifications: merely *having* third-party content isn't a violation; robots.txt-blocking is insufficient (blocks crawling, not indexing); moving flagged content to a subdirectory/subdomain won't fix a manual action; moving to a genuinely new domain might — but relocations can also trigger *harsher* penalties.
- **Enforcement status as of July 2026:** **still manual-actions only.** Every spam update through June 2026 (Aug 2025, Mar 2026, Jun 2026) was explicitly confirmed by Google (via Barry Schwartz's direct queries) as NOT targeting site reputation abuse. ⚠️ Blogs claiming "algorithmic enforcement is now live" contradict the primary record.
- **Nov 13, 2025** — **European Commission opens a formal DMA investigation** (Art. 6(12) FRAND access / 6(5)): does the policy unfairly demote publishers monetizing via commercial-partner content? Potential fines up to 10% of Alphabet's global turnover. Same day, Google's Chief Scientist of Search Pandu Nayak publishes "Defending Search users from 'Parasite SEO' spam," calling the probe "misguided" and citing a German court ruling that found the policy "valid, reasonable, and applied consistently."
- **May 6–8, 2026** — Google offers the EU remedies (adjusting the policy for news domains); Commission spokesperson: "simply not strong enough." **Unresolved as of July 2026.**

**Documented enforcement problems (Gabe):** inconsistent globally (many non-US violators untouched); gameable (one subdomain re-ranked for 277K queries after briefly removing its noindex tag); the manual-only approach is slow and US-centric.

---

## A6. Scaled Content Abuse + Expired Domain Abuse

**Scaled content abuse — the single most misunderstood policy.** It is **method-agnostic**: "no matter whether content is produced through automation, human efforts, or some combination." The violation is *mass production for rankings without user value* — not AI use. Google's five example patterns:
1. GenAI/tools mass-producing pages with no value
2. Scraping feeds/SERPs/content and republishing with automated tweaks (synonymizing, translating, obfuscating)
3. Stitching content from multiple pages without adding value
4. Multiple sites created to hide the scaled nature
5. Pages that make little sense to readers but contain search keywords

**The manual action wording site owners see** (Search Console): "The site appears to use aggressive spam techniques such as scaled content abuse, cloaking, and/or other repeated or egregious violations of Google's spam policies."

**Canonical case studies:**
- **The Hairpin** (expired domain abuse): defunct culture blog's domain bought by a Serbian domain investor (reportedly owns 2,000+ expired domains, buys 1–10/day for their backlink profiles), turned into an AI farm with fake bylines → deindexed. ([Futurism](https://futurism.com/the-byte/hairpin-domain-ai-content))
- **Sports Illustrated / AdVon** (Nov 2023): AI product reviews under fake AI-generated author bylines and headshots; content pulled, partnership ended. The precursor scandal for the site-reputation policy.
- **Byword/Causal "SEO heist"** (Nov 2023): 1,800 AI articles cloned from Exceljet, 3.6M visits, page-1 for 13K keywords — then collapse below the pre-campaign baseline. (⚠️ exact before/after visit figures are single-tool estimates; the collapse itself is well documented.)
- **NationalToday.com**: 850K+ AI local-news URLs → manual action for scaled content abuse → fully deindexed; its ChatGPT citations dropped with it (Gabe: "When Mount AI crumbles, ChatGPT follows").
- **Semrush accusation** (May 2024, ⚠️ third-party accusation, no confirmed action): ~390K of ~450K top pages targeting other brands' names — a reminder that "scaled content abuse" patterns aren't limited to spammy AI farms.
- **Gabe's Dec 2024 spam update case studies:** a site mining every People-Also-Ask query into headings across hundreds of anonymous posts; a site with ~5M hidden-section URLs; 140–160K programmatic doorway URLs with 100%-probability AI text. His summary: **"spamming will work until it doesn't."**

**Dividing line for programmatic SEO:** each page must answer a genuinely distinct query with real data differentiation. Templated variable-swaps at scale = the named violation, human-written or not.

---

## A7. Spam Updates + SpamBrain

**What a "spam update" is:** Google's spam-detection systems (SpamBrain — its AI spam system, built 2018, named publicly April 2022) are improved "from time-to-time"; notable improvements get logged as spam updates. Distinct from core updates (relevance/quality reassessment).

**SpamBrain's track record (Google's own webspam reports):** 2021: 6× more spam sites detected vs 2020; 70% reduction in hacked spam. 2022: 5× more vs 2021 (200× vs 2018 launch); 50× more link-spam sites; 10× hacked-site detection; >99% of Search visits spam-free.

**Cadence shift:** 2023 had 9 named updates; 2024 had 7 (3 spam); 2025 had only 4 (3 core + 1 spam); 2026 through July already had 2 spam + 2 core + 1 Discover. The Aug 2025 spam update (27 days) reinforced scaled-content enforcement; March 2026's ran in under 20 hours — the fastest ever.

**Recurring Google boilerplate worth quoting:** "Sites that violate our policies may rank lower in results or not appear in results at all… Making changes may help a site improve if our automated systems learn over a period of months that the site complies with our spam policies." Months — not days.

---

## A8. E-E-A-T + the Quality Rater Guidelines

**What E-E-A-T actually is.** Experience, Expertise, Authoritativeness, Trustworthiness — a framework used by ~16,000 contracted human quality raters to judge whether Google's ranking *experiments* are working. Rater scores do **not** feed directly into rankings. Danny Sullivan, Feb 2024: "It's not a ranking factor… we don't have some E-E-A-T ranking score we use. Not a thing." But (Sullivan, 2019): "We do use a variety of signals as a proxy to tell if content seems to match E-A-T." So: no score, but real proxy signals.

**The hierarchy (Google verbatim):** "Of these aspects, **trust is most important**. The others contribute to trust, but content doesn't necessarily have to demonstrate all of them." A forum post showing genuine first-hand experience can be high-quality with zero formal credentials.

**"Experience" was added Dec 15, 2022** — content produced with first-hand experience (actually used the product, actually visited the place). This is the E the entire post-HCU era rewards hardest.

**QRG update history:** Dec 15, 2022 (E-E-A-T added) → Nov 16, 2023 (Needs Met simplified; forum guidance) → Mar 5, 2024 (168→170pp; spam-policy alignment; "multiple or significant factual inaccuracies" = untrustworthy) → **Jan 23, 2025** (170→181pp; the three 2024 spam policies integrated; **content that is "auto or AI generated… with little to no effort, little to no originality, and little to no added value" = Lowest rating, even when attributed**) → Sep 11, 2025 (181→182pp; first AI Overview rating examples; "YMYL Government, Civics & Society"). ⚠️ No confirmed 2026 QRG update exists as of July 2026 — blogs claiming one are rehashing 2025.

**Telling detail (Marie Haynes):** the rater guidelines now mention "paraphrased" **25 times, up from 3** — originality enforcement in one number.

**YMYL** (health, finance, safety, civics): Google's systems "give even more weight to content that aligns with strong E-E-A-T" here. Every core update 2024–2026 hit YMYL verticals hardest and earliest.

**Debunked E-E-A-T tactics (Google-confirmed misconceptions):** author bios as a direct ranking input, "expert reviewed" badges, contact-info stuffing — cosmetic signals do nothing by themselves; fabricated experts are the exact pattern the Jan 2025 QRG targets. ⚠️ Also refuse vendor numbers like "E-E-A-T = 8% of ranking weight" — the underlying "study" (DollarPocket) failed verification completely (anonymous finance blog, no methodology).

---

## A9. Google + AI Content: The Real Policy

Three phases:
1. **Hostile (April 1, 2022):** Mueller — AI content is "essentially the same as if you're just shuffling words around… they would see it as spam."
2. **The reversal (Feb 8, 2023):** "Google Search's guidance about AI-generated content" — "appropriate use of AI or automation is not against our guidelines"; Google rewards "high-quality content, **however it is produced**." Awkward timing: weeks after the CNET scandal (77 AI finance articles, errors in 41).
3. **Operationalized (Mar 2024 →):** scaled content abuse makes production method irrelevant and *intent + value* the test. Jan 2025 QRG: unedited AI = Lowest. Sullivan (Apr 2025): "We didn't say [quality AI content is fine across the board]"; scaled content is "going to be an issue" no matter how it's made. **May 15–16, 2026:** spam policy explicitly extended to "attempts to manipulate generative AI responses in Google Search" — AI Overviews/AI Mode manipulation named directly for the first time.

**What the evidence says about AI content in practice:**
- **Ahrefs (Jul 2025, 600K pages):** correlation between %-AI-content and ranking = **0.011** — effectively zero. 4.6% of top-20 pages pure AI, 13.5% pure human, 81.9% mixed. No blanket AI penalty exists.
- **Semrush (2026, 42K posts):** human-written content hit #1 **80% vs 9%** for pure AI — an 8× gap at position 1. (Correlational; and 72% of surveyed SEOs *believed* AI content performs equally — contradicted by the same dataset.)
- **The reconciliation:** AI% doesn't predict rankings; *unedited, valueless, scaled* AI does predict death. Search Engine Land's 16-month experiment (20 zero-authority domains, 2,000 raw AI articles): 71% indexed in 36 days, 28% touched top-100 in month 1, **3% remained by month 3**, 1,381 total clicks in 16 months. AI-drafted content with substantive human editing, original data, and expert attribution performed within ~4% of fully human content (⚠️ same study's parallel finding).
- **Lily Ray (through May 2026, 220+ AI-platform customer sites):** 54% lost 30%+ of peak traffic; 22% lost 75%+. Her 8 high-risk templates: comparison pages, glossary/"what-is" farms, "best X for Y" listicles, self-promotional listicles, competitor-alternatives pages, programmatic location pages, FAQ farms, off-topic scale. Gabe's name for the arc: **"Mount AI"** — steep AI-fueled growth, then collapse once quality signals accumulate.
- ⚠️ Counterpoint on file: Ahrefs also found AI-using sites grew ~5pts faster YoY (29.1% vs 24.2%) — survivorship-bias-prone, but flag that the evidence isn't unanimous.
- **Disclosure mechanics (Google docs, Dec 2025):** AI-generated *images* need IPTC `DigitalSourceType: TrainedAlgorithmicMedia` metadata; AI-generated product data must be labeled. SynthID watermarking rolled into Search/Chrome at I/O 2026 (100B+ items tagged), with the EU AI Act's disclosure rules (Aug 2, 2026) looming.
- **Mueller's vibe check (Dec 19, 2025):** endorsed calling most SEO content "digital mulch" — "Write like blogging is alive."

---

## A10. Inside the Black Box: the API Leak + DOJ Testimony

**The leak.** March 27, 2024: Google's `yoshi-code-bot` accidentally published ~2,500 pages of internal Content Warehouse API docs (2,596 modules, 14,014 attributes) to public GitHub; removed May 7. Erfan Azimi passed them to Rand Fishkin (May 5), who brought in Mike King; both published May 27–28, 2024. **Google never confirmed authenticity** — its May 29 statement only cautioned against "out-of-context, outdated, or incomplete information" (a non-denial; claims that Google "confirmed the docs" are wrong).

**Content-relevant attributes found (names + descriptions only — no weights, no proof of live production use):**
- `siteAuthority` (under "Compressed Quality Signals") — despite years of "we have no site authority score" denials. King: "gaslighting."
- **NavBoost** click signals: `goodClicks`, `badClicks`, `lastLongestClicks`, `unsquashedClicks`; ~13 months rolling click data.
- `contentEffort` — "LLM-based effort estimation for article pages" (⚠️ the HCU-mechanism link is analyst speculation, Hobo Web).
- `OriginalContentScore` — originality scored even for short content.
- `titlematchScore`; date attributes `bylineDate`/`syntacticDate`/`semanticDate` (keep dates consistent everywhere); `hostAge` — "to sandbox fresh spam"; `smallPersonalSite` (direction unknown — do NOT claim it demotes or boosts small sites); `siteFocusScore`/`siteRadius` (topical focus); "EWOK" rater platform references; Panda-style domain-level quality modifier fed by links + NavBoost queries.

**The stronger evidence: sworn DOJ testimony** (Pandu Nayak, Oct 2023; Eric Lehman). NavBoost narrows tens of thousands of candidates to a few hundred using historical click data; "Navboost is not a machine learning system. It's just a big table" of ~13 months of clicks; 100+ raw signals. Trial exhibits: "we may use 'clicks' as a stand-in for 'user-interactions'"; "We do not understand documents. We fake it… we watch how people react to documents and memorize their responses." Critics' inference (not Google's admission): click-fed ranking structurally favors sites that already have traffic and brand recognition — the technical grounding for the big-brand-bias debate.

**Skeptic camp (keep this honest):** field names ≠ live ranking factors; some docs referenced stale tech (WebKit); "Google tracking something is not evidence Google uses it." Fishkin himself: "E-E-A-T is 80% propaganda, 20% substance" — which Haynes/Gabe dispute, pointing to rater/author variables hard-coded in the pipeline.

**"Information gain":** real Google patent (US12013887B2, filed 2018, granted June 2024) scoring how much *new* information a document adds vs. what the user already saw — but scoped to conversational/assistant contexts. ⚠️ 2026 vendor blogs crowning it "the #1 ranking signal" with precise impact percentages (+15–25%/−30–50%/−60–80%) could not be verified — one vendor admitted the figures are uncited "community analyses." The *concept* (add something the SERP doesn't already have) is nonetheless the most consistent winner-pattern across 2025–2026 update analyses, and Gabe named it the defining trait separating March 2026 winners from losers.

---

## A11. What Actually Ranks: Recovery Data, the Forum Arc, Winners/Losers

**Recovery is real but rare and partial — the most documented finding of the whole period:**
- Gabe, ~400 HCU-hit sites after Aug 2024 core: **22% saw a 20%+ lift; 13% dropped further; full recovery "an anomaly"** (recovered sites regained roughly a third of lost traffic).
- Google's own words: Sullivan — recovery not guaranteed, some sites "might never recover"; Mueller — holistic evaluation, "no fixed way."
- **June 2025 core = the first real HCU recovery window** (surges from ~Jul 6–9, 2025, for sites that "stayed in their lane and built topical trust") — still mostly partial. HouseFresh's own recovery came ~Oct 2025, two years after the hit.
- **Marie Haynes' 4 documented Dec 2025 recoveries** shared: fixed real customer-trust problems, added original photography/video, added firsthand-experience content, noindexed weak YMYL pages, improved UX. Her timeline: "a year or more of hard work," not guaranteed.
- **What correlates with ranking (Semrush 2024, 300K positions, correlation ≠ causation):** text relevance (in 90.6% of top-10s) and content quality (76.9%) top the list; backlinks secondary but persistent (#1 pages average 200+ referring domains).

**The forum arc — a full boom/bust cycle inside four years:**
- ~Oct 2023 "hidden gems": Reddit +378%, Quora +332% (Semrush data); 88% of 97 tracked forums grew >100% YoY.
- Reddit: +1,328% visibility (Jul 2023→mid-2024), from ~#68 to top-5 US domains; peaked at **#2 in Aug 2025**; ~#4 by Mar 2026. Aided by the ~$60M/yr Google–Reddit data licensing deal (early 2024).
- Reversal: Mar 2025 core (Quora −22% UK visibility; niche forums hit; Reddit initially spared), Dec 2025 (Quora accelerates down), **Mar 2026 (Reddit −64.2 SISTRIX pts, YouTube −567 pts — largest platform drop in SISTRIX history, Instagram/X down)**. "Just be a forum and you'll rank" is a closed chapter.
- **March 2026 = the "first-party, official-source correction" (Lily Ray):** aggregators/comparison sites down (NerdWallet −15.9%, CreditKarma −34.2%, MotleyFool −32.1%, TripAdvisor, Indeed, WebMD, even MedlinePlus.gov), primary sources up (IRS.gov, StudentAid.gov, NIH.gov, Cancer.org +34.3%, GoodRx +54.5%, Amazon, AmEx, Netflix, Spotify). ⚠️ Note the honest dispute: SERP trackers called March 2026 the most volatile ever (Semrush Sensor 9.5/10); Gabe's 3,000-domain view: "March was meh, but May is big."
- **The brand-vs-small-site debate (genuinely unresolved):** Google denies brand bias (Sullivan: "the core of it isn't whether you're big or small"). Counter-evidence: HouseFresh, Ray's 129/130, big-publisher tactics (Forbes into pet insurance; SI/AdVon fake authors) ranking for years, DOJ click-signal exhibits. Now in court/regulators' hands: EU antitrust complaint over AI Overviews (Jun 30, 2025), Penske Media suit (Sep 2025), Chegg suit (Feb 2025), EU DMA probe (Nov 2025). Also note HubSpot's ~81% collapse (14.8M→2.8M monthly visits, Jan 2024→Jan 2025) from off-topic content at scale — big brands are not immune when they violate topical focus.

---

## A12. AI Overviews, Zero-Click, and GEO

**Rollout:** SGE announced May 10, 2023 → **AI Overviews US-wide May 14, 2024** (glue-on-pizza week; Google added guardrails) → 100+ countries Oct 2024 → AI Mode Mar 2025 → **AI Mode default with Gemini 3.5 Flash, 1B+ monthly users, I/O May 19, 2026**. Prevalence: ~48% of tracked queries by Feb 2026 (BrightEdge; up from ~31% — note trackers range 15–60% depending on methodology). Healthcare queries ~88%, education ~83%; comparison queries trigger AIOs ~95% of the time; transactional only ~5–8%.

**The click suppression is real; the exact number is method-dependent:**
- **Pew (Jul 2025, 900 adults, 68,879 searches):** clicks on results 8% with AI summary vs 15% without; only 1% clicked links *inside* summaries; 26% of AIO sessions ended entirely. Google called it "flawed… skewed queryset" — dispute unresolved.
- **Ahrefs:** #1-position CTR −34.5% (Apr 2025) → −58% (Dec 2025).
- **Seer Interactive (3 vintages — cite the vintage or look wrong):** 1.41%→0.64% (Feb 2025); −61% with cited-brands getting +35% vs non-cited (Nov 2025); partial recovery to ~2.4% by Feb 2026, still ~37–38% below non-AIO baseline, citation worth ~+120% clicks (Apr 2026). Seer's own causality caveat: strong brands may get both citations *and* clicks.
- **Zero-click:** SparkToro/Similarweb: 68.0% of US searches end without a click (Jan–Apr 2026), up from 60.4% in 2024. (⚠️ The circulating "56%→69%" Similarweb stat is **news queries only**; Datos even shows the all-query rate *falling* in early 2026 — direction is contested, definitions differ.)
- Three independent methodologies converge on **~47–65% CTR decline when an AIO is present** — cite the convergence, never one number as gospel.

**Citation mechanics:**
- Top-10 ranking → AIO citation link is weakening: 76% of cited pages were top-10 (mid-2025) → **38%** (2026), with the rest split across positions 11–100 and beyond-100 (Ahrefs). Cause: **query fan-out** — one query decomposed into potentially "hundreds of searches," each retrieving sources. Niche subtopic pages can get cited without ranking for the head term. (BrightEdge measures overlap even lower, ~17% — methodology varies.)
- Word count doesn't matter for citation: r=0.04; 53.4% of cited pages are under 1,000 words (Ahrefs, 174K pages).
- 40–60% of AI-cited sources churn month-to-month — AI visibility is far less durable than rankings.
- AI Overviews average ~1,200px tall (Feb 2026, +15% YoY) — taller than a desktop viewport; organic can be entirely below the fold.

**GEO — what's real vs. myth:**
- **The founding research** (Princeton/Georgia Tech/IIT Delhi, arXiv Nov 2023, KDD 2024; GEO-BENCH, 10K queries): adding **statistics, expert quotations, and inline source citations** lifted generative-engine visibility up to ~40% (citations: +115% for rank-5 pages). ⚠️ Known limits: prompts allowed fabricated data, top-5-only competitive pool — treat percentages as directional. And the "2.1× for 3+ stats per 300 words" figure circulating online is a **vendor's internal tracking number (GenOptima), not the academic study**.
- **Brand mentions beat backlinks for AI visibility** (Ahrefs, 75K brands): web mentions correlate 0.664 vs backlinks 0.218; top-quartile brands average 169 AIO mentions vs 14 for the next quartile; **YouTube mentions are the single strongest cross-platform signal (~0.737)** (Dec 2025 follow-up).
- **Format findings** (Semrush 10M+ keywords; vendor-tier confidence): 3-table comparison pages +25.7% citations; 8-list-section how-tos +26.9%; ≤10-word sentences on shortlist pages +18.8%; 61% of AIOs use unordered lists; 44.2% of LLM citations extracted from the first 30% of a document.
- **Google's official position (AI optimization guide, May 2026, updated June 2026):** AEO/GEO "is still SEO." No llms.txt (Search ignores it), no chunking, no AI-specific writing style, no special schema, no fake brand mentions. "There are no additional requirements to appear in AI Overviews or AI Mode." Its #1 recommendation: "unique, non-commodity content" with "a unique point of view or first-hand review." (⚠️ Live practitioner disagreement: Aleyda Solis and others still recommend passage-level chunk optimization; Google explicitly denies it's needed.)
- **Opt-out controls:** `nosnippet` / `data-nosnippet` / `max-snippet` block AIO use but also kill regular snippets; a dedicated Search Console AI opt-out toggle was piloting with UK publishers as of June 2026.
- **Never do:** hidden prompt-injection instructions for AI summarizers — flagged by Microsoft as a security threat (Feb 2026, 50+ examples across 31 companies).

---

# PART B — THE WRITING PLAYBOOK
## How to write articles that survive everything above

Every rule below traces to a verified source in Part A. This is the payoff section.

## B1. The Ten Commandments (the non-negotiables)

1. **Write for a named audience that would want this even without Google.** Google's own first test: "Do you have an existing or intended audience… that would find the content useful if they came directly to you?" If the honest answer is "no, this exists to catch search traffic," it's the exact content every update since 2022 targets.
2. **Add information the SERP doesn't already have.** Original data, first-hand testing, expert interviews, proprietary numbers, a genuinely new argument. "Simply summarizing what others have to say without adding much value" is a verbatim Google red flag — and "information gain" is the most consistent winner-pattern of 2025–2026.
3. **Prove first-hand experience, don't claim it.** Original photos/video of the thing being used, test results with numbers and dates, screenshots, "we bought it / we went there / we ran it." Recovered sites in every documented case study added *demonstrated* experience. "You can't fake real firsthand experience" (Lily Ray).
4. **Real named author, real bio, linked About/author page.** The Who of Who/How/Why. Not because bios are a ranking factor (they're not) — because fabricated authors are the documented pattern in penalized sites (SI/AdVon, Hairpin) and legible authorship is what raters are told to look for.
5. **Match search intent exactly, answer first.** H1/title/meta all aligned to one intent; the direct answer in the first 40–75 words of the page and of each section. This serves readers, featured snippets, and AI Overview extraction simultaneously.
6. **No word-count targets, ever.** Google, verbatim: "Are you writing to a particular word count because you've heard… Google has a preferred word count? (No, we don't.)" The test is: does the reader leave "feeling they've learned enough… to achieve their goal," or do they need to search again? Short and complete beats long and padded (53.4% of AI-cited pages are under 1,000 words).
7. **Never mass-produce thin variations — by AI or by hand.** Scaled content abuse is method-agnostic. Templated token-swap pages, PAA-mining farms, glossary/FAQ farms, programmatic city pages, self-promotional "best X" listicles — all documented kill-patterns.
8. **Stay in your lane.** Topical focus is real (siteFocusScore/siteRadius in the leak; every recovery case narrowed scope; HubSpot's 81% collapse came from off-topic scale). Trend-chasing outside your site's purpose is a named red flag.
9. **Don't fake freshness.** Changing dates without substantive changes is a named red flag ("No, it won't [help]"). Real updates = re-verified facts, new data, new sections — with consistent dates across byline, URL, and schema (the leak scores date consistency).
10. **If you use AI: human expert edits, adds original value, and takes responsibility.** Disclose meaningful automation (the How), fact-check everything (Jan 2025 QRG gives unedited AI "Lowest" — even when attributed), and never publish raw output. Edited-AI-plus-original-data performed within ~4% of fully human in the 16-month experiment; raw AI died by month 3.

## B2. Before you write (topic + brief stage)

- **Pick topics your audience would ask you directly** — not just keyword-tool gaps. Then check the SERP: if the top 10 fully answer it identically, you need an angle they don't have or you're writing commodity content.
- **Bake information gain into the brief:** name the proprietary data source, the test you'll run, the expert you'll quote, or the framework you'll introduce *before drafting*. Backlinko's operationalization: aim for ~10–40% genuinely new material vs. the SERP consensus. Mine first-party sources — support tickets, sales calls, product analytics, your own results.
- **Classify the intent** (informational / commercial / transactional / comparison) and let it set the format: comparison → table-led; how-to → numbered steps; informational explainer → answer-first + depth; transactional → short and direct. Note AIO exposure: informational/comparison queries are ~36–95% AIO-covered (clicks suppressed); transactional ~5–8% (relatively safe).
- **Decide the E-E-A-T load:** YMYL topic (health/money/safety/civics) = credentialed author or expert reviewer, primary-source citations, no shortcuts. Non-YMYL = experience can carry it.

## B3. Writing the article

- **Structure:** descriptive (not clickbait) title that summarizes honestly; question-phrased or descriptive H2/H3s; a 40–60 word direct, self-contained answer immediately under each heading, *then* depth. Front-load: ~44% of LLM citations pull from the first 30% of a document.
- **Make each section extractable:** write so any H2 block reads complete out of context — no "as mentioned above." That's what gets cited in AI answers.
- **Use the three research-backed enrichers** (Princeton GEO study + practitioner consensus): specific inline **statistics** with sources ("X grew 34% in 2025, per Y" — never "X grew a lot"), **expert quotations** attributed to named people, and **inline citations** to primary sources. These lifted generative-engine visibility up to ~40% in the founding study and are also just what trustworthy writing looks like.
- **Format for the content type:** tables for comparisons and specs (cited ~4× more than prose for data queries), numbered lists for processes, short sentences (~10–18 words) in list-style content, unordered lists where scannable.
- **Write plainly, like a person.** Google explicitly says no AI-specific writing style is needed; Mueller: "Write like blogging is alive." No robotic chunking, no keyword stuffing, no exaggerated headings.
- **Show the work:** methodology notes ("we tested 8 versions over 14 hours"), original images with real provenance, dates on data points. This is the hardest-to-fake experience signal and the recurring trait of documented recovery cases.
- **Cite primary sources** (Google's docs/dashboard, the actual study, the actual filing) rather than blogs quoting blogs — and attribute contested numbers to their source and date rather than stating them as fact. Factual errors are a named untrustworthiness trigger in the QRG.
- **Internal links:** 2–5 contextual links per 1,000 words, descriptive anchors, early placement, pillar-and-cluster structure (⚠️ the numbers are industry rules of thumb, not Google thresholds — the principle is real).

## B4. Author + trust signals (the Who/How/Why pass)

Before publishing, the page must answer Google's own three questions:
- **Who:** byline visible; byline links to a real author page with background relevant to this topic; consistent authors per topic area.
- **How:** if automation/AI materially contributed, that's disclosed with how and why (e.g., "we used AI to aggregate the 400 data points; all analysis and testing is ours"). AI images carry `TrainedAlgorithmicMedia` IPTC metadata; AI product data labeled.
- **Why:** created primarily to help people who'd want it directly — "if the 'why' is primarily to attract search engine visits, that's not aligned with what our systems seek to reward" (Google, verbatim).

Plus site-level trust plumbing: real About page, contact info, sourcing standards, corrections policy, no fake badges. For YMYL: named credentialed reviewer, citations to scientific/primary consensus.

## B5. Site-level hygiene (what happens around the article decides its fate)

The sitewide legacy of the HCU survives inside core: your worst content drags your best.
- **Prune.** Audit for pages with no traffic, no links, no business value, no audience: consolidate overlaps, refresh decayed winners, noindex borderline cases (reversible — monitor ~90 days), delete the hopeless. Documented results: Seer +23% YoY after removing 14K URLs; a programmatic site +160% visits after deleting ~3.4M pages; Belkins 3K→10K monthly visits after pruning two-thirds of the site.
- **Refresh triggers:** ~20–40% click decline over 8–12 weeks = investigate and substantively update (⚠️ industry threshold, not Google's). Freshness is query-dependent (QDF) — it matters for pricing/product/news queries, much less for stable topics.
- **Kill the parasite risk:** no third-party "partner" content riding your domain authority — first-party oversight is NOT a defense (Nov 19, 2024 policy). Properly qualified affiliate content is explicitly fine; white-label coupon/review sections are not.
- **Watch ad load and UX:** recovered sites reduced intrusive ads; Feb 2026 Discover update explicitly warns on ad-heavy/autoplay pages; page experience is assessed "across many aspects."
- **Expect no fast recovery and write plans accordingly:** compliance is re-learned "over a period of months"; core-update recovery may require the next update; only ~22% of HCU-hit sites ever saw a meaningful lift. The cheapest fix is not getting hit.

## B6. Writing for AI search (the 2026 layer)

- **One article, one discipline.** Google: AEO/GEO "is still SEO." No llms.txt, no chunking, no special schema, no AI-specific rewrite. Skip vendors selling those.
- **Optimize what's real:** answer-first extractable sections, inline stats/quotes/citations, tables and lists, front-loaded value, freshness where the query deserves it, and *rank at all* (still the strongest single predictor of citation, even as fan-out weakens it — build subtopic cluster pages to catch fanned-out queries).
- **Build brand mentions, especially YouTube.** For AI visibility, unlinked brand mentions across the web correlate ~3× stronger than backlinks; YouTube mentions are the strongest single signal in the 75K-brand dataset. Earned coverage > link-building for this layer.
- **Reset the KPI conversation:** on informational/comparison topics, AIO presence caps CTR ~37–58% below baseline even when you win. Measure AI citations and brand impressions alongside clicks; put brand names and takeaways where a skimmed summary still transmits them; design monetization that survives fewer clicks (email capture, brand recall, direct visits).
- **Never** hide instructions for AI summarizers in your pages (prompt injection — a flagged security threat, not a growth hack).

## B7. The kill-list (documented penalty patterns — never do these)

| Pattern | What happens | Receipt |
|---|---|---|
| Raw AI at scale, no editing | Mount AI: rank → collapse/deindex | Causal (3.6M visits → below baseline), NationalToday (850K URLs deindexed), 16-month experiment (3% survival) |
| Templated variation farms (any production method) | Scaled content abuse manual action | Gabe's Dec 2024 case studies; Search Console "aggressive spam techniques" wording |
| Third-party content on your authority | Site reputation abuse manual action; no real content-level recovery path | Forbes Advisor (~1.7M queries), CNN Underscored, WSJ Buy Side |
| Buying expired domains for their authority | Expired domain abuse; deindexing | The Hairpin |
| Fake authors, fake credentials, fake reviews of untouched products | Lowest QRG rating; scandal risk | SI/AdVon; Jan 2025 QRG |
| Date-faking / cosmetic freshness | Named red flag; "No, it won't" | Google's own question list |
| Self-promotional "#1" listicles at scale | 30–50% visibility drops | Lily Ray, early 2026 cohort |
| Off-topic content empires | Sitewide collapse regardless of brand size | HubSpot −81% |
| Forum/UGC-mimicry as a strategy | The 2023 boom is fully unwound | Quora/Reddit/YouTube declines 2025–2026 |
| Prompt injection for AI summaries | Security threat flag | Microsoft, Feb 2026 |

## B8. Pre-publish checklist (print this)

**The reader test**
- [ ] A named audience would want this from us directly
- [ ] Reader leaves with their goal achieved — wouldn't need to search again
- [ ] Bookmark/share-worthy; wouldn't embarrass us in print

**Originality**
- [ ] Contains something the current top-10 doesn't (data/test/quote/analysis)
- [ ] Not a summary/paraphrase of other coverage (QRG now says "paraphrased" 25×)
- [ ] First-hand experience demonstrated with artifacts (photos/screenshots/numbers)

**Intent + structure**
- [ ] Title = descriptive honest summary, no shock bait; H1/title/meta target one intent
- [ ] Direct answer in first 40–75 words of page and each major section
- [ ] Sections self-contained; tables/lists where the data wants them
- [ ] 2–5 contextual internal links per 1,000 words into the topic cluster

**Trust**
- [ ] Real byline → real author page; expert reviewer for YMYL
- [ ] Every stat has a source; contested claims attributed, not asserted
- [ ] No easily-verified factual errors; dates consistent (byline/URL/schema)
- [ ] AI assistance (if material) disclosed; nothing published unedited

**Site context**
- [ ] On-topic for the site's stated purpose
- [ ] Not one of N near-identical siblings
- [ ] No third-party/parasite content nearby; ad load sane

## B9. Honest flags — contested things this playbook refuses to state as fact

- Whether Google structurally favors big brands (Google denies; substantial circumstantial evidence; now before courts/regulators).
- "Information gain is the #1 2026 ranking signal" + all precise impact percentages (vendor inference on a real patent).
- Exact AIO CTR damage (three credible methodologies, 47–65%; Google disputes the highest-profile study).
- Zero-click direction in 2026 (Similarweb up vs Datos down — definitions differ).
- Whether March 2026 was "the most volatile update ever" (trackers yes; Gabe no).
- Any "E-E-A-T ranking weight" percentage (the circulating study failed verification).
- The `smallPersonalSite` attribute's direction, `contentEffort`'s role, and all leak-attribute weights (names ≠ mechanics).
- 90-day noindex windows, 2–5 links/1,000 words, 20–40% decay thresholds (useful industry heuristics; not Google rules).

---

## Sources most worth bookmarking

**Google primary:** [Search Status Dashboard](https://status.search.google.com/products/rGHU1u87FJnkP6W2GwMi/history) · [Creating helpful, reliable, people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content) · [Spam policies](https://developers.google.com/search/docs/essentials/spam-policies) · [Core updates doc](https://developers.google.com/search/docs/appearance/core-updates) · [AI content guidance](https://developers.google.com/search/blog/2023/02/google-search-and-ai-content) · [Gen-AI content doc](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content) · [AI features / AI optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) · [March 2024 announcement](https://developers.google.com/search/blog/2024/03/core-update-spam-policies) · [Site reputation abuse update](https://developers.google.com/search/blog/2024/11/site-reputation-abuse)

**Trackers/analysts who were right most often:** Barry Schwartz (Search Engine Roundtable / SEL), Glenn Gabe (gsqi.com), Lily Ray (Amsive/Substack), Marie Haynes, Aleyda Solis · **Data:** Ahrefs studies (AI content, AIO citations, brand correlation), Semrush (ranking factors, AIO studies), Seer Interactive (CTR vintages), Pew Research (Jul 2025), SparkToro zero-click · **Leak/trial:** SparkToro + iPullRank leak analyses; SEL's DOJ exhibits coverage.

*Compiled July 7, 2026. Dates verified against Google's Search Status Dashboard; contested claims flagged inline. Corrections found during adversarial verification are already applied (e.g., EU probe opened Nov 13 not 12, 2025; Google never confirmed leak authenticity; the 45% figure IS Google's own; Wirecutter did not gain post-enforcement; Mueller's AI-spam remark was April 1, 2022).*

---
---

# PART C — SEMANTIC SEO WRITING CRAFT (Deep Dive #2)
## Sentence-, entity-, and passage-level writing — what's mechanism vs what's guru branding

**Method:** 12 Sonnet research agents (semantic SEO craft) + adversarial verifiers instructed to separate patent/academic mechanism from sales pitch + completeness critic + 4 gap-fillers + 2 re-runs. 259+ claims, every one tagged by evidence tier. This dive answers "HOW to write at the sentence level," where Part B answered "what Google rewards at the site level."

### C0. The honest verdict first
Semantic SEO as a **description of how search works** is largely true. Semantic SEO as a **branded methodology sold in courses** is mostly unverified marketing built on top of that true description. Keep the two apart:

**GROUNDED (Google-confirmed / patent / independently tested):**
- Entity understanding + Knowledge Graph (20 yrs of Bill Slawski patent analysis)
- Entity salience — real, documented Google Cloud NLP API (testable)
- **Passage ranking** — officially announced 2020, ~7% of queries (Google-primary)
- Sitewide quality/trust signal Q* — confirmed under oath in the DOJ trial (static, site-level, PageRank-fed)
- `siteFocusScore` / `siteRadius` exist in the 2024 API leak (existence confirmed; weight/usage NOT)
- Comprehensive, original, insightful content is rewarded — Google's own Helpful Content doc, plain language

**BRANDING (practitioner-invented / unverified / contradicted):**
- Any numeric "Topical Authority = Coverage × Historical Data" formula (Koray's own construct)
- "Cost of retrieval," "contextual vectors" as measurable SEO levers (not Google terms)
- **Publishing momentum/frequency as a ranking signal — Google (Mueller) explicitly DENIES this**
- The specific course case-study numbers (0 to 128K in 123 days, etc.) — self-reported, non-blinded, never independently replicated. The one quasi-study everyone cites (Graphite) is vendor-funded, 12 domains, admits dropping the worst 5% as "noise," no confound controls.
- **SearchPilot's real split-tests are the killer evidence:** identical on-page changes produce opposite results on different sites. There is no universal content formula. (Exact-match titles once caused an 11% *drop*.)

Mueller on "topical authority," verbatim on Reddit: *"This... Don't worry about it."* We adopt the **mechanisms**, not the vocabulary.

### C1. The patent-grounded passage rules (the real payoff)
These come from Google's actual answer-passage-scoring and extraction patents. They decide whether a section gets pulled into a featured snippet or AI Overview:

- **Entity as grammatical subject.** Open every H2/H3 with the section's entity as the subject of the first sentence, then verb, then the answer. "A furnace blows cold air when the pilot fails" — not "It can be caused by...". Never open a section with a pronoun (It/This/They). *(entity salience — Google Cloud NLP; passage ranking)*
- **No contrastive openers on answer sentences.** Never start an answer with "However / But / Conversely / On the other hand." Patent **US9940367B1** literally lowers the score of passages that open this way. Put the affirmative fact first; the contrast can come later. *(patent)*
- **No question-phrased answer sentences.** The question goes in the H2 heading; the sentence under it is a flat declarative answer. Interrogative passages score lower for extraction. *(patent US9940367B1)*
- **Don't split a fact across a heading/paragraph boundary.** Keep claim + immediate support in one block — crossing a boundary triggers a documented penalty. *(patent)*
- **Verb-centric relations.** "Ibuprofen reduces inflammation" beats "the anti-inflammatory properties of ibuprofen." Google's extraction is SRL/verb-driven (patent US10482384B1); noun-mediated relations are a known weak point.
- **Hearst-pattern definitions.** "[Entity] is a [category] that [distinguishing function]." Most reliably machine-parseable is-a phrasing; matches the 40-60 word definition-snippet shape.
- **Self-contained sentences.** Any sentence that might be lifted must name its entity/number/claim without depending on the prior sentence. Zyppy's 54-study meta-analysis ranks "self-contained passages" the #1 extractability factor after position.

### C2. The single best-evidenced intervention: cite + quantify
The **Princeton GEO study** (peer-reviewed, KDD 2024) is the strongest evidence in the entire field: adding **statistics, direct quotations, and inline source citations** each produced **30-40% gains** in AI-answer-engine citation. Semrush's 300K-URL study agrees (quotations +37%, statistics +22%) and found **promotional tone is the single strongest NEGATIVE signal (-26%)**.

Rules that follow:
- Attach a specific statistic, named source, or direct quote to every major claim — **in the body sentence**, not just a link. "The EPA estimates AC repair averages $350" beats "costs vary."
- Name the source inline ("according to [Named Source]") — ~2x citation odds vs. the same fact unattributed.
- Prefer specific numbers/dates/proper nouns over vague quantifiers. Cited content skews proper-noun-dense (~20% vs. 5-8% baseline).
- Keep tone neutral and analytical, never promotional.

### C3. Front-loading & placement
- Put the single strongest, most specific claim of the whole piece in the **first 30%** — citation frequency drops steadily after the first third (Ahrefs, Indig).
- Front-load within paragraphs too — but note one large study found **53% of paragraph-level citations pull from the MIDDLE sentence**, so don't leave weak filler in paragraph bodies.
- Answer-first per section: direct answer in the first 1-3 sentences (~40-60 words), then elaborate. *(Caveat: the "40-60 word" number is a practitioner heuristic — Portent/Semrush data — NOT a Google-documented threshold. And Ahrefs' 174K-page study found word count has ~0 correlation with citation. Write to the need, then stop.)*

### C4. Formatting as extraction signal (patent-grounded)
- **Real HTML tables** for any comparison across shared attributes. Google's table-extraction patents (US9286290B2, US8914419B2) type each cell by its **header** — vague headers ("Value", "Data") make cells semantically unusable. Keep cells short (Portent: 89% of extracted table cells are 25 chars or fewer). Never render tabular data as an image.
- **Genuine ordered lists** (`<ol>` / "Step 1, Step 2") for procedures — Google has a dedicated "step-modal query" detector that boosts list-structured how-to passages. Start each step with an imperative verb.
- Introduce every list/table with one framing sentence ending in a colon — the extraction system treats it as the label.
- Given-new ordering at sentence level: start with the known (the entity just discussed), put the new fact/number at the end (stress position).
- Nest headings properly (H2 > H3) with topically specific labels — the patent's heading-vector mechanism boosts deep, specifically-labeled passages.
- Don't hide key facts in JS tabs/accordions not in static HTML — treated as invisible to extraction.

### C5. Micro-semantics — what survived, what didn't
- **Survived (some grounding):** entity-as-subject (SRL + Entity-Grid coherence, academic); short single-clause sentences for clean parses (patent US9471559B2); resolve pronouns to explicit names when the antecedent is more than 1-2 sentences back (real coreference-NLP); consistent canonical entity name within one passage (RAG "retrieval noise"); domain-disambiguating verb choice for polysemous entities (WSD, patent US8594996B2).
- **Did NOT survive — do not cite as ranking factors:** tense-consistency rules, definite/indefinite article rules (no evidence at any tier); word-order claims justified by phrase-based-indexing patents (those are bag-of-words and structurally can't encode word order — only BERT-era positional encoding makes word order real); "avoid hedging modals" (house-style preference, guru-tier, apply for clarity not ranking).
- **Balance warning:** one triple-style sentence per key claim — HubSpot and Search Engine Land both warn that converting *every* sentence to rigid triples reads mechanical and risks the scaled-content signature.

### C6. LLM/RAG-era retrieval (extends Part A's GEO findings to the sentence)
- Different engines draw from largely non-overlapping sources (ChatGPT -> Wikipedia; Perplexity -> Reddit/recency; AI Overviews -> Google-index authority). Optimize for **general extractability** (self-contained, sourced, entity-clear), not one platform's tricks.
- Comparison/"X vs Y" format has the highest measured AI-citation share (~32.5%) for commercial queries; ranked Top-N lists win commercial, article prose wins informational — match structure to intent.
- Vary sentence rhythm (mix 8- and 25-word sentences). Predictable IDEAS and predictable SENTENCE RHYTHM are separate axes — the second is what flags "templated AI writing."
- Don't trust that being cited means being quoted accurately — ~1 in 9 AI Overview claims were unsupported by their own cited source (omitted context). Write claims that survive being lifted out of context.

### C7. Schema/structured data — plumbing, not content strategy
- **Google-primary, unambiguous:** structured data does NOT affect ranking (Mueller, repeatedly). It affects rich-result **eligibility** only. A schema manual action costs eligibility, not rank.
- **No AI-specific schema exists.** Google: "no special schema.org structured data you need to add" for AI Overviews/AI Mode. There is no AIPage type, no LLMOptimized property. Inventing "AI schema" is cargo cult.
- Vendor "schema = +73% AI citations" claims are unverified marketing; the rigorous test (Ahrefs, N=1,885) found insignificant-to-negative AI-citation effect from schema alone.
- FAQ rich results restricted to gov/health (Aug 2023); HowTo rich result dead on all surfaces (Sept 2023); FAQ reportedly gone entirely (~May 2026, practitioner-reported, not primary-confirmed).
- **What to actually implement:** Article schema (auto-generated from CMS fields), author `Person` + `sameAs` to 2-4 real profiles (the ONE property Google ties to a real function: entity disambiguation), Organization `logo`/`url`, JSON-LD format, Recipe schema if applicable. NEVER put review/star schema on your own business/testimonials (ineligible since 2019). Treat `knowsAbout` as free-if-your-CMS-does-it, not worth writer time.
- Schema is a **mirror of prose facts, never a superset** — every schema value must appear in visible prose, or risk a manual action. Non-Google LLM crawlers read JSON-LD as flat text anyway, so the prose must carry the fact regardless.

### C8. How this changed the Universal Writer
The verified findings above are now live in the writer (`plugins/ponmelli/lib/seo-playbook.mjs`):
- **Rules 11-15** added to the generation prompt: entity-as-subject section openers, no contrastive/question answer openers, verb-centric relations, cite+quantify inline, front-loading, neutral tone + rhythm variation.
- **Scorer** now penalizes contrastive-opener passages (patent-grounded) and pronoun-opened sections, and rewards inline source attribution + proper-noun density.
- **Semantic brief** added to the Simon pipeline scope stage: it now plans a **central entity** + a prioritized **entity-attribute matrix** before writing, and tags each H2 with the entity that should be its grammatical subject.
- Deliberately NOT added: publishing-momentum, cost-of-retrieval, "topical authority score," or any schema-as-ranking-hack — all failed verification.

### Key sources (Part C)
**Patents:** US9940367B1 (answer-passage scoring) · US10482384B1 (SRL extraction) · US9286290B2, US8914419B2 (table extraction) · US9471559B2 (syntactic parsing) · US8594996B2 (word-sense disambiguation) · US9959315B1 (proximity boost) — all at patents.google.com.
**Studies:** Princeton/Georgia Tech GEO (arXiv:2311.09735, KDD 2024) · Zyppy 54-study meta-analysis · Portent 30K-keyword · Ahrefs 174K-page · Semrush 300K-URL · CXL 100-page AI Overview · SearchPilot split-tests · Graphite topical-authority white paper (flagged: vendor, small-n).
**Grounding vs branding:** Bill Slawski (seobythesea.com) · John Mueller/Google Search Central · DOJ v. Google exhibits · Koray Gürbüz (holisticseo.digital — attributed as his framework, not Google mechanism).

*Part C compiled July 7, 2026. Every claim tagged by evidence tier during an adversarial verification pass specifically designed to separate patent-documented mechanism from practitioner marketing. Where a technique appears here, it survived that pass; guru formulas that did not survive are named as such, not silently dropped.*
