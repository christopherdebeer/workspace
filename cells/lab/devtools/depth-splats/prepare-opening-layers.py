"""Prepare full-frame, camera-independent channels from the Goldberg handoff ZIP."""

import argparse
from functools import lru_cache
from hashlib import sha256
import json
import math
from pathlib import Path
import subprocess
import zipfile

OUT = Path(__file__).resolve().parents[2] / "static/depth-splats"
SOURCE = "601f72472e40fe0961c8215b6eac19bff29fdf5a640f254f1606d2ec9c4ab141"
PEOPLE = [(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (255, 0, 255)]
# The rounded Hilbert curve in the unit RGB cube from Google's Nano Banana 3 perception cookbook (Apache-2.0):
# https://github.com/google-gemini/cookbook/blob/main/quickstarts/Promptable_visual_perception.ipynb
# (decode_hilbert_depth: 7 segments, 6 quarter-circle corners of radius 10/255, depth_m = 10 * ((1 - w) ** -0.5 - 1)).
CORNERS = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0), (0, 1, 1), (0, 0, 1), (1, 0, 1), (1, 1, 1)]
RADIUS = 10 / 255
COOKBOOK = "https://github.com/google-gemini/cookbook/blob/main/quickstarts/Promptable_visual_perception.ipynb"


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


@lru_cache(None)
def millimetres(rgb):
    p = [v / 255 for v in rgb]
    best = (float("inf"), 0)
    for i, (a, b) in enumerate(zip(CORNERS, CORNERS[1:])):
        axis = [y - x for x, y in zip(a, b)]
        delta = [x - y for x, y in zip(p, a)]
        t = max(RADIUS if i else 0, min(1 - RADIUS if i < 6 else 1, dot(axis, delta)))
        best = min(best, (sum((d - t * u) ** 2 for d, u in zip(delta, axis)), i + t))
        if i == 6:
            continue
        turn = [y - x for x, y in zip(b, CORNERS[i + 2])]
        center = [x + RADIUS * (v - u) for x, u, v in zip(b, axis, turn)]
        q = [x - y for x, y in zip(p, center)]
        # Projection onto the quarter circle. The two endpoints are already in the straight pieces.
        x, y = -dot(q, turn), dot(q, axis)
        if x >= 0 and y >= 0 and x + y > 0:
            norm = math.hypot(x, y)
            best = min(
                best,
                (
                    max(0, dot(q, q) - 2 * RADIUS * norm + RADIUS**2),
                    i + 1 + RADIUS * (y - x) / norm,
                ),
            )
    residual, offset = best
    if residual > 0.15**2 or offset >= 7:
        return 0
    mm = round(10000 * (1 / math.sqrt(1 - offset / 7) - 1))
    return mm if 0 < mm <= 65535 else 0


def ffmpeg(data, *args):
    return subprocess.run(
        ["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True
    ).stdout


def grid(data, w, h):
    return ffmpeg(
        data,
        "-i",
        "pipe:0",
        "-vf",
        f"scale={w}:{h}:flags=neighbor",
        "-pix_fmt",
        "rgb24",
        "-f",
        "rawvideo",
        "pipe:1",
    )


def prepare(path):
    with zipfile.ZipFile(path) as z:
        for row in z.read("SHA256SUMS").decode().splitlines():
            expected, name = row.split()
            if sha256(z.read(name)).hexdigest() != expected:
                raise ValueError("Checksum mismatch: " + name)
        jobs = json.loads(z.read("jobs.json"))

        # Provenance travels with each channel: the generator's service, model, settings and exact prompt, read from
        # the job records in the archive (Higgsfield's result shape), else kept from the manifest already written.
        try:
            previous = json.loads((OUT / "goldberg-opening.json").read_text())["channels"].values()
        except (FileNotFoundError, KeyError, ValueError):
            previous = []
        kept = {c["job"]: c["generator"] for c in previous if "generator" in c}

        def generator(job):
            params = job.get("params") or job
            if not params.get("prompt"):
                return kept.get(job["id"])
            return dict(
                service="Higgsfield",
                model=job.get("model") or params.get("model"),
                resolution=params.get("resolution"),
                size=[params["width"], params["height"]] if "width" in params else None,
                thinking=params.get("thinking_level"),
                prompt=params["prompt"],
            )

        def channel(file, index):
            job = jobs[index - 1]
            entry = dict(file=file, job=job["id"])
            made = generator(job)
            if not made:
                raise ValueError(f"No prompt recorded for job {job['id']}: provenance would be lost")
            entry["generator"] = {k: v for k, v in made.items() if v is not None}
            return entry

        maps = {}
        for key, index in [("visibleDistance", 2), ("emptyDistance", 5)]:
            w, h = 640, 319
            raw = iter(grid(z.read(f"{index}.png"), w, h))
            encoded = bytearray()
            for color in zip(raw, raw, raw):
                encoded.extend(millimetres(color).to_bytes(2, "little"))
            name = "opening-" + key + ".bin"
            (OUT / name).write_bytes(encoded)
            maps[key] = dict(**channel(name, index), w=w, h=h, encoding="uint16le-mm", invalid=0)
        w, h = 2036, 1016
        raw = iter(grid(z.read("1.png"), w, h))

        @lru_cache(None)
        def actor(rgb):
            peak = max(rgb)
            if peak < 100:
                return 0
            errors = [max(abs(255 * v / peak - c) for v, c in zip(rgb, color)) for color in PEOPLE]
            return errors.index(min(errors)) + 1 if min(errors) < 65 else 0

        mask = bytes(actor(rgb) for rgb in zip(raw, raw, raw))
        name = "opening-actors.png"
        ffmpeg(
            mask,
            "-f",
            "rawvideo",
            "-pix_fmt",
            "gray",
            "-s",
            f"{w}x{h}",
            "-i",
            "pipe:0",
            "-frames:v",
            "1",
            str(OUT / name),
        )
        maps["actors"] = dict(**channel(name, 1), encoding="red-channel-id")
        name = "opening-empty.jpg"
        ffmpeg(
            z.read("4.png"),
            "-i",
            "pipe:0",
            "-vf",
            "scale=1600:-1",
            "-q:v",
            "2",
            "-frames:v",
            "1",
            str(OUT / name),
        )
        maps["emptyImage"] = channel(name, 4)
        manifest = dict(
            version=1,
            source=dict(sha256=SOURCE, time=0, width=w, height=h),
            actors=[
                dict(value=i + 1, name=n)
                for i, n in enumerate(["Reg", "Owner", "Mrs Pike", "Courier", "Dot"])
            ],
            channels=maps,
            decoding=dict(
                depth="rounded Hilbert RGB path, corner radius 10/255; depth_m = 10 * ((1 - w)^-0.5 - 1)",
                reference=COOKBOOK,
            ),
        )
        (OUT / "goldberg-opening.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    prepare(parser.parse_args().archive)
