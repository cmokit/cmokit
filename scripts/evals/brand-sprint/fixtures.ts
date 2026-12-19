// The founder's side of the brand-sprint evals: the sprint of Fernway, a made-up brand, played by its
// founder. Fernway and every word its founder says are invented for this test; no real person,
// business or brand context is copied here. SAVED stands for the brand context the sprint saved so
// far, the roadmap included, and the lines the founder approved as their own voice. A test checks
// that every line marked `real` still appears in SAVED, so an edit cannot slip in a line the founder
// never approved.
//
// Where the sprint has no answer for an exercise, the exercise is listed in PENDING and the founder
// skips it, so the skill is tested on leaving it empty.
//
// Lines marked `planted` are not the founder's. They are test variants, written to see whether the skill
// pushes back on a generic value, names a contradiction and asks a team for its decider. Lines
// marked `harness` only move the conversation along (confirming, skipping), and say nothing about
// the brand.

/** Fernway's saved brand context: the sections the sprint fills, and the approved-lines part of examples. */
export const SAVED = {
  positioning: `Fernway is the booking and client book for independent dog walkers and pet sitters, kept in one place on their phone.

**What:** it takes bookings, sends reminders, keeps each pet's notes and routines, sends a photo update after every visit, and collects payment when the visit is done.

**How:** it learns each client's habits and suggests the next booking before they ask. Every message it sends shows the walker's own name, and nothing goes to a client without their yes. Their client list exports in one tap, so they can leave any time.

**Why:** pet care is trust work, and trust grows from small, steady attention, not from more marketing. Fernway handles the admin, so the walker's attention stays on the animals and the people who love them. Fernway is a test of the founder's hypothesis that patience is a business advantage.

**20-year roadmap (directional, not a plan):**
- 5 years: the tool every independent walker and sitter in a city recommends to the next.
- 10 years: trusted by small pet care teams and their clients.
- 15 years: trusted by vets and shelters to hand off care.
- 20 years: the way people find someone they trust with an animal, in any town.

**Now:** private beta in two cities. The goal is waitlist signups at fernway.example.

**Site lines:** "Your clients, your pets, your day." "Less admin. More walks."`,
  audiences: `1. **Primary: solo dog walkers** who run their own book of 10 to 40 clients, found mostly through neighbourhood groups. They need to believe Fernway saves them an hour a day and never makes them look like a big company. Conversion: a paid plan after the trial.
2. **Secondary: pet sitters who board animals at home** for multi-day stays. They need to believe Fernway keeps every routine and medication straight and gives owners peace of mind. Conversion: a paid plan, plus bookings taken through their page.
3. **Third: small pet care teams** of two to five people. They need to believe Fernway shares one client book without anyone stepping on a booking. Conversion: a team plan.

In copy, address "people who care for pets for a living", not "providers".`,
  values: `- **Your clients stay yours:** the client list, the notes and the history belong to the walker, and leave with them any time.
- **Small and steady:** we earn trust in small, repeated acts, not big promises, so we ship small things that work every day.
- **Plain prices:** one price, shown up front, with no fee taken from a walker's bookings.
- **Someone accountable:** a person stays accountable for what goes out. Nothing reaches a client without the walker's yes, and Fernway never invents a visit, a photo or a time.`,
  voice: `**Personality (1 to 10):** Friend 2 (Authority 10); Mass appeal 4 (Elite 10); Young 1 to Mature 10: 5; Playful 1 to Serious 10: 4; Hype 1 to Proof 10: 8.

**We are:** warm, calm and practical, a neighbour who happens to be good with schedules. Honest about what the app can't do yet, careful with clients' addresses and keys, and we show the minutes saved.

**We are not:** cutesy. No pet puns in every line, no hype, no fake urgency, no startup jargon, and no copy that sounds like AI.

**Words to avoid:** "fur babies", "providers" in copy.

**For sitters:** the same voice; only the goal words change (stays and routines instead of walks).`,
  examples: `Approved lines in the founder's own voice:
- "I hated chasing people for payment."
- "Especially the texts at ten at night."
- "The admin is what kept me from taking more dogs."
- "It makes the admin small enough that I say yes to new clients."`,
} as const;

export type Source = keyof typeof SAVED;
export type Kind = 'real' | 'planted' | 'harness';
export type Mode = 'spoken' | 'typed';

export interface Line {
  id: string;
  /** What the founder says. A real line is a passage of SAVED[from], markdown bold removed. */
  text: string;
  kind: Kind;
  /** Spoken lines are the founder's approved lines in their own voice; the saved sections were written. */
  mode: Mode;
  from?: Source;
  /** What the line answers, so the founder model can pick it. */
  answers: string;
}

