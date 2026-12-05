# Testing

How the tests of this repository are written, and what a change must bring with it. Read this before writing a test.
It is the lasting form of what the test audit of November and December 2026 settled ([test-gaps.md](test-gaps.md), kept
until the owner deletes it, has the history and the figures).

## What a test is for

- **A test states a rule.** It reads as a rule of the game or of the app: "the first chooser is drunk and the Goon takes
  their alignment", not "calls applyGoon". The role's own text, its wiki page and [rulings.md](rulings.md) decide what is
  right, not what the code does now. Never write a test that holds a wrong answer in place: fix the bug instead.
- **A covered line is not a tested line.** `rules` once ran 99% of its lines while nearly 3 in 10 deliberate mistakes in
  it went unnoticed. Coverage finds code no test runs. Only a test that checks the result finds code that is wrong.
- **Test the case where the rule does not apply.** Most mistakes no test caught were a condition turned to `true` or
  `false`, or `&&` swapped for `||`. So the missing test is usually the other side: someone else's ability, the wrong
  night, the dead holder, the drunk or poisoned one, the second time, the player with no seat.
- **The suite is judged by design, not size.** Enough tests, each well built. Prefer, in this order: a stronger
  assertion in an existing test, one more case in an existing table or loop, a new `it`. A looped case must name itself
  when it fails: give `expect` a label.
- **Don't chase one mutant with one test.** A group of misses in one function usually shows one missing rule. Write the
  rule.

## The standard every change meets

- **100% of lines, in every package.** CI runs `npm run test:coverage` on every push and pull request, and a line no test
  runs fails the build. Branch floors are set in each package's vitest config (`rules` 97.5, `server` 98, `web` 92);
  don't lower them.
