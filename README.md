# Behind Closed Doors (prototype)

**MeoW's Funhouse.** The front page (`/`) is one door for every game: the age box, then a name and look picked once and remembered on the device (`client/src/profile.ts`), then a choice of Behind Closed Doors, Crack the Code or Stratehoe, or a code box. The server answers `/where/CODE` with the game a code belongs to, so a code or an invite link from any game leads straight to its room. No two games hand out the same code.

**Who's online.** The front page lists everyone online, grouped by game and room, and every room and game page has an "Online" button with the same list (`client/src/Online.tsx`, `server/online.ts`). "Ask to join" sends the room's host a pop-up with Let in and Not now; a yes takes the asker straight in, or offers to if they are in another room. The list never shows room codes. Rooms that are full, started (house party), practice games or without their host say so instead of offering the button. A request survives a reload for 30 seconds, and after a no the same tab waits a minute before asking again.

A late-night house party game for a phone or laptop each. The host's photos sit in six escalating tiers behind locked doors. Guests share key clues, vote on a door and turn their keys in its lock, while secret Greedies and a Collector try to keep photos for themselves.

This is the first playable prototype. Prize photos are numbered placeholders only.

The same server also runs a second, quicker game: **Crack the Code** at `/code.html` (see its section below).

## Run it

You need Node 20 or newer.

```powershell
npm install
```

```powershell
npm run dev
```

Then open http://localhost:5173.

