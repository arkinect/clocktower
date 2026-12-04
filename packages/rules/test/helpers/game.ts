// A small language for driving the engine in tests. Every step goes through dispatch and is logged.
import type { Command, PlayerId, RoleId } from '@ct/protocol';
import { createGame, dispatch, playerView, storytellerView, type GameStateT, type LogEntry } from '../../src';
import { PLAIN_SCRIPT } from './plain';
import { noBlanks, quietPrompts } from './words';

/** A player's id: their name in hex, padded to the length of a real one. An id stays as it is. */
export function pid(name: string): PlayerId {
  if (/^[0-9a-f]{16}$/.test(name)) return name as PlayerId;
  if (!/^[a-z0-9]{1,8}$/i.test(name)) throw new Error(`No test id for ${name}`);
  return Buffer.from(name.toLowerCase()).toString('hex').padEnd(16, '0') as PlayerId;
}
/** The name an id stands for, in lower case. */
export const nameOf = (id: string) => Buffer.from(id.replace(/(00)+$/, ''), 'hex').toString();
export const ST = pid('st');

export class TestGame {
  /**
   * The long random games look at the whole game, the Storyteller's console and the phones once a phase, not after
   * every command: the same words, at a fraction of the time.
   */
  static oncePerPhase = false;
  state: GameStateT;
  log: LogEntry[] = [];
  now = 1000;
  seed = 1;
  data: unknown;
  private phonesSeen: number | null = null;
  private phaseSeen = '';

  constructor(
    readonly code = 'TEST',
    readonly createdAt = 0,
  ) {
    this.state = createGame(code, createdAt);
  }

  tryAs(actor: PlayerId | null, command: Command) {
    this.now += 1000;
    this.seed += 1;
    const res = dispatch(this.state, actor, command, { now: this.now, seed: this.seed });
    if (res.ok) {
      this.state = res.state;
      this.log.push(res.entry);
      this.data = res.data;
      const quiet = quietPrompts(this.state);
      noBlanks(`what ${command.type} replied`, res.data, quiet);
      const p = this.state.phase;
      const phase = JSON.stringify([p.kind, 'n' in p ? p.n : 0, 'stage' in p ? p.stage : '']);
      if (TestGame.oncePerPhase && phase === this.phaseSeen) return res;
      this.phaseSeen = phase;
      noBlanks(`the game after ${command.type}`, this.state, quiet);
      // The Storyteller's words are in the review and the day's actions.
      const words = (p.kind === 'night' && p.stage === 'review') || p.kind === 'day';
      if (words && this.state.storytellerId) noBlanks(`the grimoire after ${command.type}`, this.grimoire(), quiet);
      // Each night's pickers are on the phones once choices open: look at every seated player's, once a night.
      if (p.kind === 'night' && p.stage === 'collecting' && this.phonesSeen !== p.n) {
        this.phonesSeen = p.n;
        for (const seat of this.state.seats) if (!seat.left) this.view(seat.playerId);
      }
    } else noBlanks(`the refusal of ${command.type}`, { error: res.error });
    return res;
  }

  as(actor: PlayerId | null, command: Command) {
    const res = this.tryAs(actor, command);
    if (!res.ok) throw new Error(`${command.type} rejected: ${res.error}`);
    return this;
  }

  /** A Storyteller command. */
  st(command: Command) {
    return this.as(ST, command);
  }

  rejected(actor: PlayerId | null, command: Command): string {
    const res = this.tryAs(actor, command);
    if (res.ok) throw new Error(`${command.type} should have been rejected`);
    if (res.internal) throw res.cause;
    return res.error;
  }

  view(id: PlayerId) {
    const v = playerView(this.state, id, this.now);
    noBlanks("a player's phone", v, quietPrompts(this.state, true));
    return v;
  }

  grimoire() {
    return storytellerView(this.state, ST, { now: this.now });
  }

  player(id: PlayerId) {
    const p = this.state.players.get(id);
    if (!p) throw new Error(`No player ${id}`);
    return p;
  }
}

/** A lobby with a Storyteller and these players, seated in this order and in setup. */
export function seated(names: readonly string[], script: readonly RoleId[] = PLAIN_SCRIPT): TestGame {
  const g = new TestGame();
  g.as(null, { type: 'join', id: ST, name: 'Storyteller', rolePreference: 'none', wantsStoryteller: true });
  for (const n of names) {
    g.as(null, { type: 'join', id: pid(n), name: n, rolePreference: 'none', wantsStoryteller: false });
  }
  g.st({ type: 'open_setup' });
  g.st({ type: 'set_script', roleIds: [...script] });
  g.st({ type: 'set_seating', order: names.map(pid) });
  return g;
}

export interface Cast {
  [name: string]: RoleId;
}

/** Seats the cast and assigns their characters, in setup. */
export function cast(chars: Cast, extraScript: readonly RoleId[] = []): TestGame {
  const names = Object.keys(chars);
  const g = seated(names, [...new Set([...PLAIN_SCRIPT, ...Object.values(chars), ...extraScript])]);
  for (const [n, r] of Object.entries(chars)) g.st({ type: 'assign_character', playerId: pid(n), roleId: r });
  return g;
}

/** Runs setup to Night 0, then past the briefing. */
export function begin(g: TestGame): TestGame {
  g.st({ type: 'begin_first_night', force: true });
  g.st({ type: 'open_collecting' });
  return g;
}

export const toReview = (g: TestGame) => g.st({ type: 'close_collecting', force: true });
export const publish = (g: TestGame) => g.st({ type: 'publish_dawn', force: true });
export const dawn = (g: TestGame) => publish(toReview(g));
export const dusk = (g: TestGame) => g.st({ type: 'start_night' });
