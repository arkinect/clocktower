// The steward's console. Views are built by hand: the web never imports the rules.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlayerId, PlayerView, RoleCard, RoleId, StewardView } from '@ct/protocol';

const { run, navigate, state } = vi.hoisted(() => ({
  run: vi.fn(async (_command: unknown) => ({ ok: true })),
  navigate: vi.fn(),
  state: { catalog: [] as unknown[] },
}));
vi.mock('../../src/app/router', () => ({ navigate }));
vi.mock('../../src/app/http', () => ({ api: { config: async () => ({ ok: true, data: { publicUrl: '' } }) } }));
vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;qr' } }));
vi.mock('../../src/app/store', () => ({
  useGame: () => ({ catalog: state.catalog, jinxes: [] }),
  useCommand: () => ({ run, pending: false }),
  useNames: () => ({ players: {}, roles: { imp: 'Imp', artist: 'Artist', empath: 'Empath' } }),
}));

import { MyRole, TableNotes } from '../../src/player/autoplay';
import Console from '../../src/steward/Console';
import { nominationWarnings, voteWarnings } from '../../src/steward/Day';
import { AutoplayToggle, STEWARD_LOCKED } from '../../src/storyteller/Setup';

const id = (s: string) => s as PlayerId;
const role = (s: string) => s as RoleId;
const card = (roleId: string, extra: Partial<RoleCard> = {}) =>
  ({
    roleId,
    name: roleId[0]?.toUpperCase() + roleId.slice(1),
    type: 'townsfolk',
    abilityText: '…',
    ...extra,
  }) as RoleCard;

const me = (over: Partial<PlayerView['me']> = {}, stage: PlayerView['phase']['stage'] = null): PlayerView =>
  ({
    kind: 'player',
    serverNow: 0,
    phase: { kind: 'night', n: 1, stage, deadline: null, winner: null, endedReason: null },
    steward: id('ann'),
    deadAtDawn: [],
    players: [],
    me: {
      id: id('ann'),
      alive: true,
      hasSeenRole: false,
      role: card('empath'),
      grants: [],
      messages: [],
      actions: [],
      questions: [],
      submitted: false,
      ...over,
    },
  }) as unknown as PlayerView;

const player = (name: string, seat: number, over = {}) => ({
  id: id(name.toLowerCase()),
  name,
  seat,
  connected: true,
  away: false,
  alive: true,
  votesLeft: true,
  ...over,
});

const DAY: NonNullable<StewardView['day']> = {
  nominations: [],
  block: null,
  needed: 2,
  claims: [
    {
      roleId: role('slayer'),
      claim: 'shot',
      title: 'Slayer shot',
      fields: ['Who shoots', 'At'],
      confirm: '{0} shoots {1}',
    },
  ],
  claimed: [],
  executionQuestions: [],
  closed: false,
};

const view = (kind: StewardView['phase']['kind'], over: Partial<StewardView> = {}): StewardView => ({
  kind: 'steward',
  code: 'ABCD',
  meId: id('ann'),
  serverNow: Date.now(),
  phase: { kind, n: 1, stage: kind === 'night' ? 'collecting' : null, deadline: null, winner: null, endedReason: null },
  me: me(),
  settings: { countdownSeconds: 300, followUpExtensionSeconds: 120, announceDeaths: false, evilInfoPolicy: 'house' },
  players: [player('Ann', 0), player('Bo', 1), player('Cy', 2, { alive: false, votesLeft: false })],
  script: [role('empath')],
  dropped: [],
  seatingPublished: false,
  setup: { counts: [3, 0, 1, 1], source: 'default', fit: [] },
  seenRole: null,
  night: null,
  day: kind === 'day' ? DAY : null,
  tell: [],
  over: null,
  offered: null,
  publicStory: [],
  revealed: null,
  ...over,
});

const NIGHT: NonNullable<StewardView['night']> = {
  notDone: 2,
  names: null,
  closed: false,
  dawnAt: null,
  dawn: null,
  canSkip: false,
  stuck: false,
};

