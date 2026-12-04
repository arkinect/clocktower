// The Story tab: a table per night and labelled lines per day. Views are built by hand: the web never imports the rules.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { StorytellerView } from '@ct/protocol';

vi.mock('../../src/app/store', () => ({
  useGame: () => ({ catalog: [{ roleId: 'empath', name: 'Empath', type: 'townsfolk' }], jinxes: [] }),
  useCommand: () => ({ run: vi.fn(async () => ({ ok: true })), pending: false }),
  useNames: () => ({ players: { a: 'Ann', b: 'Bo' }, roles: { empath: 'Empath', imp: 'Imp' } }),
}));

import { Log, Story } from '../../src/storyteller/Story';

afterEach(cleanup);

const row = (over: Record<string, unknown>) => ({
  playerId: 'a',
  seat: 0,
  name: 'Ann',
  character: 'empath',
  believed: null,
  alignment: 'good',
  aliveAtStart: true,
  aliveAtEnd: true,
  causes: [],
  actions: [],
  received: [],
  ...over,
});

const view = {
  story: [
    {
      kind: 'night',
      n: 1,
      deaths: ['b'],
      revived: [],
      rows: [
        row({
          causes: ['poisoned:Poisoner'],
          received: [
            { title: 'Empath', lines: ['2'], truth: ['0'] },
            { title: 'Demon information', lines: ['Your minion is Bo.'], truth: null },
          ],
        }),
        row({
          playerId: 'b',
          seat: 1,
          name: 'Bo',
          character: 'imp',
          alignment: 'evil',
          aliveAtEnd: false,
          actions: [{ roleId: null, slot: 'Imp', input: 'Bo', outcome: 'Bo dies' }],
        }),
      ],
    },
    { kind: 'day', n: 2, execution: null, deaths: [], other: [], notes: 'Quiet' },
  ],
} as unknown as StorytellerView;

describe('the Story tab', () => {
  it('draws each night as a table with the six 0.4.2 columns', () => {
    render(<Story view={view} />);
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['#', 'Player', 'Role', 'Drunk / poisoned', 'Targets and outcome', 'Information received']);
  });

  it('shows the truth under false information, and "sober" for an unimpaired row', () => {
    render(<Story view={view} />);
    expect(screen.getByText('Truth: 0')).toBeTruthy();
    expect(screen.getByText('Poisoned by the Poisoner')).toBeTruthy();
    expect(screen.getByText('sober')).toBeTruthy();
    expect(screen.getByText('(died)', { exact: false })).toBeTruthy();
    expect(screen.getByText('Imp:')).toBeTruthy();
  });

  it('heads information with no role name, but keeps other titles', () => {
    render(<Story view={view} />);
    expect(screen.queryByText('Empath:')).toBeNull();
    expect(screen.getByText('Truth: 0').parentElement?.textContent).toBe('2Truth: 0');
    expect(screen.getByText('Demon information:')).toBeTruthy();
  });

  it('a day is a few labelled lines', () => {
    render(<Story view={view} />);
    expect(screen.getByText('Execution: none')).toBeTruthy();
    expect(screen.getByText('Died during the day: nobody')).toBeTruthy();
    expect(screen.getByText('Notes: Quiet')).toBeTruthy();
    expect(screen.queryByText(/Other:/)).toBeNull();
  });

  it('folds a night away from its heading', async () => {
    render(<Story view={view} />);
    await userEvent.click(screen.getByRole('button', { name: /Night 1/ }));
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('the Story tab, more', () => {
  it('is empty until Night 0 is published', () => {
    render(<Story view={{ story: [] } as unknown as StorytellerView} />);
    expect(screen.getByText('The story starts when Night 0 is published.')).toBeTruthy();
  });

  it('a day names the executed, each death with its cause, and what else happened', () => {
    const day = {
      kind: 'day',
      n: 3,
      execution: { playerId: 'b', died: true },
      deaths: [
        { playerId: 'a', cause: 'slayer_shot' },
        { playerId: 'b', cause: 'witch_curse' },
      ],
      other: ['Ann nominates Bo.', '3 voted.'],
      notes: '',
    };
    render(<Story view={{ story: [day] } as unknown as StorytellerView} />);
    expect(screen.getByText('Execution:').textContent).toBe('Execution: Bo');
    expect(screen.getByText(/Died during the day/).textContent).toBe(
      'Died during the day: Ann (slayer shot), Bo (witch curse)',
    );
    expect(screen.getByText('Other: Ann nominates Bo. 3 voted.')).toBeTruthy();
    expect(screen.queryByText(/Notes:/)).toBeNull();
  });

  it('a night says who was brought back, who believes what, who died in it and who was dead already', () => {
    const night = {
      kind: 'night',
      n: 2,
      deaths: [],
      revived: ['a'],
      rows: [
        row({ believed: 'imp', aliveAtEnd: false }),
        row({ playerId: 'b', seat: 1, name: 'Bo', aliveAtStart: false, aliveAtEnd: false, character: null }),
      ],
    };
    render(<Story view={{ story: [night] } as unknown as StorytellerView} />);
    expect(screen.getByText(/Deaths:/).textContent).toBe('Deaths: none · Revived: Ann');
    const [ann, bo] = screen.getAllByRole('row').slice(1) as HTMLElement[];
    expect(ann?.textContent).toContain('Ann (died)');
    expect(ann?.textContent).toContain('Empath thinks Imp');
    expect(bo?.textContent).not.toContain('(died)');
    expect(bo?.className).not.toBe('');
    expect(bo?.textContent).toContain('—');
  });
});

describe('the command log', () => {
  const exported = {
    engineVersion: 7,
    log: [
      { now: 0, actor: null, command: { type: 'join', name: 'Ann' } },
      { now: 1000, actor: 'a', command: { type: 'seen_role' } },
      { now: 2000, actor: 'st', command: { type: 'open_setup' } },
    ],
  };

  it('lists every command, newest first, with who sent it and its arguments', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => exported }));
    vi.stubGlobal('fetch', fetch);
    render(<Log view={{ code: 'my game' }} />);
    expect(await screen.findByRole('heading', { name: 'Command log (3)' })).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith('/api/g/my%20game/export');
    // Each line without its clock time.
    const items = screen
      .getAllByRole('listitem')
      .map((li) => li.textContent?.replace(li.querySelector('span')?.textContent ?? '', '').trim());
    expect(items).toEqual(['open setup Storyteller', 'seen role Ann', 'join  {"name":"Ann"}']);
    expect(screen.getByText(/^Version /)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('says when it cannot be loaded, and has nothing to report', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('offline'))),
    );
    render(<Log view={{ code: 'g' }} />);
    expect(await screen.findByText('The log could not be loaded.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Report a problem' }) as HTMLButtonElement).disabled).toBe(true);
    vi.unstubAllGlobals();
  });

  it('downloads the whole export as a problem report', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => exported })),
    );
    const blobs: Blob[] = [];
    // jsdom has no object URLs.
    Object.assign(URL, {
      createObjectURL: (b: Blob) => (blobs.push(b), 'blob:x'),
      revokeObjectURL: () => undefined,
    });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    render(<Log view={{ code: 'g1' }} />);
    await screen.findByRole('heading', { name: 'Command log (3)' });
    await userEvent.click(screen.getByRole('button', { name: 'Report a problem' }));
    expect(names).toEqual(['clocktower-g1.json']);
    // jsdom's Blob has no text(): read it as a browser would.
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blobs[0] as Blob);
    });
    expect(JSON.parse(text)).toEqual(exported);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