- One browser tab hosts (the Homeowner). Every other tab, or another phone or laptop on the same Wi-Fi, joins with the party code.
- Friends at home use your network address, which the server prints when it starts (for example http://192.168.0.129:5173).
- To play as a guest on your own, tick the box, type a name, pick a look and press "Play with bots". You get a bot homeowner and 8 bot guests, and each phase moves on as soon as you're ready.
- Each tab keeps its own seat, so you can test alone with several tabs. "Fill to 9 with bots" adds bot guests.
- Pace: Normal (full timers), Fast (quarter timers) or Manual (no timers, the host skips ahead). A phase also moves on as soon as everyone is ready.

Other scripts:

- `npm run build` then `npm start` serves the built game from one port (3001).
- `npm run typecheck` checks the TypeScript.
- `npm run simulate` plays 100 bot-only games and prints who won (handy for balance).
- `npm run slice-art` re-cuts the painted sheets in `art-source/` into `client/public/art/` (needs Python with Pillow and numpy).

## What is in

- Lobby with the tier editor, room names, name plates, empty rooms and gags.
- Roles: Guest, Locksmith, Butler, Night Owl, Eavesdropper, Greedies (with the Greedy Chat) and the Collector, plus the "play greedy?" volunteer screen.
- The round loop: night, morning, table talk, the pick, turning keys at the door, the plan and the front door vote, then the last night and the reveal.
- Every floor is open from round 1. Each lock needs one extra fitting key for every floor below it where no photo has been found yet, so the top floors get easier as the party works its way up.
- Keys, tries, peeks, lingering, handing over keys, the pick vote, turning keys at the chosen door with all four morning results, and gag pop-ups.
- Gallery wall with points, thefts (picking a lock, lifting from the wall, the shared stash) and the Collector opening a room alone.
- Party chat, the Greedy Chat and the front porch with a parting line each day.
- The host's question with a key award, pulling photos, the live view, the view log and possible save attempts.

## Stubbed for later

- Age checks and host ID checks (marked on the landing page).
- Photo upload, real hosting, deletion after the viewing window and per-viewer watermarks (placeholders carry a fake watermark).
- Reporting a photo.

## Second pass (not built yet)

Trade-ins, coming clean, whispers, house events, the Keeper and the large-party roles.

## Layout

- `shared/types.ts`: rules constants and the shapes sent between server and client.
- `server/`: the referee (`game.ts`), house builder (`setup.ts`), bots (`bots.ts`), the Socket.IO server (`index.ts`) and the simulator.
- `client/src/`: the React screens.
- `art-source/` and `tools/slice_art.py`: the original painted art and the slicer.

## Latest pass (2026-12-05)

The screens are simpler and more animated:
- A "what to do now" banner with one main button for each phase. The side panel shows only the current action and the chat. "My role", "My notes" and "Give a key" are buttons in the top bar.
- An always-visible photo board under the house. Tap a thumbnail for the full photo. The host sees avatars on each photo someone has open (a red ring means zoomed in) and a "Looking now: names → room" line. Bots sometimes open photos so you can test this alone.
- Animations: phase title cards, your character walking to your chosen door, the picked door glowing, keys flying to the door with a clink, the morning door shaking then opening or rattling shut, gags popping out, photos flying onto the board, and idle bobbing and chat bubbles in the living room.
- 55 guest characters, cut from `art-source/sheet_characters*.png` by `tools/slice_art.py`. Sheets 8 and 9 (otters, a kangaroo, three witches, a holiday goblin) were made with ComfyUI on the PC, using the older sheets as style references.

## Keys, pockets and downloads (2026-12-06)

- Your pockets: a tray in the side panel shows the keys you hold (up to 5), with a history of where each one came from or went.
- You can only try a key you hold. A key that doesn't fit the lock snaps and is lost; a key that fits stays in your hand.
- Greedies have a third night job, "Pick a pocket": take 1 random key from a guest into the stash. The victim learns they lost a key, not who took it. A Butler guarding the place the victim went stops it.
- Download requests: in the photo viewer a guest can ask for a clean copy. The host allows or declines in their side panel, and only then does a Download button appear. In the prototype the clean copy is drawn from the placeholder; real files come with hosting.
- The Collector can also swipe a photo off the photo board at night (open it in the viewer and tap "Swipe tonight"). The party sees an empty frame in the morning, not who took it. A Butler guarding the board stops it.

## No key bowl, clues and photo counts (2026-12-06)

- No bowl. After the vote, everyone at the chosen door turns keys in its lock at the same time, in secret. Everyone sees who turned something, not what. In the morning keys that fit go back to their owners and wrong ones snap. If the door was already open or thieves got in first, everyone gets all their keys back.
- Clues: every room that gets opened holds a note about a lock on a floor above ("The Gym lock takes 2 Moons"). When the party opens it the note is public, shown in the morning, as a badge on that door and in its room card. When a Greedy opens it, only the Greedies learn it. So opening lower floors first pays off twice: fewer extra keys and clues for the locks above.
- Extra keys for unfound lower floors now have to be keys that fit the lock.
- Photos per floor: in the lobby the host sets how many photos each tier has. Floors 1 to 5 get rooms of 1 or 2 photos plus empty gag rooms; floor 6 is one master bedroom holding all its photos. Points are per photo.

## Greedies, role card and doors (2026-12-06)

- The bad-guy team is now the Greedies, with the Greedy Chat. The Collector still works alone.
- Your role card sits at the top of the side panel all game: your role, what it does, how to use it, and your night controls.
- No separate "set the job" form. At night a Greedy taps a locked door to pick it with stash keys (and can add keys from their pockets right there), opens a photo on the board and taps "Lift tonight", or taps a guest on the role card to pick their pocket. Whoever sets it does the job.
- Doors now stand in the painted doorways of the house. Floors have 3, 3, 4, 4, 5 and 5 doors from the ground up (extra doors are empty rooms with gags). The top floor has the master bedroom in the middle and empty decoy doors around it.
- The living room no longer shows a door on the rug.
- Leaving a party now really leaves it, so you can start a new bot game from the same tab.

## Three Greedy roles (2026-12-06)

The Greedies are now three different roles. Each one acts on their own every night; there is no shared team job any more.
- Lockpicker: holds keys like everyone else, plus lockpicks: 3 to start, 1 more each night and 1 more for staying by the photo board. Each night they can use one lockpick on any locked door, the master bedroom too: it picks 2 keyholes and breaks. Picked keyholes stay picked, so a 4-keyhole door takes 2 nights; when all are done the photos go to the stash. Keyholes are the keys the lock needs right now, extra keys included. Every night a lock is picked, the morning shows fresh scratches on it, so a Butler can guard it. Lifting a photo off the board costs 3 lockpicks. They skip their own try that night, and a Butler on guard stops them (the lockpick survives).
- Jailer: locks one player in their room. That player loses their whole night (no try, no peek, no power) and learns they were locked in, not by whom. Not the same player two nights running.
- Forger: plants a fake note about a lock. It turns up in the morning looking exactly like a real clue.
- 1 Greedy: Lockpicker. 2: plus the Jailer. 3 (13+ guests): plus the Forger.
- Pickpocketing and stash keys are gone. The stash only holds stolen photos.
- Balance (bot games, keys plus lockpicks, before the master-bedroom ending): Greedies won about 65% with lifting at 3 lockpicks; the Collector wins about 17 to 20%. Honest bots now vote out anyone caught lying once a lock or a room is revealed. `npm run simulate -- 200 13` sets the party size.

## Ending (2026-12-06)

- The game ends the morning the master bedroom is open (opened by the party or the Collector); then the board and the stashes are counted. Safety cap: if it never opens, the game ends after round 12. It also ends if no locked room with photos is left.
- The Lockpicker can pick the master bedroom too; picking it open also ends the game, with its photos in the stash.
- Balance with this ending (bot games, lifting = 3 lockpicks, master pickable, scratches): Greedies win about 55% at 6 players, 43% at 9 and 55% at 13. The master opens (or is picked) in 80 to 90% of games.

## Hidden tiers and the living-room board (2026-12-06)

- Players never see tier names. Floors, room cards and photos show stars (★ to ★★★★★★) instead; only the host sees the real tier names.
- The living room has a cork photo board on the wall: every won photo is pinned there (taken ones show "Taken!"), with the board's points. Tap a photo to open it.

## One key each (2026-12-06)

- At the day's door every player turns only one key.
- Lock sizes scale with the party at the start: floors 1 to 5 need about (base keys × players ÷ 10), at least 2; the master bedroom needs half the party plus one. No lock ever needs more keys than there are honest players. Extra keys for unfound floors are capped the same way.
- A Butler guarding a half-picked lock resets its picked keyholes.
- Balance (300 bot games each): Greedies win 46% at 4 players, 63% at 6, 38% at 9 and 26% at 13.

## Photo comments (2026-12-06)

- Under every photo in the viewer, players can leave up to 3 comments each (200 characters). Everyone who can see the photo sees its comments; photos in a private stash only show comments to those who can see them.
- The host can pick one favourite comment per photo. Its writer gets a random key, a note, and a line in the party chat. The favourite is marked with a gold star.
- Board thumbnails show a 💬 count (gold once the host has picked a favourite). Bots sometimes comment so you can test this alone.

## Quick party mode (2026-12-06)

The lobby now has two rule sets. "Quick party" is the default; "Advanced" is everything above.

Quick party:
- Roles: Guest, Locksmith, Butler and Lockpicker (2 Lockpickers from 8 guests). No Jailer, Forger, Collector, Night Owl or Eavesdropper.
- Every door holds photos (no empty rooms): up to 2 doors on floors 1 to 5, and the master bedroom alone on top.
- Locks have keyholes. Most take any key; one (two on the master) is picky and takes only one shape. Lock sizes scale with the party.
- A day is: night, morning (with table talk), "to the doors", the front-door vote. 6 days at most.
- To the doors: everyone turns one key in any lock. It stays turned for good, the lock meter fills, and the door bursts open when the last keyhole turns. A key that fits no open keyhole bounces back with a near-miss line ("the keyholes left only take Heart").
- The photo behind a locked door shows as a blurred teaser that clears as keyholes turn. (Real photos will need the server to make the blurred copies.)
- Night: peek at a lock to learn its picky keyhole, or stay by the photo board for a key. The Locksmith's peek also turns a keyhole. The Butler guards a door or the board.
- Every night everyone wins a prize: a key, a hint, two keys, a lucky click on a lock, or rarely a golden key that fits any keyhole. Opening doors on days in a row builds a streak that makes prizes better.
- Lockpicker: 1 lockpick to start, 1 more each night. At night their lockpicks break one by one, each turning several keyholes, until the lock opens or they run out. If they turn the last keyhole the photos go to their stash. Lifting from the board costs 3.
- The master bedroom lock is sealed until half the other doors are open. Opening it ends the party.
- The party wins if the board reaches half of all photo points and beats the stash (or every Lockpicker is shown out). A goal bar shows board points, with a lighter band for half-turned locks.
- Kicking a player mid-game is now a real ban: they lose every photo and their seat closes.
- Balance (300 bot games each): Lockpickers win 48% at 4 players, 33% at 6, 53% at 9 and 48% at 13. Games last about 4 to 5 days, with about 1.6 doors opening per day. `npm run simulate -- 200 9 advanced` runs the advanced rules.

## Quick party, second pass: one door a day and pooled clues (2026-12-06)

Players found the first quick party too fast and too chaotic, with no puzzle or teamwork. Changes:
- One door of the day. In the morning the party talks and votes for one door (if nobody votes, the nearest-to-open door is chosen). By day everyone turns one key in that door, in secret.
- The reveal: when everyone is done, the keys come out one at a time (click, picky!, bounce) on a dark screen, then the door opens or doesn't. Keys that turn stay in the lock; keys that fit nowhere go back to their owners. Everyone sees who turned no key.
- Pooled clues: locks have 2 picky keyholes (3 on floors 4 to 6), and a peek shows only one of them, usually a different one for each player. Hints from prizes work the same way.
- Step-by-step mornings: your prize first, then one card per event with a Next button.
- Bots wait for the human players before they vote or turn a key (unless the clock is nearly out). They share what they peeked ("Music room: one picky keyhole takes a Moon. I've got a Moon."), echo each other, and one of them proposes the door of the day and asks for missing shapes. Lockpicker bots lie about shapes about 45% of the time, and honest bots vote out anyone whose claim turned out false once a door opened.
- Balance (300 bot games each): Lockpickers win 57% at 4 players, 43% at 5, 47% at 6, 45% at 9 and 30% at 13. Small parties (under 6) have a slightly lower goal, and with 3 honest players a lockpick turns 1 keyhole.

## Quick party, third pass: middle pace and photo pieces (2026-12-06)

- Pace: up to 8 days; night 75 s, morning 3 min, the door 60 s, the front door 60 s (Normal speed). A door opens about every day or two.
- Photo pieces: on floors 1 to 5 the tier's first photo is cut into 2 pieces (floors 4 and 5: 2 or 3), each behind its own door on that floor. More photos in a tier sit whole, up to 2 a room. Every floor also has one empty door. The master bedroom holds the top tier, whole. Default lite set: 1 photo per tier (about 16 doors).
- On the board a piece shows its slice; the missing slices are fogged with a "1 of 2 pieces" tag. The last piece completes the photo for a bonus as big as its pieces. Pieces in a Lockpicker's stash return to the board when they're shown out.
- Peeking is back: a peek says whether a door holds something (and if it's a piece, of how many) plus one picky keyhole. Empty doors show a decoy teaser so the blur gives nothing away. Bots share what they saw, and Lockpickers sometimes lie about a door being empty.
- The master bedroom unseals after half of the photo doors (at most 6) are open. The party's goal is 40% of all points, bonuses included.
- Balance (300 bot games each): Lockpickers win 53% at 4 players, 52% at 6, 50% at 9 and 45% at 13. Games run about 6 to 7 days.

## Pre-playtest pass: photos, no clock, a real choice (2026-12-06)
- **Placeholder photos.** `server/photos.ts` builds safe party snapshots per tier from the game's own art (one more character per tier). Preview them with `npx tsx tools/preview-photos.ts <folder>`. A host upload would plug in as a new `PhotoSource`.
- **Images come from the server.** `/img/<party>/<viewer key>/p/<photo>.webp` is the photo with the viewer's name burned in and unfound halves fogged; it is refused until that viewer may see it. `/t/<room>.webp` is the teaser: a heavy blur of a same-size square, clearing in 4 steps as keyholes turn. Empty doors show a decoy from the same tier, so the teaser gives nothing away. An approved download (`&dl=1`) skips the watermark. Uses `sharp` (installed in the project).
- **No clock, no day limit.** Quick party phases move on when everyone (still connected) is done. Once nearly everyone is done, the last ones get 3 minutes, shown only for the final minute. The party ends when the master bedroom opens.
- **Master bedroom seal.** It can't be voted, turned or picked until a photo from every tier 1 to 5 has been found (on either board). The score line shows the tiers found.
- **Goal.** When the master bedroom opens, the Guests win if their board holds at least twice the Greedy board's points (`LITE_GUEST_FACTOR`). Showing out every Lockpicker still wins at once, now with a victory lap that opens every door left.
- **House.** 13 doors: one whole photo per floor plus one empty door; on floors 4 and 5 the photo is cut in half behind two doors. Two photos in the master bedroom.
- **Daily choice.** At the door of the day, turn a key or hold your keys (you find an extra one that night). The reveal shows who turned which key, and who held.
- **Tell the table.** On any locked door by day, say "something inside" (optionally "needs a Star") or "looks empty". Each door card lists who said what; bot claims show there too.
- **Cut:** golden keys, streaks and the goal bar's extra band.
- **Fixes:** floor signs and teasers no longer reveal empty doors; kicking the last Lockpicker ends the game; disconnected players no longer stall a phase; idle parties are forgotten after 45 minutes (10 once over); 4 players minimum; the Butler may guard the master bedroom every night; a kicked player's browser (and address, off this computer) can't rejoin; messages, joins and image fetches are rate limited.
- **Balance (bots, 300 games):** Lockpickers win 49% at 4 players, 49% at 6, 58% at 9, 41% at 13. Games run about 6 to 8 days. A Lockpicker starts with 2 lockpicks (3 when alone in a party of 6 or 7).
- **Still to do before real photos:** real age verification and accounts.

## Floating chat (2026-12-06)

The chat now floats over every screen (lobby, game, end) instead of sitting at the bottom of the side panel.
- Fold it with "–" into a bubble that shows an unread badge and a peek at the latest message.
- Each tab shows its own unread count. Open or folded is remembered per device.
- It opens by default on wide screens and starts folded on phones, where it opens as a bottom sheet.
- Drag the corner to resize it on desktop. The side panel gets extra bottom room so nothing hides behind it.

Then swapped, at the user's request: during the game on a wide screen the chat is docked in the wide strip under the
house (always open; drag its top edge to make it taller), and the photo board floats in the bottom-right corner and
folds into a pill that counts new photos. The board stays because it shows things the living-room cork board doesn't:
your own pocket photos, comment counts, and (for the host) who is looking at what, while you're on the house view.
On phones and narrow windows (under 1100px) the chat stays a floating bubble/sheet and the board stays in the page.

## Putting it online (Render)

`render.yaml` describes one free Render Web Service. Render runs `npm ci --include=dev && npm run build`, then
`npm start`; the Node server serves the built game, the photos and the live connection from the same address, on the
port Render gives it (`PORT`). `TRUST_PROXY=1` makes rate limits and bans use the player's real address instead of
Render's proxy. Every push to `main` redeploys. On the free plan the server sleeps when idle, the first visit takes about
a minute to wake it, and games in progress are lost when it sleeps or redeploys.

## Phase clocks and tips (2026-12-06)

Quick party phases have clocks again and move on by themselves when the clock runs out (or sooner, once everyone is
done): night 60s, morning 150s, door of the day 45s, plan 75s at normal pace (a quarter of that on "Fast test"). There
is still no limit on the number of days. Each phase also pops up a short role-specific "Your move" tip; "Turn tips off"
on the card or the Tips button in the top bar switches them off (remembered per device). Photo comments sit in a
fixed-height box that scrolls.

## Host photo uploads (2026-12-06)

In the lobby the host (not a guest-led party) gets a "Your photos" panel: pick a tier (★ to ★★★★★★), then drop
photos in or tap to choose. Each photo shows as a thumbnail under its tier, with a menu to move it to another tier and
a × to remove it. The house rebuilds around the photos: one door per photo on each floor (in the quick party up to 6
per floor, floors 4 and 5 cut one photo in half, the master bedroom takes up to 10), plus the empty doors. A tier with
no photos keeps one placeholder so every floor has something. At the start the photos are shuffled into their floor's
doors, and empty doors tease a slice of another photo from the same tier.

Uploads go to `POST /upload/<party>/<host image key>?tier=N` (15 MB each, 60 per party). The server turns each into a
1200×900 picture (the whole photo over a blurred copy of itself, EXIF dropped) and keeps it in memory only; it is
dropped when the host removes it or the party is cleaned up. Nothing is written to disk.

Wrong show-outs (same day): showing out an innocent guest lets the Lockpickers empty the door closest to opening and
gives each a lockpick; one more wrong show-out than there are Lockpickers and the Lockpickers win. Minimum 5 players.

## Steeper tiers, trade-ins and pause (2026-12-07)

- Quick-party locks grow steeply by tier: `LITE_LOCK_SHARE` (keyholes per honest player, 0.4 on ★ up to 2.1 on the master bedroom), `LITE_PICKY` picky keyholes (1 → 5) and `LITE_FLOOR_POINTS` (1, 2, 4, 6, 9, 15) in `shared/types.ts`.
- Reasons to clear the lower tiers: locks on floors 2 to 5 carry one jammed keyhole (⛓) per tier below. Keys can't turn it (lockpicks can force it); it clicks free when that tier is found. Finding a tier also shows the party one picky keyhole on each door of the floor above and gives everyone a key (`Game.updateTiers`).
- Trade-ins: by day, any guest puts 2 whole board photos (below ★★★★★) to a vote. A majority yes takes them off the board and the host gets a pop-up to upload a brand-new photo one tier above the higher one, or use a spare upload or a placeholder (filled by itself after `TRADE_HOST_SECONDS`; at once in bot-hosted parties). The new photo counts as finding its tier. One trade a day. The rules are pinned on the photo board and in the vote panels (`client/src/Trade.tsx`).
- Pause: the host's Pause timer button, or a vote by most of the people still at the party (bots don't count). The same goes for resuming.
- Simulated (bots, 150 games): about 8 days a game instead of 6; Guests win 73% / 45% / 55% at 5 / 9 / 13 players; about 0.6 trade-ins a game.

## Server view log and party-leader moderation (2026-12-07)

- **Views counted on the server.** The host's view log has a new "Sent" column: how many times the server handed that
  player a full-size copy of the photo. It doesn't depend on the player's browser, so a changed browser can't skip it. A
  red number means the full photo was fetched without the viewer being opened. Board thumbnails are now small copies
  (`&s=1`, 420px wide, same watermark) and don't count, so the full photo only travels when someone opens it.
- **Guest-led parties have a moderator.** The guest who started the party (bot homeowner) gets a "Manage party" button in
  the top bar to remove a player at any time, and can pull a photo they can see (on the board or in their own pocket)
  from its door card. They can't pull anything behind a locked door, can't remove themselves, and still see only a
  player's view: no roles, no view log.

## Third review fixes (2026-12-07)

- **Removals are quiet.** When the host or the party leader removes a player mid-game, nobody is told their role, it is not a wrong guess, and it is never a catch: if no Lockpicker is left afterwards the party ends and the boards are counted, with no victory lap. Removing someone on the "play greedy?" screen just frees the seat.
- **Lobby chat.** On a wide screen the chat sits in the bottom-left of the room picture, so it never covers the setup panel or the start button. On narrow screens the panel gets room to scroll clear of it.
- **Phones.** The top bar and the banner wrap, and the house keeps a readable size and pans sideways.
- **Trade-ins pay.** The new photo is worth every point given up plus its tier's points (`TRADE_BONUS`), the vote card shows that number, and a trade-in photo is pinned: Lockpickers can't lift it. Bots (600 games): Guests win 72%, 78%, 53% and 59% at 5, 7, 9 and 13 players, about the same as with trade-ins switched off, with a bigger guest board.

## Host's Greedy board and a door in every doorway (2026-12-07)

- **The host sees stolen photos.** The host's photo board lists photos on the Greedy board with a dashed red frame and a "🕵 n stolen" count. The host can open them, read the Greedies' comments and see who is looking, like any other photo. A favourite picked on a stolen photo is announced in the Greedy Chat only, so it doesn't name a Greedy to the room.
- **A door in every doorway.** The quick-party house fills each floor's painted doorways (3, 3, 3, 4, 3, then the master bedroom) with empty doors: 17 doors by default instead of 13. Bots (400 games): Guests win 71%, 74%, 52% and 54% at 5, 7, 9 and 13 players; games run about half a day longer.

## Rounds that move on, and "What you can do" (2026-12-07)

- **A phase moves on when everyone has chosen, or when its clock runs out.** Voting for the door of the day, voting at the front door (for someone or for Nobody) and a Lockpicker's pick or lift now count as that player's choice, the same as a peek, a stay, a turned key or a hold. The Ready button stays as "Skip my vote".
- **What you can do.** The top of the side panel lists every action your role has in the current phase (peek, stay, guard, pick a lock, lift, tell the table, vote, turn or hold, trade-in, give a key, comment), with a tick on what you have done and a reason next to anything you can't do right now. It also covers players on the porch.

## Opening walkthrough (2026-12-07)

- After the role card, a 7-stop tour puts a spotlight on the real screen and says, for your role, what you can do there and how: the "What you can do" list, the house, the banner and clock, your keys, the chat, the photo board and your role card. Back, Next and "Skip the tour" on every stop; Esc closes it.
- The main menu has a "Start with the walkthrough" tick box. It is on for a first play and turns itself off once the tour has been seen; tick it again any time. "How to play" in the top bar replays the tour mid-game.
- Night 1 is held, with no clock, until every connected player has closed their role card and finished or skipped the walkthrough. A banner names who the game is waiting for. The host (or the party leader in a hostless party) can press "Start now", and the hold gives up on its own after 5 minutes (`BRIEFING_MAX_SECONDS`).

## Playtest round (2026-12-07)

- **Invited players.** A link with `?code=ABCD` opens a welcome pop-up: what the game is, and the four numbered steps to join. After it closes, a pinned banner shows the current step (1 of 3) and updates as the player goes, with "Show all steps" to reopen the pop-up. The hosting options are hidden behind "I want to host or start my own party instead".
- **First night chat.** The main chat is open on night 1 so new players can ask questions. From night 2 it is quiet at night as before.
- **Clocks.** Quick party phases are longer: night 3:00, morning 3:00, door of the day 2:30, front-door vote 2:30. A phase still ends early once everyone has chosen.
- **No day limit.** A quick party runs until the master bedroom opens or no locked photo room is left.
- **Pop-ups.** A pop-up opens for each vote (door of the day, front door, trade-in) and for the key turn at the door of the day, with a button that scrolls to the place and makes it glow.
- **Gags and thefts.** The gag picture jumps out for everyone when the door of the day opens on an empty room. A room a Greedy emptied is announced as "A photo was stolen!".
- **Host.** The living room shows a second cork board with the Greedy board. "Looking now" marks photos that are on the Greedy board.
- **Walkthrough.** A new stop explains scouting by peeking, telling the table, and asking the Locksmith which keys a lock needs.
- **Phones.** A jump bar at the bottom (House, To do, Keys, Photos, My role). The actions and keys sit right under the house, the top bar is one scrolling row, and tips and pop-ups sit above the jump bar.
- **Staying up.** The server logs an unexpected error instead of exiting, open tabs send a small request every 4 minutes so the free Render plan does not put the server to sleep, a finished party stays open until nobody has been connected for 45 minutes, and a player whose party was lost to a restart is told so.
- **Side panel.** The order is now what you can do, the phase's own panel, your keys, then the role card. The long role rules, the optional actions and the trade-in rules start folded.
- **Lock sizes** already scale with the party: keyholes per floor are 0.4, 0.6, 0.85, 1.15, 1.5 and 2.1 times the number of honest players (`LITE_LOCK_SHARE`). Small parties are eased further: locks are 30% smaller with 4 or fewer honest players, 20% with 5 and 10% with 6. A 5-player party (4 honest) now faces 2, 2, 2, 3, 4 and 6 keyholes by floor instead of 2, 2, 3, 5, 6 and 8.
- **Keys per day (host setting).** In the lobby's Pace panel the host can let each player turn up to 2 or 3 keys at the door of the day instead of 1. The key panel then offers "Turn another?" and Done, and the walkthrough, actions list and key pop-up say so.
- **Living room by day.** In a quick party everyone is moved to the living room for the morning, the door of the day and the front-door vote, where chat shows as speech bubbles over heads. The House tab is one tap away for telling the table what you peeked.
- **Living room desk.** By day in a quick party, a column beside the living room holds everything a guest does: a sign with what is going on, what to do and who the party is waiting for, then "Share what you peeked" (door chooser plus Tell the table), the door-of-the-day vote, the key turn, and the front-door vote. During the front-door vote you can also tap a guest in the room to vote for them, and votes show as a badge over their head. While the desk is showing, the side panel leaves these panels out. The host and porch players see the sign inside the room.

## Second playtest round (2026-12-07)

- **Role button.** Your role sits in the top right of every screen. Tap it for what you can do right now, a "Show me" button that takes you to the place and makes it glow, "Replay the walkthrough", and the full rules. It glows when a new phase starts. The floating "Your move" tip and the side-panel role card (quick party) are gone.
- **Stolen stamp.** A morning card about a stolen or lifted photo shows that photo's heaviest blur with a red STOLEN stamp.
- **Butler guards a floor.** In a quick party the Butler guards a whole floor (every door on it) or the photo board, chosen in a "Stand guard tonight" box that always shows what is guarded. Not the same floor two nights running, except the top floor.
- **Got it means got it.** Pressing "Got it" on a vote, key or welcome pop-up stops that kind of pop-up from opening again in that browser. "Show me" only closes the current one. The role button still has everything.
- **Phone house and living room.** On screens up to 760px wide the house is one floor at a time: floor tabs across the top, then big door cards with the door art, name, lock meter and "Tap to peek". It opens on the door of the day's floor, or the lowest floor with a locked door. The living room is a grid of guests with their latest line under them and the day's desk below; tap a guest to vote them out. The chat button is amber, labelled "Chat", and glows when there are unread lines. No new art is needed.
- **Welcome without a link.** Opening the site with no party code also shows a welcome pop-up on the first visit: what the game is, then how to get started (join with a code, start a party with friends, play alone with bots, or host). A step banner follows on that first visit. Afterwards a "New here? How to play and join" link under the title reopens it.

## Crack the Code (2026-12-22)

A code-guessing game for the same rooms, at `/code.html` (http://localhost:5173/code.html in development).
- One player picks a secret code from the anatomy charts: Body, Breast, Vulva and Penis, 3 letters each or 4 with the optional one. Each letter is a square of a 5×5 chart, described in words and with the chart page's own colour drawing (`client/src/code/chartArt.ts`, the chart page's drawing code unchanged). The black silhouette in `shared/figure.ts` is only the code holder's preview and the clue.
- The chart page is part of the game (`client/public/charts.html`). "Open the body charts" in step 1 shows it to the code holder in a pop-up, opened on the letters picked so far, and its "Send to the game" button fills the code in and closes it. The page and the game talk with `postMessage` (`chart-ready`, `chart-show`, `chart-code`).
- Under each letter box, for the code holder and for everyone guessing, is the picture of the square picked for it.
- The code holder can paste what the chart page copies ("Copy full code", or one chart's code) and the squares fill in (`readChartCode` in `shared/code.ts`). The 4th letter is on by default; a pasted code with no 4th letters turns it off.
- The room makes one guess per round. Everyone votes on each letter, live, and the letter with the most votes goes in (a tie goes to the letter voted for first; a place with no votes gets a random letter that still fits). A round ends when its timer runs out, or 5 seconds after everyone has a letter in every place (at once if they all press Done). Getting the whole code right wins for the room.
- Marks work as in Wordle in both games: green is a right letter, yellow is a letter that is in the code but in another place, grey is not in the code. The host also picks an extra hint for wrong letters: "Warmer or colder" (the default) shows how many squares away the right one is, "Row and column hints" marks the same row or column, or "No extra hints". Squares the clues rule out are crossed off.
- Guess the word: instead of their own code, the host can have the computer pick a five-letter word (`server/words.ts`). Nobody knows it, so the host votes with the room on a keyboard. Or the host types their own real word and watches the room guess it. Each vote is a whole word and must be in the dictionary (`server/dictionary.ts`); the word with the most votes is the guess.
- An animated GIF or WebP prize keeps moving for the winners, with their name put into every frame of their copy, in the same place each time so it sits still (up to 60 frames, shrunk to fit 480 pixels; covers, thumbnails and the blurred version use its first frame).
- The prize can be the actual photo or only a blurred version. The room has one chat. It also shows beside an open prize, and a message sent from there is marked as a comment with that photo's thumbnail. The chat has emojis, and one sent on its own shows large.
- On a phone (760 px and narrower) the room shows one part at a time, chosen from a bar at the bottom: Game, Chat, Here and Prize. The round and timer stay pinned at the top, past guesses sit above the picker, and a "Type with my keyboard" button opens the phone's own keyboard.
- Someone who has been away for 3 minutes (`AWAY_KICK_MS`) is taken off the list. They are not blocked and can join again. An away host is handed over after a minute instead.
- When the timer runs out the round always closes; with no votes a random guess is made, so a game can't get stuck. An empty room waits.
- Someone who dropped out can join again under the same name and gets their seat back. A host who leaves, or is gone for a minute, is replaced by a volunteer or anyone present.
- A player whose own pick was right where the room's guess was wrong gets a private note after the round.
- Text faces such as `:)` and `<3` become emojis in chat.
- Word game: `server/dictionary.ts` has an extra list of slang and adult words, and the host can allow any other five-letter word for the room.
- A room link opens a join screen with only the age box, name, look and a Join button.
- The host picks the music: Quiz show, Dungeon, Club night or Boss fight (all original, in `client/src/code/music.ts`).
- After a game, players can ask to host next. The host hands over to one of them or picks at random. Only the current host can remove people.
- The suggested number of rounds depends on the clues (`suggestRounds` in `shared/code.ts`). The code holder can change it and the timer, and add a round or 30 seconds during the game.
- Silhouettes: the locked photo can show as a black and white silhouette instead of a blur (`server/silhouette.ts`), found automatically, and the code holder can give the room one silhouette as a clue: a figure made from the Body letters (`shared/figure.ts`), or a shape they trace over their photo (`client/src/code/DrawShape.tsx`).
- Optional photo prize: hidden until the code is cracked, then given to everyone who was guessing. Each winner's copy stays blurred until they click to claim it, and is only clear while they have it open, with their name across it. The owner sees live who is viewing it, who has seen it and who hasn't claimed it, and can take it back. Photos live in memory only.
- After a game the same player goes again or hands the code to someone else. "Practise alone" plays against a random code with a placeholder photo.
- A how-to-play pop-up (`client/src/code/HowTo.tsx`) opens the first time someone hosts or guesses, with a version for each, and from the How to play button after that.
- Sound effects are made in the browser from simple tones (`client/src/code/sound.ts`), with a Sound on/off button in the top bar. The thinking music is an original tune made the same way (`client/src/code/music.ts`), with its own button.
- The person's outline is found in the photo owner's own browser (`client/src/code/cutout.ts`, MediaPipe with Google's selfie multiclass model, Apache 2.0). Only the outline is sent to the server. It makes the black and white cover (which the owner can also draw), and "Trace it for me" uses it to start a drawn clue. If it can't load or finds nobody, the photo stays blurred unless the owner draws the silhouette.
- Lines drawn for the clue are smoothed as they are drawn (`client/src/code/smooth.ts`); a slider sets how much.
- Files: `shared/code.ts` (charts, clues, message shapes), `server/code.ts` (rooms), `client/src/code/` (screens). It has its own Socket.IO namespace, `/crack`, and shares only the photo code with the house party.

## Stratehoe (`/stratehoe.html`)

The third game: one defender, or a team of up to five, against one to five attackers on a square board laid over pictures. Attackers act as one army, march in from above the top row and work their way down, uncovering the pictures tile by tile; the defence hides units and traps and takes land back. There is a practice game against the computer on either side.

- `shared/strat/` holds the rules, with no knowledge of screens or sockets: `board`, `points`, `movement`, `combat`, `structures`, `traps`, `territory`, `prep`, `engine` (the referee), `layout` (where photos lie) and `view` (what each side may see).
- `shared/strat/config.ts` holds **every balance number**. The ones not decided yet are marked PROVISIONAL. A host can also try different points, budget, land share and round limit in one room, under "Balance numbers".
- `server/strat/` runs the rooms (`room.ts`, `index.ts`), makes the covered picture (`picture.ts`) and plays the computer's side (`bots.ts`).
- `client/src/strat/` is the screens. All unit and structure art is in `Pieces.tsx`, and the countryside is `client/public/art/strat_land.webp`, drawn by `node tools/strat_land.ts`. Both are stand-ins for painted art.

`npm test` checks the rules and plays over real connections. `npm run simulate:strat 100` plays the computer against itself at every board size, for balance; add for example `defenderAp=5 share=50` to try other numbers, or `teams` for equal teams.

### Photos

Each defender can add up to 6 photos, 15 on a board. While setting up, defenders drag each photo's frame to any place, and size it by its corners (which keep its shape) or edges, snapping to whole tiles or, with that off, to quarter tiles. A photo can be cropped to any part or shape, and inside its frame it can be zoomed, slid, rotated to any angle, mirrored, or shown whole with soft bars. They may overlap, in an order the defenders choose. Gaps show a built-in picture. A defender who leaves takes their photos with them.

Animated GIFs and WebPs keep moving (the first 60 frames, at up to 480 pixels). When the battle starts, `server/strat/film.ts` makes one looping film of the board from them, at most 500 pixels wide and 40 frames. Players get it as strips, one for each row of the board, with every tile they may not see painted over in every frame and their name across the rest. Until it is ready, a few seconds, the first frame shows. After an attackers' win, a moving photo also moves when it is opened.

### Loading ahead

When the battle starts, each attacker's browser fetches the whole board in the background, with their name on it and locked tile by tile (`server/strat/sealed.ts`, AES-GCM). Winning a tile hands over that tile's key, so it shows at once with nothing more to fetch. Every tile is padded to the same length, so the locked copy says nothing about what is under it. During the battle the server also makes the blurred picture and the winners' copies of the photos. After a win browsers fetch those locked too, and get each key when that photo is opened. Until a locked copy has arrived, or on a page without https, pictures are fetched as they are needed. Moving tiles show their first frame at once and start moving when their strip arrives.

### Tutorial

`HowTo.tsx` is a ten-page tutorial with a small board for each unit and rule, using the room's own numbers. It opens the first time someone plays each side, and from "How to play" on the front page and in the room.

### Hidden information

Attackers are never sent traps, units or the flag until they are uncovered or show themselves, nor the defence's points, or how many photos there are and where they lie. Main and team chat share one window: `/t` or the Team button talks to your side only, `/m` or Main to everyone, and team lines are marked `<TEAM>`. The same chat shows beside a photo an attacker has opened after a win. What they say there carries a thumbnail of that photo alone, even where another lies over it: clear for the defenders, blurred for the winners, whose copy is only clear while it is open, and a plain frame for watchers. Neither side is sent the other's team lines. A hidden move sends them no message at all. Covered tiles are painted out of the picture on the server before it is sent.

### Assumptions to confirm

- Ranks: Knight 3, Archer 2, Scout 1, Bomber 0. Equal ranks both fall, and an arrow that equals its target's rank still fells it. A weaker arrow wounds, and the next arrow from anyone brings the target down, so a Knight takes two. A tower adds 1 when attacked.
- Movement goes up, down, left and right only. One tap sends a unit any distance in a straight line that its points can pay for, tile by tile. It stops early at a hidden enemy or a trap, and an attacker also stops when something is uncovered. The points for the rest of the way are kept. Arrows also go diagonally. Walls stop arrows, except from a tower, which shoots and sees over them. Units and scenery never do.
- Each time a unit fights or shoots in a turn, its next attack that turn costs 1 more (`cost.again`): 1, then 2, then 3. That goes for both sides, and for storming an enemy in plain sight. Walking into someone hidden costs only the step.
- A trap destroys any attacker. Scouts take land but can't start a fight, and one that walks into a hidden enemy is lost.
- A Bomber that walks into an enemy, seen or hidden, goes off and both are lost. An enemy that attacks it first, by hand or with an arrow, brings it down unhurt.
- Bombers can take land like other units. A blast leaves the tile with its owner.
- Attackers see walls and towers once the battle starts. A defender's unit shows itself when it fights and is hidden again when it moves. The defender sees every attacker.
- Attackers win on holding 40% of the board or reaching the defence's flag, and see the whole picture. The defence wins after 18 rounds, or when no attacker is left.
- The flag is free, must be planted on an empty tile below the top row, and never moves. Any attacker who steps onto it wins; seeing it is not enough, and it can't be shot. A defence that runs out of time gets one planted for it.
- A Scout finds hidden units, traps and the flag in the eight tiles around it, and an attacking Archer the units and the flag within its range. A unit stays in sight until it moves. A trap shows only while a Scout is beside it. The defence is told what has been found.
- The attackers get 2 action points for each 1 the defence gets (`POINTS_RATIO`).
- The host can end the game at any time. Before the battle everyone goes back to the room; during it the battle stops with no winner.
- Taking a tile back costs the defence 2 points from afar, or 1 by moving a unit onto it.
- Both sides set up at the same time, unseen by each other. Attackers start off the board, so the whole picture begins covered. They pick their army from a budget of their own and set it up in two camp rows above it, unseen by the defence until the battle, and each unit marches in at the top of its own column for the cost of a step. Shifting along the camp costs 1. The defence must leave that row empty while setting up (`landingRows`), but can move there afterwards.
- The board is 12 to 20 tiles wide depending on the number of attackers. A host can pick 8 to 24, and the armies and points are scaled to match.
- When the attackers win, the board is cleared and they get the image blurred, with the photos numbered. Each opens the photos one at a time, cropped and turned as the defender left them, with their name on it. The server only sends a clear photo while that player is marked as having it open, so the defenders always see who is looking at which one, and who has opened it before. A board with no photos shows its built-in picture clearly.
- Team vs team: up to five on each side. Defenders share one army, one budget and their action points, just as attackers do. Each extra defender adds 2 points to the attack and 1 to the defence (`EXTRA_DEFENDER`), and shares the same budget.
- Everyone but the person who opens the room starts as a watcher. They ask to attack or defend, and the host lets them in or not, in the room or during a battle but not after it has ended. Watchers see what the attackers see during a battle and nobody's setup before it, can't read team chat, and get none of the photos after a win. Someone who has played in a battle can only return to the same side of it. Up to 10 can watch.
- When a side has several players, each unit shows the face of whoever last used it to both sides, with their name for that side's latest turn, and the history names them too. Attackers are told this about a defender's unit only if they saw it act.
- Defenders on a team see each other's photos in full, with the viewer's name across them.
- A player away for 20 seconds hands their points to the team. Anyone away for 5 minutes leaves the room, and the battle ends if that leaves a side empty. Rooms are kept in memory, so a server restart ends them.