const show = (v: StewardView, tab: string) => render(<Console view={v} tab={tab} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const sent = () => run.mock.calls.map(([c]) => c);

beforeEach(() => {
  state.catalog = [card('empath'), card('imp', { type: 'demon' }), card('artist', { notInAutoplay: 'Needs a judge.' })];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  run.mockClear();
  navigate.mockClear();
});

describe('the tabs', () => {
  const strip = () =>
    within(screen.getByRole('navigation', { name: 'Console sections' }))
      .getAllByRole('link')
      .map((a) => a.textContent);

  it('has no Review or Grimoire, and no Log until the game has ended', () => {
    const { unmount } = show(view('day'), 'reference');
    expect(strip()).toEqual(['Lobby', 'Setup', 'Night', 'Day', 'Table', 'Actions', 'My role', 'Story', 'Reference']);
    unmount();
    show(view('ended'), 'reference');
    expect(strip()).toContain('Log');
  });

  it('follows the game to its next phase', () => {
    const { rerender } = show(view('day'), 'day');
    rerender(<Console view={view('night', { night: NIGHT })} tab="day" />);
    expect(navigate).toHaveBeenCalledWith('/g/ABCD/steward/night');
  });

  it('can only announce a game that is decided', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    show(view('day', { over: { winner: 'evil' } }), 'day');
    expect(screen.getByText(/Evil wins/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nominate' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'No one' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Slayer shot' })).toBeNull();
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(button(/Announce/));
    await vi.advanceTimersByTimeAsync(3500);
    expect(sent()).toEqual([{ type: 'announce_end' }]);
  });
});

describe('setup', () => {
  it('says whether the script fits, and holds the deal back until it does', () => {
    show(view('setup', { setup: { counts: [3, 0, 1, 1], source: 'default', fit: ['Not enough Minions.'] } }), 'setup');
    expect(screen.getByText(/Not enough Minions/)).toBeTruthy();
    expect(button(/Deal characters/).disabled).toBe(true);
  });

  it('greys out a role autoplay cannot use, with the reason, and leaves it out of All roles', async () => {
    show(view('setup'), 'setup');
    const artist = screen.getByRole('checkbox', { name: 'Artist' }) as HTMLInputElement;
    expect(artist.disabled).toBe(true);
    await userEvent.hover(artist);
    expect(screen.getByRole('tooltip').textContent).toBe('Needs a judge.');
    await userEvent.unhover(artist);
    await userEvent.click(button('All roles'));
    expect(sent()).toEqual([{ type: 'steward_script', roleIds: ['empath', 'imp'] }]);
  });

  it('imports a script without the roles autoplay cannot use, saying which', async () => {
    show(view('setup'), 'setup');
    // jsdom's File has no text().
    const file = Object.assign(new File([], 'script.json', { type: 'application/json' }), {
      text: () => Promise.resolve(JSON.stringify(['imp', 'artist'])),
    });
    await userEvent.upload(screen.getByLabelText('Script file'), file);
    expect(await screen.findByText('Left out, as autoplay cannot use them: Artist.')).toBeTruthy();
    await userEvent.click(button('Apply'));
    expect(sent()).toEqual([{ type: 'steward_script', roleIds: ['imp'] }]);
  });

  it('says why a script file cannot be used, and what an import would change in the settings', async () => {
    show(view('setup'), 'setup');
    const file = (text: string) =>
      Object.assign(new File([], 'script.json', { type: 'application/json' }), { text: () => Promise.resolve(text) });
    await userEvent.upload(screen.getByLabelText('Script file'), file('not json'));
    expect((await screen.findByRole('alert')).textContent).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    const withSettings = [
      { id: '_meta', name: 'Mine', clocktower: { version: 1, settings: { countdownSeconds: 90 } } },
      'imp',
    ];
    await userEvent.upload(screen.getByLabelText('Script file'), file(JSON.stringify(withSettings)));
    const sheet = await screen.findByRole('dialog', { name: 'Import script' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      within(sheet)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringMatching(/90/) as unknown as string]);
    await userEvent.click(button('Apply'));
    expect(sent()).toEqual([
      { type: 'steward_script', roleIds: ['imp'] },
      { type: 'steward_settings', countdownSeconds: 90 },
    ]);
  });

  it('never says how many of a type are assigned', () => {
    show(view('setup'), 'setup');
    expect(screen.queryByText(/assigned/)).toBeNull();
  });
});

