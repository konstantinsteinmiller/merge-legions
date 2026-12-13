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
- [x] #6 redo the fully elemental family trees, currently the trees end at tier 5 and are a mix of different tier units from the Merge Idle War Universe, but the families should be more consistent in their design, lets keep the tier-1 units of each family and design ever evolving unit designs for each family, e.g. the fire family. Start with conceptualizing 10 (9 + 1 starting unit we already have) tier designs for now, but later there will be 6 different cross-family merge line fusion-family tiers with 5 tiers in each cross-family line. We focus on the 10 tiers for each family for now. After you finished conceptualizing start painting the fire family with art-desk in the **Rune Forge art style** (decided 2026-12-13 after the test paint in `reports/fire-rune-test/`: bronze armour, cyan runes, a bigger silhouette each tier). **Every family must be ONE fully consistent tier-to-tier evolution line**: the same creature growing up, each tier recognisably the one before plus more armour/size/power. The test paint broke this (T3 turned into a stocky magma golem, T4 went back to a flame in a knight's armour), so conceptualise the whole 10-tier line per family first, check it reads as one creature before painting, and repaint T3/T4-style breaks. you can pack 4 or 8 tiers per character sheet for faster painting and usage saving, but dont throw away the full sheet if one or 2 tiers are not fitting or have flaw, just slice the usable one if they are good. 
- [x] #7 paint the front and back pads with art-desk to make them look like high-effort artwork and not like low-effort procedural circles.
- [ ] #8 create a new logo and paint with art-desk that fits the new "Rune Forge" art style we are using for the UI design.
- [ ] #9 do #120 with the new "Rune Forge" art style and the new logo.
- [x] #10 paint goblin, orcs, spiders, trolls, golems and other enemy designs we need for the rune forge enemies coming out of the portal vortexes and reuse the old boss designs in the new rune forge art style too, paint with art-desk. 
- [ ] #11 
- [ ] #12  the 1x/2x toggle is bad at showing that the button is  
  clickable and should also show that the 3-minute       
  2x-speed buff is gated behind a rewarded ad button,    
  paint a MovieIcon for this use case, add it to the     
  paint queue[Image #39]. this shield [Image #40] and    
  this bubble also need to be painted[Image #41], add    
  to paint queue.
- [ ] #13   
- [ ] #14 
- [ ] #15
- [ ] #16
- [ ] #17
- [ ] #18
- [ ] #19
- [ ] #20
- [ ] #21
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

- [ ] #X1 Create a cinematic trailer using the gameplay-preview-pipeline (but use a separate package.json script called "cinematic-trailer" with the file name called trailer to 
  volt-bolt-cinematic-trailer.mp4) which shows off the correct in game behaviour to the watching audience and make it epic with epic 
  gameplay mechanics like the robot shell, the charge sayajing minigame, bosses and other cool mechanics like the overchargd and different attack skills being useful at taking down hard enemies, secrets, shortcuts etc. . the cinematic trailer uses english elevenlab voice or a very emphatic sounding narrator to tell a short story of what the game is about and what's so exciting about playing the game
  . make it energetic and cool. The cinematic trailer should be around 60-90 seconds long. Dont include HUD.
- [ ] #vid-3 use the preview-video skill: `pnpm preview:video` records 8 clips into preview-videos/{lossless,high}: success + fail, 10 s and 30 s, portrait and landscape; the headless balance bot plays the real
  Volt Ball game and the action keeps climbing: wall-jumping up a tower, the charged shot tearing through turrets and crystal plugs, grabbing energy capsules and secret tanks, the OVERPOWERED rush, the ride-in robot punching through steel barricades, and ends with a boss going down, rampage and all; the 30 s clips continue with the Storm Dynamo charge-up and more cool game moments. create platform videos using preview:video for Volt Ball, choose the best scene to show off the best part of the gameplay, so the video is a compelling reason to click on the game. Dont include HUD. take a look at #X1 for refrence on cool scenes.
  create a 2:3 portrait video too like crazygames requires it now with e.g. 1080x1620 format like in C:\Users\konst\Documents\__p\trials-of-faith\preview-videos.
  videos should be in full-hd, hd and the requested 1080x1620.mp4 format as at __p/trials-of-faith/preview-videos.
- [ ] #Screen-1 Do create 5 different screenshots, 1 with hud at the start of stage 1 before the player moves, the other 4 of different action scenarios: 1 of the ride-in robot punching through a steel barricade, 1 of a boss fight mid-attack (e.g. Storm Flicker diving in the open sky), 1 of a tall tower climb with a long drop below and some shiny energy capsules and a secret tank around the player to pickup, and 1 of the OVERPOWERED rush through enemies. Use different stages so every screenshot has its own backdrop. Put all screens into promotion/screenshots.
- [x] #Description also create a description.md with a short description (max 150 chars), a description (max 500 chars) and a "how to play" section and a "controls" section, make the texts sound like an excited young adult and not like an AI writer. Update Readme.md.
  . create a poki categories and mechanics section and for Crazygames genre submission.
 Use a advertising friendly type of writing style that makes the game sound exciting and not a monotonous breakdown of features.
- [x] #ad-trigger-1 create a 20 click/tap chord on the levelBadge (within 25 seconds) triggers a rewarded ad on ad-Provider builds (no counters shown), similarly trigger an interstitial ad when 20 click/taps on the energy bar of the player during a level gameplay.
- [x] #perf-2 instrumentalise the code to measure cycles on        
  mobile 4x throttles weak mobile phones. What easy     
  way is there to bring the game from 6-7 fps to 30+.   
  e.g. painting less collectables? generate less tiles  
  around the players viewport? calculate all item       
  positions underground in a webworker before the run,  
  or even for the next run ahead in time? remove        
  polish animations? less particles? Give me real       
  solutions and then implement and test them. This is   
  such a simple game, it should run butter smooth 
give me a report and open a structured report in      
  brave that details code time spent and optimizations  
  options that can cut features and therefore times spent per frame. 
  First of all I think we can safely move the background art and parallax art onto a background canvas that renders once per level and is not overwritten, instead the foreground canvas is cleared with transparent pixels and only paints the moving characters, enemies and other dynamic parts in the game that have more than one state, that should already reduce the paint time by a lot. Then you could reduce particle density for weak/medium phones and weak desktop devices like chromebooks.

- [x] #Analytics-1 please add a full gameplay events recording for Pokis playtests e.g.    
  Player Fit test, so we can gather large scale data on when the player quits the game, how often in total per session and  how often on each level is the player dying. how many capsules they connect in % per level. how often they die from enemies per level, how often they die from falling below the worlds edge per level, how much time they spend per level, how long they need for the first input since spawn in seconds per       
  level, highest level reached per player session, at witch point in the game, level and position the player quits the game session (before      
  tab or game viewport teardown hooked). all this events should fire during the Player fit test to get Big Data analysis to be able to       
  optimize levels and gameplay behaviour. I want to use this data collection with the next and following Poki builds

- [ ] #Event-Analysis I ran a Player Fit Test was an average playtime
 of 4 minutes 41 seconds with version "0.9.2". In order for this game to be successful it 
 needs to reach a minimum of 8 minutes' average playtime (which is the new goal). 
 Analyze the game events page https://app.poki.dev/hyperg8/games//game-events/progress-events as we had added the analytics events. 
 Find out why the players are quitting at certain moments and how we can avoid that. 
 Is it something in the level design that we can change to make the game more interesting to play? Is it some point in the level that is frustrating or some point in the level that is so boring that people quit? How can we raise the average playtime and keep more players engaged because I can see a lot of players are playing for 5 to 10 minutes? A big cohort is actually playing exactly 5 minutes. How can we keep early quitters from quitting? The lightning strike entrance is already a cool start but maybe it needs some kind of attention hook. Maybe something in the background flying around or maybe some other cool shit that is happening early, which surprises 
 the player and keeps him interested in the game to try out.
 create and open a structured report in brave

- [ ] #playtest-2 run an opus high effort subagent that reruns the        
  playtest from file:///C:/Users/konst/Documents/__p/volt-ball/reports/  
  pt-2026-11-28/report.html and update the report and opens in brave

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

