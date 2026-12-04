// Views built by hand, as the server would send them: the web never imports the rules.
import type { z } from 'zod';
import { AbilityView, ConditionView, GrimoirePlayer, PlayerView, RoleCard, StorytellerView } from '@ct/protocol';

export const ability = (over: Record<string, unknown>) =>
  AbilityView.parse({
    id: 'a90',
    roleId: 'slayer',
    name: 'Slayer',
    shownAs: null,
    origin: 'character',
    perceivedOnly: false,
    used: false,
    active: true,
    oncePerGame: true,
    usageAuto: false,
    reminder: null,
    dayReminder: false,
    from: 'Night 0',
    survivesDeath: false,
    summary: [],
    ...over,
  });

export const condition = (over: Record<string, unknown>) =>
  ConditionView.parse({
    id: 'c1',
    type: 'poisoned',
    name: null,
    label: 'poisoned',
    until: 'dusk',
    sourceLabel: 'Poisoner',
    ...over,
  });

export const player = (over: Record<string, unknown>) =>
  GrimoirePlayer.parse({
    id: 'aaaaaaaaaaaaaaaa',
    name: 'Ann',
    seat: 0,
    alive: true,
    deathCause: null,
    character: null,
    alignment: 'good',
    self: { character: null, alignment: 'good' },
    abilities: [],
    conditions: [],
    impaired: false,
    causes: [],
    ghostVoteUsed: false,
    hasSeenRole: false,
    rolePreference: 'none',
    connected: true,
    departed: false,
    isDemon: false,
    ...over,
  });

export const console_ = (over: Partial<StorytellerView['phase']>, players: GrimoirePlayer[] = []) =>
  ({
    players,
    phase: { kind: 'day', n: 1, stage: null, deadline: null, winner: null, endedReason: null, ...over },
  }) as Pick<StorytellerView, 'players' | 'phase'> as StorytellerView;

export const card = RoleCard.parse({
  roleId: 'empath',
  name: 'Empath',
  type: 'townsfolk',
  abilityText: 'Each night, you learn how many of your 2 alive neighbors are evil.',
  reminder: null,
  firstNight: 1,
  otherNight: 1,
  homebrew: false,
});

export const ANN = 'aaaaaaaaaaaaaaaa';
export const BO = 'bbbbbbbbbbbbbbbb';
export const ST = 'ffffffffffffffff';

/** A phone's view: Ann, seated, on Day 1 of a game Bo is in and someone runs as Storyteller. */
type PhoneIn = z.input<typeof PlayerView>;
export const phone = (
  over: { phase?: Partial<PhoneIn['phase']>; me?: Partial<PhoneIn['me']> } & Partial<
    Omit<PhoneIn, 'phase' | 'me'>
  > = {},
) => {
  const { phase, me, ...rest } = over;
  return PlayerView.parse({
    kind: 'player',
    code: 'home',
    phase: { kind: 'day', n: 1, stage: null, deadline: null, winner: null, endedReason: null, ...phase },
    serverNow: 0,
    me: {
      id: ANN,
      name: 'Ann',
      alive: true,
      seated: true,
      hasSeenRole: true,
      ghostVoteUsed: false,
      role: null,
      submitted: false,
      submission: null,
      actions: [],
      questions: [],
      messages: [],
      grants: [],
      ...me,
    },
    players: [
      { id: ANN, name: 'Ann', seat: 0, isStoryteller: false, publicRole: null, exiled: false },
      { id: BO, name: 'Bo', seat: 1, isStoryteller: false, publicRole: null, exiled: false },
      { id: ST, name: 'Stella', seat: null, isStoryteller: true, publicRole: null, exiled: false },
    ],
    seatingPublished: true,
    deadAtDawn: [],
    announcedDeaths: null,
    script: [],
    hasStoryteller: true,
    ...rest,
  });
};

/** The Storyteller's whole view, checked against its schema: a game in setup with nobody seated and nothing set. */
type GrimoireIn = z.input<typeof StorytellerView>;
export const grimoire = (
  over: { phase?: Partial<GrimoireIn['phase']>; setup?: Partial<GrimoireIn['setup']> } & Partial<
    Omit<GrimoireIn, 'phase' | 'setup'>
  > = {},
) => {
  const { phase, setup, ...rest } = over;
  return StorytellerView.parse({
    kind: 'storyteller',
    code: 'home',
    meId: ST,
    serverNow: 0,
    phase: { kind: 'setup', n: 0, stage: null, deadline: null, winner: null, endedReason: null, ...phase },
    settings: {
      countdownSeconds: 300,
      followUpExtensionSeconds: 120,
      announceDeaths: true,
      notifyOnRoleChange: true,
      evilInfoPolicy: 'house',
    },
    players: [],
    storytellerAbilities: [],
    script: [],
    seatingPublished: false,
    setup: {
      checklist: [],
      warnings: [],
      counts: { target: [0, 0, 0, 0], actual: [0, 0, 0, 0], source: 'default' },
      bluffs: [],
      bluffCandidates: [],
      fields: [],
      believedOptions: {},
      storytellerCharacters: [],
      ...setup,
    },
    board: [],
    review: null,
    dayActions: [],
    dayEvents: [],
    prompts: [],
    gameEnd: [],
    notes: '',
    dayNotices: [],
    story: [],
    ...rest,
  });
};
