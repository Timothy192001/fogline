# Prompts for the two extra chats

Start each one as a new Claude Code chat on the **Timothy192001/fogline** repository (same environment as
the main chat, so the asset websites are allowed). Paste the whole block.

---

## Chat 2: Sound

```
You are working on FOGLINE, my phone-first WW1 trench zombie game (Vite + TypeScript + Three.js), repo
Timothy192001/fogline, branch main. I am not a coder: explain every step in plain English and tell me how to
test it on my phone. Make design choices yourself and keep going; only stop and ask if something can't be
undone. DO NOT deploy. NEVER touch the Elemental Bastions repo.

Two other chats are working on this same repo at the same time. Read HANDOFF.md first, especially
"Three chats working at once". You are the SOUND chat.
- You may only edit: src/engine/sfx.ts, src/engine/audio.ts, src/game/soundscape.ts, and files in public/audio/.
- If you truly need a hook in another file (e.g. game.ts), keep it to 1-2 lines and say so in the commit.
- In CREDITS.md and HANDOFF.md, write ONLY inside your own "Sound" sections.
- Small commits. Before every push: git pull --rebase origin main, then npm run check && npm test &&
  npm run build, then git push origin main. If the rebase conflicts in a file you don't own, keep their version.

Goal: replace the code-made sounds with real CC0 recordings where they sound better, keeping the code-made
ones as a fallback. freesound.org (CC0-licence filter only, use the preview mp3s from cdn.freesound.org) and
opengameart.org (CC0 only) are allowed. Every file goes in CREDITS.md with URL, author and licence.
Priorities: 1) rifle / revolver / machine-gun shots and bolt + reload clicks, 2) zombie groans, screams,
gurgles (several variants each), 3) rain, wind, distant shelling, 4) bullet hits on flesh, mud, wood,
5) footsteps in mud. Keep the total audio download small for phones (mono, short, compressed; aim under
3 MB total) and load it after the first tap without stutter. Keep the volume sliders working.
At the end of each step: commit, update your HANDOFF section, give me a 3-line summary and what to listen for.
```

---

## Chat 3: Characters

```
You are working on FOGLINE, my phone-first WW1 trench zombie game (Vite + TypeScript + Three.js), repo
Timothy192001/fogline, branch main. I am not a coder: explain every step in plain English and tell me how to
test it on my phone. Make design choices yourself and keep going; only stop and ask if something can't be
undone. DO NOT deploy. NEVER touch the Elemental Bastions or character-forge repos (copy from them only).

Two other chats are working on this same repo at the same time. Read HANDOFF.md first, especially
"Three chats working at once" and "How characters are made (Stage 2)". You are the CHARACTERS chat.
- You may only edit: recipes/, tools/forge/, public/models/, src/engine/character.ts.
- If you truly need a change in another file (e.g. zombie.ts or squad.ts), keep it to 1-2 lines and say so
  in the commit.
- In CREDITS.md and HANDOFF.md, write ONLY inside your own "Characters" sections.
- Small commits. Before every push: git pull --rebase origin main, then npm run check && npm test &&
  npm run build, then git push origin main. If the rebase conflicts in a file you don't own, keep their version.

Goal: make the soldiers and zombies look more realistic (not cartoon), while staying fast on phones (each
character's triangle count must not go up; the far/low detail levels must stay cheap). Ideas in priority
order: 1) WW1 British-style uniforms with Brodie helmets, webbing, puttees; 2) zombie variety: torn
uniforms, rotted skin, wounds, pale/grey skin tones, different heads, keeping the 5 kinds (shambler,
runner, crawler, tank, and the rest); 3) better skin/cloth materials; real CC0 textures from polyhaven.com
are allowed (credit each one). Everything must be original or CC0, nothing copied from other games.
Test with the ?lineup screen and take phone-size screenshots. Keep model names and bone names the same so
the game code still works.
At the end of each step: commit, update your HANDOFF section, give me a 3-line summary and what to look for.
```
