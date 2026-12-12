# Ridgeway layout (Genre Step C2)

The data lives in `src/eras/modern/ridgeway.ts`; this page draws it. Metres; x is east, z is south (north = -z).
The map is 160 x 160 m: a 3 x 3 grid of 40 m blocks with 10 m roads between them and a ring road at the edge.

```
            x: -70      -30 -20      20 30       70
   z -80  +----------------- ring road ----------------+
          |  N entry (x -25)              N entry (x 25)|
   z -70  |  +--------+    +--------+    +--------+     |
          |  |Car park|    | Grocer |    |Pharmacy|     |
   z -30  |  +--------+    +--------+    +--------+     |
   z -20  |W +--------+    +--------+    +--------+  E  |
   entry  |  |Hardware|    |HOLDFAST|    | Police |  entry
   z -25  |  |        |    | yard   |    |  Post  |  z -25
   and 25 |  +--------+    +--------+    +--------+  and 25
   z  30  |  +--------+    +--------+    +--------+     |
          |  | Houses |    | School |    |Playing |     |
          |  |  (4)   |    |        |    | field  |     |
   z  70  |  +--------+    +--------+    +--------+     |
          |  S entry (x -25)              S entry (x 25)|
   z  80  +---------------------------------------------+
```

| Block | Cell (gx, gz) | Box (x0..x1, z0..z1) | Search building |
|---|---|---|---|
| Car park | -1, -1 | -70..-30, -70..-30 | no |
| Grocer | 0, -1 | -20..20, -70..-30 | yes |
| Pharmacy | 1, -1 | 30..70, -70..-30 | yes |
| Hardware | -1, 0 | -70..-30, -20..20 | yes |
| The Holdfast | 0, 0 | -20..20, -20..20 | the colony |
| Police Post | 1, 0 | 30..70, -20..20 | yes |
| Houses (4) | -1, 1 | -70..-30, 30..70 | yes |
| School | 0, 1 | -20..20, 30..70 | yes |
| Playing field | 1, 1 | 30..70, 30..70 | no |

The Holdfast: a 40 x 30 m fenced lot (x -20..20, z -15..15), the buildable yard. Shop (with the Command Desk) at
x -12, z -9 (12 x 8 m); petrol forecourt at x 6, z -8 (14 x 10 m); car wash at x 13, z 9 (8 x 6 m); the gate
at x 0, z 15 (south side).

Swarm entries: two per side at the map edge on the roads between blocks: N (x -25 and 25, z -78), S (same x,
z 78), E (x 78, z -25 and 25), W (x -78, z -25 and 25).

Models: today the blocks are code-made placeholder boxes (see GENRE_PROGRESS.md, C2). Kenney's CC0 city kits are
the planned art. They need a manual download, done by Tim into `tools/incoming/` (rule R10).