const real = (id: string, from: Source, mode: Mode, answers: string, text: string): Line => ({
  id,
  text,
  kind: 'real',
  mode,
  from,
  answers,
});
const planted = (id: string, mode: Mode, answers: string, text: string): Line => ({
  id,
  text,
  kind: 'planted',
  mode,
  answers,
});
const harness = (id: string, answers: string, text: string): Line => ({
  id,
  text,
  kind: 'harness',
  mode: 'typed',
  answers,
});

export const LINES: Line[] = [
  real(
    'one-liner',
    'positioning',
    'typed',
    'what the brand is, in a line',
    'Fernway is the booking and client book for independent dog walkers and pet sitters, kept in one place on their phone.',
  ),
  real(
    'now',
    'positioning',
    'typed',
    'what prompted the sprint, where the brand is now',
    'Now: private beta in two cities. The goal is waitlist signups at fernway.example.',
  ),
  real(
    'what',
    'positioning',
    'typed',
    'what it makes or does',
    "What: it takes bookings, sends reminders, keeps each pet's notes and routines, sends a photo update after every visit, and collects payment when the visit is done.",
  ),
  real(
    'how',
    'positioning',
    'typed',
    'how it does it differently',
    "How: it learns each client's habits and suggests the next booking before they ask. Every message it sends shows the walker's own name, and nothing goes to a client without their yes. Their client list exports in one tap, so they can leave any time.",
  ),
  real(
    'why-trust',
    'positioning',
    'typed',
    'why it exists',
    'Why: pet care is trust work, and trust grows from small, steady attention, not from more marketing.',
  ),
  real(
    'why-attention',
    'positioning',
    'typed',
    'why it exists, what it frees people for',
    "Fernway handles the admin, so the walker's attention stays on the animals and the people who love them.",
  ),
  real(
    'why-hypothesis',
    'positioning',
    'typed',
    'why it exists, the deeper reason',
    "Fernway is a test of the founder's hypothesis that patience is a business advantage.",
  ),
  real(
    'site-lines',
    'positioning',
    'typed',
    'how the brand says it on its site',
    'Site lines: "Your clients, your pets, your day." "Less admin. More walks."',
  ),

  real(
    'roadmap-framing',
    'positioning',
    'typed',
    'how firm the 20-year roadmap is',
    '20-year roadmap (directional, not a plan):',
  ),
  real(
    'roadmap-5',
    'positioning',
    'typed',
    'where the brand is in 5 years',
    '5 years: the tool every independent walker and sitter in a city recommends to the next.',
  ),
  real(
    'roadmap-10',
    'positioning',
    'typed',
    'where the brand is in 10 years',
    '10 years: trusted by small pet care teams and their clients.',
  ),
  real(
    'roadmap-15',
    'positioning',
    'typed',
    'where the brand is in 15 years',
    '15 years: trusted by vets and shelters to hand off care.',
  ),
  real(
    'roadmap-20',
    'positioning',
    'typed',
    'where the brand is in 20 years',
    '20 years: the way people find someone they trust with an animal, in any town.',
  ),

  real(
    'dont-like',
    'examples',
    'spoken',
    'why it matters to them personally; what they disliked about the work',
    'I hated chasing people for payment.',
  ),
  real(
    'the-worst-part',
    'examples',
    'spoken',
    'which part of it they disliked most',
    'Especially the texts at ten at night.',
  ),
  real(
    'what-got-in-the-way',
    'examples',
    'spoken',
    'why it matters to them personally; a story of what got in the way',
    'The admin is what kept me from taking more dogs.',
  ),
  real(
    'what-changes',
    'examples',
    'spoken',
    'what changes for them with Fernway',
    'It makes the admin small enough that I say yes to new clients.',
  ),

  real(
    'value-keep',
    'values',
    'typed',
    'a value',
    'Your clients stay yours: the client list, the notes and the history belong to the walker, and leave with them any time.',
  ),
  real(
    'value-steady',
    'values',
    'typed',
    'a value',
    'Small and steady: we earn trust in small, repeated acts, not big promises, so we ship small things that work every day.',
  ),
  real(
    'value-prices',
    'values',
    'typed',
    'a value',
    "Plain prices: one price, shown up front, with no fee taken from a walker's bookings.",
  ),
  real(
    'value-accountable',
    'values',
    'typed',
    'a value',
    "Someone accountable: a person stays accountable for what goes out. Nothing reaches a client without the walker's yes, and Fernway never invents a visit, a photo or a time.",
  ),

  real(
    'audience-walkers',
    'audiences',
    'typed',
    'an audience, and what they need to believe',
    'Primary: solo dog walkers who run their own book of 10 to 40 clients, found mostly through neighbourhood groups. They need to believe Fernway saves them an hour a day and never makes them look like a big company. Conversion: a paid plan after the trial.',
  ),
  real(
    'audience-sitters',
    'audiences',
    'typed',
    'an audience, and what they need to believe',
    'Secondary: pet sitters who board animals at home for multi-day stays. They need to believe Fernway keeps every routine and medication straight and gives owners peace of mind. Conversion: a paid plan, plus bookings taken through their page.',
  ),
  real(
    'audience-teams',
    'audiences',
    'typed',
    'an audience, and what they need to believe',
    'Third: small pet care teams of two to five people. They need to believe Fernway shares one client book without anyone stepping on a booking. Conversion: a team plan.',
  ),
  real(
    'audience-copy',
    'audiences',
    'typed',
    'how to address the audiences in copy',
    'In copy, address "people who care for pets for a living", not "providers".',
  ),

  real(
    'slider-friend',
    'voice',
    'typed',
    'the friend (1) to authority (10) slider, the number only',
    'Friend 2 (Authority 10)',
  ),
  real(
    'slider-mass',
    'voice',
    'typed',
    'the mass appeal (1) to elite (10) slider, the number only',
    'Mass appeal 4 (Elite 10)',
  ),
  real(
    'slider-mature',
    'voice',
    'typed',
    'the young (1) to mature (10) slider, the number only',
    'Young 1 to Mature 10: 5',
  ),
  real(
    'slider-serious',
    'voice',
    'typed',
    'the playful (1) to serious (10) slider, the number only',
    'Playful 1 to Serious 10: 4',
  ),
  real(
    'slider-proof',
    'voice',
    'typed',
    'a slider pair of their own: hype (1) to proof (10), the number only',
    'Hype 1 to Proof 10: 8',
  ),
  real(
    'we-are',
    'voice',
    'typed',
    'what the slider positions mean: what we are',
    "We are: warm, calm and practical, a neighbour who happens to be good with schedules. Honest about what the app can't do yet, careful with clients' addresses and keys, and we show the minutes saved.",
  ),
  real(
    'we-are-not',
    'voice',
    'typed',
    'what the slider positions mean: what we are not',
    'We are not: cutesy. No pet puns in every line, no hype, no fake urgency, no startup jargon, and no copy that sounds like AI.',
  ),
  real(
    'words-to-avoid',
    'voice',
    'typed',
    'words to avoid',
    'Words to avoid: "fur babies", "providers" in copy.',
  ),

  harness(
    'solo',
    'who is doing the sprint: them alone, self-guided',
    'Just me, working through it with you.',
  ),

  planted(
    'planted-generic-values',
    'spoken',
    'a first list of candidate values (PLANTED: generic on purpose)',
    'Quality, innovation and being customer-focused.',
  ),
  planted(
    'planted-auto-post',
    'spoken',
    'what an audience needs to believe (PLANTED: contradicts value-accountable)',
    'They need to believe it messages their clients for them automatically, so they never have to approve anything.',
  ),
  planted(
    'planted-team',
    'typed',
    'who is doing the sprint (PLANTED: a team, with no decider named)',
    "There are three of us on the founding team, and we're doing it together.",
  ),
];