describe('the night', () => {
  it('shows one number, and names only when they are sent', () => {
    const { rerender } = show(view('night', { night: NIGHT }), 'night');
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.queryByText('Bo')).toBeNull();
    rerender(<Console view={view('night', { night: { ...NIGHT, names: [id('bo')] } })} tab="night" />);
    expect(screen.getByText('Bo')).toBeTruthy();
    expect(button(/Skip/)).toBeTruthy();
  });

  it('offers dawn only when it is ready', async () => {
    const closed = { ...NIGHT, notDone: 0, closed: true, dawnAt: 0 };
    const { rerender } = show(view('night', { night: { ...closed, dawn: 'waiting' } }), 'night');
    expect(button('Call dawn').disabled).toBe(true);
    rerender(<Console view={view('night', { night: { ...closed, dawn: 'ready' } })} tab="night" />);
    await userEvent.click(button('Call dawn'));
    expect(sent()).toEqual([{ type: 'call_dawn' }]);
  });

  it('says only that the steward’s own turn is on Actions', () => {
    const spec = { key: 'k', title: 'Empath', prompt: 'Choose a player.', fields: [], distinct: false };
    const mine = me({ actions: [spec] as unknown as PlayerView['me']['actions'] }, 'collecting');
    const { rerender } = show(view('night', { night: NIGHT, me: mine }), 'night');
    expect(screen.getByText(/Yours is on Actions/)).toBeTruthy();
    expect(screen.queryByText('Choose a player.')).toBeNull();
    rerender(<Console view={view('night', { night: NIGHT, me: me() })} tab="night" />);
    expect(screen.queryByText(/Yours is on Actions/)).toBeNull();
  });

  it('offers a retry when it is stuck, and no cause', () => {
    show(view('night', { night: { ...NIGHT, stuck: true } }), 'night');
    expect(screen.getByText('The app could not finish the night')).toBeTruthy();
    expect(button('Try again')).toBeTruthy();
  });
});

