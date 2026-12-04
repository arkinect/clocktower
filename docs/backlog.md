# Backlog

Things we know about and chose not to do yet. Newest first.

## What the night's record says impaired a player

The night's record (Review tab, story) marks a player impaired if any action of theirs ran while they were, or if
they end the night drunk or poisoned (`nightStory` in `rules/src/night/story.ts` adds the end-of-night causes). Neither
is what the Storyteller needs.

From the owner (4 Dec): an impairment belongs in the record when it was **relevant to that player at some point in
the night**, not only when their own ability went off. Two cases:

- A Scarlet Woman becomes the No Dashii mid-night. Her neighbour the Sailor acted, sober, before that. The Sailor ends
  the night poisoned, so the record says "poisoned: No Dashii", though nothing that night was touched by it. It
  should not show.
- The Sailor acts sober and is safe from death, then the Poisoner poisons them, then the Demon kills them. The poison
  went on after their ability went off, but it is why they died. It should show.

The record has no way to tell these apart: it knows each action's causes and the state at the end. It needs a new
system that records, as the night runs, when an impairment comes into play for a player (an ability of theirs going
off, a protection or a kill checked against them, information about them, and so on). Write the rules tests for both
cases above with it. The engine already acts on the ruling itself: only those who act after the takeover are poisoned
(`no-dashii.test.ts`).

## An execution that is survived by a Storyteller ruling

Since 0.5.1 the execution is a choice on the Day tab that resolves at dusk, and protections (the Fool, the Devil's
Advocate, a sober Sailor, a Tea Lady's neighbour) apply by themselves. A survival that is **not** automatic has no
control: the engine accepts `record_execution { died: false }`, which counts the execution, kills nobody and leaves
the Cannibal unfed, but nothing in the console ever sends it.

It matters for the Psychopath, who survives an execution by winning roshambo at the table. For now the Storyteller
leaves them out of the execution instead, which is why the Psychopath has no day reminder.

The fix is a "they survive it (my ruling)" control beside the execution dropdown that sends `died: false`, plus a
rules test that such an execution counts, kills nobody and leaves the Cannibal unfed.
