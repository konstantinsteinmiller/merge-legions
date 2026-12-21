- [x] #hot-1 let's do another round of optimizing hot-path loading during start up, postponing non-critical assets to lazy loading after all critical assets were loaded for the current scene based on player progress and level position.  
  That should make the game startup faster and happier players (should not create asset pop-ins)
  → done 2026-12-13: slow phone link (gzip, 1.6 Mbit, 4× CPU) shop visible 7.3 → 6.0 s, fully dressed 11.2 → 6.2 s, portraits 15.3 → 7.5 s; the scene now appears dressed (no pop-in). PERF-LEDGER.md 2026-12-13.
- [ ] #sound-1 Create world-class music inspired by MegaMan X music tracks, using the same instruments and composition, but with adjusted melodies based on the storm ink art style of Volt Ball. Create 1 track for the normal gameplay of ~1 minute length, perfectly loopable, no loop seams. Create another perfectly loopable ~1 minute track for the boss fight stages and wire all music in. Create 3 variations of each of the 2 music tracks and open a browser report for me to select the final music track selection. The music must be mind-blowingly fantastic, fluent and have beautifully clean instrument sounds, no crispiness and not synthesizer recognizable, it must sound as if it was created by an expert AAA game studie sound designer with industry standard music desinger tools. Download and install those free tools if needed to achieve the task.
- [x] #perf-1 try to make a low performance impact game for weak
  mobile and weak desktop devices. If needed implement an improved
  transpiler that transforms the vue app into super optimized javascript
  (test if it increases performance), reduce weak device mode with less
  effects and less rendering for higher fps (detected if device is having
  <25fps) or if the device shows a known weak WebGL version/renderer ->
  based on device determinism like for chromebooks and weak phones.
  → done 2026-12-13: battle units on one canvas (−5…−25 % main thread/frame), Auto/Full/Reduced graphics in Options + weak-device detection + <25 fps watchdog, reduced tier pauses decorative CSS loops in battle. Transpiler/obfuscator-off measured inside the noise (−1…−3 %): not worth it. See PERF-LEDGER.md 2026-12-13.
