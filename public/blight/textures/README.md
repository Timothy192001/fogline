# Blighthold textures
Suffixes decide colour space: `_col` (sRGB colour); `_nrm`, `_rgh`, `_ao`, `_h`, `_orm`, `_msk` (linear data).
Size caps (rule 4): phone tiers (low, medium) 1024 px, 2048 only for the player's hands and face; high 2048;
ultra 4096 only for the hero set (player hands, face, weapon in hand), everything else 2048. `npm run size` fails on a breach.
Tier folders: `low/`, `medium/`, `high/`, `ultra/` (a file may be shared through the manifest instead of copied).