describe('the day', () => {
  const seat = (group: string, name: string) =>
    within(screen.getByRole('group', { name: group })).getByRole('button', { name: new RegExp(name) });

  it('records a nomination after a check, with the public rules as warnings', async () => {
    show(view('day'), 'day');
    await userEvent.click(button('Nominate'));
    await userEvent.click(seat('Nominator', 'Cy'));
    await userEvent.click(seat('Nominee', 'Bo'));
    expect(screen.getByText(/Cy is dead/)).toBeTruthy();
    expect(sent()).toEqual([]);
    await userEvent.click(button('Record'));
    expect(sent()).toEqual([{ type: 'nominate', nominator: 'cy', nominee: 'bo' }]);
  });

  it('counts the votes round the circle', async () => {
    const x = { id: 4, nominator: id('ann'), nominee: id('bo'), lines: [], vote: null, canUndo: true };
    show(view('day', { day: { ...DAY, nominations: [x] } }), 'day');
    await userEvent.click(button('Count the votes'));
    await userEvent.click(seat('Voters', 'Ann'));
    await userEvent.click(seat('Voters', 'Bo'));
    await userEvent.click(seat('Voters', 'Cy'));
    expect(screen.getByText(/Cy has no vote left/)).toBeTruthy();
    await userEvent.click(seat('Voters', 'Bo'));
    await userEvent.click(button('Record 2 votes'));
    expect(sent()).toEqual([{ type: 'count_vote', id: 4, voters: ['ann', 'cy'] }]);
  });

  it('warns of a second nomination, and not of a vote being corrected', () => {
    const x = {
      id: 1,
      nominator: id('ann'),
      nominee: id('bo'),
      lines: [],
      vote: { voters: [id('cy')], needed: 2 },
      canUndo: false,
    };
    const v = view('day', { day: { ...DAY, nominations: [x] } });
    expect(nominationWarnings(v, id('ann'), id('bo'))).toHaveLength(2);
    expect(nominationWarnings(v, id('bo'), id('ann'))).toEqual([]);
    expect(voteWarnings(v, x, [id('cy')])).toEqual([]);
  });

  it('records a claim by anyone, after a plain check', async () => {
    show(view('day'), 'day');
    await userEvent.click(button('Slayer shot'));
    await userEvent.selectOptions(screen.getByLabelText('Who shoots'), 'cy');
    await userEvent.selectOptions(screen.getByLabelText('At'), 'bo');
    await userEvent.click(button('Next'));
    expect(screen.getByRole('dialog', { name: 'Cy shoots Bo?' })).toBeTruthy();
    expect(sent()).toEqual([]);
    await userEvent.click(button('Record'));
    expect(sent()).toEqual([{ type: 'make_claim', roleId: 'slayer', claim: 'shot', values: ['cy', 'bo'] }]);
  });

  it('preselects the block for the execution, and asks the script’s questions of it', async () => {
    const asked = { roleId: role('psychopath'), question: 'Did they win roshambo?' };
    const day = { ...DAY, block: { playerId: id('bo'), votes: 2 }, executionQuestions: [asked] };
    show(view('day', { day }), 'day');
    await userEvent.click(button('Execute Bo'));
    expect(button('Execute').disabled).toBe(true);
    await userEvent.click(button('Yes'));
    await userEvent.click(button('Execute'));
    expect(sent()).toEqual([{ type: 'execute', playerId: 'bo', yes: ['psychopath'] }]);
  });

  it('a different choice of who is executed starts the questions again', async () => {
    const asked = { roleId: role('psychopath'), question: 'Did they win roshambo?' };
    const day = { ...DAY, block: { playerId: id('bo'), votes: 2 }, executionQuestions: [asked] };
    show(view('day', { day }), 'day');
    await userEvent.click(button('Execute Bo'));
    await userEvent.click(button('Yes'));
    await userEvent.click(button('Cancel'));
    await userEvent.selectOptions(screen.getByLabelText('Executed today'), 'ann');
    await userEvent.click(button('Execute Ann'));
    expect(button('Execute').disabled).toBe(true);
  });

  it('lists what has been said in public today', () => {
    const day = { ...DAY, claimed: [{ text: 'Bo shoots Cy.', lines: ['Nothing happens.'] }] };
    show(view('day', { day }), 'day');
    expect(screen.getByText('Bo shoots Cy.').textContent).toBe('Bo shoots Cy. Nothing happens.');
  });

  it('asks nothing when nobody is executed', async () => {
    const asked = { roleId: role('psychopath'), question: 'Did they win roshambo?' };
    show(view('day', { day: { ...DAY, executionQuestions: [asked] } }), 'day');
    await userEvent.click(button('No one'));
    expect(screen.queryByText('Did they win roshambo?')).toBeNull();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'No one' }));
    expect(sent()).toEqual([{ type: 'execute', playerId: null, yes: [] }]);
  });

  it('once executed, says what to tell the table and leaves only the night', async () => {
    show(view('day', { day: { ...DAY, closed: true }, tell: ['Bo is executed and dies.'] }), 'day');
    expect(screen.getByText('Bo is executed and dies.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nominate' })).toBeNull();
    await userEvent.click(button('Start the night'));
    expect(sent()).toEqual([{ type: 'begin_night' }]);
  });
});

