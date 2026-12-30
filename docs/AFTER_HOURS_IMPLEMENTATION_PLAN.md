# Bluff After Hours
## Implementation plan for the 3D bar

**Planning baseline** · [2625582](https://github.com/vijenderyadav944/Bluff/tree/2625582c19077a3051eac60435ce31ce659a2ecb) · **Status** · Proposed work on `feature/bluff-3d-bar`

Make a round feel like sitting across from friends in a busy, slightly disreputable late-night bar. Borrow the tension of having to look someone in the eye while making a claim. Give Bluff its own cast, setting, dialogue, sound and consequences. The existing card game remains playable throughout development.

![Target composition rendered from the exported venue with four players](../assets/3d/preview.jpg)

*Asset render. The playable branch still uses the lounge. The first milestone brings this room into an actual match.*

[Experience](#the-first-match) · [All 13 skins](#the-cast-and-wardrobe) · [Room and cameras](#room-and-cameras) · [Acting](#how-the-players-act) · [Gameplay](#the-cards-and-the-call) · [Multiplayer](#multiplayer-and-privacy) · [Delivery](#delivery-order) · [Release tests](#release-tests)

## The first match

1. **Arrive.** Open on the bar from the door. A musician tunes up on stage, the sign casts red light on the bricks and a dealer squares the deck. Offer **Create table**, **Join table**, **Practice**, **Settings** and a visible streamer shield immediately. A returning player sees **Rejoin** first. Skip the entrance on a second visit or with reduced motion.
2. **Take a seat.** Preview an available character sitting at the actual table. Rotate them, inspect their face under the pendant, see their hands from eye level and try a reaction. Friends materialize in their chairs as they join. Show host, deck size, occupied seats and missing selections in one place.
3. **Deal.** Follow the first packet from deck to hand, then accelerate the rest of the deal. Each public count settles to the server snapshot. The camera lands at the chosen character's eyes. The room keeps moving quietly. The player can skip the entire transition.
4. **Read the table.** Look from the last claimant to the next player. One seat leans in. Another looks briefly at the pile. Fingers hold the cards, sleeves and jewelry identify the player, and the room gets quieter as a challenge approaches. No idle action hints at the hidden cards.
5. **Call it.** A hand taps the wood, the room hushes and only the disputed packet turns over. Hold on the loser's face long enough to see embarrassment turn into frustration. The pile travels to their seat. The winner opens the next round.
6. **Close out.** After the final challenge window, play a short victory reaction and show the winning claim, successful calls and largest pickup. The host can return everyone to the same lobby. Players can keep their look or release it before another deal.

The first review should be an uninterrupted recording of this sequence from two clients, including a lie, a wrong call and a switch of camera. Review the same scene without sound to check that every action is understandable.

## What exists and what changes

| Area | Verified starting point | Implementation decision |
| --- | --- | --- |
| Live game | [Server](../server.js), [client](../public/client.js) and [table effects](../public/table.js) use Socket.IO and a private hand per player. | Keep the server authoritative. Build presentation from the events it already validates. |
| Room | [world.js](../public/world.js) builds [room.js](../public/room.js). The new [After Hours GLB](../assets/3d/venue/after-hours.glb) sits outside the served public directory. | Publish an optimized runtime copy with a manifest. Keep the source exports intact. Serve only runtime files. |
| Figures | Live articulated [bodies](../public/bodies.js) and [heads](../public/heads.js) coexist with [13 full seated GLBs](../assets/3d/characters). | Compare the same poses side by side. Adopt the revised full models for third-person views once they pass the face and motion checks. Retain procedural first-person hands until the arm rig can match them. |
| Movement | Each export has nine node-animation clips. The held fan always has five backs. | Use the named anchors, replace the fan with live cards and layer facial controls over the clips. Never play two full-body controllers on the same figure. |
| UI | The hand and controls are HTML. Several screens still use illustrated portraits. | Preserve the accessible controls and drag behavior. Replace mismatched artwork with portraits rendered from the final models and use live 3D for the focused seat. |
| Practice | [Preview bots](../preview.js) use the same public events. Solo practice has a 90-second recovery window. | Keep this as a repeatable test room. Make Practice available on a deployed server only after separating the bots from the development file watcher. |

## The cast and wardrobe

Use all 13 existing character IDs. The table below assigns a look, a performance and a concrete art task to each. Names are working labels. Outfit variants are cosmetics under the same character ID. They have no gameplay effect.

| ID and source | Signature look | Quiet behavior and reaction | Priority art pass |
| --- | --- | --- | --- |
| 0 · [Raccoon](../assets/3d/characters/raccoon.glb) | Burgundy waistcoat, rolled sleeves, dark cap, watch | Checks the next seat from under the brim. Straightens the cuff after a bad call. | Separate the dark eye mask from the pupils. Keep the cap from cutting through ears. |
| 1 · [Fox](../assets/3d/characters/fox.glb) | Wine top, leather gloves, narrow choker, ear jewelry | A quick side-eye and a restrained smile. Ears draw back when caught. | Sculpt the muzzle and eyelids together. Fit jewelry to the ears through rotation. |
| 2 · [Bear](../assets/3d/characters/bear.glb) | Faded grey tank, flat cap, shoulder ink | Slow chest rise. Plants a forearm and drops a heavy packet when furious. | Broaden the neck into the shoulders, seat the cap and clear the rail with both elbows. |
| 3 · [Raven](../assets/3d/characters/raven.glb) | Charcoal dinner jacket, bow tie, brass pin | Tilts to inspect the caller, then goes very still. | Give the eye a clean catchlight. Keep the beak out of the hand and camera. |
| 4 · [Snow leopard](../assets/3d/characters/leopard.glb) | Garnet evening dress, pearls | Watches over the cards. Slowly narrows the eyes on a wrong call. | Preserve the spotted coat across the collar and hands. Remove the cheek seam. |
| 5 · [Ram](../assets/3d/characters/ram.glb) | Ink pinstripes, loosened tie, signet ring | Lowers the chin, then turns both horns toward the challenger. | Check horn clearance for all six seats. Give the stage musician a distinct silhouette. |
| 6 · [Owl](../assets/3d/characters/owl.glb) | Tobacco jacket, gold trim | Deliberate blink and small head turn. Feathers settle after a loss. | Make the pupils readable in shadow. Differentiate the background patron. |
| 7 · [Panther](../assets/3d/characters/panther.glb) | Black vest, gold chain, fingerless gloves | Looks away first. Snaps the wrist on an angry throw. | Use a warm edge light on dark fur. Keep the chain on the chest when leaning. |
| 8 · [Rabbit](../assets/3d/characters/rabbit.glb) | Sapphire one-shoulder dress, blue stones | One ear swivels toward a play. Both settle lower on embarrassment. | Refit eye sockets, soften the rectangular cheek line and prevent clipped ears. |
| 9 · [Lioness](../assets/3d/characters/lioness.glb) | Oxblood cocktail dress, pendant | Holds eye contact. Lifts the chin when vindicated. | Rebuild lids over the existing eye texture and give the jaw a continuous contour. |
| 10 · [Zebra](../assets/3d/characters/zebra.glb) | Silver one-piece dress, dark piping | A measured glance down, followed by a skeptical lean back. | Align stripes at the neck and shorten the visible muzzle in close framing. |
| 11 · [Doe](../assets/3d/characters/doe.glb) | Plum asymmetrical dress, violet drop earrings | Looks between two players. One ear folds when caught. | Remove forehead color artifacts and tune ear and earring overlap. |
| 12 · [Meera](../assets/3d/characters/meera.glb) | Adult Indian woman, burgundy bikini with gold embroidery, loose waves and gold jewelry | Playful *nakhre* such as a brief pout, nose scrunch or raised brow after a challenge. | Rebuild the jaw-to-neck transition, add lip and nose controls and keep the hair clear of the shoulders. |

**Wardrobe expansion.** After the base cast passes review, add a modern black one-piece dress for Meera, a sapphire wrap dress for Fox, a tailored jacket for Panther and an optional cover-up for Meera’s default swimsuit. Preview each from both cameras. Use the same adult model, seated proportions and wardrobe ownership rules. Make variants selectable only while holding the base character in the lobby.

**Face approval.** Start with Fox, Bear, Rabbit and Meera to cover a long snout, heavy neck, tall ears and human expressions. Photograph neutral, blink, side-eye, caught and angry poses from the opposite seat, adjacent seat and overhead. Compare in warm light and on a phone. Require aligned pupils, naturally closing lids, a continuous neck, believable expressions at normal play size and no baked second set of eyes. Resculpt a head if the source anatomy cannot support that. Adding more accessories cannot fix a misaligned face.

**Selection contract.** Keep `chooseCharacter(null)` as Release. A player must release before switching base characters. The first valid claim wins a race and the losing client sees the updated availability. Swapping requires both players to release. Block the deal until everyone has selected. Lock the outfit and character for the match, including during a disconnect. Rejoining restores both. A bot claims only an available choice.

## Room and cameras

### Build the bar once

- Use the table center as world origin, the floor at Y = 0, the cushion near 0.48 m and the playing surface at 0.78 m. Author named anchors for each seat, wrist rest, pile, discard, pendant, camera and stage. The export includes four chairs. Remove those from the fixed scenery before placing 3–6 chairs dynamically.
- Start from the [assembled venue](../assets/3d/venue/after-hours.glb). Separate the architecture, [table](../assets/3d/venue/worn-card-table.glb), [chairs](../assets/3d/venue/tavern-chair.glb), sign, lights and background performers. Do not add [stage.js](../public/stage.js) or the separate stage GLB on top of the baked stage. For animation, remove the baked performers before adding their moving replacements.
- Keep a clear foreground for hands, a warm pool on scratched reddish wood and cooler, darker shadows behind faces. Use the brick, neon, bottles, cables and piano to give the room depth. Vary roughness on worn edges, add contact shadows under wrists and cards, and keep glare off the ranks. No green felt.
- Aim the musician toward the room, give the patron a drink and occasional posture change, and let a bartender polish a glass. Keep background movement slow and rare. During a challenge, reduce peripheral motion and lower ambient sound. Background figures use their own wardrobe and never receive player labels or interaction targets.
- Use one seating plan for both cameras. Distribute seats by arc length around the elliptical rail. Order them clockwise by stable player ID sequence from the server. Rotate each chair toward the center. Reframe the camera to fit the seats instead of moving actors when the view changes.

### Controls and framing

| Input | Behavior | Required safeguards |
| --- | --- | --- |
| First person by default | Attach the camera to the seated eye anchor. Render arms, hands, torso, thighs and lap. Hide local head and hair from this camera. | Hands meet the visible fan at each hand size. Looking down never reveals the inside of the neck or chest. |
| Drag empty background, or left/right arrows | Turn toward either neighbor. Ease to a stop. Escape returns to the table. | Starting on a card always selects. Starting on a control never turns the camera. Keep the turn cue visible when looking away. |
| V or Look down | Inspect the seated body and return to the original gaze. | Keep an obvious return button. Respect reduced motion. |
| C or the view button | Switch to an angled overhead view that includes the local character. Drag to orbit and adjust elevation. Remember the preference locally. | Keep seat positions, pending selection, sort, target, anger and turn unchanged. Fade obstructing lamps and walls. |
| Click or tap a player | Focus the seat and show the five directed gestures. Hover highlights the intended recipient. | Resolve by stable seat ID. Close on disconnect, camera reset or Escape. Keyboard users can select the same seat through its label. |

Make camera changes local. Use one simulation and render the chosen view. Never attach private card textures to a world mesh. Looking behind a seat, overhead orbit and a spectator capture must all show backs.

## How the players act

### Animation layers

1. Keep one seated base pose. Blend an independent breathing loop over chest and shoulders with roughly 3–6 mm travel. Offset phases per player. Blink at varied intervals and glance toward a public event, then return to rest. Let a relaxed player shift weight or cross ankles occasionally. Check knee, floor and table clearance.
2. Keep hands constrained to the fan and forearms supported by the table. Let eyes lead the head and the head lead a shoulder turn. Use the exported `Neck`, `Head` and `HeldCards` anchors. The GLBs use articulated nodes. Budget a separate facial rig pass for brows, lids, lips, ears and muzzle deformation.
3. Resolve animation conflicts in this order, highest first — challenge outcome, accepted throw, directed gesture, turn focus, idle. Blend back over 120–250 ms. A player already throwing must finish the release before another pose takes over the same hand.
4. **No automatic waves or unsolicited hand signs.** Only an explicit gesture plays Point, Up, Down, Peace or Finger. Retain the server's 1.4-second cooldown. Both players briefly orient to each other. Provide a local option to mute rude gestures.
5. Derive idle choices from public events and a per-seat phase. Never use a hand, the truth of an unrevealed claim, a hovered card or tentative selection. Turn focus may show attention, never certainty.

### Anger as visible acting

The loser's meter rises by one when caught lying or calling a truthful play. The other participant loses one bar down to zero. Clamp to 0–3, restore on reconnect and reset for a new game. Anger is cosmetic. Suggested timings include the visible arm motion and are tuning targets.

| Bars | Face and posture | Throw and sound |
| --- | --- | --- |
| 0 · Calm | Loose shoulders, steady gaze | 650 ms, soft wrist roll, high arc and paper slide |
| 1 · Irritated | Tight lips or ears slightly back | 570 ms, faster release and sharper snap |
| 2 · Angry | Brow down, elbow planted, lean forward | 490 ms, flatter flight, wider packet spread and a dull knock |
| 3 · Furious | Brief glare, shoulder windup, slow exhale | 430 ms Slam, short hard skid, stronger impact and optional tiny camera impulse |

Use the actual wrist transform at release, account for the pile height and land each card flat. Vary rotation within a small range per card. Harder throws change trajectory and sound, never the count, legality or time another player must wait. Reduced motion removes camera impulses and cuts long transitions.

## The cards and the call

### Table interface

Keep the desktop layout quiet. Place names, count and three anger segments near the rail, with a clear turn marker. Anchor the claimed rank and packet size beside the pile. Keep Declare, Play, Pass and Call Bluff within reach below the hand. Move sort, audio, camera and privacy settings away from the play area. Reserve a separate status row on narrow screens so no label covers the hand or claim.

Keep the existing accessible HTML hand through the first release. Align its bottom edge with the projected grip. Preserve real hand indices through sorting, capture pointers during a drag and sample fast swipes across overlapped cards. Support tap, mouse, touch and keyboard. Dim the hand outside the turn. Allow one through four cards with 52 cards or one through eight with 104. Block an extra card without losing the first selections. Test wrapping after a large pickup.

### One full challenge

| Proposed time | What everyone sees | Data boundary |
| --- | --- | --- |
| 0–200 ms | Caller taps the table and the accused looks up. Music ducks. | Begin after the server accepts the call. |
| 200–650 ms | The last packet separates and flips, staggered. | Only `bluffReveal.revealedCards` become public. The rest stay face down. |
| 650–1,250 ms | The mismatch or truthful claim is readable. A caught player recoils or a wrong caller grimaces. The meter changes once. | Use the confirmed penalty ID and anger. No prediction from local cards. |
| 1,250–1,900 ms | Cards sweep to the losing seat. The new leader receives the turn cue. | Only the collector receives `pilePickup` and may inspect the private remainder. |
| Afterward | Return to the current view and current turn. | Skip stale effects if the server has already advanced. The collector can close the private breakdown independently. |

A caught liar takes the pile and the challenger leads. A wrong caller takes the pile and the truthful player leads. Preserve the final-card challenge window. A player with an empty hand is pending until the next eligible player declines to challenge or the final truthful claim survives a call. Keep consecutive-pass clearing and the existing host removal behavior.

**Optional higher stakes after the core release.** Offer a host-selected *Last Orders* match series. Keep the normal game intact. Award a brass token for each game won, light one bulb above that player's seat and finish the series at three tokens. Give each skin a victory pose and a disappointed exit. Save series state across rematches, clear on a new room and test ties caused by departures. This is a proposed separate mode.

## Multiplayer and privacy

### Wire the existing events to one presentation timeline

| Current interface | Change to plan | Failure behavior |
| --- | --- | --- |
| `roomJoined`, `gameState` | Build seats by stable ID and reconcile counts, host, character, connection and anger from snapshots. Include the selected outfit in the public player record. | A reconnect rebuilds the latest state directly. Never replay an old deal or award a second anger bar. |
| `playCards`, `throwCards` | Keep private indices client-to-server. Animate public player ID, count and anger only after acceptance. Add a server match ID, monotonic action number and packet ID for deduplication. | A rejected play leaves the hand intact. If an animation arrives late, reconcile the final stack against the authoritative count. |
| `gesture` | Validate sender, recipient, kind and cooldown on the server. Add a short expiry on the client. | Drop a stale signal for a removed seat. A muted signal never blocks a play. |
| `bluffReveal`, `pilePickup` | Associate both with the same action number. Keep private details separate even when the private event arrives first. | A public replay contains only the disputed packet. Rejoining uses the new hand as truth. |
| `gameOver`, `backToLobby` | Cancel unfinished effects, clear hand selection and release unused GPU resources. Preserve selected characters and privacy preferences. | A late throw cannot appear in the next game. |

**Recovery.** Preserve the browser's native leave warning during an active room and exempt intentional Leave. Keep disconnected seats and their hands, skip unavailable turns, preserve host transfer and the host's option to remove a disconnected player. Keep the normal multiplayer and solo practice recovery policies separate. Validate returning to a practice game on both a bot and a human turn. Review the existing same-name reclaim path before public matchmaking. A future private reconnect credential should be distinct from the shareable invite.

**Streamer mode.** Use [streamer.js](../public/streamer.js) as the single display policy. Hide the room code in the address bar, join field, lobby, game, dialogs, accessible labels, notices and any future 3D signs. Apply the saved setting before the first visible frame. Rejoining after refresh should still work. Copy invite deliberately copies the real invite. Never echo it in a toast. Leave names and the hand usable by default. Keep **Hide player names and cards** independent, including private pickup, history and the hold-to-peek warning. Peeking reveals faces to anyone capturing the same screen.

### Sound and conversation

- Mix an original low bar ambience, distant conversation, chair creaks, cloth movement, separate deal, slide and slam impacts, and a short hush before reveal. Position them at the relevant seats. Vary samples and control repetition. Start audio after user interaction.
- Give each character a few short, original delivery variations for a pass, call, catch, false accusation and win. Select clips from the public outcome. Offer subtitles, volume controls and a quiet mode. Never speak a private rank or invite. Keep the stage silent until original or licensed material is available.
- Add optional table voice after the core scene is stable. Start muted, require opt-in, support push-to-talk, per-seat mute and visible speaking indicators. Scope signaling to connected room members. Verify media transport and relay deployment separately. Stop tracks on leave. Keep the game usable when permission is declined. Never record by default.

## Performance and asset delivery

The baseline GLB inventory counts primitive instances and triangles from the files. These are planning inputs. Actual frame costs need browser measurements.

| Asset | Measured on the branch | Work before release |
| --- | --- | --- |
| Assembled venue | 5,167,836 bytes, 925 primitive instances, 115,569 triangles | Merge static surfaces by material. Instance bottles, piano keys, boards and trim. Bake distant lighting. Keep the table, door, chairs and stage movable. |
| One seated character | 1.97–2.68 MB, 67–80 primitive instances, 38,291–57,032 triangles | Share materials, combine rigid parts per moving joint, make lower-detail bodies and use the highest face detail for close seats. |
| Six seats | Up to six active figures plus scenery and background patrons | Load only occupied skins. Use small portraits for the picker. Cache decoded meshes by version and release unused textures after room changes. |

**Proposed budgets.** Target 60 fps on a reference desktop at 1080p and 30 fps on a midrange phone. Record device, browser, viewport and 95th percentile frame time over a two-minute six-seat run. Aim for 16.7 ms desktop and 33.3 ms mobile. Target under 250 draw calls on desktop and 150 on mobile after batching. Measure shadow passes separately. The baseline run will establish how far the renderer is from these targets.

Load a playable shell first. Show progress while streaming occupied seats, then refine materials. Degrade reflections, shadow resolution, pixel ratio and background actors in that order. Preserve card legibility and controls. If WebGL 2, decoding or context restoration fails, let the player finish in the existing flat view. Retrying graphics must preserve the room.

## Delivery order

Each step produces a playable build or reviewable asset set. Estimates assume one gameplay engineer and one 3D artist working in parallel with regular QA. Re-estimate after the first measured scene.

| Step | Scope and likely files | Exit check | Rough effort |
| --- | --- | --- | --- |
| 0 · Baseline | Capture current screens, events and tests. Audit licenses, texture sizes, seat anchors and actual frame cost. | Reproducible three- and six-client fixtures, including a near-win and disconnect. | 1–2 days |
| 1 · Four-seat scene | Integrate the optimized room, wood table, four prototype characters, first person and overhead in [world.js](../public/world.js). Add a local rollback switch. | Finish a practice game without changing seat positions on camera switches. Review faces and hands in motion. | 4–7 days |
| 2 · Acting and throws | Refine prototype heads, grips, necks and facial controls. Connect anger and gestures, public reveal and private pickup. | Record both challenge outcomes, every anger level and a two-minute quiet idle. No unsolicited gestures. | 5–8 days |
| 3 · Full cast and seats | Bring the other nine skins through the same checks. Integrate the lobby picker, wardrobe, six-seat spacing and background performers. | All 13 pass three camera angles, six-seat clearance and simultaneous claims. | 8–15 days |
| 4 · Presentation | Finish mobile HUD, audio, subtitles, streamer privacy, lower-detail assets and graphics fallback. | A new player completes a game by touch and another by keyboard. Stream capture passes inspection. | 4–7 days |
| 5 · Multiplayer release | Test reconnect, host changes, packet ordering, rematches, resource leaks and deployment. Refresh the README and controls. | Test matrix below passes on a staging branch. Promote behind a reversible setting. | 3–5 days |

Schedule voice, the extra wardrobe sets and Last Orders separately after the core experience passes. The largest uncertainty is the face and neck rebuild. If the prototype misses its visual target, keep the existing renderer available and resolve the anatomy before scaling work to the other nine.

## Release tests

| Scenario | Pass condition |
| --- | --- |
| Rules and dealing | Run `npm test` with [multiplayer](../test/multiplayer.test.js) and [practice](../test/practice.test.js) coverage. Extend to 3, 4, 5 and 6 clients with both deck sizes. Reject 5 or 9 cards respectively. Test final-card lie, truth, pass, all-pass clearing and rematch. |
| Input and cameras | Drag-select and deselect across wrapped hands after sorting. Switch views mid-selection, throw and reveal. Inspect every seat. No lost selection, seat jump, blocked control or leaked card face. |
| Cast and ownership | Test each skin under low light and close framing. Two clients race for the same base ID using different outfits. Exactly one succeeds. Release, swap, reconnect, then verify the chosen outfits. |
| Motion | Record each anger level and both challenge outcomes. Observe ten minutes of idle play with no unsolicited waves. No gesture remaining after disconnect, floating cards, clipping fingers or continuous camera bob. |
| Privacy | Record initial join, invite paste, lobby, game, challenge, pickup, refresh and win with streamer mode enabled. Inspect URL, visible text and accessibility labels. Verify the separate private-hand setting and release-to-hide on blur. |
| Recovery | Interrupt the active player, host, last claimant and collector separately. Exercise remove, reconnect, a temporary network loss and a practice expiry. Verify seat ownership, next leader and card totals on each client. |
| Performance | Test a six-player 104-card table at 360×800, 390×844, tablet landscape, 1366×768 and 1920×1080. Check network throttling, reduced motion, failed model download, context loss and ten rematches. Resource use should settle after warm-up. |
| Review evidence | Save a first-person round, overhead round, mobile round, 13-skin contact sheet, two-client privacy recording and performance trace against the candidate commit. Document any outstanding defects before release. |

**First milestone to approve.** A four-seat After Hours practice table with Fox, Bear, Rabbit and Meera, one continuous first-person-to-overhead switch, an eight-card throw, a caught liar, a wrong caller and a successful rejoin. This is the decision point for the full cast production pass.