- **A guard no game can reach is still tested**: call it directly, or play it with a character made up in the test (see
  [Made-up characters](#made-up-characters)). It is never left out, and never deleted because nothing reaches it.
- **No coverage or Stryker ignore comments.** Not one, for any reason.
- **Every new test is seen to fail.** Break the line it is for, run the test, watch it fail, put the line back. A test
  that has never failed has not been shown to test anything. Do the breaking in a separate clone (see
  [Checking a test can fail](#checking-a-test-can-fail)), so an interrupted run never leaves the working copy broken.
- **Change the source only to fix a bug**, or to pull logic out so it can be tested with nothing about it changing.
  Never export something only for a test, and never copy the implementation into the expected value.

## Tests that cannot fail

The audit found several. Watch for:

- an assertion on a decision, field or key that no longer exists (`toBeUndefined` on a typo passes forever);
- `Object.keys` on a `Map`, which is always `[]`;
- an `expect` inside a branch or loop that never runs. If a loop's `expect` matters, also check the loop ran
  (`expect(rows).toHaveLength(3)`);
- `toMatch` on a regex so loose any text passes;
- a mocked function whose calls are never checked.

## Words

Text is checked in two ways.

- **Everywhere, automatically.** `rules/test/helpers/words.ts` runs after every command a rules test sends: the whole
  game, the reply, the Storyteller's console, every refusal and every phone a test opens. No string may be blank (except
  the fields named there, each with its reason), and none may say `undefined`, `NaN`, `[object Object]` or `(nobody)`.
  A new field that may be empty is added to that list with why.
- **By hand, where the words carry something** (owner, 4 Dec): a log line, notice or refusal that carries a name, a
  number or a result is tested for that name, number or result. A fixed line's exact wording is not tested.

## Where a test goes

| What                                               | Where                                                 |
| -------------------------------------------------- | ----------------------------------------------------- |
| One role                                           | `rules/test/roles/<role>.test.ts`                     |
| A jinx                                             | `rules/test/roles/jinxes.test.ts`, or the role's file |
| A topic that cuts across roles                     | `rules/test/scenarios`                                |
| Commands, refusals, saving, schemas                | `rules/test/core`                                     |
| A hook or path no current role uses                | `rules/test/framework`                                |
| What a player or the Storyteller is shown          | `rules/test/views`                                    |
| Autoplay                                           | `rules/test/autoplay`                                 |
| A whole random game                                | `rules/test/games`                                    |
| The server: sockets, HTTP, sessions, the store     | `server/test`                                         |
| A screen, under the same folder as it has in `src` | `web/test/<folder>`, with views from `test/views.ts`  |
| The pieces fitting together in a browser           | `web/e2e`                                             |

`protocol` has no tests of its own: its schemas are tested from `rules/test/core`.

## Writing a rules test

Read `rules/test/scenario.ts` first. Most rules tests are written in it:

```ts
const cast = { ann: 'goon', bo: 'poisoner', cy: 'imp', di: 'empath', ed: 'butler' };

it('the first chooser is drunk and the Goon takes their alignment', () => {
  const s = scene(cast)
    .start()
    .submit({ bo: ['ann'], ed: ['ann'] })
    .dawn();
  expect(s.alignment('ann')).toBe('evil');
  expect(s.impaired('bo')).toBe(true);
  expect(s.impaired('ed')).toBe(false);
});
```

- The keys of the cast are the seats, in order. `t1`-`t9`, `o1`-`o3`, `m1`-`m3` and `d1`-`d2` are plain characters with
  no ability (`test/helpers/plain.ts`): use them for seats the test doesn't care about, so no real ability gets in the
  way.
- Options: `believed` for what a player was told they are (a Drunk), `fields` for setup choices, `extra` for roles on
  the script but not dealt.
- The scene drives the game: `start`, `submit`, `review`, `answer`, `dawn`, `dusk`, `nextNight`, `execute`, `kill`,
  `nominate`, `prompt`. It reads it back: `alive`, `dead`, `character`, `alignment`, `impaired`, `inbox`, `row`,
  `truth`, `final`, `winners`. `s.g` is the whole game when you need more.
- Some engine facts that catch people out:
  - an execution kills at dusk; `kill` (the Storyteller's Dead button) kills at once;
  - a new character keeps the player's alignment (ruling "A new character keeps its alignment").
- Check what a person could see: the state, the log, the history, the inbox, the view. Check `history` entries with
  `toMatchObject`, reason included.

### Made-up characters

The engine has paths for official roles that are not built yet: Travellers, Fabled and Loric, prompts, recording
nominations and votes, madness, and the hooks in [mechanics.md](mechanics.md). They stay, and so do their tests. A path
no current role reaches is tested with a throwaway character registered in the test, as
`rules/test/framework/mechanics.test.ts` does:

```ts
function fake<S>(def: Parameters<typeof defineRole<S>>[0]): RoleId {
  registerRole(defineRole<S>(def) as RoleDef);
  return def.id;
}
```

Give it an id starting `x-` so it can never be taken for a real role.

### Random games

`rules/test/games` plays whole random games with every Storyteller command and checks hidden information, saving,
replay, and that a kept resolution is what a fresh one would be. `FUZZ_GAMES` (100 by default, 2,000 nightly) and
`FUZZ_SEED` control them; a failure names its seed, so `FUZZ_SEED=<seed> FUZZ_GAMES=1 npm test` plays it alone. Leave
the default count alone: variety finds bugs here, volume does not.

## Writing a server test

`server/test/helpers/client.ts` is a headless client: the same HTTP calls and socket messages a phone makes. Start a
server with `start(testConfig())`, close every one you open in `afterEach`, and drive it as players would. Use fake
timers rather than real waits of a few milliseconds: real ones make a branch covered on some runs and not on others.

## Writing a web test

- Build views by hand with `web/test/views.ts`, as the server would send them. The web never imports the rules.
- Mock the store's hooks (`useCommand`, `useGame`, `useNames`) and check the **command that is sent**, not the
  component's state.
- Find things as a person does: by role and label (`getByRole('button', { name: 'Dead' })`), not by class or test id.
- The store, the router and the socket are tested through a fake socket (`web/test/app`), because every other test
  mocks them.
- Logic inside a screen (the waiting games' moves and scores, say) is tested as plain functions.
- The browser tests in `web/e2e` are the proof that the pieces fit. They count towards no coverage figure and are not a
  reason to skip the unit test of a rule a screen decides. Lil' Monsta is not a day event: keep it out of
  `day-events.spec.ts`.

## Bugs

It is a bug when the app crashes, loses or leaks something, contradicts itself, or breaks a rule the role's text, its
wiki page or [rulings.md](rulings.md) states. Write the test that fails, then fix the cause with the smallest change
that is right. Where the rules are silent or disagree, or a fix would change what people see on purpose or break saved
games, don't settle it: ask the owner, and record the answer in [rulings.md](rulings.md).

## Running

```sh
npm test                        # every package
npm run test:coverage           # with the lines no test runs listed; what CI runs
npm run test:e2e -w @ct/web     # browser tests, after npm run build
npx vitest run test/roles/goon.test.ts   # one file, from inside a package
```

Node 22, or `./dev.sh <command>` to run in a container.

## Checking a test can fail

Break-check in a clone outside the repository, never the working copy:

1. Make a clone once (`git clone . ../verify && cd ../verify && npm ci`).
2. Before each check, copy the working tree's `packages/*/src` and `packages/*/test` over the clone's (delete and copy,
   so a removed file goes too).
3. In the clone, break the line the test is for: flip the condition, drop the call, return the other value.
4. Run the one test file. It must fail. Then put the line back.

Never copy anything from the clone back.

## Mutation testing

Mutation testing makes one small mistake in the code, runs the tests, and sees whether any test fails. A mistake no
test notices is a **survivor**. The tool is Stryker. It is not in the repository's `package.json`, and stays out: run it
in a clone, because it rewrites the source while it runs. The setup and timings are under "How to measure" in
[test-gaps.md](test-gaps.md) (move them here before that file is deleted).

Run it on a file when you write or change a rule of any weight. Every survivor gets a test, or a row in the survivors
table with one of three reasons:

- **no difference**: the change alters nothing anyone could see;
- **can't happen**: the code guards against something no game can reach (and the guard itself is still run by a test);
- **future role**: the path is for a role that does not exist yet and has no made-up character.

"Hard to test" is not a reason.

## Before you finish

- [ ] Every new or changed line is run by a test, and `npm run test:coverage` passes.
- [ ] Every new test was seen to fail.
- [ ] Each test reads as a rule, and checks the case where the rule does not apply too.
- [ ] No ignore comments, no exports for tests, no expected values copied from the code.
- [ ] `npm run typecheck`, `npm run lint` and `npm run format:check` pass.
