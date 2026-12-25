![Universal Writer · Local SEO research, writing and review in Webpage Video Studio](docs/assets/universal-writer-cover.png)

# Universal Writer

**How do you write a thousand neighborhood pages without writing the same page a thousand times?**

Start with what a homeowner in *this* neighborhood needs to know. Find the record that supports the answer. Write the page, check every required detail, then connect the reader to the right service or guide.

Universal Writer is the SEO research and writing system inside **Webpage Video Studio**. You can stop at a finished article, produce cited neighborhood HTML, or turn a saved page into a branded video with narration, illustrations and captions.

**[Get the Windows ZIP](https://github.com/browsersender/webpage-video-studio/archive/refs/heads/main.zip)** · [Take the offline tour](docs/writer-tour.html) · [Read a Dallas page](writer/docs/dallas-zone-example.md) · [Writer field guide](writer/README.md) · [See the storyboard](#from-a-sentence-to-a-scene)

## Use it from a chat (Antigravity, Claude, or Codex)

1. Open **Antigravity Desktop**, **Claude Desktop / Claude Code**, and/or **Codex** on Windows (or macOS/Linux). Download the ZIP above, choose **Extract All**, and keep the extracted folder in a permanent location.
2. Double-click **Install Universal Writer.cmd** (or run `npm run mcp:install` / `npm run mcp:install:antigravity` / `npm run mcp:install:claude` / `npm run mcp:install:codex`). Setup connects the local MCP server and skill to all detected clients side-by-side.
3. Reopen your client, start a new chat, and try the offline Dallas demo:

```text
Antigravity: /universal-writer Show me the Dallas demo. What changes when the menu links first?
Codex:       Use $universal-writer to show me the Dallas demo. What changes when the menu links first?
Claude:      Use Universal Writer to show me the Dallas demo. What changes when the menu links first?
```

You should see *Dallas roofing* change to *Roofing Dallas* while the opening stays at 518 characters. This example uses no search credits or video generation.

**What’s new in the upgraded studio:**
- **Tri-agent & Host-Native:** Use Antigravity, Claude, or Codex directly with `prepare_brief`, `check_copy`, `studio_memory`, and `save_plan`—zero double-LLM wrapper tax—or configure Studio’s backend to use Codex, Gemini, Claude, OpenAI, or Ollama with **cross-model adversarial audits** (`auditProvider`) and **surgical revision**.
- **Site Memory & Echo Packs:** Track sibling openings, H2 templates, and record marks across a brand’s pages (`studio_memory`), emit **cited HTML + Schema.org JSON-LD** (`cited_bundle`), convert AI Overview captures into gap briefs (`visibility_to_brief`), and spawn truth-locked multi-channel posts across all 15 platform profiles (`prepare_echo_pack` + `verify_echo_draft`).
- **Interactive Storyboards & Cinema Multi-Aspect Video:** Export a Porchlight-grade offline interactive HTML storyboard for *any* planned page (`export_storyboard`), and render **Cinema-mode** MP4s with intent-driven camera moves, smooth crossfades, per-scene source-citation badges, **16:9 / 9:16 / 1:1** aspect ratios, Scene-1 visual continuity, pinned-voice TTS options (`openai-tts` / `windows-sapi`), and optional local folder media storage (`storageMode: "local"`).

**Try your own project.** “Use Universal Writer to research The Enclave in Allen, Texas. Check Site Memory so the opening doesn’t repeat our other Allen pages, draft a grounded guide with cited HTML and JSON-LD, build a verified GBP + LinkedIn Echo Pack, and save a 9:16 Cinema storyboard for my review.”

[Setup, examples and troubleshooting](docs/MCP.md) · [Run the browser editor](#try-writer)

Prefer a preview first? Download [the six-example tour](docs/writer-tour.html) with **Download raw file** and open it in a browser. It works offline without installing anything.

## A fact can be wrong even when every keyword is right

![Illustrated test case. A 2018 subdivision plat cannot support a claim about when the roofs were installed. The audit points to the verb and the revision restores the supported claim.](docs/assets/claim-review.gif)

| What the editor sees | What it means |
| --- | --- |
| **Source** · The Enclave, `Year_Plat = 2018` | The record dates a subdivision plat. |
| **Draft** · “The roofs in The Enclave were installed in 2018.” | The place and year survived. The writer invented an installation history. |
| **Revision** · “The subdivision record dates the plat for The Enclave to 2018.” | The statement now describes the event the record actually dates. |

This is how Writer uses **semantic triples**. It asks who or what the sentence is about, what happened, and what the action applies to. It checks the verb, the attribution and the conditions around the claim. A change from *may inspect* to *will inspect* can turn a possibility into a promise.

The animation illustrates a [scripted regression test](writer/test/audit.test.mjs). In a live audit the model judges meaning against your evidence. The software checks the excerpts, required wording and links. You decide whether the evidence is trustworthy.

## How Writer builds a page

### 01 &nbsp; Decide which question belongs here

Take **“How do I compare two Dallas roof repair estimates?”** A useful answer starts with the scope of the two bids. A homeowner comparing estimates has a different question from someone choosing a contractor or researching a neighborhood restriction.

| Reader’s question | Where the answer belongs |
| --- | --- |
| Do both estimates cover the same work? | **This guide.** Match each charge to the same spot in a photo. |
| Does the bid include cleanup? | **A follow-up.** Show what to ask when a line is blank. |
| Who offers repairs in Dallas? | **A related service page.** Link there when the reader needs it. |
| Does a particular roof material need approval on my lot? | **A local guide.** Find the relevant document and preserve its limits. |

The [brief](writer/docs/audit-brief.example.json) distinguishes questions you supply, questions observed in a source and follow-ups the model infers. The audit tracks full, partial and missing answers. It can recommend a paragraph, an FAQ or a related page. A required question cannot quietly disappear from the report.

### 02 &nbsp; Research the neighborhood

The [local research tools](writer/README.md#local-neighborhood-guides-from-public-records) grew out of the Wildlife Roofing neighborhood pages. They gather public records for supported areas in **Dallas and Allen, Texas**. The research pack gives the writer something specific to say and gives the editor a way to check it.

| From the records | Into the writing |
| --- | --- |
| City GIS boundaries, parcel descriptions, creeks, retention ponds, trails and alleys | Distinguish what falls inside the neighborhood from features nearby. A pond can justify an inspection question. It cannot establish that animals are present. |
| Ordinances, plan drawings and HOA certificates | Cite the relevant document and page. A roof material drawn on one elevation doesn't grant blanket permission for every lot. |
| Captured text, page references and document fingerprints | Follow a claim back to the source, check for changes and render a numbered external citation beside the relevant passage. |

The validator looks for evidence from the wrong neighborhood, uncaptured URLs, unsupported service claims and invented jobs or reviews. [See the cases it rejects and the cautions it allows.](writer/test/local-evidence.test.mjs)

### 03 &nbsp; Write, challenge and revise

**What does the writing sound like?** Here’s how the [Dallas guide](writer/docs/dallas-zone-example.md) explains why two estimates can have the same heading and different prices.

> Imagine two quotes for a stain beside the fireplace. One includes removing old metal and replacing it. The other allows for sealing a joint. Even if both quotes say “chimney repair,” the two crews are proposing different work.

The word *imagine* tells the reader this is an example. *Replacing* and *sealing* explain the difference. The next section asks for two photos with the same reference number so the homeowner can check which job each estimate covers. Each sentence gives the next one something concrete to build on.

Writer changes its instructions with the format. Give it the same material and the [writing playbook](writer/lib/seo-playbook.mjs) asks for different decisions.

| Format | Editorial decision |
| --- | --- |
| People Also Ask | Give a self-contained answer that still makes sense away from the rest of the page. |
| Technical guide | Explain unfamiliar terms. Keep exact units, tolerances and standards tied to the supplied evidence. |
| Google Business Profile | Use the location, offer and next step the business actually supplied. |
| Customer review | Without a real account, leave out first-person claims. The imagined fireplace belongs in a guide. |

When shortening a draft, Writer asks the model to cut repetition first and preserve who said what, under which conditions and with what certainty. The editorial score flags issues such as repeated keywords and stock openings. Adding a number or a quotation earns no extra credit for accuracy.

The optional **Plan, audit and revise** workflow gives the editor a second look at its own changes.

1. **Scope.** Identify the page’s main question, urgent follow-ups, useful sections, missing facts and subjects another page already covers.
2. **Write.** Apply the brand voice, page role, evidence and format-specific writing rules.
3. **Audit.** Quote the problem passage, explain the issue and propose a specific edit. Decide which sections to keep, move, merge or cut before polishing sentences.
4. **Revise.** Apply validated edits while preserving required facts, conditions, protected wording and actual link destinations.
5. **Audit again.** Reject a revision that loses required material or introduces a new issue. Keep the original draft and its matching report available. Missing facts stay open for the operator.

**Try to fool the editor.** A link can display the correct URL while pointing elsewhere. The check reads the destination. A model can declare a perfect score and supply an invented quote. Writer discards the unsupported finding, flags the incomplete review and computes the counts itself. [Inspect the audit rules](writer/docs/AUDIT-DESIGN.md) · [Read the tests](writer/test/audit.test.mjs)

![A saved Dallas roof repair photo guide in the Universal Writer editor, showing the brief, source notes, page copy and review controls.](docs/assets/universal-writer.png)

*An earlier [recorded Studio run](docs/WRITER-INTEGRATION.md) with a sample brand. The brief asks for a photo log. The draft distinguishes a visible stain from a diagnosis of its cause.*

### 04 &nbsp; Read the opening the way a visitor does

> Dallas homeowners comparing roof repair estimates can start by matching each charge to a specific spot on the roof.

That is the first sentence of the [sample guide](writer/docs/dallas-zone-example.md). It names the audience, identifies the task and gives an action someone can take immediately.

**Check zones** shows the actual opening. The Dallas example has **2,203** visible characters. One fifth gives a target of **441**. Finishing the sentence places the boundary at **518**. The remaining **1,685** characters develop the answer. Writer excludes the standalone call to action.

[Zone Analysis](writer/README.md#zone-analysis) caps the target at 2,000 characters and treats shorter pages as one opening. Within the same severity, an opening finding carries twice the editorial weight of a body finding. **Audit copy** asks for quoted evidence of the entity, offering, audience and a statement that makes sense on its own.

### 05 &nbsp; Connect the whole site

One page can belong to several topic groups. The [internal link planner](writer/README.md#internal-linking) reads a site inventory and the built HTML. It connects related seed sets, guides, service pages and city pages. It preserves existing links, skips excluded destinations and groups additional links for readers without imposing a fixed quota.

**Which anchor got there first?** If the navigation already links to a destination as *Roofing Dallas*, a later *Dallas Roofing* in the article cannot change that first occurrence. Writer shows where it landed and compares it with the intended root phrase. Link order and opening weights are editorial choices. They carry no promise about Google rankings.

| [34-page example](writer/test/internal-links.test.mjs) | Original HTML | After rendering the plan |
| --- | ---: | ---: |
| Pages reachable from home | 2 | **34** |
| Pages with a path back home | 34 | **34** |
| Directed links between the two topic hubs | 0 | **2** |

The [offline tour](docs/writer-tour.html) reproduces this topology in memory. The command-line planner only writes a report. A site builder can apply the links and run the verifier on the resulting HTML.

### 06 &nbsp; Find out what search actually showed

Did an AI Overview appear? Did it **name the business**? Did it **link to the domain**? Where did the site appear in **organic results**? Writer records each outcome separately. A business can be named while a different site gets the citation.

The [visibility tools](writer/README.md#ai-overview-visibility) compare saved results or repeat searches across cities with and without a place name in the query. Related questions feed the next brief. Missing organic data stays unknown. Failed searches stay separate from searches that returned no overview.

## Try Writer

With Node.js 24 or later, run these commands from a terminal.

```powershell
git clone https://github.com/browsersender/webpage-video-studio.git
cd webpage-video-studio
npm ci
node writer/cli.mjs --zones --source-file writer/docs/dallas-zone-example.md
npm start
```

**Start locally.** Open [Writer](http://127.0.0.1:3720/#writer). Copy the raw Markdown from the [sample guide](writer/docs/dallas-zone-example.md), paste it into Writer and click **Check zones**. The example uses fictional link destinations. No saved brand or model call is needed.

**Change one thing.** Add this line at the top, leave a blank line before the heading and run **Check zones** again.

```html
<nav><a href="/dallas-roofing/">Roofing Dallas</a></nav>
```

The opening stays at 518 characters. The first link to `/dallas-roofing/` moves from *Dallas roofing* in the article to *Roofing Dallas* in navigation. That distinction matters when you review the finished site with its menus in place.

| What you want to do | Where to start |
| --- | --- |
| Write a new page or audit existing copy | Save a [brand](http://127.0.0.1:3720/#brands), enter the topic and sources in Writer, then choose **Write draft** or **Audit copy**. Use **Download copy** to finish with text. |
| Research a neighborhood or render cited HTML | [Local research commands](writer/README.md#local-neighborhood-guides-from-public-records) |
| Plan a network of internal links | [Site inventory and link report](writer/README.md#internal-linking) |
| Compare search captures and citations | [AI Overview visibility](writer/README.md#ai-overview-visibility) · [Batch plan](writer/docs/visibility-plan.example.json) |
| Inspect the implementation | [Writing playbook](writer/lib/seo-playbook.mjs) · [Audit pipeline](writer/lib/simon-pipeline.mjs) · [API](CONTRACT.md) |

The editor uses your installed Codex connection for ChatGPT writing and audits. Public-record research, site-wide linking and search batches are command-line tools in this same repository. Live searches use SerpApi quota. [Full Writer guide](writer/README.md) · [Setup and troubleshooting](docs/RUNNING.md)

## From a sentence to a scene

You can send a saved page to Studio or import a public URL, HTML or Writer output. Studio pins the source revision to the job. Each scene keeps an exact supporting quote alongside the narration, even if the page changes later.

| From the guide | Spoken in the script |
| --- | --- |
| On a clear day, take a wide photo of your house from the sidewalk. | “The most useful storm photo might be the one you take on a sunny day.” |

![Two illustrated views of the same bungalow and red bicycle in the Porchlight storyboard.](public/porchlight/compare.jpg)

**[Explore Porchlight](docs/porchlight/README.md)** · [Read the script and image directions](docs/porchlight/scene-plan.json) · [Download the poster](docs/assets/share-card.jpg)

Open `public/porchlight/index.html` from a downloaded copy, press **Play**, then drag **Compare skies**. The 16-second storyboard is silent and works offline. Run `npm run share` to package the example as one HTML file.

For your own video, choose **Make video** and review the script. **Build a scene from a page passage** lets you select the supporting sentence and edit the spoken version. ChatGPT generates narration and still illustrations. FFmpeg adds camera motion, branding and captions. Download the 1080p MP4, thumbnail, subtitles and manifest. You control publication.

Media production requires Chrome for narration, FFmpeg, FFprobe and a Windows volume labeled `SOLA_MEDIA`. Writing and planning work without that volume.

[Studio artwork](docs/assets/webpage-video-studio.jpg) · [Image generation](src/providers/README.md) · [Rendering](src/render/README.md) · [Publishing](src/publish/README.md)
