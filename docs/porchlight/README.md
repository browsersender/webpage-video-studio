# The photo you take before it rains

Porchlight is a fictional homeowner guide. The whole page is three sentences long. Follow one through the script, look for the red bicycle, then watch where the light falls.

**[Play the interactive storyboard locally](http://127.0.0.1:3720/porchlight/index.html)** · [Get the phone poster](../assets/share-card.jpg) · [Read the source and prompts](scene-plan.json)

## Try it in 16 seconds

Open `public/porchlight/index.html` in a browser from a copy of this repository. You can also choose **Try the interactive storyboard** in Studio. Press **Play**, choose a line of copy, or use the arrow keys to move between scenes. **Compare skies** lets you drag the dividing line from golden hour to blue hour.

The preview is silent. Read the proposed narration under each illustration. All three illustrations are included, so the preview needs no account, network connection or model calls.

## 01 · A clear afternoon · 5 seconds

![A yellow bungalow with a red bicycle beside the porch, seen in golden afternoon light.](../../public/porchlight/before.jpg)

**On the page**

> On a clear day, take a wide photo of your house from the sidewalk.

**In the script**

> The most useful storm photo might be the one you take on a sunny day.

**Art direction**

Leave room for the sky. Place one red bicycle by the porch so the viewer has something small to find again.

## 02 · The same spot · 5 seconds

![Rain clouds clear above the same bungalow. The porch light reflects on the path.](../../public/porchlight/after.jpg)

**On the page**

> After the rain, take a second photo from the same spot.

**In the script**

> When the rain has passed, line up the same view.

**Art direction**

Use the first frame as a visual reference. Hold the camera angle and let the porch light take over from the sun.

## 03 · The reveal · 6 seconds

![Two prints of the house on a teal desk, one in sunshine and one after rain.](../../public/porchlight/compare.jpg)

**On the page**

> Keep the dated originals together so you can compare what changed.

**In the script**

> Save both originals with their dates. Now you have a before and after.

**Art direction**

Use both earlier frames as references. Pull back to reveal two prints on a desk. The pictures themselves demonstrate the point of keeping the originals.

## How the pictures were made

We wrote the [short page, script and visual prompts](scene-plan.json) for this example. Studio imported the page through its Writer intake and [checked every quotation against that page](../../src/providers/planning.mjs). It would reject the first scene if the source changed “sidewalk” to “street” and the quote stayed the same.

The cover and scenes use the built-in ChatGPT image generator through installed Codex. Studio’s [scene image provider](../../src/providers/image.mjs) added the palette, visual style and image requirements to each prompt. We supplied the cover as a reference for scene one, scene one for scene two, then both scenes for scene three. We chose those references by hand. The JPEGs here are web copies of the original illustrations.

To borrow a shot, open the [scene plan](scene-plan.json) and copy a scene’s `visualPrompt` into **Visual direction** on your own scene card. Replace the house, light and details with your subject. The `sourceQuote` must come from your own page.

<details>
<summary>Read the cover art prompt</summary>

> Use case: ads-marketing. Create an exquisite finished wide 2:1 horizontal title poster for an indie creative software studio. One concept made physically real: a page becomes a film. Think hand-built paper sculpture photographed on a cinema miniature set, impossibly precise cut edges, luxurious analog film color. Memorable at social-thumbnail size. Edge-to-edge dark inky blue-green petrol backdrop (#102F38) with fine tooth and a pool of warm light.
> LEFT 48%: exquisite large crisp ivory serif display typography, an art-directed book jacket with bold shapes and tight optical kerning. The only typography reads exactly “Webpage” on the first line, “Video Studio” on the second line, in title case. Both lines left-aligned with a generous 7% margin. Let “Video” be italic in luminous golden apricot, with the rest upright in warm ivory. Large, effortless and beautifully legible. No other words, no small labels, no badges, no logos, no tagline.
> RIGHT HALF: a single flowing sculptural ribbon begins below the title as a softly curved ivory paper webpage with a few short thin teal rules standing for lines of copy, no letters. As it gracefully sweeps right and curls up in one loop, the physical sheet seamlessly becomes a translucent amber-edged strip of cinema film with precise sprocket holes. In the framed opening, a magical intricately handcrafted paper-cut diorama of a small sunlit American gable-roofed craftsman house, glowing windows, tall dark-teal trees, layered rich green cut-paper foliage and a honey yellow setting sun under luminous apricot billowing clouds comes alive in three dimensions out of a single frame of the film. Roof, trees and warm sky break out of the frame, almost touchable. A few tiny glowing motes. Gorgeous warm rim lighting, real tactile shadowing, rich depth, detailed paper edges. One visual gesture. Title and focal house entirely in central 75% height and generous right margin. No overlap with title. Keep it simple, clean and sophisticated. Avoid chrome hardware, cameras, projectors, film reels, computers, play buttons, people, neon gradients, rainbow effects, decorative borders, watermarks or any additional writing. This is the actual flat artwork, no mockup.

</details>

## Send it to a friend

From the repository root, run `npm run share` with Node.js 24 or later. Send **Webpage-Video-Studio.html** as a single file. Open the saved file in a browser that allows JavaScript. For a different filename, use `npm run share -- My-Storyboard.html`. Existing files are preserved.

The [exporter](../../scripts/share.mjs) bundles just this example, its styling, playback controls and three pictures. It leaves your drafts, brands, jobs, settings and credentials on your computer. For a message preview or a chat app that blocks HTML, send the [portrait JPEG](../assets/share-card.jpg).

[Back to Webpage Video Studio](../../README.md)