describe('the steward’s actions', () => {
  const spec = {
    key: 'k',
    title: 'Empath',
    prompt: 'Choose a player.',
    fields: [{ kind: 'player', label: 'Player', options: ['bo', 'cy'] }],
    distinct: false,
    allowDecline: false,
  };
  const specs = [spec] as unknown as PlayerView['me']['actions'];
  const lit = () => screen.getByRole('link', { name: 'Actions' }).className;

  it('take the night choice, and then have nothing to say', async () => {
    const { rerender } = show(view('night', { night: NIGHT, me: me({ actions: specs }, 'collecting') }), 'actions');
    expect(button('Submit').disabled).toBe(true);
    await userEvent.selectOptions(screen.getByRole('combobox'), 'bo');
    await userEvent.click(button('Submit'));
    expect(sent()).toEqual([{ type: 'submit_night', actions: { k: { values: ['bo'] } } }]);
    rerender(<Console view={view('night', { night: NIGHT, me: me() })} tab="actions" />);
    expect(screen.getByText('Nothing to do now.')).toBeTruthy();
  });

  it('take a question in the night, with the tab marked until it is answered', async () => {
    const v = view('night', { night: NIGHT, me: me({ questions: specs }) });
    const { rerender } = show(v, 'table');
    expect(screen.queryByText('Choose a player.')).toBeNull();
    expect(lit()).not.toBe('');
    rerender(<Console view={v} tab="actions" />);
    await userEvent.selectOptions(screen.getByRole('combobox'), 'cy');
    await userEvent.click(button('Submit'));
    expect(sent()).toEqual([{ type: 'answer_question', key: 'k', choice: { values: ['cy'] } }]);
    rerender(<Console view={view('night', { night: NIGHT, me: me() })} tab="table" />);
    expect(lit()).toBe('');
  });

  it('take a question by day, which My role then has not', async () => {
    const prompt = { ...spec, prompt: 'Who said the word?', recorded: null };
    const v = view('day', { me: me({ dayPrompts: [prompt] as never }) });
    const { rerender } = show(v, 'actions');
    await userEvent.selectOptions(screen.getByRole('combobox'), 'cy');
    await userEvent.click(button('Save'));
    expect(sent()).toEqual([{ type: 'answer_day_prompt', key: 'k', values: ['cy'] }]);
    rerender(<Console view={v} tab="role" />);
    await userEvent.click(screen.getAllByRole('button')[0] as HTMLElement);
    expect(screen.queryByText('Who said the word?')).toBeNull();
  });
});

describe('the steward’s seat', () => {
  it('is shown in the seating and the circle', () => {
    const { unmount } = show(view('setup'), 'setup');
    const seating = within(screen.getByRole('heading', { name: 'Seating' }).parentElement as HTMLElement);
    expect(seating.getAllByRole('listitem')[0]?.textContent).toBe('Ann (you)');
    unmount();
    show(view('day'), 'table');
    expect(button('Seat 1: Ann, alive, you')).toBeTruthy();
  });
});

