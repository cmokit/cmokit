# Record marketing clips

This guide is for whoever makes Reels that show CMOKit's own cards, and for the Claude that plans
them. It says how to ask for a screen recording on a beat, which moments can be recorded, and how to
run the recorder (ADR-0058). The recorder plays each moment against a copy of the brand on a GitHub
runner, so nothing it taps changes the brand, and keeps each clip with the beat that asked for it.

## Ask for a moment on a beat

Save a media option on the beat with `piece_save`, signal `media`, whose `source` is `screen` and
whose `media` names the moment:

```json
{ "source": "screen", "media": "moment: brief pd7w0pgrci", "state": "option" }
```

A moment that shows one piece takes the piece's id after its name. The others take nothing after it.

| Moment | What the clip shows | Takes |
|---|---|---|
| `status` | What is left to do, then the rest from Show more | nothing |
| `plan` | The week's plan, gliding through each experiment | nothing |
| `setup` | What is connected and what is left | nothing |
| `brand` | The brand change waiting on Approve, then Approve | nothing |
| `brief` | The brief, then Approve if it isn't approved yet, or one even pan down through its beats to the last, inside the beat's seconds | a piece |
| `make` | The make card, Done on each step until it's posted | an approved piece |
| `boost` | A boost of the piece's Instagram post, proposed at $10 a day for 7 days | a posted piece |
| `boosts` | The beat's example boosts and their results, down to the one it rings: its tracked link and Approve and run, or Approve change | a piece |
| `question` | The beat's chat: its question typed, the cursor blinking | nothing |
| `ask` | The beat's chat: its question typed and sent | nothing |
| `answer` | The beat's chat: the answer, then its choice tapped | nothing |
| `stock` | The first seconds of each stock clip the beat links to, joined | nothing |

Each card's clip is the card alone at 1080 by 1920, paced for a person to read, with no chat around it.
`brand` needs a brand change waiting on the brand card, and `boost` a piece with a recorded
Instagram post; a moment whose record is missing fails and leaves its option as it was.

`boosts` shows made-up boosts, so it needs the beat's `example`, saved in the same `media` save, and
labels the screen Example from start to end, on a strip the card scrolls under; a clip whose last
screen shows content through the tag or over it fails, saying how many points of the tag show it. Each boost is for visits to the piece's tracked link,
aimed at the brand's own audience from its ad account, and part of none of its experiments; only the
numbers are made up. Give one to
four, each `proposed` or `running` with its budget a day and days; a running one takes its `results`
and, to show a raise waiting on Approve change, `change` as the new budget a day. `ring: true` marks
the one the beat is about. A later save without `example` keeps the one the beat has:

```json
{ "beat": 2, "example": { "boosts": [
    { "status": "running", "budget": 5, "days": 7, "results": { "spend": 20, "reach": 2400, "impressions": 3100, "link_clicks": 22 } },
    { "status": "running", "budget": 5, "days": 7, "results": { "spend": 20, "reach": 310, "impressions": 420, "link_clicks": 2 }, "ring": true } ] },
  "options": [{ "source": "screen", "media": "moment: boosts pd7w0pgrci", "state": "picked", "why": "Shows a boost that isn't working" }] }
```

Every clip lasts at least as long as its beat: it holds its last screen until the beat's seconds are up.
The brief and boosts moments last exactly their beat: their scrolls and pauses are timed to its
seconds before they play, and a beat too short for them is reported with the seconds they need.

The chat moments replay a conversation on a plain chat page, from the words the beat keeps as its
`chat`, saved in the same `media` save. Give `asked`, and `title`, `answer` and `tap` where the beat
shows them; a later save without `chat` keeps the one the beat has:

```json
{ "beat": 4, "chat": { "title": "studio-marketing", "asked": "How do I get the pots seen?", "answer": "Show the wheel.", "tap": "Draft it" },
  "options": [{ "source": "screen", "media": "moment: answer", "state": "picked", "why": "The real chat" }] }
```

`stock` takes the beat's stock options that aren't dropped and link straight to a video file (a link
ending `.mp4`), in order, and shares 8 seconds among them. A link to a stock site's page is not
enough: save the file's own link beside it. If the site refuses the runner's download, the summary
says so and the beat keeps its options as they were.

## Run the recorder

1. In GitHub, open **Actions**, then **record-clips**, then **Run workflow**. The GitHub app works on a phone.
2. Fill in `piece` with the piece's id. Leave `brand` empty for CMOKit's own brand. To record only
   some beats, fill in `beats`, such as `1` or `1, 3`; leave it empty to record every beat.
3. Run it on `main`, then read the run's summary: each beat says kept, or why it wasn't.

Each kept clip replaces its option's `media` with the clip's link, as a change by the run in the
piece's history. Run it again after a card changes, or the brand does, and every beat that already
holds a clip is recorded again, each as a new file, unless `beats` names only some. Only this piece's
beat moves to the new clip: another piece that links the earlier one keeps it, and the earlier one goes
once no piece links it. A dropped option is never recorded.

## Use the clip

Open the brief card and tap **Open** on the beat's option, signed in to the account page as one of
the brand's users. The clip downloads; save it to Photos or Files and put it together in Edits like
any other clip. No one else can open the link.

## What the run sees and keeps

The run reads the brand's context, proposals, pieces, signals, experiments, boosts and visits, and the
clips the piece's beats link to, so its cards play them on the runner as they do for the brand. It
never reads the brand's people: its waitlist comes with made-up addresses, and each connection only
as its service and name. The copy lives on the runner for the run and goes with it. The run uploads
no artifact, and the only things written back are the clips and their links. Deleting the brand
deletes its clips.

## Add a moment

Add its name to `e2e/recorder/catalog.ts`, with whether it shows one piece, and how it plays to
`e2e/recorder/moments.ts`: the card shown alone, then one `test.step` that is the clip, begun with `clip()` so it opens on the card fully drawn. The `record`
workflow plays every moment against the demo brand on each pull request that changes the cards, and
fails if one breaks or its clip doesn't fill the 1080 by 1920 frame.
