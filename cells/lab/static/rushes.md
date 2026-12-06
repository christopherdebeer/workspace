# Rushes

A Dialogue is the first production. Assembly, Naturalism and Duration use the first seven story beats. Open Takes to append the later material. Duplicate a cut before trying a different rhythm. The original picture and sound travel together.

Select a passage in Script to see its material and history. Revise creates a new screenplay snapshot. Add material records the selected passage and current revision. Older links stay pinned. History also records changes to cuts and direction. Return to Latest to edit.

The first five stages reconstruct the known order of production. Earlier source drafts are unknown. Times on later edits come from your browser. Export saves the history and media links as JSON. Import replaces this browser’s copy.

## Streaming

Each take is converted to HLS (1 s fMP4 segments, a keyframe every second, up to 1280 wide at about 2 Mbit/s, AAC sound) and stored beside the page as `hls-<key>.m3u8` with its `hls-<key>-*` files, listed by source URL in `hls.json`. The cutting room plays the whole cut as one stream: it builds a playlist from each clip's segments, joined by discontinuities, and at each out point seeks over the unused frames, which are already loaded. Under the seek bar, the light spans show what is loaded and the ticks mark the joins. Each clip on the rail fills as it loads. A veil shows while the picture waits for data. Where Media Source is missing, each clip plays from its own stream, or from the original. Takes added later without a stream play from the original until converted. `?hls=0` forces clip-by-clip playback.

To convert new takes: `node cells/lab/devtools/rushes/hls.mjs`. It reads the take URLs in `rushes.html`. Pass `--export <file>` to include a Rushes export, `--url <mp4>` for one more take, `--check` to list takes without a stream, and `--store` to keep the originals in the cell's data store. Then deploy as usual.
