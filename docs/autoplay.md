# Autoplay

Autoplay is the second way to host a game. Nobody is the Storyteller: the app deals, makes the rulings, runs the
nights and decides the end. Whoever hosts is the **steward**. They play too, with a seat and a character, and their
console shows only what the table knows. The steward's job is the table's paperwork: opening the night, entering
nominations, votes, claims and the execution, and calling dawn.

The code is `rules/src/phases/autoplay.ts` (the steward's commands and the server's own steps), `rules/src/setup/deal.ts`
(the deal), `rules/src/views/steward.ts` (the steward's view) and `web/src/steward` (the console). Tests are in
`rules/test/autoplay`.

## The one rule

**Nothing may tell the steward anything the table does not know.** They play, so a hidden fact that reaches them
through the app spoils the game. Every part of autoplay follows from that:

- The steward's view is built up from public facts and their own player's view. It is never a Storyteller's view with
  fields taken out, as a field added later would leak.
- A steward's command is refused, and its refusal worded, by public facts only. "No legal set of characters could be
  found for 7 players on this script", never which character was the problem.
- What happens by day is the same whoever is secretly what: a Slayer's shot that misses, a bluffer's claim, a drunk
  Slayer and a spent one all read "Nothing happens."
- Nothing waits on a hidden question. Dawn is not offered for 30 seconds after the night closes, whatever the night is
  doing, so how long it takes says nothing. The execution and the night never wait on a question about a character.
- Deaths are told in seat order, never why.
- The Log tab replays the whole game, so it opens only once the game has ended.

## Turning it on

The **Steward** box heads the Storyteller's Settings, in the lobby and in setup. Ticking it (`choose_autoplay`):

- makes the Storyteller the steward, and seats them;
- takes the roles autoplay cannot run off the script, and keeps them aside to give back if the box is unticked;
- has every player told when their character changes, as there is no Storyteller to tell them.

Once the characters are dealt the box stays, locked: unticking and ticking again would let the deal be redone.

Then nobody is the Storyteller: every Storyteller command is refused, from anyone, and nobody is sent a Storyteller's
view. The steward's commands are their own list (`by: 'steward'`), and none takes a `force`.

## The deal

The steward sets the script, the seats and, if they like, the counts (always 1 Demon), then deals (`deal`). The deal
is drawn by the app and nobody sees it:

- The characters are drawn first, evenly, following the counts and the characters' own setup rules (a Baron's
  Outsiders, a Godfather's or Balloonist's either way). They never follow who asked for what.
- Then who gets which. A player who asked for a character type is twice as likely to get each character of it.
- Then everything else a Storyteller would choose: the Drunk's believed Townsfolk, the red herring (from every good
  player, the Fortune Teller and the Drunk included), the Demon's three bluffs (from every good character not in play,
  Outsiders too), the Mezepheles' word, Lil' Monsta's Minion (from the Minions not in play, the Marionette aside).
- A choice needed when an ability is gained later (a red herring for a Philosopher who becomes the Fortune Teller) is
  drawn then (`drawnWhenGained`), unless one is already in play.
- A character the Storyteller held back for themselves before switching to autoplay is never dealt.

The deal is refused before everyone is seated, for more than 15 players, and by a script that cannot make a game: too
short, short of a character type, or too few good characters left over for the bluffs. Each refusal is about the
script and the table, never about who would hold what.

## The night

1. **Briefing.** The steward opens the night (`open_night`), which starts the countdown (`countdownSeconds`). They may
   add time.
2. **Collecting.** Everyone presses done, with a night action or not: a player with nothing to do gets a picker that
   does nothing, so nobody can tell who wakes. Once the countdown is over, the steward may skip a late player: an
   optional ability is declined, one that must choose chooses at random. A player marked **away** is not waited for:
   their choices are drawn when the night closes.
3. **Closing.** When nobody is left to wait for, the server closes the night by itself (`auto_close`). It answers any
   question put to a player who is away (`auto_answer`).
4. **Dawn.** The steward may call dawn 30 seconds after the night closed, once every question is answered. A question
   still open after those 30 seconds (or after `followUpExtensionSeconds`, if longer) can be played on without
   (`skip_questions`): it is answered at random. The record says who died in the night and who is alive again, and what the night announced.

Every player sees one screen from their own submission to dawn, questions out or not.

## The day

The steward enters what happens at the table. Each entry goes in the public record, the Day tab and the Story.

- **Nominations.** Anything a nomination sets off happens at once (`onNomination`): a Virgin, the Golem, the
  Inquisitor, a Witch's or Witch King's curse. If it executes someone, the day is over. The latest nomination can be
  undone while nothing has come of it and it has not been voted on.