describe('the autoplay toggle', () => {
  it('is on for the steward and switches back until the deal, then stays, locked', async () => {
    const { unmount } = show(view('setup'), 'setup');
    const box = screen.getByRole('checkbox', { name: 'Steward' }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    await userEvent.click(box);
    expect(sent()).toEqual([{ type: 'leave_autoplay' }]);
    unmount();
    show(view('day'), 'setup');
    const locked = screen.getByRole('checkbox', { name: 'Steward' }) as HTMLInputElement;
    expect([locked.checked, locked.disabled]).toEqual([true, true]);
    await userEvent.hover(locked);
    expect(screen.getByRole('tooltip').textContent).toBe(STEWARD_LOCKED);
  });

  it('heads the settings', () => {
    show(view('setup'), 'setup');
    const settings = screen.getByRole('heading', { name: 'Settings' }).parentElement!;
    expect(settings.querySelector('input')).toBe(screen.getByRole('checkbox', { name: 'Steward' }));
  });

  it('is off for the Storyteller until the game starts', async () => {
    render(<AutoplayToggle on={false} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Steward' }));
    expect(sent()).toEqual([{ type: 'choose_autoplay' }]);
  });
});

describe('the table', () => {
  it('shows who is dead and has a vote, and no character', () => {
    show(view('day'), 'table');
    expect(button('Seat 3: Cy, dead, no vote left')).toBeTruthy();
    expect(screen.queryByText('Empath')).toBeNull();
  });

  it('marks a player away', async () => {
    show(view('day'), 'table');
    await userEvent.click(button(/Seat 2: Bo/));
    await userEvent.click(button('Mark as away'));
    expect(sent()).toEqual([{ type: 'set_away', playerId: 'bo', away: true }]);
  });
});

describe('the steward’s own role', () => {
  const secrets = me({
    grants: [],
    messages: [
      { kind: 'night', n: 1, title: 'Empath', lines: ['You learn 2.'] },
    ] as unknown as PlayerView['me']['messages'],
  });

  it('is on no other tab', () => {
    for (const tab of ['lobby', 'night', 'day', 'table', 'actions', 'story']) {
      const { container, unmount } = show(view('day', { me: secrets }), tab);
      expect(container.textContent).not.toContain('You learn 2.');
      expect(container.textContent).not.toContain('Empath');
      unmount();
    }
  });

  it('is covered until pressed', async () => {
    show(view('day', { me: secrets }), 'role');
    expect(screen.queryByText('You learn 2.')).toBeNull();
    await userEvent.click(button('Show my information'));
    expect(screen.getByText('You learn 2.')).toBeTruthy();
  });
});

describe('the story', () => {
  it('is the public day until the game has ended', () => {
    const v = view('day', { publicStory: [{ n: 1, lines: ['Nobody died in the night.'] }] });
    const { rerender } = show(v, 'story');
    expect(screen.getByText('Nobody died in the night.')).toBeTruthy();
    const revealed: StewardView['revealed'] = {
      story: [],
      players: [{ id: id('bo'), name: 'Bo', character: role('imp'), believed: null, alignment: 'evil', alive: true }],
      bluffs: [role('empath')],
    };
    rerender(<Console view={view('ended', { revealed })} tab="story" />);
    expect(screen.getByText(/Imp, evil/)).toBeTruthy();
    expect(screen.getByText('Demon bluffs: Empath.')).toBeTruthy();
  });
});

describe('a phone in autoplay', () => {
  it('says once that its role has been seen', async () => {
    const { rerender } = render(<MyRole view={me()} />);
    await userEvent.click(button(/reveal|tap|show/i));
    expect(sent()).toEqual([{ type: 'seen_role' }]);
    run.mockClear();
    rerender(<MyRole view={me({ hasSeenRole: true })} />);
    await userEvent.click(screen.getAllByRole('button')[0] as HTMLElement);
    expect(sent()).toEqual([]);
  });

  it('says nothing of it in a Storyteller’s game', async () => {
    const { steward: _, ...plain } = me();
    render(<MyRole view={plain} />);
    await userEvent.click(screen.getAllByRole('button')[0] as HTMLElement);
    expect(sent()).toEqual([]);
  });

  it('asks its day question under the covered role, and sends the answer', async () => {
    const prompt = {
      key: 'word',
      title: 'Mezepheles',
      prompt: 'Who said the word?',
      fields: [{ kind: 'player', label: 'Player', options: ['bo', 'cy'] }],
      distinct: false,
      allowDecline: true,
      recorded: null,
    };
    render(<MyRole view={me({ hasSeenRole: true, dayPrompts: [prompt] as never })} />);
    expect(screen.queryByText('Who said the word?')).toBeNull();
    await userEvent.click(screen.getAllByRole('button')[0] as HTMLElement);
    await userEvent.selectOptions(screen.getByRole('combobox'), 'cy');
    await userEvent.click(button('Save'));
    expect(sent()).toEqual([{ type: 'answer_day_prompt', key: 'word', values: ['cy'] }]);
  });

  it('keeps what the role was told and may see under the cover, with what was last saved for its question', async () => {
    const prompt = {
      key: 'word',
      title: 'Mezepheles',
      prompt: 'Who said the word?',
      fields: [{ kind: 'player', label: 'Player', options: ['bo', 'cy'] }],
      distinct: false,
      allowDecline: true,
      recorded: [],
    };
    const view = me({
      hasSeenRole: true,
      grants: [{ title: 'Grimoire', lines: ['Bo: Imp', 'Cy: Empath'] }],
      reminder: 'You may not nominate.',
      dayPrompts: [prompt] as never,
    });
    render(<MyRole view={view} />);
    expect(screen.queryByText('Bo: Imp')).toBeNull();
    await userEvent.click(screen.getAllByRole('button')[0] as HTMLElement);
    expect(screen.getByText('Grimoire')).toBeTruthy();
    expect(screen.getByText('Bo: Imp')).toBeTruthy();
    expect(screen.getByText('Cy: Empath')).toBeTruthy();
    expect(screen.getByText('You may not nominate.')).toBeTruthy();
    expect(screen.getByText('Saved: nobody.')).toBeTruthy();
  });

  it('offers the Storyteller’s job to the one asked, and tells everyone who took it', () => {
    const asked = { ...me({ offeredStoryteller: true }), tableNotes: ['Bo is the Storyteller now.'] };
    render(<TableNotes view={asked} />);
    expect(button(/Become the Storyteller/)).toBeTruthy();
    expect(screen.getByText('Bo is the Storyteller now.')).toBeTruthy();
    cleanup();
    expect(render(<TableNotes view={me()} />).container.textContent).toBe('');
  });
});

/** A held button, pressed and held to the end. */
const hold = async (name: string | RegExp) => {
  await userEvent.click(button(name));
  await act(() => vi.advanceTimersByTimeAsync(3000));
};

describe('the lobby', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));

  it('lists who has joined, renames anyone, removes anyone but the steward, and opens setup', async () => {
    show(view('lobby', { players: [player('Ann', 0), player('Bo', 1, { connected: false })] }), 'lobby');
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((li) => li.textContent?.split('Rename')[0])).toEqual(['Ann (you)', 'Bo']);
    expect(rows[1]?.querySelector('[title]')?.getAttribute('title')).toBe('Offline');
    expect(within(rows[0] as HTMLElement).queryByRole('button', { name: 'Remove' })).toBeNull();
    await userEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: 'Rename' }));
    await userEvent.clear(screen.getByLabelText('New name'));
    await userEvent.type(screen.getByLabelText('New name'), 'Bob{Enter}');
    expect(sent()).toContainEqual({ type: 'steward_rename', playerId: 'bo', name: 'Bob' });
    await userEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: 'Remove' }));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(sent()).toContainEqual({ type: 'steward_remove', playerId: 'bo' });
    await userEvent.click(
      within(screen.getByRole('heading', { name: 'Players (2)' }).closest('section') as HTMLElement).getByRole(
        'button',
        { name: 'Continue to setup' },
      ),
    );
    expect(sent()).toContainEqual({ type: 'steward_open_setup' });
  });

  it('once the game runs, only lists them', () => {
    show(view('day'), 'lobby');
    expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue to setup' })).toBeNull();
  });
});

