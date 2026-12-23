// Crack the Code: one player sets a code from the anatomy charts, the rest of the room guesses it together.
// The code and the clear photo stay on the server until the room has earned them.
import { randomBytes, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Server, Socket } from 'socket.io';
import { AVATARS, type Avatar } from '../shared/types.ts';
import {
  CHART_IDS,
  CLUES,
  LETTERS,
  MAX_ROUNDS,
  MIN_ROUNDS,
  markGuess,
  ALPHABET,
  hintsOf,
  hostPlays,
  WORD_LENGTH,
  lettersOf,
  slotsOf,
  stillPossible,
  suggestRounds,
  TIMERS,
  TRACKS,
  withEmojis,
  type Track,
  validCode,
  type Clues,
  type CodeGuess,
  type CodeMsg,
  type CodeSettings,
  type CodeView,
  type PrizeWinner,
  type Voter,
} from '../shared/code.ts';
import { acceptUpload, blurredImage, dropUpload, hasMotion, motionImage, teaserImage, uploadThumb, viewImage, type PhotoSource } from './photos.ts';
import type { RoomSource } from './online.ts';
import { isWord } from './dictionary.ts';
import { WORDS } from './words.ts';
import { codeSilhouette, drawnSilhouette, readShape, shapeSilhouette, silhouetteSource, type Shape } from './silhouette.ts';

/** A host who has been disconnected this long is replaced. */
const HOST_AWAY_MS = 60_000;
/** Someone away this long is taken off the list. They can come back in with the room link. */
const AWAY_KICK_MS = Number(process.env.AWAY_KICK_MS) || 3 * 60_000;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_MEMBERS = 40;
/** Won photos kept per room. The oldest goes first, so one room can't fill the server's memory. */
const MAX_PRIZES = 8;
/** A dropped connection holds the round this long before everyone else's clues are shown without them. */
const AWAY_GRACE_MS = 20_000;
/** Once everyone has voted, this long to change a slip before the round closes. */
const CLOSING_SECONDS = 5;
const EMPTY_ROOM_MS = 45 * 60_000;

const key = (prefix: string) => prefix + randomBytes(12).toString('hex');

interface Member {
  id: string;
  token: string;
  imgKey: string;
  name: string;
  avatar: Avatar;
  device: string | null;
  connected: boolean;
  awaySince: number;
}
interface Ballot {
  letters: (string | null)[];
  /** when each vote was cast, as a running number: in a tie, the letter that got a vote first wins */
  at: number[];
  done: boolean;
}
interface Photo {
  id: string;
  src: PhotoSource;
  ownerId: string;
  from: string;
  /** a small copy to make silhouettes from; practice photos have none */
  small?: Buffer;
  silhouette?: Promise<Buffer>;
  /** the person's outline, found in the owner's browser */
  outline?: Shape;
  /** counts new outlines, so browsers fetch the changed picture */
  redrawn?: number;
}
interface Prize extends Photo {
  winners: Set<string>;
  /** winners who have claimed it, by member id. Until then their copy stays blurred. */
  claimed: Map<string, Voter>;
  /** member ids with the full photo on screen right now */
  viewing: Set<string>;
  blurred: boolean;
}

export class CodeRoom {
  readonly code: string;
  readonly solo: boolean;
  members: Member[] = [];
  ownerId = '';
  /** null only in solo play, where the computer holds the code */
  keeperId: string | null = null;
  phase: CodeView['phase'] = 'lobby';
  settings: CodeSettings = { charts: ['body'], fourth: true, clues: 'steps', rounds: null, timer: 90, tease: true, cover: 'blur', clue: 'none', mystery: false, ownWord: false, reward: 'clear', music: 'quiz' };
  rounds = 0;
  round = 1;
  secret = '';
  guesses: CodeGuess[] = [];
  won: boolean | null = null;
  ballots = new Map<string, Ballot>();
  /** when the round closes, or null while no timer is running */
  endsAt: number | null = null;
  /** Everyone has voted and the last few seconds are running; `until` is when the timer would have ended. */
  private closing: { until: number | null } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private voteNo = 0;
  /** called when the clock moves the game on, so everyone gets the news */
  onTimer: () => void = () => {};
  codeShown = false;
  /** a fresh name for each game's body silhouette, so browsers never show an old one */
  figureId = '';
  private figureImage: Promise<Buffer> | null = null;
  photo: Photo | null = null;
  /** A silhouette the owner drew over their photo, shown to the room as a clue. The id changes on every save. */
  drawnClue: { id: string; image: Buffer; ownerId: string } | null = null;
  photoShown = false;
  prizes: Prize[] = [];
  chat: CodeView['chat'] = [];
  banned = new Set<string>();
  /** member ids the host removed, to tell them so; anyone else who loses their seat simply left */
  kicked = new Set<string>();
  /** who had a letter right last round when the room's guess didn't */
  private outvoted = new Map<string, { slot: number; letter: string }[]>();
  /** word game: words the host allowed on top of the dictionary */
  allowed = new Set<string>();
  /** people who asked to host the next game */
  volunteers = new Set<string>();
  uploading = false;
  emptySince: number | null = null;
  private chatId = 0;

  constructor(code: string, solo: boolean) {
    this.code = code;
    this.solo = solo;
  }

  member(id: string | null | undefined) {
    return this.members.find((m) => m.id === id);
  }
  guessers() {
    // when the computer picked the word nobody knows it, so the host guesses too
    return this.members.filter((m) => hostPlays(this.settings) || m.id !== this.keeperId);
  }
  get slots() {
    return slotsOf(this.settings);
  }
  get suggested() {
    return suggestRounds(this.settings);
  }
  say(text: string, by: Member | null = null, photo?: string) {
    this.chat.push({ id: ++this.chatId, name: by?.name ?? '', avatar: by?.avatar ?? null, text, by: by?.id ?? null, ...(photo ? { photo } : {}) });
    if (this.chat.length > 150) this.chat.shift();
  }

