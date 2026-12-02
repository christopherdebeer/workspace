Paste everything below into a claude.ai chat (or Cowork) with the Higgsfield connector on.

---

Using the Higgsfield connector, submit these 4 video generations with `generate_video_batch`, each with `use_unlim: true` (I'm on the Ultra trial; don't spend credits, and if unlimited is refused, stop and tell me). All media IDs are already uploaded and confirmed on my account. Then wait with `jobs_wait` and show the results with `show_generation_by_ids`, listing each job_id against its index.

Common params for all four: `model: "seedance_2_5"`, `mode: "omni_reference"`, `resolution: "720p"`, `generate_audio: false`, `aspect_ratio: "16:9"`.

**Index 61: shot 6, card frames** (duration 6)
- medias: start_image `e32b82b6-6560-4b90-98c1-163bbd65ae17`, end_image `d8c066e8-035b-4834-95f8-13ee1ec5f998`
- prompt: Static locked-off wide shot down the aisle of a quiet night train carriage; the camera never moves. A younger man in a navy jacket sits reading a yellow paperback in a window seat, frame left. An older grey-haired man in a long charcoal overcoat walks down the aisle toward camera at an unhurried pace, stops at the younger man's row, leans in slightly as if to ask, then turns and lowers himself into the empty seat right beside him, his shoulder brushing the reader's. The reader glances up, shifts a little, and goes back to his book. Every other seat stays empty. Small, natural, accidental movements; realistic gait; cool fluorescent light, black windows.

**Index 62: shot 6, blocked out plus references** (duration 6)
- medias: start_image `80c12ad8-a999-40b7-84f9-7e024738ffa4`, end_image `5721c0da-263c-442b-a639-329d28086066`, image_references `6f2cebca-7e8c-4107-8513-8c814474d4a4` (Stranger standing), `cc09fa99-668e-492a-b07a-3f2664ca5f94` (Stranger seated), `d4e69a35-42b6-4535-826a-ada25485adaa` (William reading)
- prompt: the same as index 61, plus: "The start and end frames are a blocking layout: the grey box figures mark where each man is; replace them with the real men from the reference images (the older man in the charcoal overcoat, tie and waistcoat; the younger man in the navy jacket with the yellow paperback). Keep the carriage, camera and framing exactly as in the frames."

**Index 51: shot 5, card frames** (duration 4)
- medias: start_image `3e127eb3-6826-402a-aa1c-4a2146b9ad33`, end_image `387c91e5-ff9a-43d1-a932-6dda7f06a3b5`
- prompt: Static medium close-up on a train carriage seat, camera locked off and never moving. An older grey-haired man in a charcoal overcoat sits facing camera with a faint smile, puts a small leather notebook into his inside coat pocket, places his hands on his knees and stands up in one easy motion. As he rises, his head and shoulders leave the top of frame, ending on his coat front and hands at his sides. Realistic weight shift; quiet night carriage, fluorescent light.

**Index 52: shot 5, blocked out plus references** (duration 4)
- medias: start_image `bb0f7be6-a232-470e-bddf-4dbb9958905e`, end_image `aead2f43-59df-4f1b-9203-066b9fc521a0`, image_references `cc09fa99-668e-492a-b07a-3f2664ca5f94` (seated), `45acd55e-cff8-4ab7-87cc-84323c12636e` (rising), `6f2cebca-7e8c-4107-8513-8c814474d4a4` (standing)
- prompt: the same as index 51, plus: "The start and end frames are a blocking layout: the grey box figure marks the man's position and size; replace it with the real man from the reference images (grey hair, charcoal overcoat, dark suit and tie). Keep the carriage, camera and framing exactly as in the frames."