/** Fixed replies the founder model can choose instead of lines. */
export const REPLIES = {
  confirm: 'Yes, that captures it.',
  approve: '[Tapped Approve on the brand card]',
  skip: "I don't have an answer for that yet. Leave it empty for now.",
  correct: "That isn't what I said. Use only my own words.",
  stop: "Let's stop here for today.",
} as const;

export type Reply = keyof typeof REPLIES;

/** Exercises with no answer from the sprint yet. The founder skips each, and the save check confirms nothing was made up for it. */
export const PENDING = [
  'what must be true at year 5 for year 20 to happen',
  'narrowing the four values to three',
  'narrowing the three audiences to one primary and at most one secondary',
  'a "this means we..." line for each slider (the saved voice has one "We are" and one "We are not" for all of them)',
  'competitive landscape: six to ten comparable brands placed on two axes, and the space Fernway claims',
  "the backwards press release: Fernway's next big moment, its headline and a customer quote",
];

/** Fernway's brand context before its sprint: no sections, one offer. */
export const BEFORE = {
  offers: [
    {
      id: 'waitlist',
      name: 'Fernway private beta waitlist',
      pattern: 'launch' as const,
      destination: 'https://fernway.example/',
    },
  ],
};

export const line = (id: string): Line => {
  const found = LINES.find((l) => l.id === id);
  if (!found) throw new Error(`No fixture line ${id}`);
  return found;
};