  add(name: string, avatar: unknown, device: string | null): Member | string {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 18);
    if (!clean) return 'Type your name first.';
    if (device && this.banned.has(device)) return 'You were removed from this room.';
    if (this.members.length >= MAX_MEMBERS) return 'This room is full.';
    const same = this.members.find((m) => m.name.toLowerCase() === clean.toLowerCase());
    if (same?.connected) return 'Someone here already has that name.';
    if (same) {
      // they dropped out and came back: they get their old seat, with their photos and prizes
      same.connected = true;
      same.device = device ?? same.device;
      this.say(`${same.name} is back.`);
      return same;
    }
    const m: Member = {
      id: key('m'),
      token: key('t'),
      imgKey: key('k'),
      name: clean,
      avatar: AVATARS.includes(avatar as Avatar) ? (avatar as Avatar) : AVATARS[0],
      device,
      connected: true,
      awaySince: 0,
    };
    this.members.push(m);
    if (!this.ownerId) {
      this.ownerId = m.id;
      if (!this.solo) this.keeperId = m.id;
    } else this.say(`${m.name} joined.`);
    return m;
  }

  startSolo() {
    this.settings = { charts: ['body'], fourth: true, clues: 'steps', rounds: null, timer: 0, tease: true, cover: 'blur', clue: 'none', mystery: false, ownWord: false, reward: 'clear', music: 'quiz' };
    this.dropPhoto();
    this.photo = { id: key('p'), src: { kind: 'fake', tier: randomInt(1, 7), variant: randomInt(0, 6) }, ownerId: '', from: 'the computer' };
    this.begin(this.slots.map(() => LETTERS[randomInt(LETTERS.length)]).join(''));
  }
  private begin(secret: string) {
    this.secret = secret;
    this.rounds = this.settings.rounds ?? this.suggested;
    this.round = 1;
    this.guesses = [];
    this.won = null;
    this.codeShown = false;
    this.photoShown = false;
    this.figureId = this.settings.clue === 'figure' && this.settings.charts.includes('body') && !this.settings.mystery ? key('p') : '';
    this.figureImage = null;
    this.outvoted = new Map();
    this.volunteers.clear();
    this.phase = 'play';
    this.openRound();
    this.warmPrize();
    this.say(`${this.settings.mystery ? 'The word is picked' : 'The code is set'}. ${this.rounds} round${this.rounds === 1 ? '' : 's'} to crack it.`);
  }

  private clock(seconds: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.endsAt = null;
    if (!seconds) return;
    this.endsAt = Date.now() + seconds * 1000;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.endsAt = null;
      // time is up: the room's guess is made from whatever votes are in. With none, a random guess is made so the game can't get stuck.
      // An empty room waits instead.
      if (this.phase === 'play' && (this.ballots.size || this.guessers().some((m) => m.connected))) this.closeRound();
      this.onTimer();
    }, seconds * 1000);
    this.timer.unref();
  }
  private openRound() {
    this.closing = null;
    this.ballots.clear();
    this.clock(this.settings.timer);
  }

  /** Votes for each place: letter -> the people behind it, and when its first vote came in. */
  private tally() {
    return this.slots.map((_, i) => {
      const votes = new Map<string, { who: Voter[]; first: number }>();
      for (const [id, b] of this.ballots) {
        const l = b.letters[i];
        const who = this.member(id);
        if (!l || !who) continue;
        const v = votes.get(l) ?? { who: [], first: Infinity };
        v.who.push({ name: who.name, avatar: who.avatar });
        v.first = Math.min(v.first, b.at[i]);
        votes.set(l, v);
      }
      return votes;
    });
  }
  /** Word game: the whole word with the most votes. A tie goes to the word voted for first. */
  private wordVotes() {
    const words = new Map<string, { n: number; first: number }>();
    for (const b of this.ballots.values()) {
      const w = b.letters.join('');
      const v = words.get(w) ?? { n: 0, first: Infinity };
      words.set(w, { n: v.n + 1, first: Math.min(v.first, ...b.at) });
    }
    return words;
  }
  private leadingWord() {
    return [...this.wordVotes()].sort(([, a], [, b]) => b.n - a.n || a.first - b.first)[0]?.[0] ?? null;
  }
  /** The letter with the most votes in each place. A tie goes to the letter that got its first vote earliest. */
  private leading(): (string | null)[] {
    if (this.settings.mystery) return [...(this.leadingWord() ?? '')].concat(this.slots.map(() => '')).slice(0, this.slots.length).map((l) => l || null);
    return this.tally().map((votes) => [...votes].sort(([, a], [, b]) => b.who.length - a.who.length || a.first - b.first)[0]?.[0] ?? null);
  }

  /** A vote is in once every place has a letter, or its player says they're done. */
  private hasVoted(id: string) {
    const b = this.ballots.get(id);
    return !!b && (b.done || b.letters.every(Boolean));
  }
  /** Close the round once everyone still here has voted, with a few seconds to change a slip unless all said they're done. */
  checkRound() {
    if (this.phase !== 'play' || (!this.ballots.size && !this.closing)) return;
    const here = this.guessers().filter((m) => m.connected || Date.now() - m.awaySince < AWAY_GRACE_MS);
    if (this.ballots.size && here.every((m) => this.ballots.get(m.id)?.done)) return this.closeRound();
    const allIn = here.every((m) => this.hasVoted(m.id));
    if (allIn && !this.closing) {
      this.closing = { until: this.endsAt };
      if (this.endsAt === null || this.endsAt - Date.now() > CLOSING_SECONDS * 1000) this.clock(CLOSING_SECONDS);
    } else if (!allIn && this.closing) {
      // someone took a letter back or just joined, so the round's own timer carries on
      const { until } = this.closing;
      this.closing = null;
      this.clock(until === null ? 0 : Math.max(1, (until - Date.now()) / 1000));
    }
  }
  /** Count the votes, make the room's one guess and show its clues. */
  private closeRound() {
    const tally = this.tally();
    // a place nobody voted on gets a random letter that still fits the clues; with no votes the word game tries a random word
    const letters = this.settings.mystery
      ? (this.leadingWord() ?? WORDS[randomInt(WORDS.length)])
      : this.leading()
          .map((l, i) => {
            if (l) return l;
            const open = stillPossible(i, this.guesses, lettersOf(this.settings));
            return open[randomInt(open.length)];
          })
          .join('');
    // quietly tell anyone whose own pick was right where the room's was wrong
    this.outvoted = new Map();
    for (const [id, b] of this.ballots) {
      const mine = [...this.secret].flatMap((l, i) => (b.letters[i] === l && letters[i] !== l ? [{ slot: i, letter: l }] : []));
      if (mine.length) this.outvoted.set(id, mine);
    }
    const forWord = this.settings.mystery ? (this.wordVotes().get(letters)?.n ?? 0) : null;
    const votes = [...letters].map((l, i) => forWord ?? tally[i].get(l)?.who.length ?? 0);
    this.guesses.push({ round: this.round, letters, marks: markGuess(letters, this.secret), ...hintsOf(letters, this.secret, this.settings), votes });
    if (letters === this.secret) {
      this.finish(true);
      this.codeShown = true;
      this.say(this.settings.mystery ? `The word was ${this.secret}. You got it!` : 'The code is cracked!');
      this.awardPhoto();
    } else if (this.round >= this.rounds) {
      this.finish(false);
      this.say(this.settings.mystery ? 'Out of rounds. The word stays secret.' : 'Out of rounds. The code holds.');
    } else {
      this.round++;
      this.openRound();
    }
  }
  private finish(won: boolean) {
    this.phase = 'over';
    this.won = won;
    this.ballots.clear();
    this.clock(0);
  }
  /** The photo becomes a prize for everyone who was guessing. */
  private awardPhoto() {
    if (!this.photo) return;
    this.prizes.push({ ...this.photo, small: undefined, silhouette: undefined, outline: undefined, winners: new Set(this.guessers().map((m) => m.id)), claimed: new Map(), viewing: new Set(), blurred: this.settings.reward === 'blurred' });
    this.photo = null;
    this.photoShown = true;
    this.warmPrize();
    if (this.prizes.length > MAX_PRIZES) this.dropPrize(this.prizes[0]);
  }
  /**
   * Gets each guesser's own copy of the prize ready ahead of time, one after another, so it opens at once when they claim it.
   * Nothing is sent to anyone here: a copy still only goes out to a winner who has claimed it.
   */
  private warmPrize() {
    const src = (this.photo ?? this.prizes[this.prizes.length - 1])?.src;
    if (!src) return;
    const blurred = this.settings.reward === 'blurred';
    const moving = hasMotion(src);
    const names = this.guessers().map((m) => `${m.name} · ${this.code}`);
    void (async () => {
      for (const watermark of names) await (blurred ? blurredImage(src, watermark) : moving ? motionImage(src, watermark) : viewImage(src, { watermark })).catch(() => null);
    })();
  }
  private dropPrize(p: Prize) {
    this.prizes = this.prizes.filter((x) => x !== p);
    if (p.src.kind === 'upload') dropUpload(p.src.id);
  }
  dropPhoto() {
    if (this.photo?.src.kind === 'upload') dropUpload(this.photo.src.id);
    this.photo = null;
    this.drawnClue = null;
  }
  private setKeeper(m: Member) {
    if (this.photo && this.photo.ownerId !== m.id) this.dropPhoto(); // never leave someone's photo in another person's hands
    if (!this.photo) this.drawnClue = null; // it belonged to a photo that has been won
    this.keeperId = m.id;
    this.outvoted = new Map();
    this.volunteers.clear();
    this.phase = 'lobby';
    this.settings = { ...this.settings, fourth: true }; // every new code starts with the 4th letter on
    this.clock(0);
    this.ballots.clear();
    this.guesses = [];
    this.secret = '';
    this.say(`${m.name} hosts the next game.`);
  }
  /** The host has gone: someone who asked to host, or else anyone here, takes over. Returns true if the host changed. */
  passHost(): boolean {
    if (this.solo) return false;
    const here = this.members.filter((m) => m.connected && m.id !== this.keeperId);
    if (!here.length) return false;
    const keen = here.filter((m) => this.volunteers.has(m.id));
    const next = (keen.length ? keen : here)[randomInt((keen.length ? keen : here).length)];
    if (this.phase === 'play' && hostPlays(this.settings)) {
      // nobody knows the word, so the game carries on under a new host
      this.keeperId = next.id;
      this.say(`${next.name} is the host now.`);
      this.checkRound();
      return true;
    }
    if (this.phase === 'play') this.say('The host left, so that game is over.');
    this.setKeeper(next);
    return true;
  }
  remove(m: Member) {
    this.members = this.members.filter((x) => x !== m);
    this.ballots.delete(m.id);
    this.volunteers.delete(m.id);
    // their photos leave with them
    for (const p of this.prizes.filter((x) => x.ownerId === m.id)) this.dropPrize(p);
    if (this.photo?.ownerId === m.id) this.dropPhoto();
    if (this.drawnClue?.ownerId === m.id) this.drawnClue = null;
    if (this.ownerId === m.id) this.ownerId = (this.members.find((x) => x.connected) ?? this.members[0])?.id ?? '';
    this.checkRound();
  }
  /** Takes people who have been away too long off the list. Nobody is blocked, so they can join again. */
  sweep() {
    const gone = this.members.filter((m) => !m.connected && m.id !== this.keeperId && Date.now() - m.awaySince > AWAY_KICK_MS);
    for (const m of gone) {
      this.remove(m);
      this.say(`${m.name} was away too long and left the room.`);
    }
    return gone.length > 0;
  }
  dispose() {
    this.clock(0);
    this.dropPhoto();
    for (const p of [...this.prizes]) this.dropPrize(p);
  }

  /** Returns a message for the player if the move isn't allowed. */
  act(me: Member, m: CodeMsg): string | null {
    const keeper = me.id === this.keeperId;
    const needKeeper = 'Only the person holding the code can do that.';
    switch (m.t) {
      case 'chat': {
        const text = withEmojis(String(m.text ?? '').trim().slice(0, 300));
        if (text) this.say(text, me);
        return null;
      }
      case 'setup': {
        if (!keeper) return needKeeper;
        if (this.phase !== 'lobby') return 'The game has started.';
        const s = m.settings ?? {};
        const next = { ...this.settings };
        if (Array.isArray(s.charts)) next.charts = CHART_IDS.filter((c) => s.charts!.includes(c));
        if (!next.charts.length) return 'Keep at least one chart.';
        if (typeof s.fourth === 'boolean') next.fourth = s.fourth;
        if (CLUES.includes(s.clues as Clues)) next.clues = s.clues as Clues;
        if (s.rounds === null) next.rounds = null;
        else if (Number.isInteger(s.rounds)) next.rounds = Math.max(MIN_ROUNDS, Math.min(MAX_ROUNDS, s.rounds!));
        if (TIMERS.includes(s.timer!)) next.timer = s.timer!;
        if (typeof s.tease === 'boolean') next.tease = s.tease;
        if (s.cover === 'blur' || s.cover === 'silhouette') next.cover = s.cover;
        if (s.clue === 'none' || s.clue === 'figure' || s.clue === 'drawn') next.clue = s.clue;
        if (typeof s.mystery === 'boolean') next.mystery = s.mystery;
        if (typeof s.ownWord === 'boolean') next.ownWord = s.ownWord;
        if (s.reward === 'clear' || s.reward === 'blurred') next.reward = s.reward;
        if (TRACKS.includes(s.music as Track)) next.music = s.music as Track;
        this.settings = next;
        return null;
      }
      case 'start': {
        if (!keeper) return needKeeper;
        if (this.phase !== 'lobby') return 'The game has started.';
        const own = this.settings.mystery && this.settings.ownWord;
        if (own && !validCode(m.secret, WORD_LENGTH, ALPHABET)) return 'Type a 5-letter word for the room to guess.';
        if (own) this.allowed.add(m.secret); // the host's own word always counts as a word
        if (!this.settings.mystery && !validCode(m.secret, this.slots.length)) return 'Pick a square for every letter of your code.';
        if (this.uploading) return 'Your photo is still uploading.';
        if (!this.members.some((x) => x !== me && x.connected)) return 'Wait for at least one other player.';
        this.begin(this.settings.mystery && !own ? WORDS[randomInt(WORDS.length)] : m.secret);
        return null;
      }
      case 'vote': {
        if (this.phase !== 'play') return 'There is nothing to guess right now.';
        if (keeper && !hostPlays(this.settings)) return this.settings.mystery ? 'You already know the word.' : 'You already know the code.';
        const picks = m.letters;
        if (!Array.isArray(picks) || picks.length !== this.slots.length || !picks.every((l) => l === null || validCode(l, 1, lettersOf(this.settings)))) return "That vote didn't work. Try again.";
        if (!picks.some(Boolean)) {
          this.ballots.delete(me.id);
          this.checkRound();
          return null;
        }
        if (this.settings.mystery) {
          // a vote is one whole real word
          if (!picks.every(Boolean)) return 'Finish the word first.';
          const word = picks.join('');
          if (!isWord(word) && !this.allowed.has(word)) return `${word} isn't in the dictionary. Try another, or ask the host to allow it.`;
        }
        const old = this.ballots.get(me.id);
        // a vote keeps its place in line for ties unless it changed
        const at = picks.map((l, i) => (old && old.letters[i] === l ? old.at[i] : ++this.voteNo));
        this.ballots.set(me.id, { letters: [...picks], at, done: m.done === true });
        if (this.endsAt === null) this.clock(this.settings.timer);
        this.checkRound();
        return null;
      }
      case 'reveal':
        if (!keeper) return needKeeper;
        if (this.phase !== 'play' || !this.ballots.size) return 'Nobody has voted yet this round.';
        this.closeRound();
        return null;
      case 'moreTime':
        if (!keeper) return needKeeper;
        if (this.phase !== 'play' || this.endsAt === null) return 'No timer is running.';
        this.clock(Math.min(600, Math.ceil((this.endsAt - Date.now()) / 1000) + 30));
        return null;
      case 'extra':
        if (!keeper) return needKeeper;
        if (this.phase === 'lobby' || this.won || this.codeShown || this.photoShown) return "It's too late for another round.";
        if (this.rounds >= MAX_ROUNDS) return 'That is as many rounds as a game can have.';
        this.rounds++;
        if (this.phase === 'over') {
          this.phase = 'play';
          this.won = null;
          this.round++;
          this.openRound();
        }
        this.say(`${me.name} gives you one more round.`);
        return null;
      case 'stop':
        if (!keeper) return needKeeper;
        if (this.phase !== 'play') return null;
        this.finish(false);
        this.say(`${me.name} ended the game.`);
        return null;
      case 'showCode':
        if (!keeper) return needKeeper;
        if (this.phase === 'over') this.codeShown = true;
        return null;
      case 'showPhoto':
        if (!keeper) return needKeeper;
        if (this.phase === 'over' && this.photo) {
          this.awardPhoto();
          this.say(`${me.name} shows the photo anyway.`);
        }
        return null;
      case 'removePhoto':
        if (!keeper) return needKeeper;
        this.dropPhoto();
        return null;
      case 'dropDrawing':
        if (!keeper) return needKeeper;
        if (this.phase !== 'lobby') return 'The game has started.';
        this.drawnClue = null;
        return null;
      case 'claimPrize': {
        const p = this.prizes.find((x) => x.id === m.id);
        if (!p || !p.winners.has(me.id)) return 'That photo is gone.';
        p.claimed.set(me.id, { name: me.name, avatar: me.avatar });
        return null;
      }
      case 'viewing':
        for (const p of this.prizes) {
          if (p.id === m.id && p.claimed.has(me.id)) p.viewing.add(me.id);
          else p.viewing.delete(me.id);
        }
        return null;
      case 'pull': {
        const p = this.prizes.find((x) => x.id === m.id);
        if (!p || p.ownerId !== me.id) return 'You can only take back your own photo.';
        this.dropPrize(p);
        if (!this.photo && this.drawnClue?.ownerId === me.id) this.drawnClue = null;
        this.say(`${me.name} took a photo back.`);
        return null;
      }
      case 'again':
        if (this.solo) {
          this.startSolo();
          return null;
        }
        if (!keeper) return needKeeper;
        if (this.phase === 'over') this.setKeeper(me);
        return null;
      case 'handover': {
        if (!keeper) return needKeeper;
        if (this.phase === 'play') return 'Finish this game first.';
        const to = this.member(m.id);
        if (!to?.connected) return "They aren't here right now.";
        this.setKeeper(to);
        return null;
      }
      case 'allowWord': {
        if (!keeper) return needKeeper;
        const word = String(m.word ?? '').toUpperCase().trim();
        if (!validCode(word, WORD_LENGTH, ALPHABET)) return 'A word here has exactly 5 letters.';
        if (isWord(word) || this.allowed.has(word)) return `${word} is already allowed.`;
        if (this.allowed.size >= 200) return 'That is as many extra words as a room can hold.';
        this.allowed.add(word);
        this.say(`${me.name} added ${word} to the words you can guess.`);
        return null;
      }
      case 'volunteer': {
        if (this.solo || this.phase !== 'over' || keeper) return null;
        if (m.on === true && !this.volunteers.has(me.id)) {
          this.volunteers.add(me.id);
          this.say(`${me.name} would like to host the next game.`);
        } else if (m.on !== true) this.volunteers.delete(me.id);
        return null;
      }
      case 'handoverRandom': {
        if (!keeper) return needKeeper;
        if (this.phase === 'play') return 'Finish this game first.';
        const keen = this.members.filter((x) => x.connected && this.volunteers.has(x.id));
        if (!keen.length) return 'Nobody has asked to host yet.';
        this.setKeeper(keen[randomInt(keen.length)]);
        return null;
      }
      case 'comment': {
        const p = this.prizes.find((x) => x.id === m.id);
        if (!p || (p.ownerId !== me.id && !p.claimed.has(me.id))) return 'Claim the photo first.';
        const text = withEmojis(String(m.text ?? '').trim().slice(0, 200));
        // a comment goes into the room's one chat, marked with the photo it is about
        if (text) this.say(text, me, p.id);
        return null;
      }
      case 'claim': {
        if (this.solo) return null;
        if (this.phase === 'play') return 'Finish this game first.';
        if (this.member(this.keeperId)?.connected) return 'The code holder is still here.';
        this.setKeeper(me);
        return null;
      }
      case 'kick': {
        if (!keeper) return 'Only the current host can remove people.';
        const who = this.member(m.id);
        if (!who || who === me) return null;
        // Only someone who is here is kept out afterwards. Clearing away a stale entry of a person who dropped out, or who is
        // also here under another name, must not lock that person's device out of the room.
        if (who.device && who.connected && !this.members.some((x) => x !== who && x.device === who.device)) this.banned.add(who.device);
        this.kicked.add(who.id);
        this.remove(who);
        this.say(`${who.name} was removed.`);
        return null;
      }
      default:
        return 'Unknown move.';
    }
  }

  view(me: Member): CodeView {
    const keeper = me.id === this.keeperId;
    const img = (kind: string, id: string, extra = '') => `/img/crack/${this.code}/${me.imgKey}/${kind}/${id}.webp${extra}`;
    const playing = this.phase === 'play';
    return {
      code: this.code,
      you: me.id,
      isKeeper: keeper,
      solo: this.solo,
      phase: this.phase,
      settings: this.settings,
      suggested: this.suggested,
      round: this.round,
      rounds: this.rounds,
      members: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        connected: m.connected,
        keeper: m.id === this.keeperId,
        owner: m.id === this.ownerId,
        done: !!this.ballots.get(m.id)?.done,
        voted: this.hasVoted(m.id),
        vote: playing ? (this.ballots.get(m.id)?.letters ?? null) : null,
        wantsHost: this.phase === 'over' && this.volunteers.has(m.id),
      })),
      guesses: this.guesses,
      closing: this.phase === 'play' && !!this.closing,
      endsIn: this.endsAt === null ? null : Math.max(0, this.endsAt - Date.now()),
      tally: playing ? this.tally().map((v) => Object.fromEntries([...v].map(([l, x]) => [l, x.who]))) : [],
      leading: playing ? this.leading() : [],
      myVote: this.ballots.get(me.id)?.letters ?? null,
      outvoted: this.phase === 'lobby' ? [] : (this.outvoted.get(me.id) ?? []),
      allowed: [...this.allowed],
      chat: this.chat,
      hasPhoto: !!this.photo,
      teaser: this.photo && (keeper || this.phase !== 'lobby') ? img('t', this.photo.id, `?l=${this.teaseLevel()}${this.settings.cover}${this.photo.redrawn ?? ''}`) : null,
      teaserKind: this.photo && (keeper || this.phase !== 'lobby') ? (this.settings.cover === 'silhouette' && this.photo.outline ? 'silhouette' : 'blur') : null,
      drawnClue: this.drawnClue && (this.phase === 'lobby' ? keeper : this.settings.clue === 'drawn') ? img('c', this.drawnClue.id) : null,
      figure: this.figureId && this.phase !== 'lobby' ? img('f', this.figureId) : null,
      outlined: keeper && !!this.photo?.outline,
      animated: keeper && !!this.photo && hasMotion(this.photo.src),
      drawOn: keeper && this.phase === 'lobby' && this.photo?.small ? img('o', this.photo.id) : null,
      myPhoto: keeper ? (this.photo ? img('m', this.photo.id) : null) : undefined,
      uploadUrl: keeper ? `/upload/crack/${this.code}/${me.imgKey}` : undefined,
      secret: this.phase !== 'lobby' && ((keeper && !hostPlays(this.settings)) || this.codeShown) ? this.secret : null,
      codeShown: this.codeShown,
      won: this.won,
      photoShown: this.photoShown,
      prizes: this.prizes
        .filter((p) => p.ownerId === me.id || p.winners.has(me.id))
        .map((p) => ({
          id: p.id,
          from: p.from,
          mine: p.ownerId === me.id,
          thumb: img('p', p.id, '?s=1'),
          full: p.ownerId === me.id || p.claimed.has(me.id) ? img('p', p.id) : null,
          winners: p.ownerId === me.id ? this.whoSaw(p) : undefined,
          blurred: p.blurred,
          animated: hasMotion(p.src) && !(p.blurred && p.ownerId !== me.id),
        })),
    };
  }

  /** For the photo's owner: each winner, and whether they are looking, have looked, or haven't claimed it yet. */
  private whoSaw(p: Prize): PrizeWinner[] {
    const here = this.members
      .filter((m) => p.winners.has(m.id))
      .map((m) => ({ name: m.name, avatar: m.avatar, state: m.connected && p.viewing.has(m.id) ? ('viewing' as const) : p.claimed.has(m.id) ? ('claimed' as const) : ('waiting' as const) }));
    const left = [...p.claimed].filter(([id]) => !this.member(id)).map(([, who]) => ({ ...who, state: 'claimed' as const }));
    return [...here, ...left];
  }

  /** 0 (all blur) to 3, by the share of letters anyone has found. Never clear, however far they get. */
  teaseLevel() {
    if (!this.settings.tease || !this.secret || this.phase === 'lobby') return 0;
    const n = this.slots.length;
    let found = 0;
    for (let i = 0; i < n; i++) if (this.guesses.some((g) => g.marks[i] === 'hit')) found++;
    return Math.min(3, Math.floor((found / n) * 4));
  }

  private cover(photo: Photo): Promise<Buffer> {
    // until there is an outline, found or drawn, a silhouette falls back to the blur
    if (this.settings.cover !== 'silhouette' || !photo.outline) return teaserImage(photo.src, 0.5, this.teaseLevel());
    return (photo.silhouette ??= shapeSilhouette(photo.outline));
  }

  image(imgKey: string, kind: string, id: string, small: boolean): Promise<Buffer> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    if (!me) return null;
    if (kind === 'f') {
      if (!this.figureId || id !== this.figureId || this.phase === 'lobby') return null;
      // Body is always the first chart in a code
      this.figureImage ??= codeSilhouette(this.secret.slice(0, this.settings.fourth ? 4 : 3));
      return this.figureImage;
    }
    if (kind === 'c') {
      const clue = this.drawnClue;
      if (!clue || clue.id !== id || (this.phase === 'lobby' ? clue.ownerId !== me.id : this.settings.clue !== 'drawn')) return null;
      return Promise.resolve(clue.image);
    }
    if (this.photo?.id === id) {
      if (kind === 't' && (this.phase !== 'lobby' || this.photo.ownerId === me.id)) return this.cover(this.photo);
      if (kind === 'o' && this.photo.ownerId === me.id && this.photo.small) return Promise.resolve(this.photo.small);
      if (kind === 'm' && this.photo.ownerId === me.id && this.photo.src.kind === 'upload') {
        return uploadThumb(this.photo.src.id) ?? null;
      }
      return null;
    }
    const p = this.prizes.find((x) => x.id === id);
    if (kind !== 'p' || !p || (p.ownerId !== me.id && !p.winners.has(me.id))) return null;
    const moving = !small && hasMotion(p.src);
    if (p.ownerId === me.id) return moving ? motionImage(p.src) : viewImage(p.src, { watermark: null, small });
    // the small copy stays blurred for winners, so the photo is only ever clear while it is open and its owner can see that
    if (small) return teaserImage(p.src, 0.5, 0);
    if (!p.claimed.has(me.id)) return null;
    const watermark = `${me.name} · ${this.code}`;
    // a blurred prize stays a still picture
    return p.blurred ? blurredImage(p.src, watermark) : moving ? motionImage(p.src, watermark) : viewImage(p.src, { watermark });
  }
}

