# Rulings

Judgement calls where the character text does not settle what the app should do.

## Vigormortis and Scarlet Woman

If the Vigormortis dies and the Scarlet Woman takes over, the new Vigormortis keeps the last one's effects: the killed
Minion keeps their ability and their neighbour stays poisoned. The new character adopts the conditions the last
instance caused (`roles/vigormortis.ts`). Test: `roles/vigormortis.test.ts`, "ruling".

## Setup counts in order

The characters that change the setup counts are applied in three steps. First those that only add (the Baron's +2
Outsiders, the Balloonist's +1). Then the Vigormortis' -1 Outsider, which takes one only when there is one: with no
Outsider in the chart (5, 7, 10 or 13 players, and no Baron) the counts are left as they are. Last the Godfather's
choice, which needs an Outsider left to remove for -1. So a Baron and a Vigormortis with 5 players make 2/1/1/1.
Tests: `roles/vigormortis.test.ts`, `scenarios/setup.test.ts`.

## Lil' Monsta's extra Minion

The text says [+1 Minion]. The type counts stay as they are, because the player in the Demon slot becomes a Minion at
the first dawn and holds the token. That already is the extra Minion. They cannot become the Marionette, as they are
told what they became.

That Minion is in play from the first dawn, so its setup rules count at setup: a Baron adds 2 Outsiders, and a
Godfather's -1 or +1 is chosen with Lil' Monsta's, as is a Mezepheles' word. The player gets them as they change, and
is told the word then. Test: `roles/lil-monsta.test.ts`.

## Who babysits Lil' Monsta, and who dies

The player who was Lil' Monsta keeps the Minions' choice for the rest of the game, dead or alive: each night they
choose any living player to babysit the token, themselves included, and can take it back from anyone. The babysitter
is the Demon but chooses nothing, and holding the token never changes their alignment (a Mezepheles still can).
Choosing the babysitter is not an ability, so nothing impairs it.

Each night the babysitter is told "You are babysitting Lil' Monsta. Whoever babysits it is the Demon", good or evil, as
the official rules hand them the token. Every other evil Minion but the keeper is told "<name> is babysitting Lil'
Monsta", as the Minions choose together. Evil players who are not Minions (a Goon, or anyone the Mezepheles turned) are
not told. Nobody is told they no longer babysit, but a babysitter who is not told again knows the token has moved. A
Marionette thinks they are good, so they are not told who babysits. One who babysits is told in the same words as a good
player, so it gives nothing away.

The Storyteller chooses who dies, as the character text leaves it to them, from a dropdown: any living player but the
babysitter, or nobody. It starts on a random suggestion, nobody included. Lil' Monsta is not a player, so it can't be
drunk or poisoned: it kills whatever state the babysitter is in, a Marionette included, and only the babysitter's own
ability fails. A dead babysitter kills nobody. A Scarlet Woman who takes the token over keeps it (the jinx), and the
keeper no longer wakes. Once Lil' Monsta has died with its babysitter and the game goes on anyway (the Mastermind's
extra day), it stays dead: the keeper no longer wakes and nobody dies to it.

