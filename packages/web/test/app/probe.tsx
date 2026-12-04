// A stand-in screen for the app shell's tests: it says which view it was given and sends commands as screens do.
import { useState } from 'react';
import type { Command } from '@ct/protocol';
import { useCards, useCommand, useNames } from '../../src/app/store';

function Sender({ type }: { type: 'open_setup' | 'start_night' }) {
  const { run, pending } = useCommand();
  const [state, setState] = useState('idle');
  const send = async () => {
    setState('waiting');
    const ack = await run({ type } as Command);
    setState(ack.ok ? 'done' : 'refused');
  };
  return (
    <>
      <button onClick={() => void send()}>Send {type}</button>
      <p>
        {type}: {state}
        {pending ? ' (pending)' : ''}
      </p>
    </>
  );
}

export function Probe({ kind, tab = null }: { kind: string; tab?: string | null }) {
  const { table, act } = useCards();
  const names = useNames();
  return (
    <div>
      <p>{tab ? `${kind} screen, tab ${tab}` : `${kind} screen`}</p>
      <p>cards: {table ? 'open' : 'none'}</p>
      <p>
        names: {Object.values(names.players).join(', ')}; roles: {Object.values(names.roles).join(', ')}
      </p>
      <button onClick={() => act({ type: 'sit' })}>Sit</button>
      <Sender type="open_setup" />
      <Sender type="start_night" />
    </div>
  );
}