- **Votes.** The steward enters who voted. It takes half the living (rounded up, as the table knows who is alive) to
  put someone on the block; more votes than the last takes it, a tie clears it. A dead player's vote is spent, and
  given back if the count is corrected.
- **Claims.** Something said in public that an ability acts on, listed from the script whoever is in play
  (`claims` and `onClaim`): a Slayer's shot, a Psychopath's kill, a Damsel or White Hart guess, a Juggler's guesses, a Moonchild's
  choice. A bluff, a drunk, a spent ability and a miss all read the same.
- **Private prompts.** A role that must tell the app something only its holder knows answers on their own phone
  (`asksHolder`): the Mezepheles, asked who first said the word.
- **Reminders.** A rule nobody enforces is told to its holder in private (`reminder`): the Butler's vote, the Zealot's,
  the Golem's and the Inquisitor's one nomination.
- **The execution.** The steward records it, or that there was none, which ends the day. It is told at once and
  cannot be changed. A question asked at every execution while its role is on the script (`execution`) decides
  whether the executee survives (`survivesExecution`): "Did they claim to be the Psychopath and win roshambo?". Asked
  of everyone, so it gives nothing away. A protected player is reported only as not dying. Today's poison lasts into
  the night. Then the steward begins the night.

## The end of the game

The app decides when the game is over; the steward announces it (`announce_end`), and every phone shows who won.

- **The Demon dead** is told at the next dawn, never before, whether or not someone is about to take over. So a
  Scarlet Woman taking over looks the same as a Demon left alive, and the game goes on. With nobody to take over, good
  wins at that dawn. Once the Demon is dead and nobody took over, the game is settled: only what an ability makes of
  the dead Demon (`afterDemon`) still counts.
- **At once**, by day or at dawn: a Damsel or White Hart guessed; a Mayor with 3 alive and no execution; two left, one of them the
  Demon (from dusk on, see [rulings.md](rulings.md#two-players-left)).
- **The Mastermind and the Al-Hadikhia's jinx** are decided at sundown ([rulings](rulings.md#the-mastermind-is-decided-at-sundown)).
- **Two ends at once:** good wins a tie; otherwise the first.

## The odds

Where a Storyteller would choose, autoplay draws, with these odds. Each is tested in `test/autoplay/odds.test.ts`.

- **Every Storyteller decision** takes its default, which a role ready for autoplay makes a fair random draw.
- **Information to a drunk or poisoned player** is true 1 time in 4, and otherwise any of the false answers the
  ability could give. A drunk Godfather is told the truth 1 time in 4, or any wrong list of as many Outsiders, or one
  more or fewer. An impaired Balloonist names a player of a different type from last night about 1 time in 4.
- **The Grandmother's grandchild** is any good player, the Drunk included.
- **A starpass** goes to any living Minion, evenly (unless a healthy Scarlet Woman takes it, see
  [rulings](rulings.md#a-starpass-with-a-scarlet-woman)).
- **The Mathematician** counts an impaired ability only when it went wrong, not when it was told the truth
  ([rulings](rulings.md#the-mathematician-and-a-true-answer)).
- **A poisoned Juggler** is told no more right than they guessed.

## When something goes wrong

- **The night is stuck** (it threw): the steward is told it is stuck, never why, and can ask the server to try its
  next step again (`retry_night`).
- **The steward has to go**: they hand the job to another player (`hand_steward`), anyone before the deal and a seated
  player after.
- **The game needs a Storyteller**: the steward offers it to a player, who must accept. It is one way: the new
  Storyteller keeps their seat and character, as taking them out would show what they were, and every phone says
  they have stopped playing.
- **Abandon**: the game ends with no winner, and everything is shown.
- **Play again** keeps autoplay and everyone's seat, and the roles it set aside.

## What the server does

After every command, at startup, and when a time is reached, the server asks the rules for the next step
(`autopilotStep`) and sends it as a system command, through the same queue and log as any other. The times are the
countdown, the dawn offer and when questions are due (`nextChangeAt`). The export of an autoplay game is refused to
everyone until it has ended.

## Which roles autoplay can use

A role says so with its `autoplay` field. Without one it cannot, and its checkbox is greyed out for the steward. Five
need a Storyteller's judgement and say why (`{ unfit: '…' }`):

| Role          | Why not                                                         |
| ------------- | --------------------------------------------------------------- |
| Artist        | The Storyteller has to answer their question.                   |
| Fisherman     | The Storyteller has to give them advice.                        |
| Gossip        | The Storyteller has to judge what they said.                    |
| Organ Grinder | Their votes are secret, and the steward would be counting them. |
| Recluse       | The Storyteller has to choose what they register as.            |

What a role needs before it can be used is in step 6 of [adding-a-role.md](adding-a-role.md).