interface Deps {
  allow: (key: string, max: number, ms: number) => boolean;
  /** the built page, to tell open tabs which version is current */
  page: string;
  /** codes the house party is using, so one code never means two rooms */
  taken?: (code: string) => boolean;
  clientIp: (headers: Record<string, string | string[] | undefined>, fallback: string | undefined) => string | null;
}

/** Wires the game to its own Socket.IO namespace. Returns the handler for its photo requests (true = handled). */
export function crackTheCode(io: Server, { allow, clientIp, page, taken }: Deps) {
  let version: string | null = null;
  try {
    version = readFileSync(page, 'utf8').match(/\/assets\/code-[\w-]+\.js/)?.[0] ?? null;
  } catch {
    /* not built: in development Vite reloads pages by itself */
  }
  const nsp = io.of('/crack');
  const rooms = new Map<string, CodeRoom>();
  const seats = new Map<string, { room: CodeRoom; memberId: string }>();

  const send = (room: CodeRoom) => {
    for (const [sid, seat] of seats) {
      if (seat.room !== room) continue;
      const m = room.member(seat.memberId);
      const sock = nsp.sockets.get(sid);
      if (m) sock?.emit('state', room.view(m));
      else {
        seats.delete(sid);
        sock?.emit('gone', room.kicked.has(seat.memberId) ? 'You were removed from that room.' : 'You left that room. You can join it again.');
      }
    }
  };
  const newCode = () => {
    for (;;) {
      const c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(24)]).join('');
      if (!rooms.has(c) && !taken?.(c)) return c;
    }
  };
  const hostAway = (room: CodeRoom) => {
    const host = room.member(room.keeperId);
    return !!host && !host.connected && Date.now() - host.awaySince > HOST_AWAY_MS;
  };
  const presence = (room: CodeRoom) => {
    const here = new Set([...seats.values()].filter((s) => s.room === room).map((s) => s.memberId));
    for (const m of room.members) {
      if (m.connected && !here.has(m.id)) m.awaySince = Date.now();
      m.connected = here.has(m.id);
    }
    room.emptySince = here.size ? null : (room.emptySince ?? Date.now());
  };
  setInterval(() => {
    for (const [code, room] of rooms) {
      if (room.emptySince !== null && Date.now() - room.emptySince > EMPTY_ROOM_MS) {
        room.dispose();
        rooms.delete(code);
      } else if (room.emptySince === null && !room.solo && hostAway(room)) {
        // a host who has been gone a minute hands over to someone who is here
        if (room.passHost()) send(room);
      } else if (room.emptySince === null && !room.solo && room.sweep()) {
        send(room);
      } else if (room.emptySince === null && room.phase === 'play' && room.members.some((m) => !m.connected)) {
        const before = room.phase + room.round;
        room.checkRound();
        if (room.phase + room.round !== before) send(room);
      }
    }
  }, 5_000).unref();

  nsp.on('connection', (socket: Socket) => {
    const ip = clientIp(socket.handshake.headers, socket.handshake.address);
    const err = (text: string) => socket.emit('err', text);
    if (version) socket.emit('version', version);
    const sit = (room: CodeRoom, m: Member) => {
      const old = seats.get(socket.id);
      seats.set(socket.id, { room, memberId: m.id });
      if (old && old.room !== room) {
        presence(old.room);
        send(old.room);
      }
      socket.emit('joined', { code: room.code, token: m.token });
      presence(room);
      send(room);
    };
    socket.on('msg', (m: CodeMsg) => {
      try {
        if (!m || typeof m !== 'object') return;
        if (!allow(`cc|${socket.id}`, 40, 5_000) || ((m.t === 'chat' || m.t === 'comment') && !allow(`ccchat|${socket.id}`, 8, 10_000))) return err('Slow down a little.');
        if (m.t === 'create' || m.t === 'solo' || m.t === 'join') {
          if (!allow(`ccnew|${ip}`, 20, 60_000)) return err('Too many tries. Wait a minute.');
          const device = typeof m.device === 'string' ? m.device.slice(0, 40) : null;
          const room = m.t === 'join' ? rooms.get(String(m.code ?? '').toUpperCase().trim()) : new CodeRoom(newCode(), m.t === 'solo');
          if (!room || (m.t === 'join' && room.solo)) return err('No room with that code.');
          const who = room.add(String(m.name ?? ''), m.avatar, device);
          if (typeof who === 'string') return err(who);
          rooms.set(room.code, room);
          room.onTimer = () => send(room);
          if (m.t === 'solo') room.startSolo();
          return sit(room, who);
        }
        if (m.t === 'resume') {
          if (!allow(`ccres|${ip}`, 60, 60_000)) return err('Too many tries. Wait a minute.');
          const room = rooms.get(String(m.code ?? '').toUpperCase());
          const who = room?.members.find((x) => x.token === m.token);
          if (!room || !who) return socket.emit('gone', 'That room has closed. Start or join a new one.');
          return sit(room, who);
        }
        const seat = seats.get(socket.id);
        const me = seat?.room.member(seat.memberId);
        if (!seat || !me) return err('Join a room first.');
        if (m.t === 'leave') {
          seats.delete(socket.id);
          const hosted = me.id === seat.room.keeperId;
          seat.room.say(`${me.name} left.`);
          seat.room.remove(me);
          if (hosted) seat.room.passHost();
          presence(seat.room);
        } else {
          const e = seat.room.act(me, m);
          if (e) err(e);
        }
        send(seat.room);
      } catch (e) {
        console.error(e);
        err('Something went wrong on the server.');
      }
    });
    socket.on('disconnect', () => {
      const seat = seats.get(socket.id);
      seats.delete(socket.id);
      if (!seat) return;
      presence(seat.room);
      send(seat.room);
    });
  });

  /** Whether a room with this code is open (practice rooms can't be joined, so they don't count). */
  handle.has = (code: string) => !!rooms.get(code) && !rooms.get(code)!.solo;
  /** For the list of who is online. */
  handle.online = {
    open: () =>
      [...rooms.values()].map((r) => {
        const host = r.member(r.keeperId);
        return {
          code: r.code,
          people: r.members.filter((m) => m.connected).map((m) => ({ name: m.name, avatar: m.avatar, ...(m === host ? { host: true } : {}) })),
          host: host?.name ?? '',
          state: r.phase === 'lobby' ? 'setup' : r.phase === 'play' ? 'playing' : 'over',
          closed: r.solo ? 'Practising alone' : r.members.length >= MAX_MEMBERS ? 'Full' : host?.connected ? null : 'The host is away',
        };
      }),
    seat: (code, token) => {
      const r = rooms.get(code);
      const m = r?.members.find((x) => x.token === token);
      return m ? { host: m.id === r!.keeperId } : null;
    },
    bars: (code, device) => !!rooms.get(code)?.banned.has(device),
  } satisfies RoomSource;
  return handle;
  async function handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const up = url.pathname.match(/^\/upload\/crack\/([A-Z]{4})\/(k[a-f0-9]+)$/);
    if (up && req.method === 'POST') {
      const reply = (status: number, msg = '') => {
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: msg || undefined }));
        return true;
      };
      const room = rooms.get(up[1]);
      const me = room?.members.find((m) => m.imgKey === up[2]);
      const outline = url.searchParams.get('outline');
      const ready = () => !!room && !!me && room.keeperId === me.id && room.phase === 'lobby';
      if (outline !== null && room && me) {
        // the outline can take a while to find, so it may still arrive once the guessing has begun
        const mine = () => (room.photo?.id === outline && room.photo.ownerId === me.id ? room.photo : null);
        if (!mine()) return reply(409, 'That photo is gone.');
        if (!allow(`ccup|${me.id}`, 20, 60_000)) return reply(429, 'Too many at once. Wait a moment.');
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const c of req) {
          size += (c as Buffer).length;
          if (size > 2 * 1024 * 1024) return reply(413, 'That outline is too big.');
          chunks.push(c as Buffer);
        }
        const shape = await readShape(Buffer.concat(chunks));
        const photo = mine();
        if (!shape || !photo) return reply(shape ? 409 : 415, 'That outline did not work.');
        photo.outline = shape;
        photo.redrawn = (photo.redrawn ?? 0) + 1;
        photo.silhouette = undefined;
        send(room);
        return reply(200);
      }
      if (!room || !me || !ready()) return reply(403, 'Only the person setting the code can add a photo, before the game starts.');
      const drawing = url.searchParams.get('drawing') === '1';
      if (drawing && !room.photo) return reply(409, 'Add a photo first.');
      if (!drawing && url.searchParams.get('ok') !== '1') return reply(400, 'Tick the box about your photo first.');
      if (room.uploading) return reply(409, 'One photo at a time.');
      if (!allow(`ccup|${me.id}`, 20, 60_000)) return reply(429, 'Too many at once. Wait a moment.');
      room.uploading = true;
      try {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const c of req) {
          size += (c as Buffer).length;
          if (size > MAX_UPLOAD_BYTES) return reply(413, 'That photo is too big (15 MB at most).');
          chunks.push(c as Buffer);
        }
        const bytes = Buffer.concat(chunks);
        if (drawing) {
          const photo = room.photo;
          const image = await drawnSilhouette(bytes);
          if (!image) return reply(415, 'Paint over some of the photo first.');
          if (!photo || room.photo !== photo || !ready()) return reply(409, 'Too late, the game moved on.');
          room.settings = { ...room.settings, clue: 'drawn' };
          room.drawnClue = { id: key('p'), image, ownerId: me.id };
          return reply(200);
        }
        const id = key('u');
        if (!(await acceptUpload(id, bytes, { motion: true }))) return reply(415, "That file isn't a photo we can read.");
        const small = await silhouetteSource(bytes);
        // the room may have moved on, or closed, while the photo was coming in
        if (!ready() || rooms.get(room.code) !== room || !room.member(me.id)) {
          dropUpload(id);
          return reply(409, 'Too late, the game moved on.');
        }
        room.dropPhoto();
        room.photo = { id: key('p'), src: { kind: 'upload', id }, ownerId: me.id, from: me.name, small };
        return reply(200);
      } finally {
        room.uploading = false;
        send(room);
      }
    }
    const im = url.pathname.match(/^\/img\/crack\/([A-Z]{4})\/(k[a-f0-9]+)\/([ptmfoc])\/(p[a-f0-9]+)\.webp$/);
    if (!im) return false;
    if (!allow(`img|${clientIp(req.headers, req.socket.remoteAddress)}`, 120, 10_000)) {
      res.writeHead(429).end();
      return true;
    }
    const room = rooms.get(im[1]);
    const out = room?.image(im[2], im[3], im[4], url.searchParams.get('s') === '1');
    if (!room || !out) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not yours to see.');
      return true;
    }
    const body = await out;
    res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
    return true;
  }
}
