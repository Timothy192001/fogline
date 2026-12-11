# Step 24: texture pipeline (compression and streaming)

Pictures: `compare.jpg` (rows: wall/shed × medium/high; columns: painted stand-ins `?tex=0`, KTX2, WebP fallback `?ktx=0`).
Single shots `wall-<tier>-<mode>.jpg`, `shed-<tier>-<mode>.jpg`; numbers in `report.json` (made by
`node tools/blight/tex-shots.cjs`, headless SwiftShader, so load times are only for comparison).

- Sets: mud (ground), stone (wall and towers), wood (gate boards upright, lean-to, barrels), CC0 Poly Haven.
  Colour is tinted darker (`TEXTURE_SETS.tint`): the sources are daylight photos.
- Encoder: `ktx2-encoder` (Basis Universal WASM) because neither `basisu` nor `toktx` is installed.
  ETC1S for colour and ORM; UASTC + zstd normals on medium/high (ETC1S on low). UASTC RDO saved only ~5% on these
  noisy normals, so the UASTC normals are the biggest files (1.1–1.3 MB at 1024, 4.7–5.1 MB at 2048).
- KTX2 and WebP pictures match (same orientation and colour), so the fallback is safe.
- Downloads (`npm run size`): low 9.3 MB first play (0.39 MB textures); medium 13.6 MB (4.7 MB textures);
  high/ultra 13.6 MB first play + 19.3 MB streamed after play starts. WebP spares are not downloaded unless needed.
- GPU texture memory measured in the game (tracker estimate, whole mode incl. characters):
  painted 192.4 MB, medium KTX2 201.8 MB, medium WebP 239.6 MB, so the three sets cost 9.4 MB compressed vs 47.2 MB
  as RGBA (5x lower). High: KTX2 239.6 MB vs WebP 390.6 MB. The `memory.test.ts` estimate for medium: 50.3 MB raw
  vs 8.4 MB compressed (6.0x).
- Streaming: high starts on the medium set (ready in about 5–11 s here) and swaps to the high set after play begins;
  the medium set is freed (`Tracker.release`).
- Light probes rebaked over the new surfaces (`PROBES.version` 6).
- Found and fixed while running memcheck: reflection probes left one GPU texture behind per visit (disposed the
  texture, not its PMREM render target). After-leave texture count now stays flat over 5 visits.
- NEEDS PHONE TEST (with Step 26): does the phone pick ASTC/ETC2 for the KTX2 files, and do the walls look sharp?