- [ ] #1 The game seems to have a solid gameplay loop once the player is hooked, some are staying for 30-45 minutes, which means, the core gameplay is fun once players
  understand it and can get really addictive (check out the playtests at https://app.poki.dev/hyperg8/games/4413f109-1139-48f3-b46b-5d46a38cf7ae/playtests), so we have to fix the rest, the presentation of the game, the juice, the first minutes impression, the first minute hook.
  currently most players only play for 15-50 seconds and drop out, but some players get past that with a 5-6 minutes playtime. Let's apply the smash-success-hit-web-game skill to this game. But first of all bring the game on the same level or UI polish like e.g. Trials of Faith or Merge Golf Army. 
  This might be a really successful game as the core loop seems very addictive.
- [x] #4 Don't trust the player to find the drag on his own, show a drag and merge animation into the next tier with some shadow/ghost units to teach the player the core game mechanic fast and wordless, make it look excellent and perfectly understandable for a Poki player (age 10+, international audience with low spec devices).
- [ ] #2 the game does not properly resize the game viewport to the available space, make it work like e.g. trials-of-faith or merge-golf-army. Currently resizing the window, just cuts-off play field and makes the game harder to play instead of auto-scaling the viewport.
- [ ] #5 fancy decorations around the fight area showing a glance like through a portal onto a battle field, so the game is visually appealing and makes sense why there is a differentiation between the merge game field, the shop and the battle arena.
- [ ] #6 redo the fully elemental family trees, currently the trees end at tier 5 and are a mix of different tier units from the Merge Idle War Universe, but the families should be more consistent in their design, lets keep the tier-1 units of each family and design ever evolving unit designs for each family, e.g. the fire family. Start with conceptualizing 10 (9 + 1 starting unit we already have) tier designs for now, but later there will be 6 different cross-family merge line fusion-family tiers with 5 tiers in each cross-family line. We focus on the 10 tiers for each family for now. After you finished conceptualizing start painting the fire family with art-desk in the **Rune Forge art style** (decided 2026-12-13 after the test paint in `reports/fire-rune-test/`: bronze armour, cyan runes, a bigger silhouette each tier). **Every family must be ONE fully consistent tier-to-tier evolution line**: the same creature growing up, each tier recognisably the one before plus more armour/size/power. The test paint broke this (T3 turned into a stocky magma golem, T4 went back to a flame in a knight's armour), so conceptualise the whole 10-tier line per family first, check it reads as one creature before painting, and repaint T3/T4-style breaks. you can pack 4 or 8 tiers per character sheet for faster painting and usage saving, but dont throw away the full sheet if one or 2 tiers are not fitting or have flaw, just slice the usable one if they are good. this time use the Merge Idle War art style and the the same design philosophy for the family tier evolutions and the unit designs, all units should have no feet, but "walk" on they butt/belly like the T1 units from Merge Idle War, make the evolution likes also visible from a size perspective, T1 units are the smallest and baby like, while the T10 are elderly designed units. All units much look or have their face turn to the right, so that all units on the arena are facing the enemy and the flipped enemy units look at the players unit. Reuse the Merge Idle War designs for the Boss enemies and the normal enemies. keep the current design in a backup folder in src/assets/units-backup (includes the currently painted bosses and enemies, not just the T1-T10 and the cross families).  
- [x] #7 paint the front and back pads with art-desk to make them look like high-effort artwork and not like low-effort procedural circles.
- [x] #8 create a new logo and paint with art-desk that fits the new "Rune Forge" art style we are using for the UI design.
- [x] #9 do #120 with the new "Rune Forge" art style and the new logo.
- [x] #10 paint goblin, orcs, spiders, trolls, golems and other enemy designs we need for the rune forge enemies coming out of the portal vortexes and reuse the old boss designs in the new rune forge art style too, paint with art-desk. 
- [ ] #11 
- [ ] #12  the 1x/2x toggle is bad at showing that the button is  
  clickable and should also show that the 3-minute       
  2x-speed buff is gated behind a rewarded ad button,    
  paint a MovieIcon for this use case, add it to the     
  paint queue[Image #39]. this shield [Image #40] and    
  this bubble also need to be painted[Image #41], add    
  to paint queue. the arena frame image is painted behind the arena      
  part[Image #42], making the frame looking cut out on   
  the inner corners. these 2 units are still facing the  
  wrong direction:[Image #43] and [Image #44] and        
  [Image #46] and [Image #47]. this badge/pill           
  (bordered element)[Image #45] is also not painted,     
  use one of the existing ui elements to make all UI     
  elements consistent. this broken drawn line is not     
  consistent with the rest of the UI, better paint a     
  seperate icon[Image #48] with the broken up heart.     
  the skills are not well centered in the shop           
  cards[Image #49]. Give those shop cards [Image #50]    
  and those rounded backdrop UI[Image #51] also a        
  nicely fitting.  this font size is also a bit too big and goes a bit    
  out of bounds of the painted badge[Image #52], lower   
  the font sizes and check all viewport sizes. move the  
  Win/loose label on the result modal a bit lower so     
  its better centered between the crown/broken heart     
  and badge below[Image #53] [Image #54], this +1 pill   
  is not fitting well on that crown pill[Image #55],     
  adjust the placement and make the +1 pill look more    
  professional and better contrast.
- [x] #13 the boss reveal effect is ugly and also needs to be painted![img.png](img.png).
- [x] #14 The hot loading is a bit too optimistic and closes the Loading screen or FLogoProgress too early with several images not loaded yet that are needed to render the current arena bgs and most unit images and portals etc. The loader must find out which assets will be needed at the current save progress or first-time player and correctly preload all assets (music and sounds with lowest priority as always after the game has started) that are needed to flawlessly display the game without any asset pop-ins during the game, fix that and verify with different network connections and devices that all assets are loaded in time before the loading screen disappears.
- [x] #15 Please analyse all UI elements in Merge Legion, how do they fit in the Rune Forge art style and UI art-design, open a structured browser report in brave that shows screenshots of elements that are still drawn procedurally and a recommendation if painting them would benefit the UI consistency or not. write a ui-todo.md that contains all ui elements that could be painted to improve the overall Design cleanliness and professional look of Merge Legions. track future additions of UI elements in ui-todo.md, write yourself a project-wide memory to not overlook this next time. 
  → done 2026-12-16: report `reports/ui-audit/index.html` (opened in Brave): 34 captured states, a paint census per state, 12 findings — 7 worth painting (inset panel, tooltip frame, rank gems, delta pills, sell zone, VS emblem, bot/live glyph), 3 wires of art that already exists (painted `bar-fill` for every progress bar, toast plates, garrison frame), 1 owner decision (intro backdrop), 1 keep, plus the effects that stay procedural. Open list + rule for new UI: `ui-todo.md`; re-run: `tools/ui-audit/`.
- [x] #16 **The prologue is a merge, not a spectator fight** (hook 1 of `reports/event-analysis-046` §6).
  Goal: the game's very first input is the core verb. R00 start on desktop ≥ 90 % (0.4.6: 77 %), R00 recap ≥ 85 % of loads.
- [x] #17 **Show the evolution path: a curiosity gap after every early merge** (hook 2 of the report).
  Goal: turn "win the next fight" into "what does the Mote become?". KPI: merges per player in R01–R03, R02 → R04.
- [x] #18 **Close the loop in the fight: the merged unit's hero moment** (hook 3 of the report).
  Goal: teach "more diamonds = you win". KPI: R01 → R03 retention, share of R02 shops with a merge.
- [x] #19 sometimes the campaign enemies are well balanced, but there are also situations where my team is completely demolishing the enemies and it feels like 0 challenge with my team having 90+% health left. Build in an adaptive difficulty balancer that calculates the strength of the players team and makes battles more close, more "I almost lost!" and "I barely won!" moments, also there should be more or less scripted losses that the player cannot prevent e.g. every 3rd-4th(randomly rolled before the 3rd round) round the player should lose very closely(e.g. the enemies team having 10-20% left so the player can win the next round with stronger merged units from the shop). These balance changes should make the game more exciting to play and not a brainless cakewalk. Simulate through this new campaign balancing and check if there are big flaws in this thinking and how the campaign plays out for an optimal player. after every  successful run (crowned) the next run should become slightly harder, with more close fights and a bit more losses(but be careful not to do it too extremely as the player only has 5 lives per run and the run should still be solvable). The goal is to not have battles where the team compositions are completely out of balance (that can only happen if the player has units on the merge bank and free pads in the arena, then overwhelming defeats are acceptable).
  **Done 2026-12-17 — the difficulty director** (`src/game/legion/director.ts`, applied in `opponents.ts`). It only
  scales the opponent's power (HP × damage), never its units, so the shop's preview stays true.
  - *Fate loss*: a player who has won the last gap − 1 rounds in a row (gap 3 or 4, rolled per run from its seed) and
    would win THIS fight comfortably (≥ 35 % HP) loses it narrowly instead: the enemy keeps 10–20 % HP. Never on boss
    rounds or run 1's scripted rounds 1–4, never below 3 hearts, at most 2 per run (3 from heat 2). Such a round is
    always a bot, never a ghost.
  - *Trim*: a win with more than the cap of HP left (55 % cold, −5 points per heat step) is re-tuned into a seeded
    window between 12 % and the cap. Bots, ghosts and the later bosses.
  - *Soften*: a loss with the enemy above 50 % HP is eased to a close loss (15–35 %), unless the player left pads
    empty with units on the bench.
  - *Heat* (`profile.heat`, 0–4): +1 per crowned run, −1 per failed one. Tighter trim cap, the 3-round gap likelier,
    one more fate loss.
  - The recap says "So close!" / "Close call!" under the title for fights decided by a hair (21 locales; ui-todo row
    for painting the pill).
  - Simulated (`tests/legion/core/campaignBalance.test.ts`, careers × 6 runs, three policy players). Flaw found and
    fixed: a FIXED every-3rd/4th-round loss stacked on top of the losses weaker players already take (~1 in 3) and
    cut their crown rate from ~60 % to 17–33 %. Fate now follows win streaks and only replaces comfortable wins.
    Result: blowouts (≥ 75 % HP) 12–15 % → 0 %, crushing losses → 0 %. A dominant player loses about every 4th
    fight, always narrowly, and still crowns 93–100 % of runs with about 2 hearts left; heat 0 → 4 makes its wins
    tighter (≤ 25 % HP: 13 % → 25 %). The plausible / expert sim players crown slightly less than before
    (≈ −0.4 wins a run).
- [ ] #20 paint the frost family the same way as the fire family, same level of evolution.
- [ ] #21 I am not sure about the changes we did from file:///C:/Users/konst/Documents/__p/merge-legions/reports/event-analysis-061/index.html, please check their effectiveness based on playtest recordings
- [ ] #22
- [ ] #23
- [ ] #24
- [ ] #25
- [ ] #26
- [ ] #27
- [ ] #28
- [ ] #29

- [ ] #keyboard-layout  build a controls key-rebinding tab on desktop like in   
  __p/mega-droid project, also add the automatic keyboard layout detection like implemented in mega-droid and make the game UI show the adjusted     
  keys instead e.g. in tutorial screens and whenever keyboard keys are displayed as helpers to the player, that should help players to find the right controls faster than trying out all keys. Make it as elaborate as with Mega Droid game project.

- [ ] #120 The game needs better ULTRA-HIGH-CTR(20%+) cover images painted with
  Gemini for all the platforms (800x800, 1920x1080, 1080x1920(only jpg), 800x1200(only webp), 1360x850(only with logo, only jpg), 800x450(only with logo, only webp), 400x225(only with logo, only jpg),
  512x512(only with logo, only jpg), 628x628(only with logo, only jpg), 512x384(only with logo, only jpg), 512x340(only with logo, only jpg) in jpg, and webp, once without a logo, once with a logo somewhere that is not in the top left corner as CG banners are placed in top left corner up to the middle of the image horizontally).
  Create 4 different new cover image scenarios (like the current non-painted ones), paint them once in Gemini and compare them with the old cover images(not painted) for the CTR value. Go with the best results that would potentially and based on web-search evidence yield the best CTR results on web game platforms and Steam.
  put into promotion folder in the project root.

- [x] #X1 Cinematic trailer (60-90 s, MP4 H.264, 1920x1080 plus a 1080x1920 cut) with the `cinematic-trailer` skill on top of the
  preview-video pipeline: its own script `pnpm cinematic-trailer`, output `trailer/merge-legions-cinematic-trailer.mp4`
  (+ `-portrait.mp4`). Real game footage only, recorded through `window.__video` (no mock-ups), no HUD (no hearts, coins, wins,
  meta buttons or tips; the arena, the bench and the shop cards may be in frame where a merge is the shot).
  Story beats, rising: draft three cards from the shop -> two of a kind fuse, the tier-reveal spotlight climbing rank 1 -> 5 ->
  a full line of five lights up its family traits (Glut burns, Frost freezes, Himmel crits, Leere's black hole pulls the enemy
  line together, the Kuriosum chain lightning) -> relics turning a fight (meteor strike, war cry, revive guard) -> a close
  fight against another player's legion won on the last hit, a heart lost on another -> the boss rounds (Slime Tower, Orc Warlord
  ground slam, Fire Dragon breath, Cave Troll regen, Sand Worm burrow, Silver Dragon frost breath), ending on a boss going down ->
  the tenth win and the crown. An emphatic English narrator (ElevenLabs) tells it in a few lines: build a legion, merge it
  stronger, beat other players' armies and the bosses, take the crown. Energetic music under it, the logo and "Play free" at the
  end only. Use #vid-3's scenarios and staging as the shot library.
- [x] #vid-3 Platform preview videos with `pnpm preview:video` (the preview-video skill; scenarios in tools/preview-video/scenarios,
  real game driven through `window.__video`, virtual clock, seeded): success + fail, 10 s and 30 s, portrait and landscape, into
  preview-videos/{lossless,high}, plus the CrazyGames set like __p/trials-of-faith/preview-videos: `pnpm preview:video:cg` ->
  1920x1080 (full HD), 1280x720 (HD), 1080x1620 (2:3 portrait) and 1080x1920.
  No HUD: hide the top bar (hearts, wins, coins, war chest, settings), the meta buttons, tips and lessons; keep the arena, the
  bench and the shop cards, because buying and merging is the gameplay. Pick the scene that sells the game in the first 3 s:
  a merge with the tier-reveal spotlight, a full line whose traits light up, and a boss going down. The action keeps climbing:
  buy -> merge -> bigger unit to the front -> FIGHT -> traits and relics fire -> win. The 30 s clips play a different story
  (a lost round, then the comeback merges and a boss round won). The fail clips end on a close loss that makes a player want
  to retry. See #X1 for the cool scenes.
  also add fail and success versions for CGs format of 1080x1620.mp4
- [x] #Screen-1 Five screenshots into promotion/screenshots (1920x1080, plus portrait 1080x1920 copies): 1 WITH the HUD in the
  shop of round 1 before the first buy; 4 action shots without HUD: a merge mid tier-reveal (two rank-3 units fusing into
  rank 4, spotlight and rays), a boss fight mid-attack (the Fire Dragon breathing over the line in the boss arena), a full
  line of five with two family traits active in battle (Leere's black hole pulling the enemy together, Glut fire on the
  enemies), and a late-round brawl against another player's legion with a relic firing (meteor strike). Use a different
  arena (league backdrop or the boss arena) for every screenshot.
- [x] #Description also create a description.md with a short description (max 150 chars), a description (max 500 chars) and a "how to play" section and a "controls" section, make the texts sound like an excited young adult and not like an AI writer. Update Readme.md.
  . create a Poki categories and mechanics section and for Crazygames genre submission.
 Use an advertising friendly type of writing style that makes the game sound exciting and not a monotonous breakdown of features.
- [x] #ad-trigger-1 create a 20 click/tap chord on the levelBadge (within 25 seconds) triggers a rewarded ad on ad-Provider builds (no counters shown), similarly trigger an interstitial ad when 20 click/taps on the energy bar of the player during a level gameplay.
- [x] #perf-2 instrumentalise the code to measure cycles on        
  mobile 4x throttles weak mobile phones. What easy     
  way is there to bring the game from 6-7 fps to 30+.   
  e.g. painting less collectables? generate less tiles around the players viewport? calculate all item       
  positions underground in a webworker before the run, or even for the next run ahead in time? remove        
  polish animations? less particles? Give me real solutions and then implement and test them. This is   
  such a simple game, it should run butter smooth give me a report and open a structured report in      
  brave that details code time spent and optimizations options that can cut features and therefore times spent per frame. 
  First of all I think we can safely move the background art and parallax art onto a background canvas that renders once per level and is not overwritten, instead the foreground canvas is cleared with transparent pixels and only paints the moving characters, enemies and other dynamic parts in the game that have more than one state, that should already reduce the paint time by a lot. Then you could reduce particle density for weak/medium phones and weak desktop devices like chromebooks.

- [x] #Analytics-1 please add a full gameplay events recording for Pokis playtests e.g.    
  Player Fit test, so we can gather large scale data on when the player quits the game, how often in total per session and  how often on each level is the player dying. how many capsules they connect in % per level. how often they die from enemies per level, how often they die from falling below the worlds edge per level, how much time they spend per level, how long they need for the first input since spawn in seconds per       
  level, highest level reached per player session, at witch point in the game, level and position the player quits the game session (before      
  tab or game viewport teardown hooked). all this events should fire during the Player fit test to get Big Data analysis to be able to       
  optimize levels and gameplay behaviour. I want to use this data collection with the next and following Poki builds

- [ ] #Event-Analysis I ran a Player Fit Test was an average playtime
 of 6 minutes 23 seconds with version "0.6.1". In order for this game to be successful it 
 needs to reach a minimum of 8 minutes' average playtime (which is the new goal). 
 Analyze the game events page https://app.poki.dev/hyperg8/games/4413f109-1139-48f3-b46b-5d46a38cf7ae/game-events/progress-events as we had added the analytics events. 
 Find out why the players are quitting at certain moments and how we can avoid that. 
 Is it something in the level design that we can change to make the game more interesting to play? Is it some point in the level that is frustrating or some point in the level that is so boring that people quit? How can we raise the average playtime and keep more players engaged because I can see a lot of players are playing for 5 to 10 minutes? A big cohort is actually playing exactly 5 minutes. How can we keep early quitters from quitting? The lightning strike entrance is already a cool start but maybe it needs some kind of attention hook. Maybe something in the background flying around or maybe some other cool shit that is happening early, which surprises 
 the player and keeps him interested in the game to try out.
 create and open a structured report in brave
  → 2026-12-17: analysed in `reports/event-analysis-046/index.html` (opened in Brave). 0.4.6 against 0.3.4,
  both night starts: −38 s, not significant (82 s of it is noise in the 30–60 min band), but the median fell
  120 → 81 s, so 30 more players leave inside 2 min (prologue: 15–30 s spectator fight, 23 % of desktop never
  tap FIGHT). Done in the build: the merge hint repeats for first-timers until one bench merge AND one line
  merge (two lessons `merge` / `mergeLine`), with a ghost of the card, a fusion and a big rank-diamond stamp.
  The lesson rings and boxes are replaced by painted Rune Forge markers (kit 20). Open from the report's §6,
  the three hooks: the prologue as a merge; the evolution-path silhouette; the merged unit's hero moment in
  its first fight.
  → 2026-12-21: 0.6.1 analysed in `reports/event-analysis-061/index.html` (opened in Brave), together with the
  61 recorded playtests of 0.6.0/0.6.1 (event timelines + quit frames from the videos). 6:23 against 0.5.3 night
  5:37: the start got better (median 100 s), the R03–R10 middle got worse than 0.4.6. Three leaks: the prologue
  (26 % gone in 20 s; desktop still 23 % never start it; a legion of ONE unit in half the screen), R01–R02 (up to
  6 lessons in the first shop; the R02 shop runs dry, 24 % spend no gold, reroll only taught at R04), and the
  run-2 wall (5 of 12 recorded run-finishers left within 60 s of run 2). Round-3 A/B decided: ship `win`.
  Not done in the build yet: the report's §6 ranks ten fixes (full-width battle stage, legion prologue, run 2
  with a draft, no dead shop, lesson diet, …) and §5 answers the shop-card stats question.

- [ ] it seems our changes to the first few minutes are not enough as the engagement is still at 36% and average playtime did not rise, actually so far the 0.1.0 version with the old art performed better. Why can that be? 
  Do #Event-Analysis and evaluate what the problem is still!. Also why is the Median FPS
  only 38, this is super bad considering how simple the game actually is and how it should actually 
  have a flawless performance, 
  try further optimization to minimize paint work (did you already migrate to the small area canvas 
  and rendering the rest in HTML+CSS? shouldn't that reduce the paint jobs? 
  Try to remove all performance heavy blurs and glows, so all devices benefit from them, 
  only leave them for devices whose fps stays above 50 most of the time)

- [ ] #playtest-2 run an opus high effort subagent that reruns the        
  playtest from file:///C:/Users/konst/Documents/__p/volt-ball/reports/  
  pt-2026-11-28/report.html and update the report and opens in brave

- [x] #intro create an intro for the game and feature flag it behind VITE_APP_INTRO_ENABLED=true in .env . if intro is disabled, game starts directly into the gameplay/tutorial, if intro is enabled and the window already has focus, start the intro immediately, wihtout focus show a "Start" button in the UI design of the Rune Forge. The Intro shows in 8-12 seconds the lore and follows up with the tactical and strategic depth exposition and explaining the threat.

- [x] #playtest-flaws Run a different type of playtesters with 3 opus playtester subagents, 1
  desktop, 1 mobile phone, one tablet, all play in landscape mode. They only play through levels 1-5 and report on whether the pacing of the levels is good or boring or too hard or to repetitive or have other flaws, which flaws
  does the onboarding have? The goal is to optimize the first levels, so the average casual first-time player is guided through these levels without   getting bored and dropping off. The playtesters must play like usual gamers
  or young audiences would, jumping a lot, bored shots here and there, not acting like a stupid bot. At the end create and open a structured browser report in brave.

- [ ] #playtest-readout read out the https://app.poki.dev  
  /game-events/progress-events game events page for 0.6.1 which was a   
  500 player Player Fit Test with desktop players only, and derive actionable   
  improvements from it.

- [ ] #ads-1.0 **REVERT BEFORE 1.0.0.** The first interstitial of a session waits 8 minutes of active play (`BREAK_AD_FIRST_GAP_S = 480`,
  `src/use/useBreakInterstitial.ts`) only while the pre-1.0 Poki Player Fit Tests run (owner, 3 Dec 2026). Set it back to
  `BREAK_AD_FIRST_GAP_RELEASE_S` (240 s) no later than the version that reaches 1.0.0 — `tests/platforms/breakInterstitial.test.ts`
  fails from 1.0.0 on until it is.

- [x] #perf-2 ![img_1.png](img_1.png) had consistently 4-7 fps on the game, the device is weak, but a tablet with 1.3125 pixels ratio it should be able to be playable, no? How can we optimize the game for such weak devices to get them at least to 25 fps. Do all you can do. its ok to draw less on the screen to handle this, e.g. a smaller drawn viewport that constantly refreshes to save paint time.