describe('the night, more', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));

  it('says when it is not night, and opens the night once roles are out', async () => {
    show(view('day'), 'night');
    expect(screen.getByText('It is not night.')).toBeTruthy();
    cleanup();
    const briefing = view('night', { seenRole: { seen: 1, of: 3 } });
    show({ ...briefing, phase: { ...briefing.phase, stage: 'briefing' } }, 'night');
    expect(screen.getByText('1 of 3 players have looked at their role. Yours is on My role.')).toBeTruthy();
    await userEvent.click(button('Open the night'));
    expect(sent()).toEqual([{ type: 'open_night' }]);
  });

  it('adds time, skips the late once they are named, retries, and waits no longer for questions', async () => {
    show(view('night', { night: { ...NIGHT, names: [id('bo')], stuck: true } }), 'night');
    await userEvent.click(button('Add a minute'));
    await hold(/Skip/);
    await userEvent.click(button('Try again'));
    expect(sent()).toEqual([
      { type: 'add_time', seconds: 60 },
      { type: 'skip_player', playerId: 'bo' },
      { type: 'retry_night' },
    ]);
    cleanup();
    run.mockClear();
    const closed = {
      ...NIGHT,
      notDone: 0,
      closed: true,
      dawn: 'soon' as const,
      dawnAt: Date.now() + 20_000,
      canSkip: true,
    };
    show(view('night', { night: closed }), 'night');
    expect(screen.getByText(/Dawn can be called in/).textContent).toBe('Dawn can be called in 0:20.');
    expect(screen.queryByText('Not done yet')).toBeNull();
    await hold('Wait no longer');
    expect(sent()).toEqual([{ type: 'skip_questions' }]);
    cleanup();
    show(view('night', { night: { ...closed, dawn: 'waiting', canSkip: false } }), 'night');
    expect(screen.getByText('Not yet: the night is not over.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Wait no longer' })).toBeNull();
  });
});

