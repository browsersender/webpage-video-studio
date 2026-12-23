# Universal Writer in Codex

Give Codex a page, a question or a neighborhood. The **skill** explains how to approach the work. The **MCP server** lets Codex run Writer’s checks and operate the same local Studio library you see in the editor.

## Install on Windows

1. Install [Codex](https://developers.openai.com/codex/app/) and open it once. Sign in with ChatGPT. Each person uses their own account and local library.
2. While signed into GitHub with access to this repository, [download the ZIP](https://github.com/browsersender/webpage-video-studio/archive/refs/heads/main.zip). Choose **Extract All**. Keep the folder somewhere permanent, such as Documents. Running inside the ZIP will fail.
3. Open the extracted folder containing `README.md`. Double-click **Install Universal Writer.cmd**. Windows may hide the .cmd extension. The success message is **Universal Writer is connected to Codex**.
4. Close and reopen Codex. In a new chat, paste the following.

```text
Use $universal-writer to run the Dallas demo. Which link appears first?
What stays the same when you add the navigation?
```

The answer should mention *Dallas roofing* in the article and *Roofing Dallas* in the menu. Both versions keep the same 518-character opening. The tool runs offline on sample data. You can also start with “Use Universal Writer” and describe your project in your own words.

This installation connects [Codex over local stdio](https://developers.openai.com/codex/mcp/). It does not register a hosted app in the ChatGPT website, expose your PC to the internet or install anything for other GitHub collaborators. Each collaborator runs setup once.

## Your first project

**Start with evidence**

> Use Universal Writer to research The Enclave in Allen, Texas. Show the matched place, source URL, date, nearby features and what the city records leave unresolved. Keep document leads separate from verified evidence.

**Write and critique**

> Use the saved brand I select. Write a guide for homeowners comparing two roof repair estimates. Use the evidence above only where it helps. Run the full plan, audit and revision workflow. Show the copy, any claim that needs a source and which topics belong on related pages. Save the reviewed draft locally.

**Check a site**

> I’ve supplied the home page, two topic hubs and their guides as HTML. Plan dense internal links between related groups. Check the first anchor to each page, including menus. Show how many pages are reachable before and after. Preview the home page without touching my site.

**Make a video**

> Open the saved guide. Turn it into a 45-second script for my brand. Show each source quote beside the proposed narration and image direction. Stop for script review.

When the script looks right, tell Codex to render that version. A new edit invalidates the previous review ID. Ask for the job status and download links. The MP4, captions and thumbnail are served locally while Studio is running. Sending a link to 127.0.0.1 to a friend will point to their own PC. Share the downloaded files instead.

## What each tool does

| Tools | What happens |
| --- | --- |
| `writer_demo`, `check_copy` | Run the sample or check supplied copy, opening, required wording, destinations and first anchors offline. Supply full HTML for menus. |
| `read_webpage`, `research_neighborhood` | Read public web copy or query city GIS for Allen and Dallas. City queries send the neighborhood name and aliases. Document links are leads. For full PDF and HOA capture see [local research](../writer/README.md#local-neighborhood-guides-from-public-records). |
| `plan_links` | Plan and verify up to 100 supplied pages in memory, within 1 MiB per call. Include home, slash-terminated paths and a closing main tag. For larger sites use the [inventory workflow](../writer/README.md#internal-linking). |
| `overview_report` | Compare business mentions, linked citations and organic positions in a saved search capture. Uses no live search quota. |
| `studio_start`, `studio_readiness` | Start or reuse [the editor](http://127.0.0.1:3720/) and check dependencies. Studio stays running for queued work. Close it with `Stop-Studio.ps1` after work finishes. |
| `studio_library`, `read_page`, `create_brand`, `save_page` | Find saved items, load one page and its notes, create a local brand or save a page with revision checks. |
| `write_page`, `audit_page` | Send selected copy, sources and brief through Studio’s configured ChatGPT workflow. These calls use your allowance. Review the returned draft before saving. |
| `operation_status` | Collect a slow lookup, draft or audit in the same chat. Use the returned operation ID. Results expire ten minutes after completion or when the server exits. |
| `plan_video`, `video_status`, `render_video` | Save the page, queue a script, inspect scenes and render an approved version using Studio. Poll with the job ID. Rendering uses media storage and provider allowance. |

Rendering requires a confirmation form in a trusted MCP client. If the client lacks form support, open the script in Studio to review and render it there. Studio checks the reviewed version again just before queueing. There are no tools for publishing, changing site files, managing credentials, running shell commands or deleting projects.

## Setup details and fixes

- **Requirements.** Setup uses an existing Node.js 24+ installation or downloads a portable Windows build from nodejs.org, verifies the pinned SHA-256 and extracts it to `.runtime`. npm installs project dependencies with lifecycle scripts disabled. Initial setup requires internet access. It leaves system PATH and the default Node version unchanged.
- **Registration.** Setup uses `codex mcp add` with absolute paths and installs the [skill](../skills/universal-writer/SKILL.md) in the selected Codex home under `skills/universal-writer`. It checks the registered command with a real MCP client. Repeat the installer from the same folder. A different server or modified skill with that name stops installation.
- **No tools in a new chat.** Check that **universal-writer** is enabled in Codex MCP settings and that you opened the same Codex profile. Reopen the app. Advanced users can run `codex mcp get universal-writer` and `npm run mcp:check` with Node.js 24+. For another local stdio client, set the executable to the absolute Node path and the sole argument to the absolute path of `src/mcp/server.mjs`.
- **Studio unavailable.** Ask Codex to start Studio. Port 3720 must be free or running this exact installation. If you have an older instance, finish any work before stopping it. Keep the `.local` folder with the project. It contains the library.
- **Writing or rendering paused.** Check readiness. Writing requires the configured ChatGPT connection. Rendering also requires Chrome, FFmpeg, FFprobe and qualified Windows media storage labeled `SOLA_MEDIA`. See [Studio setup](RUNNING.md). For an uncertain result, inspect the saved attempt or job before retrying.
- **Disconnect before moving.** With Node on PATH, run `node scripts/install-mcp.mjs --remove` in the original folder. With portable Node, use the PowerShell command below. This removes the matching registration and installer-owned skill and preserves projects and media. Move the entire folder and reinstall.

```powershell
$node = Get-ChildItem .runtime -Filter node.exe -Recurse | Select-Object -First 1
& $node.FullName scripts/install-mcp.mjs --remove
```