The Minion the player becomes at the first dawn has missed night 0, so what that Minion starts knowing (the
Godfather's Outsiders) comes the next night. Test: `roles/lil-monsta.test.ts`, `roles/godfather.test.ts`.

## The Witch King curses or kills

Each night they do one or the other: curse up to 2 players, kill 1 player, or neither. A kill is an ordinary Demon
kill, that night. Test: `roles/witch-king.test.ts`.

## Decisions are keyed by what they decide

A Storyteller decision is keyed by the attacker, the cause and the attempt, not by its order in the night. An attack the
Storyteller has already ruled on keeps that ruling when other answers change.

## Nominations

The console doesn't record nominations. The Virgin, the Golem, a Witch's curse and a Witch King's curse are day actions
the Storyteller uses when the nomination happens, each with a preview. A Witch King's cursed nominee dies as the
nomination is made, and the nomination still stands, as any nomination of a dead player does. A cursed player
who is dead has no switch, as neither curse does anything to them. The Psychopath's daily kill is a day action too, so
protections such as the Tea Lady apply.

## Executions happen at dusk

During the day the Storyteller only chooses the execution, and can change the choice or call it off. The execution
happens at dusk (Start Night), to whoever was chosen last. It happens before the day's conditions end, so the Devil's
Advocate's mark and the day's poison still count. Then the dusk hooks run (the Scarlet Woman), and then what the
execution triggers for other characters (Cannibal, Mastermind, Mayor). A chosen player who is already dead by then
dies of nothing new. The Virgin's nominator is chosen the same way and dies at dusk. Test: `scenarios/dusk.test.ts`.

## The Mastermind is decided at sundown

Whether the Mastermind gives an extra day is decided at sundown, once the Demon has been executed: before the previous
night's poison wears off, and before any night action. Drunk, poisoned or dead then, there is no extra day, even if they
are well again that night. Alive, sober and healthy then, there is one, even if they are poisoned or killed that night.

The Al-Hadikhia's jinx is decided at the same moment, as it stands in for the extra day. In it they must choose 3 good
players. 3 not being chosen is not "all 3 choose to live", so good wins. They may choose no one only if there are fewer
than 3 good players, living or dead. Tests: `roles/al-hadikhia.test.ts`, `roles/mastermind.test.ts`.

On the extra day, the game ends at dusk whatever happens: a good player executed, evil wins; an evil player or nobody
executed, good wins (the official page: "if an evil player or no player is executed, declare that the game ends and good
wins"). Only an execution counts, not any other death that day. Tests: `roles/mastermind.test.ts`,
`autoplay/game-end.test.ts`.

## Two players left

Evil wins with 2 players (or 1) alive and a Demon among them, but only from dusk on, as the Demon would wake. A day
death that leaves 2 alive (a Slayer's shot, a curse) doesn't end the game: the last good player can still nominate the
Demon and execute them with dead votes. If the day ends with 2 alive and the Demon one of them, evil wins at dusk.
Travellers don't count. Tests: `framework/mechanics.test.ts` "Travellers", and `roles/witch-king.test.ts`.

## When the Moonchild learns they died

A Moonchild learns of an execution the next morning, as of a night death: the execution happens at dusk, and whether
it killed them (a Tea Lady may save them) shows at dawn. The Storyteller records their choice on that day's Day tab,
and a good target dies that night. Any other day death (a Slayer's shot, a Witch's curse) is seen as it happens, so
they choose that same day. Not recorded by the night after they learn, the night's Review asks for it before dawn.
Test: `roles/moonchild.test.ts`.

## The Cannibal eating an evil player

The Cannibal is poisoned, and believes they ate a good player. They get a Townsfolk or Outsider from the script,
other than the Cannibal, as a believed-only ability: they wake as it and get false information. While an evil player is
set to be executed, the Day tab asks which one, with a random one preselected; dusk uses whatever is selected. What
a Cannibal ate cannot be changed afterwards. Test: `roles/cannibal.test.ts`.

## The Juggler enters their own guesses

On their 1st day the Day tab asks only whether the Juggler guessed publicly (No unless changed). If they did, that
night they enter their guesses on their phone (1 to 5 players, each with a character) and are waited for like any
other picker. The app trusts that what they enter matches what they said at the table. If they did not guess, they
are not asked and do not wake. A Juggler executed that day and eaten by the Cannibal still enters the guesses, though
dead, and learns nothing: the Cannibal learns the count (the jinx). The Storyteller can change the guesses on the
Review tab like any other night choice. A guess is checked against the character its player had that day, when the
Storyteller recorded that they guessed, as the official page marks it: a Minion who becomes the Imp at dusk or that
night still counts as the Minion. Their 1st day is the first day they have the ability: a Philosopher who becomes the
Juggler on night 3 is asked on day 4, and enters their guesses that night. Tests: `roles/juggler.test.ts`,
`roles/jinxes.test.ts`.

## A dead Imp

An Imp who kills themself stays the Imp: dead, evil and a Demon. Abilities that find Demons still find them, as the
Fortune Teller's page says of dead Demons. They no longer wake, and don't keep the game going. An evil Traveller who
joins later is told only the living Demon (the dead one if none is alive), and a Clockmaker gained later counts from the
living Demon. A dead Demon's vote counts for the Flowergirl, so the Day tab's question names every Demon, living or dead.
During the game the Storyteller may give a player a character only the dead hold, so a starpass can be put right. Tests:
`roles/imp.test.ts`, `roles/clockmaker.test.ts`, `roles/flowergirl.test.ts`.

## A starpass with a Scarlet Woman

With 5 or more alive when the Imp kills themself, a Scarlet Woman who is alive and not drunk or poisoned becomes the Imp,
as her page says: nobody is asked. Otherwise the Storyteller picks any living Minion. Test: `roles/imp.test.ts`.

## Protection from execution

An execution goes through the same protection as any other kill. A player the Devil's Advocate chose last night, a
Fool's first death, a sober Sailor and a Tea Lady's good neighbour are executed and do not die. The execution still
counts for the day (no second execution, and the dusk triggers see a survivor). A choice changed away from a protected
player before dusk spends nothing. A Devil's Advocate who is dead or drunk or poisoned by then
protects nobody, and the Devil's Advocate goes before the Fool, so a marked Fool keeps their save. Tests:
`roles/devils-advocate.test.ts`, `roles/fool.test.ts`.

## The Scarlet Woman after a day death

When the Demon dies during the day, the Scarlet Woman becomes the Demon at dusk, with nothing to confirm, if the Demon
is still dead and she is alive and not drunk or poisoned then. She makes the Demon's choice that same night. When
the Demon dies at night she takes over at once, and nothing is asked then either. Test: `roles/scarlet-woman.test.ts`.

## Travellers and the Scarlet Woman

The character text says Travellers do not count. `aliveBefore` counts living non-Travellers, and so does the
Mastermind's event. Test: `roles/scarlet-woman.test.ts`, "does not count Travellers towards the 5".

## Travellers and the official evil information

With the official policy, Minions and the Demon learn each other at 7 or more players. The rule is about the players the
script is built for, so the count is of non-Travellers. Six players and a Traveller get the small-game treatment. Test:
`framework/mechanics.test.ts`, "Travellers do not count towards the official 7".

## Teensyville evil information

The Teensyville policy is Official, except that with 6 or fewer non-Traveller players the Demon and Minions do not
learn each other. The Demon still learns its bluffs. It counts seated players, not living ones, so a Demon made
mid-game in a 7-player game still learns its Minions. Anything a `modifyEvilInfo` hook adds for the Demon (the
Marionette's name) is dropped too. An evil Traveller is still told the Demon. Tests: `framework/mechanics.test.ts`,
"Teensyville".

## Who can be chosen at night

"Choose a player" means any seated player, alive or dead, including the chooser: the Imp's How to Run states this,
and the Imp, Ravenkeeper, Butler and Al-Hadikhia pages all give dead targets as examples. A narrower list needs the
character's own words: "alive" or "living" (Sailor, Devil's Advocate, Huntsman) limits it to living players, "dead"
(Professor) to dead ones, and "(not yourself)" (Butler, Seamstress) excludes the chooser. A Traveller who has left
is never an option. Every night dropdown was audited against the wiki for v0.5.1.

Two deliberate departures, both kept after review: the Professor cannot raise a player who died earlier the same
night, and the Philosopher may only choose a good character on the current script, as the Cannibal's fake ability
does.

## Travellers and "players alive"

A "players alive" threshold never counts Travellers (`aliveResidents`), as the Scarlet Woman's text spells out. This
covers the Mayor, the Scarlet Woman and the Witch, and the Zealot's reminder reads the same way (it isn't enforced).
Tests: `roles/witch.test.ts` and `roles/mayor.test.ts`, "does not count Travellers".

## When follow-up questions extend the deadline

`followUpExtensionSeconds` is added the first time a night has questions, whatever brought them, and only once, even if
collecting is reopened and closed again. Tests: `framework/mechanics.test.ts`, "follow-up questions".

## What the table hears of the Al-Hadikhia

The How to Run has the Storyteller say "The Al-Hadikhia has chosen" and a name out loud before asking that player, one
at a time and in the order chosen, so a chosen player has heard the names up to their own and nobody hears an answer.
Each name is a `callOut`, and every question asked after it that night lists what was called out (`heard`). So the
three Live or Die questions all go out together, each with only its share of the names.

Whoever wakes after the Al-Hadikhia would choose having heard all three. The choice they made while collecting is
asked again as a question, with that choice filled in: they may change it, and if they don't answer it stands, for
a forced dawn, the steward skipping the questions, or a player away tonight alike. Anyone who woke earlier is not
asked again, nor anyone whose ability does not wake: a chosen player who dies, or a night when no one is chosen. The
dawn notice still names all three for everyone. Tests: `roles/al-hadikhia.test.ts`, "what the table hears", and
`autoplay/night.test.ts`.

## Lil' Monsta's token outlasts a character change

A babysitter whose character changes (a Farmer's heir) keeps the token, as it is not theirs: it belongs to no player.
Otherwise the game would go on with no Demon. Test: `roles/lil-monsta.test.ts`, `games/autoplay-games.test.ts`.

## The Mathematician and a true answer

A drunk or poisoned player who is told the truth anyway has had nothing go wrong, so the Mathematician does not count
them. In autoplay that is 1 impaired answer in 4. So is one the Storyteller sends: for an answer with no single truth (a
poisoned Balloonist's player of another type than last night, a poisoned Grandmother's good player and their own
character), any true one. Tests: `autoplay/odds.test.ts`, `roles/balloonist.test.ts`, `roles/grandmother.test.ts`.

## Autoplay

The rulings the app makes by itself, and their odds, are in [autoplay.md](autoplay.md).

## Messages

A player's inbox keeps the full history of the game. It is not cleared at dusk.

## A new character keeps its alignment

A player whose character changes during the game keeps their alignment (the wiki's Pit-Hag page: "if you change
character, you don't change alignment"; "If you are a good player, and are transformed into a Demon, then you are a
good Demon"). So the Huntsman's Damsel, made evil by the Mezepheles, becomes an evil Townsfolk; a Scarlet Woman or
Minion made good becomes a good Demon; a Lil' Monsta made good becomes a good Minion. Only the deal at setup gives a
character its own alignment. (Owner, 4 Dec.)

## A gained Goon is a Goon

A Philosopher who gains the Goon's ability, or a Cannibal who eats the Goon, acts as the Goon: the first player to
choose them each night is drunk until dusk, and they take that player's alignment. (Owner, 3 Dec.) Tests:
`roles/goon.test.ts`.

## Forcing a game back to setup

"Force a phase" back to setup clears the old day and night records when the first night begins, and nothing else: who
is dead, conditions, suggested game ends and an exiled Traveller stay. "Play again" is the way to reset them all.
(Owner, 3 Dec.)

## The White Hart replaces the Damsel

The White Hart is homebrew, so it is not on the default script, and it never shares a script with the Damsel: of the two,
the one listed last stays, so checking one unchecks the other, and "All roles" keeps the Damsel. On a script with the
White Hart, the Huntsman needs the White Hart in play (a suggested setup adds it in an Outsider's seat), may choose a
dead player, and changes the White Hart. Everywhere else the Damsel works as it officially does.

A real White Hart needs a real Huntsman, so the good team always has a way to make it safe (a Damsel can die to be
safe; a White Hart can't). A Drunk or a Marionette who thinks they are the Huntsman brings no White Hart; on a script
with the Damsel, the official jinx still has the Marionette bring her. A Marionette who thinks they are the White Hart
needs no Huntsman. Guesses are recorded as the Damsel's are: only a right one, which wins whether the White Hart is
alive or dead, unless it is drunk or poisoned.

An evil player who kills the White Hart takes its ability: a Demon's kill, the Assassin's, the Godfather's, the
Psychopath's, a Witch's curse, or a good character's ability in an evil player's hands. A guess then does nothing, the
Day tab stops asking for one, and a Huntsman who chooses it finds nothing, and the use is spent. Executed, or killed by
a good player's ability, it is still guessed as before. Who killed it is who held the ability that did, by their
alignment when it happened; a death the Storyteller marks by hand names nobody, so it keeps the ability. Alive again,
as when the kill is taken back, it has its ability back. Tests: `roles/white-hart.test.ts`.