describe('the tabs, more', () => {
  it('go where they are pressed, by the router', async () => {
    show(view('day'), 'day');
    await userEvent.click(screen.getByRole('link', { name: 'Reference' }));
    expect(navigate).toHaveBeenLastCalledWith('/g/ABCD/steward/reference');
  });
});

describe('the table, more', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));

  it('takes back an offer of the Storyteller’s job, and abandons the game', async () => {
    show(view('day', { offered: id('bo') }), 'table');
    expect(screen.getByText('Bo has been asked to become the Storyteller. They have to agree.')).toBeTruthy();
    await userEvent.click(button('Take it back'));
    await hold('Abandon');
    expect(sent()).toEqual([{ type: 'offer_storyteller', playerId: null }, { type: 'abandon' }]);
  });

  it('a pressed player can be handed the steward’s job or asked to be Storyteller; the steward can become it', async () => {
    show(view('day'), 'table');
    await userEvent.click(button(/Seat 2: Bo/));
    expect(screen.getByText('Alive.')).toBeTruthy();
    await hold('Hand them the steward’s job');
    expect(sent()).toEqual([{ type: 'hand_steward', playerId: 'bo' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    run.mockClear();
    await userEvent.click(button(/Seat 2: Bo/));
    await hold('Ask them to become the Storyteller');
    expect(sent()).toEqual([{ type: 'offer_storyteller', playerId: 'bo' }]);
    run.mockClear();
    await userEvent.click(button(/Seat 1: Ann/));
    expect(screen.queryByRole('button', { name: 'Hand them the steward’s job' })).toBeNull();
    await hold('Become the Storyteller');
    expect(sent()).toEqual([{ type: 'offer_storyteller', playerId: 'ann' }]);
  });

  it('says how a dead player stands', async () => {
    show(view('day'), 'table');
    await userEvent.click(button(/Seat 3: Cy/));
    expect(screen.getByText('Dead, with no vote left.')).toBeTruthy();
  });
});

describe('setup, more', () => {
  it('in the lobby, opens setup; it names the roles autoplay left off; and its settings are the steward’s', async () => {
    show(view('lobby', { dropped: [role('imp')] }), 'setup');
    expect(screen.getByText('Left off the script, as autoplay cannot use them: Imp.')).toBeTruthy();
    await userEvent.click(
      within(screen.getByRole('heading', { name: 'Deal' }).closest('section') as HTMLElement).getByRole('button', {
        name: 'Continue to setup',
      }),
    );
    expect(sent()).toContainEqual({ type: 'steward_open_setup' });
    const countdown = screen.getByRole('spinbutton', { name: /countdown/i });
    fireEvent.change(countdown, { target: { value: '200' } });
    fireEvent.blur(countdown);
    expect(sent()).toContainEqual({ type: 'steward_settings', countdownSeconds: 200 });
    await userEvent.click(screen.getByRole('checkbox', { name: /deaths/i }));
    expect(sent()).toContainEqual({ type: 'steward_settings', announceDeaths: true });
  });
});

describe('the story, ended', () => {
  it('tells the whole game once it has ended', () => {
    const revealed = {
      players: [
        {
          id: id('ann'),
          name: 'Ann',
          character: role('empath'),
          believed: null,
          alignment: 'good' as const,
          alive: true,
        },
      ],
      bluffs: [],
      story: [
        { kind: 'night' as const, n: 1, deaths: [], revived: [], rows: [] },
        { kind: 'day' as const, n: 1, execution: null, deaths: [], other: [], notes: '' },
      ],
    };
    show(view('ended', { revealed }), 'story');
    expect(screen.getByRole('button', { name: /Night 1/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '☀ Day 1' })).toBeTruthy();
  });
});
