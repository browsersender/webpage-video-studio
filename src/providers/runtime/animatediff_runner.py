"""Offline, app-owned AnimateDiff frame runner.

Adapted from the pinned Scene Studio mechanism at StoryForge revision
4c6e244f14d14005d6d375d94358b72243657702: 384x384, 16 frames,
8 fps, 25 steps. It loads only operator-qualified local model paths and writes
PNG frames into the job-owned scratch directory. It never starts or imports
StoryForge, Scene Studio, Image Studio, a network service, or a downloader.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path


def fail(message: str) -> None:
    raise SystemExit(message)


def load_request(file: Path) -> dict:
    value = json.loads(file.read_text(encoding="utf-8"))
    expected = {
        "format", "prompt", "negativePrompt", "seed", "width", "height",
        "frames", "fps", "steps", "guidanceScale", "baseModelPath",
        "motionAdapterPath", "framesDirectory", "localFilesOnly", "maxFramesBytes",
    }
    if not isinstance(value, dict) or set(value) != expected:
        fail("AnimateDiff request fields do not match the owned contract.")
    if value["format"] != "webpage-video-animatediff-request-v1":
        fail("AnimateDiff request format is unsupported.")
    if (value["width"], value["height"], value["frames"], value["fps"], value["steps"]) != (384, 384, 16, 8, 25):
        fail("AnimateDiff native clock/size must remain 384x384, 16 frames, 8 fps, 25 steps.")
    if value["localFilesOnly"] is not True or not str(value["prompt"]).strip() or len(value["prompt"]) > 3000:
        fail("AnimateDiff requires a bounded prompt and offline local-files mode.")
    if value["maxFramesBytes"] != 10485760:
        fail("AnimateDiff frame scratch must use the pinned 10 MiB ceiling.")
    for key in ("baseModelPath", "motionAdapterPath", "framesDirectory"):
        if not Path(value[key]).is_absolute():
            fail(f"{key} must be absolute.")
    return value


def main() -> None:
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--request")
    group.add_argument("--qualify", action="store_true")
    args = parser.parse_args()
    os.environ.update({"HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1", "HF_DATASETS_OFFLINE": "1", "DIFFUSERS_OFFLINE": "1"})
    if args.qualify:
        import importlib.metadata
        import PIL
        import accelerate
        import diffusers
        import safetensors
        import torch
        import transformers
        print(json.dumps({
            "format": "webpage-video-animatediff-qualification-v1",
            "rendered": False,
            "downloaded": False,
            "cudaAvailable": bool(torch.cuda.is_available()),
            "packages": {name: importlib.metadata.version(name) for name in (
                "torch", "diffusers", "transformers", "accelerate", "safetensors", "Pillow"
            )},
        }, sort_keys=True))
        return
    request = load_request(Path(args.request).resolve(strict=True))
    import torch
    from diffusers import AnimateDiffPipeline, DDIMScheduler, MotionAdapter

    base = Path(request["baseModelPath"]).resolve(strict=True)
    motion = Path(request["motionAdapterPath"]).resolve(strict=True)
    output = Path(request["framesDirectory"])
    output.mkdir(parents=True, exist_ok=False)
    dtype = torch.float16 if torch.cuda.is_available() else torch.float32
    adapter = MotionAdapter.from_pretrained(str(motion), torch_dtype=dtype, local_files_only=True)
    if base.is_file():
        pipeline = AnimateDiffPipeline.from_single_file(str(base), motion_adapter=adapter, torch_dtype=dtype, local_files_only=True)
    else:
        pipeline = AnimateDiffPipeline.from_pretrained(str(base), motion_adapter=adapter, torch_dtype=dtype, local_files_only=True)
    pipeline.scheduler = DDIMScheduler.from_config(pipeline.scheduler.config, beta_schedule="linear", clip_sample=False, timestep_spacing="linspace", steps_offset=1)
    pipeline.enable_vae_slicing()
    if torch.cuda.is_available():
        pipeline.enable_model_cpu_offload()
        generator = torch.Generator("cuda").manual_seed(int(request["seed"]))
    else:
        pipeline.to("cpu")
        generator = torch.Generator("cpu").manual_seed(int(request["seed"]))
    result = pipeline(
        prompt=request["prompt"], negative_prompt=request["negativePrompt"], num_frames=request["frames"],
        width=request["width"], height=request["height"], num_inference_steps=request["steps"],
        guidance_scale=float(request["guidanceScale"]), generator=generator,
    )
    frames = result.frames[0]
    if len(frames) != request["frames"]:
        fail(f"AnimateDiff returned {len(frames)} frames, expected {request['frames']}.")
    written = 0
    for index, image in enumerate(frames):
        if image.size != (request["width"], request["height"]):
            fail("AnimateDiff returned a frame with the wrong dimensions.")
        target = output / f"frame-{index:03d}.png"
        image.save(target, format="PNG")
        written += target.stat().st_size
        if written > request["maxFramesBytes"]:
            target.unlink(missing_ok=True)
            fail("AnimateDiff frame scratch exceeded its qualified byte ceiling.")
    print(json.dumps({"format": "webpage-video-animatediff-return-v1", "frames": len(frames), "fps": request["fps"], "cuda": bool(torch.cuda.is_available())}, sort_keys=True))


if __name__ == "__main__":
    main()
