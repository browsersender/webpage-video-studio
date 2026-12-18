![Webpage Video Studio. A paper webpage curls into film around a sunlit house.](docs/assets/webpage-video-studio.jpg)

<h1 align="center">Every scene starts with a sentence.</h1>

<p align="center">Write an SEO page in <strong>Universal Writer</strong> or bring a page you already love.<br>
Turn it into a branded video with original ChatGPT illustrations, narration and captions.</p>

<p align="center"><a href="#try-it">Try it locally</a> &nbsp; · &nbsp; <a href="docs/porchlight/README.md">See the storyboard</a> &nbsp; · &nbsp; <a href="docs/assets/share-card.jpg">Get the poster</a> &nbsp; · &nbsp; <a href="docs/RUNNING.md">Studio guide</a></p>

## “Where did we say that?”

A client pauses the video on a claim. Open the scene in Studio. Beside the narration is the **exact passage from the version of the page you used**, even if someone rewrote the page yesterday.

Studio checks that the quote exists before it accepts the plan. You decide whether the script says what the passage means.

## The photo you take before it rains

For a three-sentence homeowner guide, we gave the first scene a small detail to carry through the story. **Look for the red bicycle.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/porchlight/after.jpg">
  <img src="public/porchlight/before.jpg" alt="A cut-paper bungalow and a red bicycle beneath an oak. Light mode shows a sunny afternoon. Dark mode shows the porch glowing after rain.">
</picture>

*This picture follows your color theme. Light brings the afternoon sun. Dark turns on the porch light.*

<details>
<summary><strong>Put both pictures on the table</strong></summary>

![Two paper prints on a desk show the same house before and after rain.](public/porchlight/compare.jpg)

The first picture became the reference for the second. Both became references for the third. Studio generated all three with ChatGPT.

[See the three scenes and the art direction](docs/porchlight/README.md) · [Read the exact prompts](docs/porchlight/scene-plan.json)

</details>

| On the page | In the script |
| --- | --- |
| On a clear day, take a wide photo of your house from the sidewalk. | “The most useful storm photo might be the one you take on a sunny day.” |

## Try it

**Just browsing?** Open `public/porchlight/index.html` from a downloaded copy of the repo. Select a sentence, press **Play**, or drag **Compare skies** across the house. The 16-second storyboard is silent and works offline. No installation or account is needed to play it.

**Sharing with a friend?** Run `npm run share` in the repository with Node.js 24 or later. Send the resulting **Webpage-Video-Studio.html**. It contains only the illustrated example. For a group chat, use the [phone poster](docs/assets/share-card.jpg).

**Making your own?** With repository access and Node.js 24 or later, run

```powershell
git clone https://github.com/browsersender/webpage-video-studio.git
cd webpage-video-studio
npm ci
npm start
```

Open [Studio](http://127.0.0.1:3720/) and save a brand. Then open [Writer](http://127.0.0.1:3720/#writer), enter a topic and choose **Write & make video**. You can also import a URL, HTML or a saved draft in **Pages**.

**Try Zone Analysis without a model call.** Paste the [Dallas roof estimate example](writer/docs/dallas-zone-example.md) into **Page copy** and choose **Check zones**. Read the exact opening, inspect the first anchor for each internal destination and see which passages could become scenes. No saved brand is required.

For a script, choose **Build a scene from a page passage** in Studio. **Use passage** copies the sentence into the source field and starts the narration. Edit the spoken version and add visual direction. Studio keeps the original quote alongside its zone and section. [How the checks work](writer/README.md#zone-analysis).

## What happens between the page and the MP4?

1. **Write and audit.** Bring a keyword, local sources, questions and required links. Check the draft, fix flagged passages and save the version you want to use.
2. **Direct the scenes.** Review the quotes, edit the narration and describe the shots. Include reference photos to guide the look. Studio keeps the brand and page versions together for each job.
3. **Make the video.** ChatGPT generates still illustrations and narration. FFmpeg adds camera moves, your logo and captions. Download the 1080p MP4, thumbnail, subtitles and manifest. You control when to publish or embed it.

<details>
<summary><strong>Inside Universal Writer</strong> · A Dallas roof repair guide</summary>

![Writer in Studio showing a saved Dallas roof repair photo log](docs/assets/universal-writer.png)

The [Writer toolkit](writer/README.md) also covers neighborhood research, citations, internal links, semantic triples and AI Overview visibility. The Writer, page library and video queue share one local app and one repository.

</details>

### What you need

The app runs locally. Writing and media requests use ChatGPT through installed Codex. Production also needs Chrome for narration, FFmpeg, FFprobe and a Windows media drive labeled `SOLA_MEDIA`. You can write and plan without that drive.

[Setup and recovery](docs/RUNNING.md) · [What we tested](docs/WRITER-INTEGRATION.md) · [API](CONTRACT.md) · [Image generation](src/providers/README.md) · [Rendering](src/render/README.md) · [Publishing](src/publish/README.md)
