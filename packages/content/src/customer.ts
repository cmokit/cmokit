// One customer's records, as its Durable Object holds them (ADR-0030): its users, its access, its
// connections with their credentials sealed, the brand context's versions (ADR-0023), and its pieces
// with their signals (ADR-0025) and result counts, its experiments' decision records (ADR-0056), and its waitlist with the sites allowed to join it
// (ADR-0043). Events are never stored; they are read from the
// event platform when a plan is made or results are read (ADR-0032). Written against the SQL
// interface, so it runs on the Durable Object's storage and on Node's SQLite alike.

import { cellShares, TEST_MOST, testPieces } from './split.ts';
import type { EventSummary, Events, Tally } from './events.ts';
import {
  DELETE_PERMISSION,
  shortcode,
  type DirectThread,
  type InstagramApp,
  type InstagramPost,
  type InstagramPage,
  type PostNumbers,
} from './instagram.ts';
import {
  MetaError,
  type AdAccount,
  type BoostNumbers,
  type MetaAdAccount,
  type MetaAdsApp,
  type MetaAssets,
  type MetaBoostPlan,
  type MetaPage,
} from './meta.ts';
import { PLATFORMS, destinationProblem, trackedLink, type Platform } from './links.ts';
import {
  MAKERS,
  MAKE_STEPS,
  making,
  onMakeCard,
  postOf,
  replaces,
  testOf,
  reasonOf,
  spokenBeats,
  uploads,
  type Maker,
  type MakeStepId,
  type Making,
  type Uploads,
} from './make.ts';
import {
  PLAY_SECONDS,
  clipLink,
  clipOf,
  clipPath,
  isUploadLink,
  keyOfLink,
  putStream,
  renderKey,
  uploadName,
  type MediaStore,
} from './media.ts';
import { beatsNamed, changes, type Approved, type Change } from './changes.ts';
import {
  causeOf,
  othersFile,
  paced,
  renderJobs,
  renderPrint,
  sweepReplaced,
  textFile,
  type RenderFile,
  type Renderer,
  type RenderJob,
  type RenderState,
} from './render.ts';
import { CUT, CUTS, type Cut } from './pace.ts';
import {
  fresher,
  giverOf,
  kept as keptTakes,
  shares as offeredBy,
  shared,
  type Source,
  type Take,
  type Voice,
} from './voice.ts';
import {
  COUNTS,
  PERS,
  RATES,
  countWords,
  designWords,
  goalResult,
  judge,
  readOn,
  resolveWeek,
  weekDays,
  type Metric,
  type Read,
  type WinBar,
} from './experiments.ts';
import { briefFromMarkdown6, fillSheet6, fromWritten7, waitlistColumns2 } from './frozen.ts';
import { workStatus, type SetupRead, type WorkStatus } from './status.ts';
import { applyMigration, migrate, schemaVersion, type Migration } from './migrations.ts';
import type { Row, Sql } from './sql.ts';
import { recordVisits, sourceKey, type VisitStore } from './visits.ts';
import { readableRecords } from './export.ts';
import { TRACE_ROWS, type TraceRow, type TraceSource } from './trace.ts';
import { TAP_SECONDS } from './taps.ts';
import { hash, randomToken, type Vault } from './vault.ts';

/** The brand context's sections, as `CNT-01` lists them; what the brand sells is its offers. */
export const SECTIONS = [
  'positioning',
  'audiences',
  'values',
  'voice',
  'examples',
  'ai_tells',
] as const;
export type Section = (typeof SECTIONS)[number];

/**
 * How a promotable thing recurs: a one-off or annual launch, a recurring series, a distinct event, a
 * format offered on an open schedule, or a product.
 */
export const PATTERNS = ['launch', 'series', 'event', 'format', 'product'] as const;
export const FORMATS = ['teaser', 'spotlight', 'recap', 'community_question'] as const;
export const KINDS = ['reel', 'carousel', 'photo', 'story'] as const;
export const AUDIENCES = ['primary', 'secondary'] as const;
/** The signals piece_save records: every one but approved, which only the person's tap on the brief card records (CNT-34). */
export const SAVES = [
  'planned',
  'drafted',
  'shown',
  'edited',
  'rejected',
  'posted',
  'reported',
  'media',
  'linked',
  'answered',
] as const;
/** A question a user left on the upload page for Claude: the card they were on, what they asked, who and when. */
interface Left {
  step: number | 'voice';
  text: string;
  by: string;
  at: string;
}
/** The longest question the upload page keeps. */
const MAX_LEFT = 1000;
/** The longest on-screen text a beat takes, and the longest voiceover script, edited on the upload page. */
const MAX_TEXT = 300;
const MAX_SCRIPT = 3000;
/** Instagram's own limit on a caption. */
const MAX_CAPTION = 2200;
/** How a piece's images, video and voice were made, as the content skill's AI content rules define each level. */
export const AI_LEVELS = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'] as const;
/**
 * Where a beat's media comes from: the person's own, stock, still to be filmed, a text card, or a
 * screen recording, which names a moment of a card for the recorder until its clip replaces it (ADR-0058).
 */
export const MEDIA_SOURCES = ['own', 'stock', 'film', 'card', 'screen'] as const;
/** Where a media option stands: still an option, the one picked for its beat, or dropped. */
export const MEDIA_STATES = ['option', 'picked', 'dropped'] as const;
export const REJECTIONS = [
  'off_voice',
  'wrong_offer',
  'wrong_audience',
  'weak_hook',
  'inaccurate',
  'other',
] as const;
/** The numbers a person may report from a platform or a destination with no adapter. */
export const NUMBERS = [
  'views',
  'reach',
  'likes',
  'comments',
  'shares',
  'saves',
  'follows',
  'profile_visits',
  'link_clicks',
  'sticker_taps',
  'skip_rate',
  'average_watch_seconds',
  'conversions',
  'revenue',
  'non_follower_reach',
] as const;

/** What each of a piece's reported numbers counts, as the platform's insights show it, for the agent saving them. */
export const NUMBER_MEANINGS: Record<(typeof NUMBERS)[number], string> = {
  views: 'How many times it was viewed.',
  reach: 'How many accounts saw it.',
  likes: 'How many likes it got.',
  comments: 'How many comments it got.',
  shares: 'How many times it was shared or sent.',
  saves: 'How many times it was saved.',
  follows: 'How many follows it brought.',
  profile_visits: "How many visits to the brand's profile it brought.",
  link_clicks: 'How many taps on its link it brought.',
  sticker_taps: "How many taps on a Story's link sticker it brought.",
  skip_rate:
    'The share of views skipped in the first 3 seconds, as a fraction such as 0.4 or a percent such as 40.',
  average_watch_seconds: 'How long a view lasted on average, in seconds.',
  conversions:
    'How many people bought or booked, as the person reports them from a checkout or booking tool.',
  revenue: 'What those conversions brought in, in the currency given.',
  non_follower_reach: "How many of the accounts it reached don't follow the brand.",
};

/**
 * The result an offer's pieces are judged by (CNT-32, ADR-0056): joins to the brand's waitlist,
 * registrations or ticket revenue on the event platform, conversions or revenue from a checkout or
 * booking tool with no adapter, or follows for reaching new people with nothing to sell yet.
 */
export const GOAL_RESULTS = [
  'joins',
  'registrations',
  'ticket_revenue',
  'conversions',
  'revenue',
  'follows',
] as const;
export type GoalResult = (typeof GOAL_RESULTS)[number];
/** Where each result is counted: the waitlist's funnel, the event platform, or the numbers the person reports. */
const GOAL_SOURCES: Record<GoalResult, 'waitlist' | 'event_platform' | 'reported'> = {
  joins: 'waitlist',
  registrations: 'event_platform',
  ticket_revenue: 'event_platform',
  conversions: 'reported',
  revenue: 'reported',
  follows: 'reported',
};

/** What an offer is promoted for: the result counted and, when the person has one, a target and a date. */
export interface Goal {
  result: GoalResult;
  target?: number;
  /** The date the target is for, as YYYY-MM-DD. */
  by?: string;
}

/** How an experiment is run (ADR-0056). */
export const VEHICLES = ['trial_reels', 'tracked_link', 'page_change', 'paid'] as const;
/** What an experiment's read can be: directional, for choosing a direction, or a finding. */
export const CERTAINTIES = ['directional', 'finding'] as const;
export const RESULT_LABELS = ['finding', 'lean', 'too_early'] as const;
export const DECISIONS = ['refine', 'adopt', 'new_hypothesis'] as const;
/** The steps an experiment's decision record is saved at, in order; abandoned ends it at any open step. */
export const EXPERIMENT_STEPS = [
  'proposed',
  'designed',
  'started',
  'analyzed',
  'concluded',
  'abandoned',
] as const;
/** The steps Claude saves; started is the person's tap on Start or Approve the week on the plan card (CNT-34). */
export const EXPERIMENT_SAVES = [
  'proposed',
  'designed',
  'analyzed',
  'concluded',
  'abandoned',
] as const;

/** How an experiment is designed, fixed once it starts. */
export interface Design {
  /** The one thing changed. */
  variable: string;
  /** What is held the same. */
  held: string;
  /** The primary metric: what is counted, and what it is divided by. */
  metric: Metric;
  prediction: string;
  vehicle: (typeof VEHICLES)[number];
  /** What the test can and cannot detect at the brand's numbers. */
  detects: string;
  win_bar: WinBar;
  /** The metrics that decide the direction when every piece has fewer results than the win bar's least, in order. */
  tiebreakers: Metric[];
  certainty: (typeof CERTAINTIES)[number];
  /**
   * The metric, win bar, tiebreakers and read date as they were written before CMOKit checked them, on a
   * record designed before then; the checked ones above were read from these words.
   */
  written?: { metric: string; win_bar: string; tiebreakers: string[]; read_on: string };
}

/**
 * An experiment as CMOKit shows it: its record, with what the server works out from its pieces (CNT-34):
 * the day it is read, whether that has come, its design in words, and the read of its win bar.
 */
export interface ExperimentShown extends Experiment {
  /** The day it is read, as YYYY-MM-DD, or null until what sets it has happened. */
  read_on: string | null;
  due: boolean;
  /** Its metric, win bar, tiebreakers and when it is read, in words; null before it is designed. */
  words: ReturnType<typeof designWords> | null;
  /** Whether the win bar was met and the label that follows, once it is running with two pieces or more. */
  read: Read | null;
}

/**
 * A week's plan, or one experiment, as the plan card shows it for the person to approve or start
 * (CNT-34): a week's plan with each piece's brief, approved with its experiments in one tap.
 */
export interface Plan {
  /** The ISO week and its Monday and Sunday; null when it shows one experiment. */
  week: { id: string; from: string; to: string } | null;
  pieces: {
    id: string;
    title: string | null;
    format: Piece['format'];
    kind: Piece['kind'];
    audience: Piece['audience'];
    offer: string;
    offer_name: string;
    experiment: string | null;
    status: Piece['status'];
    /** Its brief as the brief card shows it, on a week's plan; null before it is drafted, and on one experiment's card. */
    brief: BriefShown | null;
  }[];
  experiments: ExperimentShown[];
  /**
   * What waits for the person's tap: the experiments proposed with a design, which Start or Approve the
   * week starts, and on a week's plan the briefs drafted and not yet approved, which Approve the week approves.
   */
  waiting: { experiments: string[]; briefs: string[] };
  /** A fingerprint of what the card shows, which Approve or Start must match, so the person approves only what they saw. */
  seen: string;
}

/**
 * One experiment and its decision record (CNT-33, ADR-0056): filled in as the cycle moves, and never
 * rewritten once concluded or abandoned.
 */
export interface Experiment {
  /** EXP-001 for the brand's first. */
  id: string;
  status: 'proposed' | 'running' | 'concluded' | 'abandoned';
  hypothesis: string;
  /** The evidence, and why it beat the other candidates now. */
  why: string;
  /** The options considered and passed over, each with its reason. */
  options: { option: string; reason: string }[];
  /** The earlier record it builds on. */
  supersedes: string | null;
  offer: string | null;
  /** The offer's goal as it stood when the experiment was designed. */
  goal: Goal | null;
  design: Design | null;
  /** The pieces planned for it. */
  pieces: string[];
  result: { against_prediction: string; label: (typeof RESULT_LABELS)[number] } | null;
  next: { decision: (typeof DECISIONS)[number]; why: string } | null;
  abandoned: string | null;
  history: { step: (typeof EXPERIMENT_STEPS)[number]; at: string; by: string }[];
  created_at: string;
  updated_at: string;
}

/** What saving a step of an experiment takes; each step uses its own fields. */
export interface ExperimentInput {
  id?: string;
  step: string;
  hypothesis?: string;
  why?: string;
  options?: { option: string; reason: string }[];
  supersedes?: string;
  offer?: string;
  design?: Partial<Record<Exclude<keyof Design, 'written'>, unknown>>;
  against_prediction?: string;
  label?: string;
  decision?: string;
  reason?: string;
}

/** A promotable thing: what `utm_campaign` names on every piece that promotes it. */
export interface Offer {
  id: string;
  name: string;
  pattern: (typeof PATTERNS)[number];
  /** Where a piece sends people when no single event's page does, such as a product's page. */
  destination?: string;
  /** Titles, past and present, of the events that belong to it. */
  aliases?: string[];
  /** False for a thing the person asked never to promote. */
  promote?: boolean;
  notes?: string;
  /** What it is promoted for, which its pieces' experiments are judged by. */
  goal?: Goal;
}

/**
 * Where an audience is and who is in it, for the brand's ads (CNT-03): countries, or a place and the
 * distance around it, the ages, and the languages they use.
 */
export interface Targeting {
  /** Two-letter country codes, such as US. */
  countries?: string[] | undefined;
  /** A street address, its country and the kilometres around it, for an audience near one place. */
  place?: Place | undefined;
  age_min?: number | undefined;
  /** 65 means 65 and over. */
  age_max?: number | undefined;
  /** Languages by the ad platform's own names, such as English (US); any language when absent. */
  languages?: string[] | undefined;
}

/** A place an audience lives near, for the brand's ads. */
interface Place {
  address: string;
  /** Its two-letter country code. */
  country: string;
  radius_km: number;
}

/** The EU's member states, whose ads Meta runs only once they say who pays and who benefits (the DSA). */
const EU = [
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
] as const;

export interface BrandContext {
  sections: Partial<Record<Section, string>>;
  offers: Offer[];
  /** Each audience's targeting for ads, by its name in AUDIENCES. */
  targeting?: Partial<Record<(typeof AUDIENCES)[number], Targeting>>;
}

export interface BrandVersion {
  version: number;
  context: BrandContext;
  approved_by: string;
  at: string;
  reason: string;
  signals: string[];
  restored_from: number | null;
}

export interface Piece {
  id: string;
  week: string;
  offer: string;
  format: (typeof FORMATS)[number];
  kind: (typeof KINDS)[number];
  audience: (typeof AUDIENCES)[number];
  destination: string;
  platforms: Platform[];
  status: 'planned' | 'drafted' | 'approved' | 'rejected' | 'posted';
  brand_version: number | null;
  brief: Brief | null;
  /** Who approved the brief as it stands, and when, by their tap on the brief card (CNT-34); null until then, and again once it is edited. */
  approved: { by: string; at: string } | null;
  /**
   * The changes since the brief was last approved that the person has approved one at a time on the brief
   * card, by id (changes.ts); the last one approves the brief. Absent or empty until then, and again once saved.
   */
  accepted?: string[];
  rejection: { reason: string; note: string | null } | null;
  /** The experiment it was planned for or linked to, if any. */
  experiment: string | null;
  /** Its beats (a Reel's beats, a carousel's slides, a Story's frames, a photo post's images), each with the media considered for it, in order. */
  beats: Beat[];
  /** Every other value the person pastes while making and posting it, saved with the brief (CNT-17). */
  handoff: Handoff | null;
  /** When the person marked each step of making and posting it done, on the make card. */
  made: Partial<Record<MakeStepId, string>>;
  /** When the person tapped Got it on each beat's clip on the make card, by beat number; a media save on a beat clears its own. */
  captured: Record<string, string>;
  /**
   * A Reel's voiceover, recorded or uploaded by a user on the upload page (ADR-0059), put together beat
   * by beat from its takes (ADR-0091): each take's file, who saved it and when, the beats it gives, when
   * each of their lines came to the teleprompter's band, which is where the video cuts to it, and the
   * lines as read; null until one is saved.
   */
  voice: Voice | null;
  /** Who makes a Reel (CNT-39): CMOKit, or the person in Edits; null for the brand's default. */
  maker: Maker | null;
  /**
   * Where a user left the upload page to talk it over in Claude (ADR-0059): the card, a beat's number
   * or the voiceover, what they asked, who and when; null once Claude has answered it.
   */
  left: Left | null;
  /** A Reel's video as CMOKit renders it (ADR-0060); null until one is asked for. */
  render: RenderState | null;
  /** A Reel CMOKit is posting to the brand's Instagram on the person's tap (ADR-0028); absent or null when none is. */
  posting?: PostingState | null;
  /**
   * trial is true for a post that ran as a trial reel, shown first to people who don't follow the account.
   * media and cover are its Instagram media ID and Instagram's address for its cover, when CMOKit found it
   * on the brand's account; Instagram may stop serving the cover's address later.
   */
  posts: {
    platform: Platform;
    at: string;
    url: string | null;
    trial?: true;
    media?: string;
    cover?: string;
    /** When a newer post of the piece replaced it (ADR-0028); it is deleted from Instagram then. */
    replaced_at?: string;
    /** When CMOKit deleted it from Instagram, once replaced; absent while it is still up. */
    removed_at?: string;
    /** Its numbers as Instagram counted them just before it was deleted. */
    numbers?: PostNumbers;
  }[];
  reported: Partial<Record<(typeof NUMBERS)[number], number>> & { currency?: string };
  results: {
    registrations: number;
    check_ins: number;
    revenue: Money | null;
    read_at: string;
  } | null;
  links: Partial<Record<Platform, string>>;
  created_at: string;
  updated_at: string;
}

/**
 * A piece's brief, as fields (CNT-34): what the brief card shows for the person to approve. The beat
 * sheet is the piece's beats, and the values to paste are its hand-off values, so neither is repeated here.
 */
export interface Brief {
  /** What the piece is called while it is made, such as "Show the mess, hook H1". */
  title: string;
  /** The emotion it aims at. */
  emotion: string | null;
  /** Its story structure, with its one person, tension and turning moment. */
  structure: string | null;
  /** How long it runs, in seconds, for a Reel or Story. */
  seconds: number | null;
  /**
   * How a Reel CMOKit makes is cut (ADR-0060): tight cuts the voice's long pauses and changes the shot
   * every few seconds; natural keeps the pauses and gives each beat one shot. Absent, it is tight.
   */
  cut?: Cut;
  /** Whether it may be boosted or run with a partner, which decides what music it may use. */
  promote: boolean | null;
  /** Its AI asset level, and the AI check's requirement and action for each platform it targets. */
  ai: { level: (typeof AI_LEVELS)[number]; check: string | null } | null;
  /** The light check's flags, each with its plain reason. */
  flags: string[];
  /** Anything else, in Markdown, such as the Edits checklist or what to crop. Never a table of the beats. */
  notes: string | null;
}

/**
 * One beat, slide, frame or image of a piece: its line of the brief's beat sheet, and every piece of
 * media considered for it (CNT-14): which the person has seen, the one picked and those dropped, each with why.
 */
export interface Beat {
  beat: number;
  /** Where it starts and ends in the piece, in seconds, for a Reel or Story. */
  seconds: { from: number; to: number } | null;
  /** The shot need, in a line. */
  need: string | null;
  /** Its on-screen text. */
  text: string | null;
  /** What is said over it, if anything. */
  line: string | null;
  /**
   * What the person does to record its clip, in a line or two, as the upload page shows it, with any
   * exact words to type or say; absent until written, and for a text card.
   */
  shot?: string;
  /**
   * The conversation a screen recording of a chat replays (ADR-0058): what was asked, the answer, and
   * the choice tapped under it, word for word as they were; absent for any other beat.
   */
  chat?: Chat;
  /**
   * Made-up records a screen recording of the beat shows in place of the brand's own, each labeled
   * Example on screen (ADR-0058), for a Reel that shows what the brand has no records of yet; absent for any other beat.
   */
  example?: Example;
  options: MediaOption[];
}

/** Whether a link is a clip the recorder kept for this piece's beat and moment, under any name. */
function recordingOf(media: string, piece: string, beat: number, moment: string): boolean {
  const pathname = URL.canParse(media) ? new URL(media).pathname : '';
  const [, owner, file = ''] = clipPath(pathname)?.key.split('/') ?? [];
  const clip = clipOf(file);
  return owner === piece && clip?.beat === beat && clip.moment === moment;
}

/** Every file a piece links: each beat's media and its voiceover, as kept. */
const mediaLinks = (piece: Pick<Piece, 'beats' | 'voice'>): string[] => [
  ...piece.beats.flatMap((b) => b.options.map((o) => o.media)),
  ...(piece.voice?.takes.map((t) => t.link) ?? []),
];

/** What a beat's recording shows in place of the brand's own records: its boosts, as the boosts moment shows them. */
export interface Example {
  boosts: ExampleBoost[];
}

/** A made-up boost of a beat's example: for visits to the piece's tracked link, from the brand's audience and ad account. */
export interface ExampleBoost {
  status: 'proposed' | 'running';
  /** Its budget a day, in the ad account's currency. */
  budget: number;
  /** How many days it runs. */
  days: number;
  /** The caption of the post it boosts; the piece's own caption otherwise. */
  caption: string | null;
  /** A running boost's numbers so far. */
  results: { spend: number; reach: number; impressions: number; link_clicks: number } | null;
  /** A higher budget a day waiting on a running boost for the person's approval. */
  change: number | null;
  /** Ringed on screen, as the boost the beat is about. */
  ring: boolean;
}

/** A conversation a beat's chat moment replays: where it was, what was asked, the answer, and the choice tapped. */
interface Chat {
  /** The conversation's name, shown at the top, such as a channel's. */
  title: string | null;
  asked: string;
  answer: string | null;
  tap: string | null;
}

/**
 * The values a person pastes while making and posting a piece, other than each beat's on-screen
 * text, which its beat keeps (CNT-17): the hook of each version to make, the voiceover, the cover's
 * text, the caption, alt text, the Story sticker's text, the word people comment to get a message, and the music.
 */
export interface Handoff {
  /** One for each version to make; most pieces have one. Each has its first frame, as a shot need. */
  hooks: { text: string; line: string | null; frame: string | null }[];
  script: string | null;
  cover: string | null;
  caption: string | null;
  /** One for each photo or slide, in order. */
  alt_text: string[];
  /** The text of the same-day Story's link sticker. */
  story: string | null;
  comment_word: string | null;
  /** The track to find on Instagram, by title and artist once picked, or the words to search for. */
  music: { search: string; title: string | null; artist: string | null } | null;
}

/** The hand-off values as `piece_save` takes them. */
export interface HandoffInput {
  hooks?: { text?: unknown; line?: unknown; frame?: unknown }[];
  script?: string;
  cover?: string;
  caption?: string;
  alt_text?: string[];
  story?: string;
  comment_word?: string;
  music?: { search?: unknown; title?: unknown; artist?: unknown };
}

/** @public make.ts's declarations name it, so it stays exported. */
export interface MediaOption {
  /** What it is: a link, a file name from the person's camera roll, or a line describing it. */
  media: string;
  source: (typeof MEDIA_SOURCES)[number];
  /** True once the person has seen it. */
  watched: boolean;
  state: (typeof MEDIA_STATES)[number];
  /** Why it was picked or dropped, in the person's words where they gave them. */
  why: string | null;
}

/** The brief as `piece_save` takes it, with its beat sheet. */
export interface BriefInput {
  title?: unknown;
  emotion?: unknown;
  structure?: unknown;
  seconds?: unknown;
  cut?: unknown;
  promote?: unknown;
  ai?: { level?: unknown; check?: unknown };
  flags?: unknown;
  notes?: unknown;
  beats?: {
    beat?: unknown;
    from?: unknown;
    to?: unknown;
    text?: unknown;
    line?: unknown;
    need?: unknown;
    shot?: unknown;
  }[];
}

/** What the brief card shows (CNT-34): a drafted piece's brief and everything it says, to approve or change. */
export interface BriefShown {
  piece: {
    id: string;
    kind: Piece['kind'];
    format: Piece['format'];
    audience: Piece['audience'];
    offer: string;
    destination: string;
    status: Piece['status'];
    brand_version: number | null;
    link: string | null;
    /** Who makes it: where CMOKit makes a Reel, the brief says how it is cut. */
    maker: Maker;
    /** When it was last saved: Approve approves the brief as it stood then, and nothing saved after. */
    updated_at: string;
  };
  brief: Brief;
  approved: Piece['approved'];
  /**
   * What changed since the person last approved it, each against the wording they approved, linked edits
   * counted once; null for a brief never approved, which is approved whole.
   */
  changes: Change[] | null;
  /** The changes the person has approved one at a time, by id. */
  accepted: string[];
  /** Where CMOKit's video of it stands, once asked for (ADR-0060); null until then. */
  render: RenderState['status'] | null;
  beats: Beat[];
  handoff: Handoff | null;
  /** The offer it promotes, by name, with the goal it is judged by. */
  offer: { name: string; goal: Goal | null } | null;
  /** The experiment it is for, from the experiment's own record. */
  experiment: {
    id: string;
    status: Experiment['status'];
    hypothesis: string;
    metric: string | null;
    read_on: string | null;
  } | null;
}

/** A change to the brand context waiting for the person's Approve on the brand card (CNT-34, ADR-0023). */
export interface BrandProposal {
  id: string;
  /** The version it was made from; it is saved only while that is still the current one. */
  base_version: number;
  reason: string;
  signals: string[];
  restored_from: number | null;
  /** The whole context it would save. */
  context: BrandContext;
  by: string;
  at: string;
  /** The version it was saved as, once approved. */
  saved: number | null;
}

/** What the brand card shows: a proposed change, the context before and after it, and whether it is saved. */
export interface BrandProposed {
  proposal: Omit<BrandProposal, 'context'>;
  before: BrandContext;
  after: BrandContext;
}

/** What finding the brand's posted pieces on its Instagram account answers. */
export interface PostsFound {
  /** The brand's Instagram account, by its handle. */
  account: string;
  /** Each post found and recorded on its piece now. */
  found: { piece: string; link: string; cover: string | null; at: string; kind: string }[];
  /** Approved pieces whose post is not on the account yet, or not under the caption saved on them. */
  waiting: { piece: string; caption: string }[];
  /** Posts whose caption matches more than one piece, so none is recorded. */
  unclear: { link: string; pieces: string[] }[];
}

interface Money {
  amount: number;
  currency: string;
}

/** A refusal the person or the model can act on, as opposed to a fault. */
export class Refusal extends Error {}

export interface CustomerDeps {
  vault: Vault;
  /** The event platform's adapter. */
  events: Events;
  /** The Instagram app, when one is set up (ADR-0045). */
  instagram?: InstagramApp;
  /** The Meta app's ads configuration, when one is set up (ADR-0054). */
  meta?: MetaAdsApp;
  /** Where visit counts are kept; the brand's own records when absent (ADR-0050). */
  visits?: VisitStore;
  /** Renders a Reel's videos (ADR-0060), when the server has a renderer; absent, every Reel is made in Edits. */
  renderer?: Renderer;
  /** Where the brand's clips, uploads and rendered videos are kept, which the renderer reads and writes. */
  media?: MediaStore;
  /** Asks for renderRun and postRun to be called soon, after the call that queued a render or a post has answered. */
  schedule?(): void;
  /** Waits between checks on a Reel Instagram is taking; a timer when absent. */
  wait?(ms: number): Promise<void>;
  now?(): number;
  newId?(): string;
}

/** How long a one-time link to connect something works, and how far ahead upcoming events are read. */
const LINK_MS = 15 * 60_000;
/** How long an invite to a brand can be accepted (HST-21). */
export const INVITE_MS = 7 * 86_400_000;
const AHEAD_DAYS = 120;
const DAY = 86_400_000;
/** How long a start of connecting the brand's Instagram can be finished. */
const INSTAGRAM_START_MS = 60 * 60_000;
/** The vendor a brand's own Instagram account is kept under with its other connections. */
const INSTAGRAM = 'instagram';
/** The vendor a brand's Meta ad accounts are kept under, for paid promotion (ADR-0054). */
const META = 'meta';
/**
 * The vendor the Facebook Page linked to the brand's Instagram account is kept under, with the Page's
 * token sealed, for reading and answering the account's direct messages (ADR-0062).
 */
const MESSAGES = 'instagram_messages';
const LABELS: Record<string, string> = { [INSTAGRAM]: 'Instagram', [META]: 'Meta ads' };
/** How long after a person's last message Instagram lets the brand answer it (ADR-0062). */
const REPLY_WINDOW_MS = 24 * 60 * 60_000;
/** The longest direct message Instagram takes, in characters. */
const MESSAGE_MAX = 1000;
/** The one step left for messages once Instagram is connected: Instagram's own switch, which no API turns on. */
const MESSAGE_SWITCH =
  'In Instagram: Settings, Messages and story replies, Message controls, Connected tools. Turn on Allow access to messages.';
/** How long a render may run before it is taken to have stopped and is made again. */
const RENDER_STUCK_MS = 20 * 60_000;
/** How often CMOKit asks Instagram whether it has taken a Reel's video, and for how long before it gives up. */
export const POST_CHECK_MS = 10_000;
export const POST_WAIT_MS = 5 * 60_000;
/** How long a post may run before it is taken to have stopped and is tried again. */
export const POST_STUCK_MS = POST_WAIT_MS + 5 * 60_000;
/** How long a card call's answer is kept by its key: as long as the tap address it came from lasts. */
const CARD_CALL_MS = TAP_SECONDS * 1000;
/** The brand's default for who makes its Reels, in its settings (CNT-39). */
const MAKER = 'maker';

/**
 * A Reel being posted to the brand's Instagram (ADR-0028): asked for on the person's tap of Post now,
 * which hook's video, its signed link Instagram fetches it from, and, once it fails, Instagram's reason.
 */
interface PostingState {
  status: 'queued' | 'posting' | 'failed';
  hook: number;
  by: string;
  at: string;
  started: string | null;
  /** The video's signed link, which Instagram fetches; dropped once the post is made or fails. */
  video: string | null;
  /** Instagram's ID for the upload once it is started, so a post that stopped goes on with it. */
  upload?: string;
  /** When each post it replaces went up, on a posted piece: they are deleted once the new one is up. */
  replaces?: string[];
  error: string | null;
}

/** Each connection's page on the account page, by what it connects (ADR-0019). */
export type ConnectionPages = { instagram?: string; meta?: string; events?: string };

/**
 * The brand's records, as numbered migrations, oldest first (NFR-08). A shipped migration is never
 * edited: a change to a table or to a record's JSON shape is a new migration at the end.
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'tables',
    up(sql) {
      for (const statement of [
        'CREATE TABLE IF NOT EXISTS users (person TEXT PRIMARY KEY, added_at INTEGER NOT NULL)',
        'CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL)',
        `CREATE TABLE IF NOT EXISTS connections (vendor TEXT PRIMARY KEY, identifier TEXT NOT NULL, name TEXT NOT NULL,
          sealed TEXT NOT NULL, connected_by TEXT NOT NULL, connected_at INTEGER NOT NULL)`,
        'CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY, person TEXT NOT NULL, vendor TEXT NOT NULL, expires_at INTEGER NOT NULL)',
        `CREATE TABLE IF NOT EXISTS brand (version INTEGER PRIMARY KEY, context TEXT NOT NULL, approved_by TEXT NOT NULL,
          at INTEGER NOT NULL, reason TEXT NOT NULL, signals TEXT NOT NULL, restored_from INTEGER)`,
        'CREATE TABLE IF NOT EXISTS pieces (id TEXT PRIMARY KEY, record TEXT NOT NULL)',
        `CREATE TABLE IF NOT EXISTS signals (piece TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL,
          person TEXT NOT NULL, data TEXT NOT NULL)`,
        'CREATE TABLE IF NOT EXISTS terms (person TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (person, version))',
        `CREATE TABLE IF NOT EXISTS waitlist (email TEXT PRIMARY KEY, shown TEXT NOT NULL, joined_at INTEGER NOT NULL,
          code TEXT NOT NULL UNIQUE, referred_by TEXT, activated_at INTEGER)`,
        `CREATE TABLE IF NOT EXISTS instagram_starts (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, subject TEXT NOT NULL,
          back TEXT, expires_at INTEGER NOT NULL)`,
        'CREATE TABLE IF NOT EXISTS claude (person TEXT PRIMARY KEY, first_at INTEGER NOT NULL)',
        'CREATE TABLE IF NOT EXISTS invites (hash TEXT PRIMARY KEY, invited_by TEXT NOT NULL, name TEXT, expires_at INTEGER NOT NULL)',
        'CREATE TABLE IF NOT EXISTS boosts (id TEXT PRIMARY KEY, at INTEGER NOT NULL, record TEXT NOT NULL)',
        'CREATE TABLE IF NOT EXISTS experiments (id TEXT PRIMARY KEY, record TEXT NOT NULL)',
      ])
        sql.all(statement);
    },
  },
  {
    version: 2,
    name: 'waitlist columns added after it was made',
    // A column already there, in a store made before migrations were recorded, is passed over; any
    // other error fails the migration (#265).
    up: (sql) => waitlistColumns2(sql),
  },
  {
    version: 3,
    name: 'boosts name their platform, goal, audience languages, DSA and partnership',
    up(sql) {
      // Boosts kept before each named its platform all ran on Meta, with what they made kept as `meta`,
      // and boosts kept before each named its goal were all for engagement.
      for (const row of sql.all('SELECT id, record FROM boosts')) {
        const { meta, ...boost } = JSON.parse(row.record as string) as Boost & {
          meta?: Boost['made'];
        };
        // Boosts kept before each named its audience aimed at countries and ages alone, and none at the EU.
        // Every boost kept before partnership ads ran the brand's own post.
        if (
          boost.platform &&
          boost.goal &&
          'dsa' in boost &&
          'partnership' in boost &&
          (!boost.audience || 'languages' in boost.audience)
        )
          continue;
        const audience = boost.audience as
          | (Partial<BoostAudience> & { countries: string[]; age_min: number; age_max: number })
          | undefined;
        sql.all(
          'UPDATE boosts SET record = ? WHERE id = ?',
          JSON.stringify({
            ...boost,
            platform: boost.platform ?? 'meta',
            goal: boost.goal ?? 'engagement',
            link: boost.link ?? null,
            ...(audience
              ? {
                  audience: {
                    name: audience.name ?? null,
                    countries: audience.countries,
                    place: audience.place ?? null,
                    age_min: audience.age_min,
                    age_max: audience.age_max,
                    languages: audience.languages ?? [],
                  },
                }
              : {}),
            dsa: boost.dsa ?? null,
            partnership: boost.partnership ?? null,
            ...(meta ? { made: meta } : {}),
          }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 4,
    name: 'pieces name their experiment and keep their beats',
    up(sql) {
      // Pieces kept before either was recorded had no experiment field when planned without one, and no beats.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece = JSON.parse(row.record as string) as Partial<Piece>;
        if ('experiment' in piece && Array.isArray(piece.beats)) continue;
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({
            ...piece,
            experiment: piece.experiment ?? null,
            beats: piece.beats ?? [],
          }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 5,
    name: 'pieces keep their hand-off values and the steps made',
    up(sql) {
      // Pieces kept before the make card had no hand-off values, no steps made and no on-screen text on their beats.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece = JSON.parse(row.record as string) as Partial<Piece>;
        const beats = (piece.beats ?? []).map((b) => ({ ...b, text: b.text ?? null }));
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({
            ...piece,
            beats,
            handoff: piece.handoff ?? null,
            made: piece.made ?? {},
          }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 6,
    name: 'briefs are fields, approvals name who tapped Approve, and brand changes wait on the brand card',
    up(sql) {
      sql.all(
        'CREATE TABLE IF NOT EXISTS brand_proposals (id TEXT PRIMARY KEY, person TEXT NOT NULL, at INTEGER NOT NULL, record TEXT NOT NULL)',
      );
      // Pieces kept before the brief card had their brief as Markdown, with the beat sheet as a table in it,
      // and their approval as a copy of the brief. The Markdown becomes the notes, less its title and its
      // table, which fill the beats where they had nothing; the approval names its person and time from
      // the approved signal. The signals still hold every brief as it was saved.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece = JSON.parse(row.record as string) as Omit<Piece, 'brief' | 'approved'> & {
          brief: unknown;
          approved: unknown;
        };
        if (
          piece.brief !== null &&
          typeof piece.brief === 'object' &&
          (piece.approved === null || typeof piece.approved === 'object')
        )
          continue;
        let beats: Beat[] = (piece.beats ?? []).map((b) => ({
          ...b,
          seconds: b.seconds ?? null,
          line: b.line ?? null,
        }));
        let brief: Brief | null = null;
        if (typeof piece.brief === 'string') {
          const read = briefFromMarkdown6(piece.id, piece.brief);
          brief = read.brief;
          beats = fillSheet6(beats, read.sheet, (line) => ({ ...line, options: [] }));
        }
        let approved: Piece['approved'] = null;
        if (piece.approved !== null && piece.approved !== undefined) {
          const signal = sql.all(
            "SELECT person, at FROM signals WHERE piece = ? AND kind = 'approved' ORDER BY at DESC LIMIT 1",
            piece.id,
          )[0];
          approved = {
            by: (signal?.person as string | undefined) ?? 'unknown',
            at: signal ? new Date(signal.at as number).toISOString() : piece.updated_at,
          };
        }
        const handoff = piece.handoff
          ? {
              ...piece.handoff,
              hooks: piece.handoff.hooks.map((h) => ({ ...h, frame: h.frame ?? null })),
            }
          : (piece.handoff ?? null);
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({ ...piece, brief, approved, beats, handoff }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 7,
    name: 'experiment designs give their metric, win bar and tiebreakers as fields, and CMOKit sets the read date',
    up(sql) {
      // Designs kept before CMOKit checked them wrote the metric, win bar and tiebreakers as words and
      // carried a read date the model chose. The fields are read from those words, the content skill's
      // defaults filling what can't be read, and the words, the read date with them, stay as written.
      for (const row of sql.all('SELECT id, record FROM experiments')) {
        const experiment = JSON.parse(row.record as string) as Omit<Experiment, 'design'> & {
          design:
            | (Omit<Design, 'metric' | 'win_bar' | 'tiebreakers'> & {
                metric: unknown;
                win_bar: unknown;
                tiebreakers: unknown;
                read_on?: string;
              })
            | null;
        };
        const design = experiment.design;
        if (!design || typeof design.metric !== 'string') continue;
        const written = {
          metric: design.metric,
          win_bar: String(design.win_bar ?? ''),
          tiebreakers: Array.isArray(design.tiebreakers)
            ? (design.tiebreakers as unknown[]).map(String)
            : [],
          read_on: design.read_on ?? '',
        };
        const { read_on: _readOn, ...kept } = design;
        const read = fromWritten7(written, design.vehicle, experiment.goal);
        sql.all(
          'UPDATE experiments SET record = ? WHERE id = ?',
          JSON.stringify({ ...experiment, design: { ...kept, ...read, written } }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 8,
    name: "the make card gets each beat's clip, and the film step becomes the clips step",
    up(sql) {
      // Pieces kept before the clips step marked one film step done for every beat at once. Each beat
      // is now got on its own, so a piece whose film step was done has every beat got at that time.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece = JSON.parse(row.record as string) as Omit<Piece, 'made' | 'captured'> & {
          made?: Record<string, string>;
          captured?: Record<string, string>;
        };
        const { film, ...made } = piece.made ?? {};
        const captured =
          piece.captured ??
          (film ? Object.fromEntries((piece.beats ?? []).map((b) => [String(b.beat), film])) : {});
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({ ...piece, made, captured }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 9,
    name: 'finding and adding the track become one optional step',
    up(sql) {
      // The find-the-track step is gone; adding the track is the one optional step, kept as it was.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece = JSON.parse(row.record as string) as Piece;
        if (!piece.made || !('track' in piece.made)) continue;
        const { track: _track, ...made } = piece.made as Record<string, string>;
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({ ...piece, made }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 10,
    name: 'a Reel keeps the voiceover a user records on the upload page',
    up(sql) {
      // Every piece kept before has none.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece = JSON.parse(row.record as string) as Omit<Piece, 'voice'> & {
          voice?: Piece['voice'];
        };
        if (piece.voice !== undefined) continue;
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({ ...piece, voice: null }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 11,
    name: 'a Reel is made by CMOKit or in Edits, and keeps the video CMOKit renders',
    up(sql) {
      // Every piece kept before follows the brand's default and has no render.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece = JSON.parse(row.record as string) as Omit<Piece, 'maker' | 'render'> &
          Partial<Pick<Piece, 'maker' | 'render'>>;
        if (piece.maker !== undefined && piece.render !== undefined) continue;
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({ ...piece, maker: piece.maker ?? null, render: piece.render ?? null }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 12,
    name: 'a piece keeps the question a user leaves on the upload page for Claude',
    up(sql) {
      // Every piece kept before has none.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece = JSON.parse(row.record as string) as Omit<Piece, 'left'> & {
          left?: Piece['left'];
        };
        if (piece.left !== undefined) continue;
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({ ...piece, left: null }),
          row.id ?? null,
        );
      }
    },
  },
  {
    version: 13,
    name: 'a brand keeps a trace of what CMOKit saw of its cards, hop by hop',
    up(sql) {
      sql.all(`CREATE TABLE IF NOT EXISTS card_trace (id INTEGER PRIMARY KEY, at INTEGER NOT NULL,
        source TEXT NOT NULL, event TEXT NOT NULL, fields TEXT NOT NULL)`);
    },
  },
  {
    version: 14,
    name: 'a brand keeps the replies drafted to its Instagram messages until each is sent',
    up(sql) {
      sql.all(`CREATE TABLE IF NOT EXISTS message_drafts (conversation TEXT PRIMARY KEY, answers TEXT NOT NULL,
        text TEXT NOT NULL, saved_by TEXT NOT NULL, saved_at INTEGER NOT NULL)`);
    },
  },
  {
    version: 15,
    name: 'a brand keeps when Claude last showed each card, so an older copy knows it was replaced',
    up(sql) {
      sql.all(
        'CREATE TABLE IF NOT EXISTS cards_shown (subject TEXT PRIMARY KEY, at INTEGER NOT NULL)',
      );
    },
  },
  {
    version: 16,
    name: "a brand keeps each card tap's answer by its key for a while, so a tap made twice is applied once",
    up(sql) {
      sql.all(`CREATE TABLE IF NOT EXISTS card_calls (person TEXT NOT NULL, key TEXT NOT NULL,
        tool TEXT NOT NULL, answer TEXT, at INTEGER NOT NULL, PRIMARY KEY (person, key))`);
    },
  },
  {
    version: 17,
    name: "a brand keeps who sent each reply from its Instagram inbox, by the reply's ID, and none of its words",
    up(sql) {
      sql.all(`CREATE TABLE IF NOT EXISTS messages_sent (message TEXT PRIMARY KEY, conversation TEXT NOT NULL,
        sent_by TEXT NOT NULL, sent_at INTEGER NOT NULL)`);
    },
  },
  {
    version: 18,
    name: "a brand's visit counts are kept in a table its migrations make",
    up(sql) {
      // Before this migration the visit counts' adapter made the table itself, so a store already
      // holding it keeps it and its counts as they are.
      sql.all(`CREATE TABLE IF NOT EXISTS visits (day TEXT NOT NULL, page TEXT NOT NULL, source TEXT NOT NULL,
        count INTEGER NOT NULL, PRIMARY KEY (day, page, source))`);
    },
  },
  {
    version: 19,
    name: 'a brand keeps each card tap address it took, until it lapses, so an address works once',
    up(sql) {
      sql.all(
        'CREATE TABLE IF NOT EXISTS taps_spent (id TEXT PRIMARY KEY, until INTEGER NOT NULL)',
      );
    },
  },
  {
    version: 20,
    name: "a Reel's voiceover is put together beat by beat from its takes",
    up(sql) {
      // A voiceover kept before is one take: of every beat when it kept a start for each, else of
      // the whole script, with its file, who, when, its starts and its script as they were.
      for (const row of sql.all('SELECT id, record FROM pieces')) {
        const piece: Omit<Piece, 'voice'> & {
          voice: (Omit<Take, 'beats'> & { takes?: undefined }) | Voice | null;
        } = JSON.parse(String(row.record));
        const was = piece.voice;
        if (!was || was.takes) continue;
        const { link, by, at, starts, script } = was as Omit<Take, 'beats'>;
        const every = piece.beats.map((b) => b.beat);
        const take: Take = {
          link,
          by,
          at,
          beats: starts && starts.length === every.length ? every : [],
          ...(starts ? { starts } : {}),
          ...(script ? { script } : {}),
        };
        sql.all(
          'UPDATE pieces SET record = ? WHERE id = ?',
          JSON.stringify({ ...piece, voice: { takes: [take] } }),
          row.id ?? null,
        );
      }
    },
  },
];
/** A store's records as the nightly backup keeps them: each table's rows, and the schema version they are at. */
export interface StoreBackup {
  version: number;
  tables: Record<string, Row[]>;
}
/**
 * What a copy of a brand for the recorder holds (ADR-0058): the tables it keeps whole, and the
 * settings it keeps; none about the brand's people, billing or accounts elsewhere.
 */
const COPIED = ['brand', 'brand_proposals', 'pieces', 'signals', 'experiments', 'boosts', 'visits'];
const COPIED_SETTINGS = ['access', 'waitlist_sites', 'instagram_counted'];
/** A copy of a brand for recording its cards, and the service and display name of each connection it has. */
export interface BrandCopy extends StoreBackup {
  connected: { vendor: string; name: string }[];
}
/**
 * Fills each waiting table the store now has with its copied rows, counts them in `rows`, and takes it
 * off the waiting list; a table the store doesn't have yet keeps waiting.
 */
function fillTables(sql: Sql, waiting: Map<string, Row[]>, rows: Record<string, number>): void {
  const present = new Set(storeTables(sql));
  for (const [table, copied] of waiting) {
    if (!present.has(table)) continue;
    for (const row of copied) {
      const columns = Object.keys(row);
      sql.all(
        `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        ...columns.map((c) => row[c] ?? null),
      );
    }
    rows[table] = copied.length;
    waiting.delete(table);
  }
}
/**
 * Every table a brand's store keeps, its schema versions included, in name order. The runtime keeps
 * tables of its own in the store, SQLite's and the platform's, whose names begin with an underscore,
 * as no brand table's does; a backup never copies them and a restore never drops them.
 */
function storeTables(sql: Sql): string[] {
  return sql
    .all(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND substr(name, 1, 1) <> '_' ORDER BY name",
    )
    .map(({ name }) => String(name));
}
/** The most site addresses a brand's waitlist accepts joins from. */
const MAX_SITES = 10;

/** A person on a brand's waitlist, as its users see it. */
export interface WaitlistEntry {
  email: string;
  joined: string;
  referrals: number;
  activated: string | null;
  /** When a user of the brand declined them; a declined person is never activated unless restored first. */
  declined: string | null;
  /** The Instagram handle they proved by commenting their code, without its @. */
  instagram: string | null;
  /** How many of the brand's recent Reels that account commented on, at the last count. */
  engaged: number;
  /** The tracking tags (utm_*) of the page they joined on, such as the Reel's utm_content. */
  source: Record<string, string>;
}

/** What a person may give when joining, beyond their address. */
export interface WaitlistDetails {
  ref?: string;
  source?: Record<string, string>;
  /** The page they joined on, without its query. */
  page?: string;
}

/** One row of the funnel: a page and source, and how many people reached each stage from it (ADR-0050). */
interface FunnelRow {
  page: string;
  /** The tracking tags (utm_*); empty for visits that carried none. */
  source: Record<string, string>;
  visits: number;
  joined: number;
  /** Of those who joined, how many proved their Instagram handle by commenting their code. */
  proved: number;
  activated: number;
  /** joined divided by visits, or null with no visits counted. */
  join_rate: number | null;
}

/** The brand's funnel over a period, from visits to activation. */
export interface Funnel {
  from: string;
  to: string;
  /** The first day visits were counted; joins before it have no visits to compare with. */
  counting_since: string | null;
  totals: Omit<FunnelRow, 'page' | 'source'>;
  rows: FunnelRow[];
}

/** Who started connecting the brand's Instagram, or its Meta ad accounts: one of its users. */
export interface InstagramStart {
  person: string;
  kind: 'brand' | 'ads';
}

/** The brand's Meta ad accounts, as its users see them. */
export interface MetaAds {
  adAccounts: AdAccount[];
}

/** One piece of the brand's paid setup, in the order the paid skill's setup chain checks it (PAID-04). */
export interface SetupPiece {
  piece: string;
  ready: boolean;
  /** What Meta shows, in a sentence the person would follow. */
  detail: string;
  /** The paid skill's browser guide that fixes it, such as MG-4, where one does. */
  guide?: string;
  /** Where the person connects, when the piece is a connection. */
  link?: string;
}

/** Meta's error codes for a token that has expired, been revoked or lacks a permission. */
const TOKEN_ERRORS = new Set([10, 102, 190, 200, 294]);
/** What an ad account's tasks must include to run ads on it. */
const ADVERTISE = ['ADVERTISE', 'MANAGE'];
/** The special ad categories Meta asks to be declared on every ad about one of them (PAID-05). */
/** What Instagram's Audio API lists: music, or the original sounds of other Reels. */
/** The ad platforms a brand promotes its posts on (PAID-01); LinkedIn joins Meta later. */
export const PAID_PLATFORMS = ['meta'] as const;
export type PaidPlatform = (typeof PAID_PLATFORMS)[number];

/**
 * What a boost is for: engagement on the post, visits to the piece's destination through its tracked link,
 * or messages to the brand's Instagram inbox through the ad's Send message button.
 */
export const BOOST_GOALS = ['engagement', 'visits', 'messages'] as const;
export type BoostGoal = (typeof BOOST_GOALS)[number];

export const SPECIAL_AD_CATEGORIES = [
  'HOUSING',
  'EMPLOYMENT',
  'FINANCIAL_PRODUCTS_SERVICES',
  'ISSUES_ELECTIONS_POLITICS',
] as const;
/** How long a proposed boost waits for the person's approval before it must be proposed again. */
const PROPOSAL_MS = 60 * 60_000;

/**
 * What the make card's boost form offers for a posted piece: everything it needs to propose, or what to
 * ask Claude in the chat when something must be settled first.
 */
export type BoostOptions = { piece: string } & (
  | {
      ready: true;
      /** The post's Instagram link. */
      post: string;
      /** The goal the form starts with: the one its offer is judged by. */
      goal: BoostGoal;
      /** The goals the post can be boosted for: visits only where the piece has a tracked link for Instagram. */
      goals: BoostGoal[];
      /** Where a boost for visits sends people: the piece's tracked link for Instagram; null when it has none. */
      link: string | null;
      /** The brand's Instagram username, whose inbox a boost for messages sends people to. */
      instagram: string;
      experiment: string | null;
      currency: string;
      /** The ad account's name, as Meta shows it. */
      account: string;
      /** The ad account's spend limit in its currency, or null when it has none, which the form then asks for. */
      spend_limit: number | null;
      /** The brand's audiences with their targeting saved. */
      audiences: (typeof AUDIENCES)[number][];
      /** The end the form starts with, a week out, as YYYY-MM-DD. */
      end: string;
      /** For the last piece of a paid test to be posted, the test the form proposes (ADR-0090): its pieces boosted alike. */
      test?: { experiment: string; of: number };
    }
  | { ready: false; chat: string }
);

/** What the person asks to boost: the post, the budget, the dates, the audience and the spend limit. */
export interface BoostInput {
  /** The ad platform it runs on, one of PAID_PLATFORMS. */
  platform: string;
  /** What it is for, one of BOOST_GOALS; engagement when absent. */
  goal?: string;
  /** The post's Instagram link, or its media ID; absent for a partnership ad, which names the post by its code. */
  post?: string;
  /** A creator's partnership ad code, to run their post as the brand's partnership ad (PAID-07). */
  ad_code?: string;
  /** The piece it promotes, so its results are read with the piece's (PAID-06). */
  piece?: string;
  /** The experiment it is a test for; the piece's experiment when absent. */
  experiment?: string;
  /** In the ad account's currency, such as 10 for $10. */
  budget: number;
  per: 'day' | 'total';
  /** When it starts, as an ISO date or time; now when absent. */
  start?: string;
  /** When it ends, as an ISO date or time. */
  end: string;
  /** The brand's audience it aims at, as the brand context's targeting has it; primary when absent. */
  audience?: string;
  /** Countries in place of the audience's own location, as two-letter codes, for a one-off test. */
  countries?: string[];
  /** Ages in place of the audience's own. */
  age_min?: number;
  age_max?: number;
  /** For an ad aimed at the EU, who pays for it and who it benefits; the ad account's own defaults when absent. */
  payor?: string;
  beneficiary?: string;
  special_ad_categories?: string[];
  /** The ad account's spend limit to set, in its currency; needed when it has none. */
  spend_limit?: number;
}

/** What the person asks to change on a running boost: pause, restart or stop it, or a new budget or end. */
export interface BoostChangeInput {
  action?: string;
  /** In the ad account's currency, a day or in all as the boost was approved. */
  budget?: number;
  /** When it ends, as an ISO date or time. */
  end?: string;
}

/** Who a boost reaches: the brand's audience it was aimed at, if any, and its targeting as sent. */
interface BoostAudience {
  /** The brand's audience it came from; null when it names its own countries and ages. */
  name: (typeof AUDIENCES)[number] | null;
  countries: string[];
  place: Place | null;
  age_min: number;
  age_max: number;
  /** Each language by the platform's name and key. */
  languages: { key: number; name: string }[];
}

/** What the boost card shows of the experiment a boost tests. */
interface BoostTest {
  id: string;
  hypothesis: string;
  metric: string;
  win_bar: string;
  /** The day it is read, once what sets it has happened; until then, reads says when. */
  read_on: string | null;
  reads?: string;
}

/** The paid test a boost is one of (ADR-0090): its id, its boosts in order, and Meta's A/B test once made. */
interface BoostSet {
  id: string;
  boosts: string[];
  study?: string;
}

/** A paid test's boosts as its card shows them: each of them, and the most they can spend together. */
export interface BoostTestShown {
  id: string;
  boosts: Boost[];
  most: number;
}

/** A boost of one of the brand's Instagram posts, from its proposal to its results (ADR-0054). */
export interface Boost {
  id: string;
  /** The ad platform it runs on. */
  platform: PaidPlatform;
  /**
   * proposed waits for the person's approval on the boost card; running was approved and made at Meta;
   * paused spends nothing until it is restarted; stopped is ended for good.
   */
  status: 'proposed' | 'running' | 'paused' | 'stopped' | 'expired' | 'failed';
  piece: string | null;
  /** What it is for: engagement on the post, visits to the piece's destination, or messages to the brand. */
  goal: BoostGoal;
  /** Where a boost for visits sends people: the piece's tracked link for Instagram. Null for any other goal. */
  link: string | null;
  /** Whose Instagram inbox a boost for messages sends people to, by username. Null for any other goal. */
  inbox?: string | null;
  /** The experiment it tests, as designed when proposed; null for a plain boost that tests nothing. */
  experiment: BoostTest | null;
  post: { id: string; link: string; caption: string; kind: string };
  ad_account: { id: string; name: string; currency: string };
  /** In the ad account's currency. */
  budget: { amount: number; per: 'day' | 'total' };
  /** The most it can spend, start to end. */
  most: number;
  start: string;
  end: string;
  audience: BoostAudience;
  /** Who pays for the ad and who it benefits, for an ad aimed at the EU; null otherwise. */
  dsa: { payor: string; beneficiary: string } | null;
  /** For a partnership ad of a creator's post, the ad code they shared; null for the brand's own post. */
  partnership: { code: string } | null;
  special_ad_categories: string[];
  /** The ad account's spend limit once approved, and the one it had when proposed; null for none. */
  spend_limit: { amount: number; current: number | null };
  proposed_by: string;
  proposed_at: string;
  expires_at: string;
  approved_by?: string;
  approved_at?: string;
  /** What CMOKit made on the platform, each by its ID. */
  made?: { campaign?: string; ad_set?: string; creative?: string; ad?: string };
  failure?: string;
  results?: BoostNumbers & { read_at: string };
  /**
   * A change that can raise spend, waiting for the person's approval on the boost card (PAID-05): a
   * restart, or a higher budget or later end, with the most the boost could spend once changed.
   */
  change?: {
    restart?: true;
    budget?: number;
    end?: string;
    most: number;
    proposed_by: string;
    proposed_at: string;
    expires_at: string;
  };
  /** When a change last took effect, and who asked for it or approved it. */
  changed?: { by: string; at: string };
  /** The paid test it is one of, run with the others as one A/B test; absent for a boost of its own. */
  test?: BoostSet;
}

/** One message in a conversation on the messages card, oldest first. */
interface InboxMessage {
  from: 'them' | 'brand';
  /** Empty for a photo, a sticker or anything else with no text. */
  text: string;
  at: string;
  /** The user who sent a reply of the brand's from its inbox in CMOKit; absent for any other message. */
  by?: string;
}
/** One of the brand's Instagram conversations as the messages card shows it (ADR-0062). */
interface InboxThread {
  id: string;
  /** The other person's Instagram username. */
  with: string;
  /** New: their last message waits for an answer, within the reply window. Replied: the brand wrote last. Closed: the window passed. */
  state: 'new' | 'replied' | 'closed';
  /** When Instagram's 24 hours after their last message end, or ended. */
  closes: string | null;
  /** The ID of their newest message, which a reply sent now answers. */
  answers: string | null;
  messages: InboxMessage[];
  /** The reply drafted for it, stale when they wrote again or the brand answered since. */
  draft: { text: string; saved: string; stale: boolean } | null;
  /** The conversation in Instagram. */
  link: string;
}
export interface Inbox {
  /** The brand's Instagram handle. */
  account: string;
  threads: InboxThread[];
}

/** The brand's own Instagram account, and its last count of comments, as its users see them. */
export interface InstagramAccount {
  username: string;
  counted: { at: string; reels: number; people: number } | null;
}

/** What joining answers: the person's code, whether they are new, and their place among those still waiting. */
export interface WaitlistJoined {
  code: string;
  joined: boolean;
  /** 1 for the first in line; null once they are activated, since they no longer wait. */
  place: number | null;
}
/** The one-time link to accept the server's terms is kept with the links to connect a vendor. */
const TERMS = 'terms';

export class Customer {
  readonly #sql: Sql;
  readonly #deps: CustomerDeps;
  readonly #now: () => number;
  readonly #newId: () => string;
  readonly #visits: VisitStore;
  /** Boosts being made or changed at Meta right now. One object serves a brand, so this is the whole brand's. */
  readonly #busy = new Set<string>();

  constructor(sql: Sql, deps: CustomerDeps) {
    this.#sql = sql;
    this.#deps = deps;
    this.#now = deps.now ?? Date.now;
    this.#newId =
      deps.newId ??
      (() =>
        `p${randomToken()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 9)}`);
    migrate(sql, MIGRATIONS, this.#now);
    this.#visits = deps.visits ?? recordVisits(sql);
  }

  // Users and access.

  async addUser(person: string): Promise<void> {
    this.#sql.all(
      'INSERT OR IGNORE INTO users (person, added_at) VALUES (?, ?)',
      person,
      this.#now(),
    );
  }

  async isUser(person: string): Promise<boolean> {
    return this.#sql.all('SELECT 1 FROM users WHERE person = ?', person).length > 0;
  }

  /**
   * Makes the person the brand's first user when it has none yet, as activating someone makes their
   * own brand (ADR-0048): it never adds them to a brand that already has users, so someone removed
   * from it isn't added back by activating again. True when they are its user. Safe to repeat.
   */
  async addFirstUser(person: string): Promise<boolean> {
    if (this.#sql.all('SELECT 1 FROM users LIMIT 1').length === 0) await this.addUser(person);
    return this.isUser(person);
  }

  /**
   * Makes the person the first user of a brand no one holds yet, as adding a new brand does: false,
   * adding no one, when the brand already has a user, so a new brand never lands on an existing one.
   */
  async claim(person: string): Promise<boolean> {
    if (this.#sql.all('SELECT 1 FROM users LIMIT 1').length > 0) return false;
    await this.addUser(person);
    return true;
  }

  /**
   * A link value that makes whoever accepts it, signed in to their own account, a user of this brand
   * (HST-21). One use, for a week; only its hash is kept, with the user who made it and the brand's
   * name as they know it.
   */
  async inviteCreate(person: string, name: string | null): Promise<string> {
    if (!(await this.isUser(person)))
      throw new Refusal('Only a user of this brand can invite someone to it.');
    const token = randomToken();
    this.#sql.all('DELETE FROM invites WHERE expires_at <= ?', this.#now());
    this.#sql.all(
      'INSERT INTO invites (hash, invited_by, name, expires_at) VALUES (?, ?, ?, ?)',
      await hash(token),
      person,
      name,
      this.#now() + INVITE_MS,
    );
    return token;
  }

  /** The brand's name an unused, unexpired invite carries, as its inviter knows it, or undefined. */
  async inviteFor(token: string): Promise<{ name: string | null } | undefined> {
    const row = this.#sql.all(
      'SELECT name FROM invites WHERE hash = ? AND expires_at > ?',
      await hash(token),
      this.#now(),
    )[0];
    return row ? { name: (row.name as string | null) ?? null } : undefined;
  }

  /** Makes the person a user of this brand and uses the invite up; undefined when it is used or expired. */
  async inviteAccept(token: string, person: string): Promise<{ name: string | null } | undefined> {
    const tokenHash = await hash(token);
    const found = await this.inviteFor(token);
    if (!found) return undefined;
    this.#sql.all('DELETE FROM invites WHERE hash = ?', tokenHash);
    await this.addUser(person);
    return found;
  }

  /** The brand's users, earliest first. */
  async users(): Promise<string[]> {
    return this.#sql
      .all('SELECT person FROM users ORDER BY added_at, person')
      .map((row) => row.person as string);
  }

  /**
   * Takes another user off this brand (HST-21): what is theirs alone goes, as when they delete their
   * account, and the brand keeps the rest. Any user may do it, but not to themselves. False when the
   * person was not a user.
   */
  async userRemove(by: string, person: string): Promise<boolean> {
    if (!(await this.isUser(by)))
      throw new Refusal('Only a user of this brand can remove someone from it.');
    if (by === person) throw new Refusal('You cannot remove yourself from a brand.');
    if (!(await this.isUser(person))) return false;
    await this.leave(person);
    return true;
  }

  /** The invites still waiting to be accepted, each by the id that cancels it, who made it and until when it works. */
  async invites(): Promise<{ id: string; invitedBy: string; expires: string }[]> {
    return this.#sql
      .all(
        'SELECT hash, invited_by, expires_at FROM invites WHERE expires_at > ? ORDER BY expires_at',
        this.#now(),
      )
      .map((row) => ({
        id: row.hash as string,
        invitedBy: row.invited_by as string,
        expires: iso(row.expires_at as number),
      }));
  }

  /** Cancels an invite before anyone accepts it; any user may. False when it was already used, expired or cancelled. */
  async inviteCancel(person: string, id: string): Promise<boolean> {
    if (!(await this.isUser(person)))
      throw new Refusal('Only a user of this brand can cancel its invites.');
    return (
      this.#sql.all(
        'DELETE FROM invites WHERE hash = ? AND expires_at > ? RETURNING 1',
        id,
        this.#now(),
      ).length > 0
    );
  }

  /** Notes the first time the person's Claude connected to this brand, which the account page's setup shows. */
  async claudeSeen(person: string): Promise<void> {
    this.#sql.all(
      'INSERT OR IGNORE INTO claude (person, first_at) VALUES (?, ?)',
      person,
      this.#now(),
    );
  }

  /** Whether the person's Claude has connected to this brand. */
  async claudeConnected(person: string): Promise<boolean> {
    return this.#sql.all('SELECT 1 FROM claude WHERE person = ?', person).length > 0;
  }

  /** Access as the lifecycle last set it (ADR-0017); a self-hosted customer with none set has access. */
  async setAccess(access: 'active' | 'trial' | 'lapsed'): Promise<void> {
    this.#set('access', access);
  }

  async access(): Promise<'active' | 'trial' | 'lapsed'> {
    return (this.#setting('access') ?? 'active') as 'active' | 'trial' | 'lapsed';
  }

  /** What the lifecycle calls at a customer's first checkout: the person who paid is its first user. */
  async provision(person: string, billing: string): Promise<void> {
    await this.addUser(person);
    this.#set('billing', billing);
  }

  /** The customer's id at the payment processor, if it subscribed through the lifecycle. */
  async billing(): Promise<string | undefined> {
    return this.#setting('billing');
  }

  #set(name: string, value: string): void {
    this.#sql.all(
      'INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value',
      name,
      value,
    );
  }

  #setting(name: string): string | undefined {
    return this.#sql.all('SELECT value FROM settings WHERE name = ?', name)[0]?.value as
      string | undefined;
  }

  // Setup (ADR-0019).

  /**
   * What is connected and what is missing, with a one-time link to connect each missing thing.
   * `connect` holds the account page's addresses where the brand connects its Instagram (ADR-0045)
   * and its Meta ad accounts (ADR-0054), when this server has the Meta app; absent, neither is offered.
   */
  /**
   * The brand's connections and what is missing. `pages` are each connection's page on the account
   * page (ADR-0019), where it is connected and disconnected: a missing one links there, and so does a
   * ready one, to disconnect it. Without the account page, the event platform's missing link is a
   * one-time link to enter its key, and a ready connection has no page.
   */
  async status(person: string, base: string, pages: ConnectionPages = {}) {
    const access = await this.access();
    const { events } = this.#deps;
    const pageOf = (vendor: string) =>
      pages[vendor === INSTAGRAM ? 'instagram' : vendor === META ? 'meta' : 'events'];
    // The Page kept for the brand's messages is not a connection of its own: it comes with Instagram's (ADR-0062).
    const connections: {
      vendor: string;
      label: string;
      calendar: string;
      connected_at: string;
      page?: string;
    }[] = [];
    for (const row of this.#sql.all(
      'SELECT vendor, name, connected_at FROM connections WHERE vendor != ?',
      MESSAGES,
    )) {
      const page = pageOf(row.vendor as string);
      connections.push({
        vendor: row.vendor as string,
        label: LABELS[row.vendor as string] ?? events.label,
        calendar: row.name as string,
        connected_at: iso(row.connected_at as number),
        ...(page ? { page } : {}),
      });
    }
    const missing: {
      what: string;
      vendor: string;
      label: string;
      optional: true;
      link: string;
      expires?: string;
    }[] = [];
    if (!connections.some((c) => c.vendor === events.vendor)) {
      missing.push(
        pages.events
          ? {
              what: 'event platform',
              vendor: events.vendor,
              label: events.label,
              optional: true,
              link: pages.events,
            }
          : {
              what: 'event platform',
              vendor: events.vendor,
              label: events.label,
              optional: true,
              link: `${base}/connect?t=${await this.#link(person, events.vendor)}`,
              expires: iso(this.#now() + LINK_MS),
            },
      );
    }
    if (pages.instagram && !connections.some((c) => c.vendor === INSTAGRAM)) {
      missing.push({
        what: 'instagram',
        vendor: INSTAGRAM,
        label: 'Instagram',
        optional: true,
        link: pages.instagram,
      });
    }
    if (pages.meta && !connections.some((c) => c.vendor === META)) {
      missing.push({
        what: 'meta ads',
        vendor: META,
        label: 'Meta ads',
        optional: true,
        link: pages.meta,
      });
    }
    return { access, connections, missing };
  }

  /** One connection as its page on the account page shows it: its name, and what it is connected as, if it is. */
  async connection(
    which: 'instagram' | 'meta' | 'events',
  ): Promise<{ label: string; name: string | null }> {
    const { events } = this.#deps;
    const vendor = which === 'instagram' ? INSTAGRAM : which === 'meta' ? META : events.vendor;
    const row = this.#sql.all('SELECT name FROM connections WHERE vendor = ?', vendor)[0];
    return { label: LABELS[vendor] ?? events.label, name: row ? (row.name as string) : null };
  }

  /** A one-time link to enter the event platform's key, for its page's Connect. */
  async eventsLink(person: string, base: string): Promise<string> {
    return `${base}/connect?t=${await this.#link(person, this.#deps.events.vendor)}`;
  }

  /** Forgets the event platform's connection and its sealed key, from its page's Disconnect. */
  async eventsDisconnect(): Promise<void> {
    this.#sql.all('DELETE FROM connections WHERE vendor = ?', this.#deps.events.vendor);
  }

  async #link(person: string, vendor: string): Promise<string> {
    const token = randomToken();
    this.#sql.all('DELETE FROM links WHERE expires_at <= ?', this.#now());
    this.#sql.all(
      'INSERT INTO links (hash, person, vendor, expires_at) VALUES (?, ?, ?, ?)',
      await hash(token),
      person,
      vendor,
      this.#now() + LINK_MS,
    );
    return token;
  }

  /** The vendor a one-time link is for, while it is unused and unexpired. */
  async linkFor(
    token: string,
  ): Promise<{ vendor: string; label: string; help: string } | undefined> {
    const row = this.#sql.all(
      'SELECT vendor FROM links WHERE hash = ? AND vendor <> ? AND expires_at > ?',
      await hash(token),
      TERMS,
      this.#now(),
    )[0];
    if (!row) return undefined;
    return {
      vendor: row.vendor as string,
      label: this.#deps.events.label,
      help: this.#deps.events.keyHelp,
    };
  }

  /**
   * Checks a key given on the one-time page with its vendor, and keeps it sealed. The link is used up
   * only when the key works, so a mistyped key can be entered again until the link expires.
   */
  async connect(
    token: string,
    key: string,
  ): Promise<{ ok: true; calendar: string } | { ok: false; problem: string }> {
    const tokenHash = await hash(token);
    const row = this.#sql.all(
      'SELECT person, vendor FROM links WHERE hash = ? AND vendor <> ? AND expires_at > ?',
      tokenHash,
      TERMS,
      this.#now(),
    )[0];
    if (!row)
      return {
        ok: false,
        problem: 'This link has expired or was already used. Ask Claude for a new one.',
      };
    const { events, vault } = this.#deps;
    const calendar = await events.verify(key.trim());
    if (!calendar)
      return {
        ok: false,
        problem: `${events.label} did not accept that key. Check it and try again.`,
      };
    const sealed = await vault.seal(key.trim());
    // Another request may have used the link while the vendor was asked, so it is used up here, in
    // the same step as the key is kept (ADR-0030).
    const used = this.#sql.all(
      'DELETE FROM links WHERE hash = ? AND vendor <> ? AND expires_at > ? RETURNING person',
      tokenHash,
      TERMS,
      this.#now(),
    )[0];
    if (!used)
      return {
        ok: false,
        problem: 'This link has expired or was already used. Ask Claude for a new one.',
      };
    this.#sql.all(
      `INSERT INTO connections (vendor, identifier, name, sealed, connected_by, connected_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (vendor) DO UPDATE SET identifier = excluded.identifier, name = excluded.name, sealed = excluded.sealed,
       connected_by = excluded.connected_by, connected_at = excluded.connected_at`,
      events.vendor,
      calendar.id,
      calendar.name,
      sealed,
      used.person as string,
      this.#now(),
    );
    return { ok: true, calendar: calendar.name };
  }

  // The server's terms, as a closed beta's: accepted in the sign-in, or, for a
  // sign-in made before the box, on the one-time page (ADR-0047).

  /** Whether the person accepted this version of the terms. */
  async termsAccepted(person: string, version: string): Promise<boolean> {
    return (
      this.#sql.all('SELECT 1 FROM terms WHERE person = ? AND version = ?', person, version)
        .length > 0
    );
  }

  /** Records that the person accepted this version of the terms, as their sign-in's grant says they did. */
  async termsRecord(person: string, version: string): Promise<void> {
    this.#sql.all(
      'INSERT OR IGNORE INTO terms (person, version, at) VALUES (?, ?, ?)',
      person,
      version,
      this.#now(),
    );
  }

  /** A one-time link token for the person to accept the terms, and when it expires. */
  async termsLink(person: string): Promise<{ token: string; expires: string }> {
    return { token: await this.#link(person, TERMS), expires: iso(this.#now() + LINK_MS) };
  }

  /** Whether a one-time link to accept the terms is unused and unexpired. */
  async termsFor(token: string): Promise<boolean> {
    return (
      this.#sql.all(
        'SELECT 1 FROM links WHERE hash = ? AND vendor = ? AND expires_at > ?',
        await hash(token),
        TERMS,
        this.#now(),
      ).length > 0
    );
  }

  /** Records that the link's person accepted this version of the terms, and uses the link up. */
  async acceptTerms(token: string, version: string): Promise<boolean> {
    const tokenHash = await hash(token);
    const row = this.#sql.all(
      'SELECT person FROM links WHERE hash = ? AND vendor = ? AND expires_at > ?',
      tokenHash,
      TERMS,
      this.#now(),
    )[0];
    if (!row) return false;
    this.#sql.all(
      'INSERT OR IGNORE INTO terms (person, version, at) VALUES (?, ?, ?)',
      row.person as string,
      version,
      this.#now(),
    );
    this.#sql.all('DELETE FROM links WHERE hash = ?', tokenHash);
    return true;
  }

  async #eventKey(): Promise<string | undefined> {
    const row = this.#sql.all(
      'SELECT sealed FROM connections WHERE vendor = ?',
      this.#deps.events.vendor,
    )[0];
    return row ? this.#deps.vault.open(row.sealed as string) : undefined;
  }

  // The brand context (ADR-0023).

  async brandRead(): Promise<{ version: number; context: BrandContext; at: string | null }> {
    const current = this.#versions(1)[0];
    if (!current) return { version: 0, context: { sections: {}, offers: [] }, at: null };
    return { version: current.version, context: current.context, at: current.at };
  }

  async brandHistory(): Promise<BrandVersion[]> {
    return this.#versions();
  }

  #versions(limit = -1): BrandVersion[] {
    return this.#sql.all('SELECT * FROM brand ORDER BY version DESC LIMIT ?', limit).map((row) => ({
      version: row.version as number,
      context: JSON.parse(row.context as string) as BrandContext,
      approved_by: row.approved_by as string,
      at: iso(row.at as number),
      reason: row.reason as string,
      signals: JSON.parse(row.signals as string) as string[],
      restored_from: row.restored_from as number | null,
    }));
  }

  /**
   * Proposes a change to the brand context (ADR-0023, CNT-34): new text for some sections, a new list of
   * offers, new targeting, or an earlier version restored exactly. Nothing is saved: the brand card shows
   * the person the context before and after, and only their tap on Approve there saves it, with
   * brandApprove. Every proposal is kept; a newer one replaces any still waiting, which can then no longer be approved.
   */
  async brandChange(
    person: string,
    change: {
      reason: string;
      base_version: number;
      signals?: string[];
      sections?: Partial<Record<Section, string>>;
      offers?: Offer[];
      restore?: number;
      targeting?: Partial<Record<string, Targeting | null>>;
    },
  ): Promise<BrandProposed> {
    if (!change.reason?.trim()) throw new Refusal('Give the reason for the change.');
    const current = await this.brandRead();
    if (change.base_version !== current.version) {
      throw new Refusal(
        `The brand context is now version ${current.version}, not ${change.base_version}. Read it again and propose the change from it.`,
      );
    }
    let context: BrandContext;
    let restoredFrom: number | null = null;
    if (change.restore !== undefined) {
      if (change.sections || change.offers || change.targeting)
        throw new Refusal('A restore takes no other change.');
      const earlier = this.#versions().find((v) => v.version === change.restore);
      if (!earlier) throw new Refusal(`There is no version ${change.restore}.`);
      context = earlier.context;
      restoredFrom = earlier.version;
    } else {
      if (!change.sections && !change.offers && !change.targeting)
        throw new Refusal('Name the sections, the offers or the targeting that change.');
      const sections = { ...current.context.sections };
      for (const [name, text] of Object.entries(change.sections ?? {})) {
        if (!(SECTIONS as readonly string[]).includes(name))
          throw new Refusal(
            `There is no section ${name}; the sections are ${SECTIONS.join(', ')}.`,
          );
        if (text.trim() === '') delete sections[name as Section];
        else sections[name as Section] = text;
      }
      const targets = { ...current.context.targeting };
      for (const [name, aim] of Object.entries(change.targeting ?? {})) {
        const audience = oneOf(name, AUDIENCES, 'targeting');
        if (!aim) delete targets[audience];
        else targets[audience] = targeting(aim);
      }
      context = {
        sections,
        offers: change.offers ? offers(change.offers) : current.context.offers,
        ...(Object.keys(targets).length ? { targeting: targets } : {}),
      };
      if (JSON.stringify(context) === JSON.stringify(current.context))
        throw new Refusal('That changes nothing in the brand context.');
    }
    const now = this.#now();
    // Proposals are kept, numbered in order; only the newest can be approved.
    const count = Number(this.#sql.all('SELECT COUNT(*) AS n FROM brand_proposals')[0]!.n);
    const proposal: BrandProposal = {
      id: `c${count + 1}`,
      base_version: current.version,
      reason: change.reason.trim(),
      signals: change.signals ?? [],
      restored_from: restoredFrom,
      context,
      by: person,
      at: iso(now),
      saved: null,
    };
    this.#sql.all(
      'INSERT INTO brand_proposals (id, person, at, record) VALUES (?, ?, ?, ?)',
      proposal.id,
      person,
      now,
      JSON.stringify(proposal),
    );
    return this.#proposed(proposal);
  }

  /**
   * Saves a proposed change as a new version, approved by the person who tapped Approve on the brand card
   * (CNT-34). Only the card calls it. Refused once the context has moved on from the version the change
   * was made from, so two conversations cannot overwrite each other; a second tap answers the version saved.
   */
  async brandApprove(person: string, id: string): Promise<BrandProposed> {
    const row = this.#sql.all('SELECT record FROM brand_proposals WHERE id = ?', id)[0];
    if (!row) throw new Refusal(`There is no proposed change ${id}.`);
    const proposal = JSON.parse(row.record as string) as BrandProposal;
    if (proposal.saved !== null) return this.#proposed(proposal);
    const newest = this.#sql.all('SELECT id FROM brand_proposals ORDER BY rowid DESC LIMIT 1')[0]!
      .id;
    if (newest !== id)
      throw new Refusal(
        'This change is no longer waiting: a newer one replaced it. Ask Claude to show the change again.',
      );
    const current = await this.brandRead();
    if (current.version !== proposal.base_version) {
      throw new Refusal(
        `The brand context changed to version ${current.version} after this was proposed. Ask Claude to propose it again from the current version.`,
      );
    }
    const now = this.#now();
    const version = current.version + 1;
    proposal.saved = version;
    this.#sql.transaction(() => {
      this.#sql.all(
        'INSERT INTO brand (version, context, approved_by, at, reason, signals, restored_from) VALUES (?, ?, ?, ?, ?, ?, ?)',
        version,
        JSON.stringify(proposal.context),
        person,
        now,
        proposal.reason,
        JSON.stringify(proposal.signals),
        proposal.restored_from,
      );
      this.#sql.all(
        'UPDATE brand_proposals SET record = ? WHERE id = ?',
        JSON.stringify(proposal),
        id,
      );
    });
    return this.#proposed(proposal);
  }

  /** A proposal as the brand card shows it, with the context it was made from. */
  /**
   * A proposed brand context change as it stands now, by its id, saved or still waiting: what the brand
   * card shows when it is seen again (ADR-0049).
   */
  async brandProposalShow(id: string): Promise<BrandProposed> {
    const row = this.#sql.all('SELECT record FROM brand_proposals WHERE id = ?', id)[0];
    if (!row) throw new Refusal(`There is no proposed change ${id}.`);
    return this.#proposed(JSON.parse(row.record as string) as BrandProposal);
  }

  #proposed(proposal: BrandProposal): BrandProposed {
    const { context, ...rest } = proposal;
    const before = this.#versions().find((v) => v.version === proposal.base_version)?.context ?? {
      sections: {},
      offers: [],
    };
    return { proposal: rest, before, after: context };
  }

  // What is being sold (ADR-0032).

  /**
   * The offers in the brand context, and the events on the connected calendar: upcoming ones, and
   * past ones as far back as asked, which the skill reads the first time it sorts the calendar.
   */
  async offersList(options: { past_days?: number } = {}): Promise<{
    offers: Offer[];
    upcoming: EventSummary[];
    past: EventSummary[];
    calendar: string | null;
  }> {
    const { context } = await this.brandRead();
    const key = await this.#eventKey();
    const calendar = this.#sql.all(
      'SELECT name FROM connections WHERE vendor = ?',
      this.#deps.events.vendor,
    )[0]?.name as string | undefined;
    if (!key) return { offers: context.offers, upcoming: [], past: [], calendar: null };
    const now = this.#now();
    const upcoming = await this.#deps.events.list(key, {
      after: iso(now),
      before: iso(now + AHEAD_DAYS * DAY),
    });
    const past = options.past_days
      ? await this.#deps.events.list(key, {
          after: iso(now - Math.min(options.past_days, 730) * DAY),
          before: iso(now),
        })
      : [];
    return { offers: context.offers, upcoming, past, calendar: calendar ?? null };
  }

  // Pieces and their signals (ADR-0025, ADR-0029, ADR-0031).

  async pieceSave(
    person: string,
    input: {
      id?: string;
      signal: (typeof SAVES)[number];
      week?: string;
      offer?: string;
      format?: string;
      kind?: string;
      audience?: string;
      destination?: string;
      platforms?: string[];
      brief?: BriefInput;
      reason?: string;
      note?: string;
      experiment?: string;
      platform?: string;
      posted_at?: string;
      url?: string;
      trial?: boolean;
      numbers?: Record<string, number>;
      currency?: string;
      beats?: {
        beat?: unknown;
        need?: unknown;
        shot?: unknown;
        chat?: unknown;
        example?: unknown;
        options?: unknown;
      }[];
      handoff?: HandoffInput;
    },
  ): Promise<Piece> {
    const now = this.#now();
    let piece: Piece;
    if ((input.signal as string) === 'approved') {
      throw new Refusal(
        'Only the person approves a piece, by tapping Approve on the brief card. Show it to them with piece_show.',
      );
    }
    if (input.signal === 'planned') {
      if (input.id) throw new Refusal('A piece is planned once; leave out its id.');
      const { context, version } = await this.brandRead();
      const offer = context.offers.find((o) => o.id === input.offer);
      if (!offer)
        throw new Refusal(
          `No offer ${input.offer ?? '(none given)'} is in the brand context; the offers are ${context.offers.map((o) => o.id).join(', ') || 'none yet'}.`,
        );
      const destination = input.destination ?? offer.destination;
      if (!destination)
        throw new Refusal(
          'Give the piece its destination: the event page or the page it sends people to.',
        );
      const problem = destinationProblem(destination);
      if (problem) throw new Refusal(`The destination ${problem}.`);
      if (input.experiment !== undefined) {
        const experiment = this.#experiment(input.experiment);
        if (experiment.status === 'concluded' || experiment.status === 'abandoned')
          throw new Refusal(
            `Experiment ${experiment.id} is closed; plan the piece for an open one.`,
          );
      }
      const id = this.#newId();
      piece = {
        id,
        week: this.#week(input.week ?? 'next'),
        offer: offer.id,
        format: oneOf(input.format, FORMATS, 'format'),
        kind: oneOf(input.kind, KINDS, 'kind'),
        audience: oneOf(input.audience ?? 'primary', AUDIENCES, 'audience'),
        destination,
        platforms: (input.platforms ?? ['instagram']).map((p) => oneOf(p, PLATFORMS, 'platform')),
        status: 'planned',
        brand_version: version || null,
        brief: null,
        approved: null,
        rejection: null,
        experiment: input.experiment ?? null,
        beats: [],
        handoff: null,
        made: {},
        captured: {},
        voice: null,
        maker: null,
        left: null,
        render: null,
        posts: [],
        reported: {},
        results: null,
        links: {},
        created_at: iso(now),
        updated_at: iso(now),
      };
    } else {
      piece = this.#piece(input.id);
      if (input.handoff !== undefined && input.signal !== 'drafted' && input.signal !== 'edited') {
        throw new Refusal('Save the hand-off values with the brief, on drafted or edited.');
      }
      switch (input.signal) {
        case 'drafted':
        case 'edited': {
          // A saved brief needs the person's Approve on the brief card again, unless nothing the audience
          // sees or hears changed since they last approved it (changes.ts): then that approval stands.
          const { brief, sheet } = briefOf(input.brief);
          // How the Reel is cut is kept from the brief before unless this one says, as the person may
          // have picked it on the card.
          const cut = brief.cut ?? piece.brief?.cut;
          piece.brief = { ...brief, ...(cut ? { cut } : {}) };
          piece.beats = mergeSheet(piece.beats, sheet);
          if (input.handoff !== undefined) withHandoff(piece, input.handoff);
          piece.brand_version = (await this.brandRead()).version || null;
          this.#redrafted(piece);
          break;
        }
        case 'shown':
          break;
        case 'rejected':
          piece.rejection = {
            reason: oneOf(input.reason, REJECTIONS, 'reason'),
            note: input.note?.trim() || null,
          };
          piece.status = 'rejected';
          break;
        case 'posted': {
          if (piece.status !== 'approved' && piece.status !== 'posted')
            throw new Refusal('Only an approved piece is posted.');
          const platform = oneOf(input.platform ?? piece.platforms[0], PLATFORMS, 'platform');
          // A post already recorded, such as one CMOKit found, is the same post when saved again by its link.
          const code = input.url ? shortcode(input.url) : null;
          const known = code
            ? piece.posts.find((p) => p.url && shortcode(p.url) === code)
            : undefined;
          if (known) {
            if (input.trial === true) known.trial = true;
            if (input.posted_at) known.at = isoDate(input.posted_at);
          } else {
            piece.posts.push({
              platform,
              at: input.posted_at ? isoDate(input.posted_at) : iso(now),
              url: input.url ?? null,
              ...(input.trial === true ? { trial: true as const } : {}),
            });
          }
          piece.status = 'posted';
          break;
        }
        case 'reported':
          for (const [name, value] of Object.entries(input.numbers ?? {})) {
            if (!(NUMBERS as readonly string[]).includes(name))
              throw new Refusal(
                `${name} is not a number that can be reported; they are ${NUMBERS.join(', ')}.`,
              );
            if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
              throw new Refusal(`${name} must be a number of zero or more.`);
            piece.reported[name as (typeof NUMBERS)[number]] = value;
          }
          if (input.numbers?.revenue !== undefined) {
            if (!input.currency)
              throw new Refusal('Give the currency of the revenue reported, such as USD.');
            piece.reported.currency = input.currency.toUpperCase();
          }
          break;
        case 'media': {
          // The beats named replace those beats' media; every other beat is kept as it was. A beat's
          // seconds, on-screen text and spoken line are the brief's, so a media save keeps them, and
          // keeps its shot need and recording steps unless it gives them; neither needs the brief
          // approved again.
          const given = beats(input.beats).map((g) => {
            const was = piece.beats.find((b) => b.beat === g.beat);
            const shot = g.shot ?? was?.shot;
            const chat = g.chat ?? was?.chat;
            const example = g.example ?? was?.example;
            return {
              ...g,
              need: g.need ?? was?.need ?? null,
              seconds: was?.seconds ?? null,
              text: was?.text ?? null,
              line: was?.line ?? null,
              ...(shot ? { shot } : {}),
              ...(chat ? { chat } : {}),
              ...(example ? { example } : {}),
            };
          });
          const kept = piece.beats.filter((b) => !given.some((g) => g.beat === b.beat));
          piece.beats = [...kept, ...given].sort((a, b) => a.beat - b.beat);
          // A beat whose media is saved again is got again: its Got it on the make card no longer holds.
          for (const g of given) delete piece.captured[String(g.beat)];
          break;
        }
        case 'linked': {
          const experiment = this.#experiment(input.experiment);
          const unreadable = (e: Experiment) =>
            e.status === 'concluded' || e.status === 'abandoned' || e.result !== null;
          if (unreadable(experiment))
            throw new Refusal(
              `Experiment ${experiment.id} has been analyzed or closed, so no piece joins it now; link the piece to an open one.`,
            );
          if (
            piece.experiment &&
            piece.experiment !== experiment.id &&
            unreadable(this.#experiment(piece.experiment))
          ) {
            throw new Refusal(
              `Piece ${piece.id} belongs to experiment ${piece.experiment}, which has been analyzed or closed, so it stays there.`,
            );
          }
          piece.experiment = experiment.id;
          break;
        }
        case 'answered':
          // The question left on the upload page is answered in the chat, so it is not asked again.
          if (!piece.left)
            throw new Refusal(`Piece ${piece.id} has no question waiting from the upload page.`);
          piece.left = null;
          break;
        default:
          throw new Refusal(`signal must be one of ${SAVES.join(', ')}`);
      }
      piece.updated_at = iso(now);
    }
    piece.links = Object.fromEntries(
      piece.platforms.map((platform) => [
        platform,
        trackedLink(piece.destination, { platform, campaign: piece.offer, piece: piece.id }),
      ]),
    );
    this.#sql.all(
      'INSERT INTO pieces (id, record) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET record = excluded.record',
      piece.id,
      JSON.stringify(piece),
    );
    const { id: _id, signal, ...data } = input;
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      signal,
      person,
      JSON.stringify(data),
    );
    return piece;
  }

  /**
   * A brief saved again waits for the person's Approve on the brief card, unless nothing the audience sees
   * or hears changed since they last approved it (changes.ts): then that approval stands.
   */
  #redrafted(piece: Piece): void {
    const last = this.#lastApproval(piece.id);
    const stands =
      last !== null &&
      changes(last.approved, piece).length === 0 &&
      (piece.status === 'drafted' || piece.status === 'approved');
    piece.status = stands ? 'approved' : 'drafted';
    piece.approved = stands ? last.by : null;
    piece.accepted = [];
    piece.rejection = null;
  }

  /**
   * The person's own edit of a brief on the brief card (ADR-0049, CNT-34): a beat's on-screen text or
   * what is said over it, the caption, or how a Reel is cut, saved as an edited brief, which waits for their Approve again like any edit. Refused if the
   * brief was saved after the card showed it, so an edit never overwrites one it did not see.
   */
  async pieceEdit(
    person: string,
    id: string,
    seen: string,
    edit: {
      beats?: { beat: number; text?: string; line?: string }[] | undefined;
      caption?: string | undefined;
      cut?: Cut | undefined;
    },
  ): Promise<BriefShown> {
    const piece = this.#piece(id);
    if (!piece.brief || (piece.status !== 'drafted' && piece.status !== 'approved')) {
      throw new Refusal(
        `Piece ${piece.id}'s brief can be edited only while it is drafted or approved, before it is posted.`,
      );
    }
    if (seen !== piece.updated_at)
      throw new Refusal(
        'The brief changed after this card showed it. Ask Claude to show it again, and edit what you see.',
      );
    const said: {
      beats?: { beat: number; text?: string | null; line?: string | null }[];
      caption?: string | null;
      cut?: Cut;
    } = {};
    for (const given of edit.beats ?? []) {
      const beat = piece.beats.find((b) => b.beat === given.beat);
      if (!beat) throw new Refusal(`Piece ${piece.id} has no beat ${given.beat}.`);
      const done: { beat: number; text?: string | null; line?: string | null } = {
        beat: beat.beat,
      };
      if (given.text !== undefined) {
        const text = given.text.trim() || null;
        if (text && text.length > MAX_TEXT)
          throw new Refusal(`Keep beat ${beat.beat}'s text under ${MAX_TEXT} characters.`);
        if (text !== beat.text) done.text = beat.text = text;
      }
      if (given.line !== undefined) {
        const line = given.line.trim() || null;
        if (line && line.length > MAX_TEXT)
          throw new Refusal(
            `Keep what is said over beat ${beat.beat} under ${MAX_TEXT} characters.`,
          );
        if (line !== beat.line) done.line = beat.line = line;
      }
      if ('text' in done || 'line' in done) (said.beats ??= []).push(done);
    }
    if (edit.caption !== undefined) {
      if (!piece.handoff) throw new Refusal(`Piece ${piece.id} has no caption yet to edit.`);
      const caption = edit.caption.trim() || null;
      if (caption && caption.length > MAX_CAPTION)
        throw new Refusal(`Keep the caption under ${MAX_CAPTION} characters, Instagram's limit.`);
      if (caption !== piece.handoff.caption) {
        piece.handoff.caption = caption;
        said.caption = caption;
      }
    }
    if (edit.cut !== undefined) {
      if (piece.kind !== 'reel')
        throw new Refusal(`Piece ${piece.id} is a ${piece.kind}; only a Reel has cuts to choose.`);
      const cut = oneOf(edit.cut, CUTS, 'cut');
      if (cut !== (piece.brief.cut ?? CUT)) said.cut = piece.brief.cut = cut;
    }
    if (!said.beats && said.caption === undefined && said.cut === undefined)
      return this.pieceShow(id);
    const now = this.#now();
    this.#redrafted(piece);
    piece.updated_at = iso(now);
    this.#sql.all(
      'INSERT INTO pieces (id, record) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET record = excluded.record',
      piece.id,
      JSON.stringify(piece),
    );
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'edited',
      person,
      JSON.stringify({ on: 'card', ...said }),
    );
    return this.pieceShow(id);
  }

  /** A drafted or approved piece's brief and everything it says, for the brief card (CNT-34). It changes nothing. */
  async pieceShow(id: string): Promise<BriefShown> {
    const piece = this.#piece(id);
    if (!piece.brief)
      throw new Refusal(`Piece ${piece.id} has no brief yet; draft it with piece_save first.`);
    const { context } = await this.brandRead();
    const offer = context.offers.find((o) => o.id === piece.offer);
    const experiment = piece.experiment
      ? await this.#shown(this.#experiment(piece.experiment))
      : null;
    return {
      piece: {
        id: piece.id,
        kind: piece.kind,
        format: piece.format,
        audience: piece.audience,
        offer: piece.offer,
        destination: piece.destination,
        status: piece.status,
        brand_version: piece.brand_version,
        link: piece.links.instagram ?? Object.values(piece.links)[0] ?? null,
        maker: this.#makerOf(piece),
        updated_at: piece.updated_at,
      },
      brief: piece.brief,
      approved: piece.approved,
      changes: this.#changes(piece),
      accepted: piece.accepted ?? [],
      render: piece.render?.status ?? null,
      beats: piece.beats,
      handoff: piece.handoff,
      offer: offer ? { name: offer.name, goal: offer.goal ?? null } : null,
      experiment: experiment
        ? {
            id: experiment.id,
            status: experiment.status,
            hypothesis: experiment.hypothesis,
            metric: experiment.words?.metric ?? null,
            read_on: experiment.read_on,
          }
        : null,
    };
  }

  /**
   * Approves a piece's brief as the brief card showed it, by the person who tapped Approve there (CNT-34).
   * Only the card calls it. seen is when the brief the card showed was saved: one saved since is refused,
   * so the person approves only what they saw. accept, when given, is the changes since the last approval
   * the person has approved one at a time (BriefShown.changes), by id: once it holds them all, the brief is
   * approved; until then they are kept and nothing else is. A brief never approved, or with no change waiting,
   * is approved whole whatever accept holds. A second tap records nothing and answers the piece as approved.
   */
  async pieceApprove(
    person: string,
    id: string,
    seen: string,
    accept?: string[],
  ): Promise<BriefShown> {
    const piece = this.#piece(id);
    // A brief saved since an approval clears it, so an approved piece's brief is the one approved.
    if (piece.approved) return this.pieceShow(id);
    if (piece.status === 'planned' || !piece.brief)
      throw new Refusal(`Piece ${piece.id} has no brief yet to approve.`);
    if (piece.status === 'rejected')
      throw new Refusal(
        `Piece ${piece.id} was rejected. Ask Claude to redraft it, then approve the new brief.`,
      );
    if (piece.status === 'posted') throw new Refusal(`Piece ${piece.id} is already posted.`);
    if (seen !== piece.updated_at)
      throw new Refusal(
        'The brief changed after this card showed it. Ask Claude to show it again, and approve what you see.',
      );
    // A brief never approved, or with nothing changed since, has no changes to approve one at a time: any
    // Approve the person taps on it approves it whole.
    const ids = accept === undefined ? [] : (this.#changes(piece) ?? []).map((c) => c.id);
    if (accept !== undefined && ids.length) {
      const unknown = accept.filter((a) => !ids.includes(a));
      if (unknown.length)
        throw new Refusal(
          `No change ${unknown.join(', ')} is waiting on this brief; the changes are ${ids.join(', ')}.`,
        );
      if (!ids.every((i) => accept.includes(i))) {
        piece.accepted = ids.filter((i) => accept.includes(i));
        this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
        return this.pieceShow(id);
      }
    }
    this.#approvePiece(piece, person, this.#now());
    return this.pieceShow(id);
  }

  /** Who last approved a piece and when, with the brief, beats and hand-off values they approved; null if no one has. */
  #lastApproval(id: string): { by: { by: string; at: string }; approved: Approved } | null {
    const row = this.#sql.all(
      "SELECT person, at, data FROM signals WHERE piece = ? AND kind = 'approved' ORDER BY at DESC, rowid DESC LIMIT 1",
      id,
    )[0];
    if (!row) return null;
    const data = JSON.parse(row.data as string) as Partial<Approved>;
    if (!data.brief || !Array.isArray(data.beats)) return null;
    return {
      by: { by: row.person as string, at: iso(row.at as number) },
      approved: { brief: data.brief, beats: data.beats, handoff: data.handoff ?? null },
    };
  }

  /** What changed in a piece waiting for approval since it was last approved; null if it never was, empty once approved. */
  #changes(piece: Piece): Change[] | null {
    if (piece.approved || piece.status === 'posted') return [];
    const last = this.#lastApproval(piece.id);
    return last ? changes(last.approved, piece) : null;
  }

  /** Records a drafted piece's approval by the person, with the brief, beats and hand-off they approved. */
  #approvePiece(piece: Piece, person: string, now: number) {
    piece.approved = { by: person, at: iso(now) };
    piece.accepted = [];
    piece.status = 'approved';
    piece.updated_at = iso(now);
    this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'approved',
      person,
      JSON.stringify({ brief: piece.brief, beats: piece.beats, handoff: piece.handoff }),
    );
  }

  /** The steps to make and post an approved piece, for the make card (CNT-17), with its upload page when there is one. */
  async pieceMake(id: string, upload?: string): Promise<Making> {
    const piece = this.#piece(id);
    // A brief changed since it was approved pauses the make card until the changes are approved.
    const changed = piece.status === 'drafted' ? this.#changes(piece) : null;
    if (changed) {
      const accepted = piece.accepted ?? [];
      const waiting = changed.filter((c) => !accepted.includes(c.id)).length;
      return { ...this.#making(piece, upload), paused: { waiting } };
    }
    if (!onMakeCard(piece))
      throw new Refusal(
        `Piece ${piece.id} is ${piece.status}; only an approved piece is made and posted.`,
      );
    // A render or a post queued, or one that stopped partway, is run again.
    if (this.#renderDue(piece) || this.#postDue(piece)) this.#deps.schedule?.();
    return this.#making(piece, upload);
  }

  /**
   * Changes an approved piece's caption as the person edited and saved it on the make card, before it is
   * posted. Their save approves the brief with that change (CNT-34), as a save on the upload page does;
   * the caption is not in the video, so the video made stays. Text left as it was changes nothing.
   */
  async pieceCaption(person: string, id: string, text: string, upload?: string): Promise<Making> {
    const piece = this.#piece(id);
    if (piece.status === 'posted')
      throw new Refusal(`Piece ${piece.id} is already posted, so its caption stays as it was.`);
    if (piece.status !== 'approved')
      throw new Refusal(
        `Piece ${piece.id}'s brief isn't approved yet. Approve it on its card first.`,
      );
    if (!piece.handoff) throw new Refusal(`Piece ${piece.id} has no caption to edit.`);
    const given = text.trim();
    if (!given) throw new Refusal('Write the caption, or ask Claude to rework it.');
    if (given.length > MAX_CAPTION)
      throw new Refusal(`Keep the caption under ${MAX_CAPTION} characters, Instagram's limit.`);
    if (piece.posting?.status === 'queued' || piece.posting?.status === 'posting')
      throw new Refusal('It is being posted now, with the caption as it was.');
    if (piece.handoff.caption === given) return this.#making(piece, upload);
    piece.handoff.caption = given;
    const now = this.#now();
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'edited',
      person,
      JSON.stringify({ on: 'make', caption: given }),
    );
    this.#approvePiece(piece, person, now);
    return this.#making(piece, upload);
  }

  // Who makes a Reel, and CMOKit's render of it (CNT-39, ADR-0060).

  /** Whether this server renders Reels. */
  #rendering(): boolean {
    return !!this.#deps.renderer && !!this.#deps.media;
  }

  /** Who makes the brand's Reels unless one is switched: CMOKit when the server renders, unless the brand chose Edits. */
  #brandMaker(): Maker {
    return this.#rendering() && this.#setting(MAKER) !== 'edits' ? 'cmokit' : 'edits';
  }

  /** Who makes this piece: its own choice, else the brand's default; Edits for anything but a Reel, or where the server can't render. */
  #makerOf(piece: Piece): Maker {
    if (piece.kind !== 'reel' || !this.#rendering()) return 'edits';
    return piece.maker ?? this.#brandMaker();
  }

  /** The make card's view of a piece: who makes it, shown only where the person can switch it, and what a render would be made from now. */
  #making(piece: Piece, upload?: string): Making {
    const made = this.#made(piece, upload);
    // A piece of a paid test says so on its card, with how many of the test's pieces are posted (ADR-0090).
    const test = piece.experiment
      ? testOf(piece, this.#allPieces(), this.#experiment(piece.experiment).design?.vehicle)
      : undefined;
    return test ? { ...made, test } : made;
  }

  #made(piece: Piece, upload?: string): Making {
    if (piece.kind !== 'reel' || !this.#rendering()) return making(piece, upload);
    const maker = this.#makerOf(piece);
    const made = making(
      piece,
      upload,
      maker,
      maker === 'cmokit' ? renderPrint(piece) : null,
      maker === 'cmokit' ? this.#sources(piece) : [],
    );
    if (maker !== 'cmokit') return made;
    // A Reel CMOKit makes posts to the brand's Instagram on the person's tap, where it is connected.
    const account = this.#instagram
      ? this.#sql.all('SELECT name FROM connections WHERE vendor = ?', INSTAGRAM)[0]
      : undefined;
    const posting = piece.posting
      ? { status: piece.posting.status, hook: piece.posting.hook, error: piece.posting.error }
      : null;
    // A boost still running on a Reel it would replace stops the replace until the boost is stopped.
    const boosted = made.replace ? this.#boostedOf(replaces(piece)) : undefined;
    return {
      ...made,
      ...(account ? { instagram: (account.name as string).replace(/^@/, '') } : {}),
      ...(posting ? { posting } : {}),
      ...(made.replace && boosted
        ? { replace: { ...made.replace, boosted: { at: boosted.at } } }
        : {}),
    };
  }

  get #instagram(): InstagramApp | undefined {
    return this.#deps.instagram;
  }

  /** Whether a piece's render waits to run: asked for, or started so long ago that it has stopped. */
  #renderDue(piece: Piece): boolean {
    const render = piece.render;
    if (!render) return false;
    if (render.status === 'queued') return true;
    return (
      render.status === 'rendering' &&
      Date.parse(render.started ?? render.at) < this.#now() - RENDER_STUCK_MS
    );
  }

  /**
   * Who makes the brand's Reels by default (CNT-39), and whether the brand chose it and the server
   * renders. With a maker, sets it; CMOKit only where the server renders Reels.
   */
  async brandMaker(maker?: string): Promise<{ maker: Maker; chosen: boolean; renders: boolean }> {
    if (maker !== undefined) {
      const chosen = oneOf(maker, MAKERS, 'maker');
      if (chosen === 'cmokit' && !this.#rendering())
        throw new Refusal('This server does not render Reels, so they are made in Edits.');
      this.#set(MAKER, chosen);
    }
    return {
      maker: this.#brandMaker(),
      chosen: this.#setting(MAKER) !== undefined,
      renders: this.#rendering(),
    };
  }

  /**
   * Switches who makes one Reel (CNT-39), on the person's tap at the top of its make card or their word.
   * Clips uploaded stay; on CMOKit's way, a beat whose clip is not uploaded asks for it.
   */
  async pieceMaker(person: string, id: string, maker: string, upload?: string): Promise<Making> {
    const chosen = oneOf(maker, MAKERS, 'maker');
    const piece = this.#piece(id);
    if (piece.status !== 'approved')
      throw new Refusal(
        `Piece ${piece.id} is ${piece.status}; only an approved piece still to post is switched.`,
      );
    if (piece.kind !== 'reel')
      throw new Refusal(
        `Piece ${piece.id} is a ${piece.kind}; CMOKit makes Reels, so it is made on the phone.`,
      );
    if (chosen === 'cmokit' && !this.#rendering())
      throw new Refusal('This server does not render Reels, so they are made in Edits.');
    // The person's choice is kept on the piece even when it matches the brand's default, so it stands
    // if that default changes, and every later save of the piece keeps it.
    if (piece.maker !== chosen) {
      const now = this.#now();
      piece.maker = chosen;
      this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
      this.#sql.all(
        'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
        piece.id,
        now,
        'made',
        person,
        JSON.stringify({ maker: chosen }),
      );
    }
    return this.#making(piece, upload);
  }

  /**
   * Asks CMOKit to render an approved Reel it makes (ADR-0060), one video for each hook, once every
   * clip it needs is kept, on the person's tap of Make it on the make card. where is the brand and the
   * account page's address its videos are kept and linked under. The render runs after this answers;
   * the make card shows it when it is ready. A render already waiting or running is not asked for again.
   * again is the person asking for the video to be made again though nothing on the Reel changed, as
   * after the renderer itself was fixed.
   */
  async pieceRender(
    person: string,
    id: string,
    where: { brand: string; origin: string },
    upload?: string,
    again = false,
  ): Promise<Making> {
    const piece = this.#piece(id);
    // The make card offers Make it again on every piece it shows, a posted one too, so the video is made
    // again on the same rule: a posted Reel whose clips, text or voice changed is made again.
    if (!onMakeCard(piece))
      throw new Refusal(
        `Piece ${piece.id} is ${piece.status}; CMOKit makes the video of an approved or posted Reel.`,
      );
    if (piece.kind !== 'reel')
      throw new Refusal(`Piece ${piece.id} is a ${piece.kind}; CMOKit makes the video of a Reel.`);
    if (!this.#rendering())
      throw new Refusal('This server does not render Reels, so this one is made in Edits.');
    if (this.#makerOf(piece) !== 'cmokit')
      throw new Refusal(`Piece ${piece.id} is made in Edits. Switch it to CMOKit first.`);
    const jobs = renderJobs(piece);
    if (!Array.isArray(jobs)) throw new Refusal(jobs.problem);
    const theirs = othersFile(jobs, where.brand);
    if (theirs) throw new Refusal(theirs);
    if (this.#making(piece).steps.some((s) => s.step === 'voice' && !s.done)) {
      throw new Refusal(
        'Record the voiceover on the upload page first, or tap Done on its step to make the video without one.',
      );
    }
    const running = piece.render?.status === 'rendering' && !this.#renderDue(piece);
    // A video made from the clips, text and voice as they are now is not made again, unless the person
    // asks for it again: a tap on a card that had not caught up yet would only replace it with the same video.
    if (piece.render?.status === 'queued' || running || madeAlready(piece, again))
      return this.#making(piece, upload);
    const now = this.#now();
    piece.render = {
      status: 'queued',
      by: person,
      at: iso(now),
      started: null,
      finished: null,
      print: renderPrint(piece)!,
      // The videos made before stay until the new ones replace them.
      videos: piece.render?.videos ?? [],
      error: null,
      where,
      ...(piece.render?.replaced ? { replaced: piece.render.replaced } : {}),
    };
    this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'made',
      person,
      JSON.stringify({ step: 'render' }),
    );
    this.#deps.schedule?.();
    return this.#making(piece, upload);
  }

  /**
   * Starts the video of an approved Reel CMOKit makes, on the person's approval of its brief (ADR-0060),
   * when everything it needs is in and no video of it as it stands is made or being made. Answers whether
   * it started one; anything still missing leaves it to Make it on the make card.
   */
  async pieceRenderDue(
    person: string,
    id: string,
    where: { brand: string; origin: string },
    upload?: string,
  ): Promise<boolean> {
    const piece = this.#piece(id);
    if (
      piece.status !== 'approved' ||
      piece.kind !== 'reel' ||
      !this.#rendering() ||
      this.#makerOf(piece) !== 'cmokit'
    )
      return false;
    const print = renderPrint(piece);
    if (
      !print ||
      (piece.render && piece.render.status !== 'failed' && piece.render.print === print)
    )
      return false;
    if (this.#making(piece).steps.some((s) => s.step === 'voice' && !s.done)) return false;
    await this.pieceRender(person, id, where, upload);
    return true;
  }

  /**
   * Runs every render waiting, one at a time (ADR-0060): each hook's video rendered from the clips,
   * text and voice kept now, and kept with the brand's clips; the videos made before are kept until
   * every link given out to them has lapsed, then deleted at a later render.
   * A render that fails records why, for the make card. Answers how many it ran.
   */
  async renderRun(): Promise<number> {
    const renderer = this.#deps.renderer;
    const media = this.#deps.media;
    if (!renderer || !media) return 0;
    let ran = 0;
    for (;;) {
      const next = (await this.piecesList()).find((p) => this.#renderDue(p));
      if (!next) return ran;
      await this.#render(next, renderer, media);
      ran += 1;
    }
  }

  async #render(piece: Piece, renderer: Renderer, media: MediaStore): Promise<void> {
    const asked = piece.render!;
    const started = iso(this.#now());
    const save = (render: RenderState) => {
      const current = this.#piece(piece.id);
      // A render asked for again meanwhile replaces this one.
      if (current.render?.at !== asked.at) return false;
      current.render = render;
      this.#sql.all(
        'UPDATE pieces SET record = ? WHERE id = ?',
        JSON.stringify(current),
        current.id,
      );
      return true;
    };
    save({ ...asked, status: 'rendering', started });
    const made: { hook: number; link: string; bytes: number; key: string }[] = [];
    let sent: RenderJob['inputs'] = [];
    try {
      const jobs = renderJobs(piece);
      if (!Array.isArray(jobs)) throw new Refusal(jobs.problem);
      // Checked again as it runs: a clip may have changed since the render was asked for.
      const theirs = othersFile(jobs, asked.where.brand);
      if (theirs) throw new Refusal(theirs);
      const print = renderPrint(piece)!;
      sent = jobs.flatMap((j) => j.inputs);
      for (const job of jobs) {
        const files: RenderFile[] = [
          ...job.inputs.map((input) => ({
            name: input.name,
            open: async () => {
              const found = await media.get(input.key);
              if (!found)
                throw new Refusal(
                  `A file it needs is gone from CMOKit (${input.name}). Upload it again.`,
                );
              return found.body as ReadableStream<Uint8Array>;
            },
          })),
          ...job.texts.map((t) => textFile(t.name, t.text)),
        ];
        // The files are measured first, and the beats cut to the voice and its clips from that (pace.ts).
        const id = `${piece.id}-${job.hook}-${uploadName()}`;
        const probe = await renderer.probe({
          id,
          files,
          lengths: job.plan.beats.flatMap((b) => (b.clip ? [b.clip] : [])),
          voice: job.plan.voice,
          ...(job.plan.runs ? { voices: job.plan.runs.map((r) => r.file) } : {}),
        });
        const video = await renderer.render({ id, files: [], args: paced(job, probe).args });
        const key = renderKey(asked.where.brand, piece.id, job.hook, uploadName());
        const bytes = await putStream(media, key, video, 'video/mp4');
        made.push({ hook: job.hook, link: clipLink(asked.where.origin, key), bytes, key });
      }
      const before = asked.videos
        .map((v) => keyOfLink(v.link))
        .filter((key): key is string => !!key);
      // The videos made before stay until every link given out to them has lapsed (ADR-0061).
      const swept = sweepReplaced(asked.replaced ?? [], before, this.#now(), PLAY_SECONDS);
      const kept = save({
        ...asked,
        status: 'ready',
        started,
        finished: iso(this.#now()),
        print,
        error: null,
        detail: null,
        videos: made.map(({ hook, link, bytes }) => ({ hook, link, bytes })),
        replaced: swept.kept,
      });
      // Those replaced long enough ago go, or, where a new render was asked for meanwhile, these, which
      // no card has linked to.
      const gone = kept ? swept.gone : made.map((m) => m.key);
      if (gone.length) await media.delete(gone).catch(() => undefined);
    } catch (error) {
      if (!(error instanceof Refusal)) console.error(`Rendering piece ${piece.id} failed:`, error);
      if (made.length) await media.delete(made.map((m) => m.key)).catch(() => undefined);
      // A refusal says itself what to do; anything else is told by its cause, which the card acts on.
      const refused = error instanceof Refusal ? error.message : null;
      const cause = refused === null ? causeOf(error, sent) : null;
      save({
        ...asked,
        status: 'failed',
        started,
        finished: iso(this.#now()),
        error: cause ? reasonOf(cause) : refused,
        cause,
        detail:
          error instanceof Refusal
            ? null
            : (error instanceof Error ? error.message : String(error)).slice(0, 1000),
      });
    }
  }

  /**
   * Asks CMOKit to post one of an approved Reel's videos to the brand's Instagram (ADR-0028), on the
   * person's tap of Post now on the make card: the video of the hook given, as it was made from the
   * clips, text and voice as they stand, with the caption approved. video is its signed link, which
   * Instagram fetches. The post is made after this answers; the make card shows it once it is up. A post
   * already waiting or being made is not asked for again. On a posted Reel whose video is newer than its
   * post, replace is the person's tap of Replace now: the new Reel is posted, then the Reels it replaces
   * are deleted, once it is up.
   */
  async piecePost(
    person: string,
    id: string,
    hook: number,
    video: string,
    upload?: string,
    replace?: boolean,
  ): Promise<Making> {
    const piece = this.#piece(id);
    // Only a posted piece replaces its Reels; one rejected since keeps them as they are.
    const replacing = piece.status === 'posted' ? replaces(piece) : [];
    if (piece.status === 'posted' && !(replace && replacing.length))
      throw new Refusal(`Piece ${piece.id} is already posted.`);
    if (piece.status !== 'approved' && !replacing.length)
      throw new Refusal(`Piece ${piece.id} is ${piece.status}; only an approved piece is posted.`);
    if (piece.kind !== 'reel' || !this.#rendering() || this.#makerOf(piece) !== 'cmokit')
      throw new Refusal('CMOKit posts a Reel it made. Post this one from Edits.');
    const instagram = this.#instagram;
    const connected = this.#sql.all(
      'SELECT sealed FROM connections WHERE vendor = ?',
      INSTAGRAM,
    )[0];
    if (!instagram || !connected) {
      throw new Refusal("Connect the brand's Instagram account first, so CMOKit can post to it.");
    }
    const caption = piece.handoff?.caption?.trim();
    if (!caption)
      throw new Refusal(`Piece ${piece.id} has no caption to post with. Ask Claude to write one.`);
    const render = this.#making(piece).steps.find((s) => s.step === 'render')?.render;
    if (render?.status !== 'ready')
      throw new Refusal('The video changed since it was made. Make it again, then post it.');
    if (!render.videos.some((v) => v.hook === hook))
      throw new Refusal(`Piece ${piece.id} has no video for hook ${hook}.`);
    if (!/^https?:\/\//.test(video)) throw new Refusal('Instagram takes the video from a link.');
    if (
      piece.posting?.status === 'queued' ||
      (piece.posting?.status === 'posting' && !this.#postDue(piece))
    )
      return this.#making(piece, upload);
    if (replacing.length) await this.#replaceable(replacing, instagram, String(connected.sealed));
    const now = this.#now();
    piece.posting = {
      status: 'queued',
      hook,
      by: person,
      at: iso(now),
      started: null,
      video,
      ...(replacing.length ? { replaces: replacing.map((p) => p.at) } : {}),
      error: null,
    };
    this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'made',
      person,
      JSON.stringify({ step: 'post', hook, ...(replacing.length ? { replace: true } : {}) }),
    );
    this.#deps.schedule?.();
    return this.#making(piece, upload);
  }

  /**
   * Refuses to replace posts that can't be deleted once the new one is up (ADR-0028): one a running or
   * paused boost uses, or any, while the brand's Instagram connection lacks the permission to delete.
   */
  async #replaceable(
    posts: Piece['posts'],
    instagram: InstagramApp,
    sealed: string,
  ): Promise<void> {
    const boosted = this.#boostedOf(posts);
    if (boosted)
      throw new Refusal(
        `The ${day(boosted.at)} Reel is in a running boost, so it can't be replaced. Stop the boost first, then replace it.`,
      );
    const granted = await instagram.scopes(await this.#deps.vault.open(sealed)).catch(meta);
    if (!granted.includes(DELETE_PERMISSION))
      throw new Refusal(
        'Connect Instagram again first, so CMOKit can delete the Reel it replaces.',
      );
  }

  /** The first of these posts a running or paused boost uses, which Instagram won't let CMOKit delete. */
  #boostedOf(posts: Piece['posts']): Piece['posts'][number] | undefined {
    const live = this.#boosts().filter((b) => b.status === 'running' || b.status === 'paused');
    return posts.find((p) =>
      live.some(
        (b) =>
          (p.media && b.post.id === p.media) ||
          (p.url && shortcode(b.post.link) !== null && shortcode(b.post.link) === shortcode(p.url)),
      ),
    );
  }

  /** Whether a piece's post waits to run: asked for, or started so long ago that it has stopped. */
  #postDue(piece: Piece): boolean {
    const posting = piece.posting;
    if (!posting) return false;
    if (posting.status === 'queued') return true;
    return (
      posting.status === 'posting' &&
      Date.parse(posting.started ?? posting.at) < this.#now() - POST_STUCK_MS
    );
  }

  /**
   * Makes every post waiting, one at a time (ADR-0028): Instagram takes the video from its link, CMOKit
   * waits until it is ready, publishes it with its caption, and records the post on the piece, as Done
   * on the post step does once the post is found. A post that fails records Instagram's reason, for the
   * make card. Answers how many it ran.
   */
  async postRun(): Promise<number> {
    const instagram = this.#instagram;
    if (!instagram) return 0;
    let ran = 0;
    for (;;) {
      const next = (await this.piecesList()).find((p) => this.#postDue(p));
      if (!next) return ran;
      await this.#publish(next, instagram);
      ran += 1;
    }
  }

  async #publish(piece: Piece, instagram: InstagramApp): Promise<void> {
    const asked = piece.posting!;
    const started = iso(this.#now());
    const save = (change: (current: Piece) => void) => {
      const current = this.#piece(piece.id);
      // A post asked for again meanwhile replaces this one.
      if (current.posting?.at !== asked.at) return false;
      change(current);
      this.#sql.all(
        'UPDATE pieces SET record = ? WHERE id = ?',
        JSON.stringify(current),
        current.id,
      );
      return true;
    };
    save((p) => {
      p.posting = { ...asked, status: 'posting', started };
    });
    const wait =
      this.#deps.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
    try {
      const row = this.#sql.all(
        'SELECT identifier, sealed FROM connections WHERE vendor = ?',
        INSTAGRAM,
      )[0];
      if (!row)
        throw new Refusal(
          "The brand's Instagram account is no longer connected. Connect it, then post again.",
        );
      const caption = piece.handoff?.caption?.trim();
      if (!caption || !asked.video) throw new Refusal('There is no caption or video to post.');
      const token = await this.#deps.vault.open(row.sealed as string);
      const account = row.identifier as string;
      const upload = await reelUpload(
        instagram,
        token,
        account,
        { video: asked.video, caption, earlier: asked.upload },
        (begun) =>
          save((p) => {
            p.posting = { ...asked, status: 'posting', started, upload: begun };
          }),
      );
      let published = false;
      for (let waited = 0; ; waited += POST_CHECK_MS) {
        const status = await instagram.reelStatus(token, upload).catch(meta);
        if (status.status === 'published') published = true;
        if (status.status === 'finished' || published) break;
        if (status.status === 'failed')
          throw new Refusal(`Instagram could not take the video: ${status.error}`);
        if (waited >= POST_WAIT_MS)
          throw new Refusal(
            'Instagram is still taking the video. Tap Post now again in a few minutes.',
          );
        await wait(POST_CHECK_MS);
      }
      // Published before the run stopped: the post is the account's Reel with this caption since Post
      // now, or, until Instagram lists it, a post whose link is found later.
      const post = published
        ? await postedSince(instagram, token, account, asked.at, caption)
        : await instagram.reelPublish(token, account, upload).catch(meta);
      const url = post?.link || null;
      const now = this.#now();
      save((p) => {
        // The posts it replaces are marked in the same save as the new one, so none is lost if the run
        // stops before deleting them: one not deleted shows as still up on Instagram.
        markReplaced(p.posts, asked.replaces, iso(now));
        p.posts.push({ platform: 'instagram', at: iso(now), url, ...(post && { media: post.id }) });
        p.status = 'posted';
        p.made.post ??= iso(now);
        p.updated_at = iso(now);
        p.posting = null;
      });
      // Deleted only once the new Reel is up and found, so the brand never has neither.
      await this.#removeReplaced(piece.id, post, { instagram, token, account });
      this.#sql.all(
        'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
        piece.id,
        now,
        'posted',
        asked.by,
        JSON.stringify({
          platform: 'instagram',
          posted_at: iso(now),
          url,
          media: post?.id ?? null,
          hook: asked.hook,
          by: 'cmokit',
        }),
      );
    } catch (error) {
      if (!(error instanceof Refusal)) console.error(`Posting piece ${piece.id} failed:`, error);
      save((p) => {
        p.posting = {
          ...asked,
          status: 'failed',
          started,
          video: null,
          error:
            error instanceof Refusal ? error.message : 'Something went wrong while posting it.',
        };
      });
    }
  }

  /**
   * Deletes from Instagram the posts a new one replaced (ADR-0028), each after reading its numbers, which
   * stay on the piece. One Instagram won't delete stays marked replaced and shows as still up.
   */
  async #removeReplaced(
    id: string,
    up: InstagramPost | null,
    { instagram, token, account }: { instagram: InstagramApp; token: string; account: string },
  ): Promise<void> {
    if (!up?.id) return;
    // Every post replaced and not yet deleted: those this post replaces, and any an earlier one left up.
    for (const old of this.#piece(id).posts.filter((p) => p.replaced_at && !p.removed_at)) {
      try {
        const media = old.media ?? (await instagram.post(token, account, old.url ?? ''))?.id;
        if (!media) continue;
        // Read before the delete, which takes them: a Reel whose numbers can't be read stays up.
        const numbers = await instagram.numbers(token, media);
        await instagram.remove(token, media);
        const now = iso(this.#now());
        const piece = this.#piece(id);
        for (const kept of piece.posts)
          if (kept.platform === 'instagram' && kept.at === old.at)
            Object.assign(kept, { media, removed_at: now, numbers });
        piece.updated_at = now;
        this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), id);
      } catch (error) {
        // Left marked replaced, so the card says it is still up on Instagram.
        console.error(`Deleting a post of piece ${id} failed:`, error);
      }
    }
  }

  /** What the upload page shows for a piece (ADR-0059). A rejected piece takes no uploads. */
  async pieceUploads(id: string): Promise<Uploads> {
    return this.#uploadsOf(this.#uploadable(id));
  }

  /**
   * Keeps where a user left the upload page to talk it over in Claude, and what they asked (ADR-0059),
   * for Claude to answer in any chat; a later question replaces it.
   */
  async pieceLeave(
    person: string,
    id: string,
    step: number | 'voice',
    text: string,
  ): Promise<Uploads> {
    const piece = this.#uploadable(id);
    const shown = this.#uploadsOf(piece);
    if (step === 'voice' ? !shown.voice : !shown.beats.some((b) => b.beat === step))
      throw new Refusal("That card is not on this piece's upload page.");
    const asked = text.trim();
    if (!asked) throw new Refusal('Say what is on your mind.');
    if (asked.length > MAX_LEFT) throw new Refusal(`Keep it under ${MAX_LEFT} characters.`);
    const now = this.#now();
    piece.left = { step, text: asked, by: person, at: iso(now) };
    piece.updated_at = iso(now);
    this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
    return this.#uploadsOf(piece);
  }

  /**
   * Changes a beat's on-screen text, or a Reel's voiceover script, as a user edited and saved it on the
   * upload page (ADR-0059). Their save approves the brief with that change (CNT-34), so it stays
   * approved, by them, as it now stands; both the edit and the approval are kept as signals. Empty
   * text takes a beat's on-screen text away; a script can't be empty. Text left as it was changes nothing.
   */
  async pieceText(
    person: string,
    id: string,
    step: number | 'voice',
    text: string,
  ): Promise<Uploads> {
    const piece = this.#uploadable(id);
    if (piece.status === 'posted')
      throw new Refusal(`Piece ${piece.id} is already posted, so its text stays as it was.`);
    if (piece.status !== 'approved')
      throw new Refusal(
        `Piece ${piece.id}'s brief isn't approved yet. Approve it on its card, then edit its text here.`,
      );
    const shown = this.#uploadsOf(piece);
    if (step === 'voice' ? !shown.voice : !shown.beats.some((b) => b.beat === step))
      throw new Refusal("That card is not on this piece's upload page.");
    const given = text.trim();
    if (step === 'voice') {
      if (!given) throw new Refusal('Write the script, or ask Claude to rework it.');
      if (given.length > MAX_SCRIPT)
        throw new Refusal(`Keep the script under ${MAX_SCRIPT} characters.`);
      if (!piece.handoff) throw new Refusal(`Piece ${piece.id} has no script to edit.`);
      if (piece.handoff.script === given) return shown;
      piece.handoff.script = given;
    } else {
      if (given.length > MAX_TEXT) throw new Refusal(`Keep the text under ${MAX_TEXT} characters.`);
      const beat = piece.beats.find((b) => b.beat === step)!;
      if ((beat.text ?? '') === given) return shown;
      beat.text = given || null;
    }
    const now = this.#now();
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'edited',
      person,
      JSON.stringify(
        step === 'voice'
          ? { on: 'upload', script: given }
          : { on: 'upload', beat: step, text: given || null },
      ),
    );
    this.#approvePiece(piece, person, now);
    return this.#uploadsOf(piece);
  }

  /**
   * Puts a clip a user uploaded on its beat (ADR-0059): an option of their own, picked, whose media is
   * the clip's link, saved as a media signal by them, so the make card shows the beat ready. The beat's
   * upload before, if any, is replaced, and whatever was picked before stays as an option. Answers the
   * link replaced, so the clip kept for it can go when its file differs.
   */
  async pieceUpload(
    person: string,
    id: string,
    beat: number,
    link: string,
  ): Promise<{ uploads: Uploads; replaced: string | null }> {
    const piece = this.#uploadable(id);
    const found = piece.beats.find((b) => b.beat === beat);
    if (!found) throw new Refusal(`Piece ${piece.id} has no beat ${beat}.`);
    const replaced = found.options.find((o) => isUploadLink(o.media))?.media ?? null;
    const options = [
      ...found.options
        .filter((o) => !isUploadLink(o.media))
        .map((o) => (o.state === 'picked' ? { ...o, state: 'option' as const } : o)),
      {
        media: link,
        source: 'own' as const,
        watched: true,
        state: 'picked' as const,
        why: 'Uploaded on the upload page.',
      },
    ];
    const saved = await this.pieceSave(person, {
      id: piece.id,
      signal: 'media',
      beats: [{ beat, options }],
    });
    return { uploads: this.#uploadsOf(saved), replaced: this.#unused(replaced) };
  }

  /**
   * Keeps a take of a Reel's voiceover a user recorded or uploaded on the upload page (ADR-0059,
   * ADR-0091): of the beats named, or of every beat when none are, with when each beat's line came to
   * the teleprompter's band. A take of some beats also takes, for the beats still to record, the
   * recording another Reel of its experiment made of the same lines. Answers the files no piece uses
   * any more, which can go.
   */
  async pieceVoice(
    person: string,
    id: string,
    link: string,
    starts?: unknown,
    which?: unknown,
  ): Promise<{ uploads: Uploads; replaced: string[] }> {
    const piece = this.#uploadable(id);
    if (piece.kind !== 'reel')
      throw new Refusal(`Piece ${piece.id} is a ${piece.kind}; only a Reel has a voiceover.`);
    const spoken = spokenBeats(piece) ?? [];
    const asked = takeBeats(which, spoken.length ? spoken.map((b) => b.beat) : null);
    if (asked && !this.#joinsTakes(piece))
      throw new Refusal(
        'Record the whole voiceover: this Reel is made in Edits, from one recording.',
      );
    const given = asked ?? spoken.map((b) => b.beat);
    const marked = beatStarts(starts);
    if (asked && marked?.length !== asked.length)
      throw new Refusal(
        'Record the beats with the teleprompter, so each one keeps where it starts.',
      );
    const lineOf = lineIn(spoken);
    const now = this.#now();
    const take = takeOf(
      link,
      person,
      iso(now),
      given,
      marked,
      given.map(lineOf),
      piece.handoff?.script ?? undefined,
    );
    const before = piece.voice?.takes ?? [];
    // A take of some beats only: the beats it doesn't give take another Reel's recording of the same words.
    const offered = asked
      ? offeredBy(
          piece.voice,
          spoken.filter((b) => !given.includes(b.beat)),
          this.#sources(piece),
        )
      : [];
    const takes = [...before, ...shared(offered, lineOf), take];
    const voice = {
      takes: keptTakes(
        { takes },
        piece.beats.map((b) => b.beat),
      ),
    };
    // A take of some beats leaves none of the others without a recording of its own beats to cut from.
    const unheard = asked ? spoken.filter((b) => !giverOf(voice, b.beat)).map((b) => b.beat) : [];
    if (unheard.length)
      throw new Refusal(
        `Record the whole voiceover: ${beatsNamed(unheard).replace(/^B/, 'b')} ${unheard.length === 1 ? 'has' : 'have'} no recording to keep.`,
      );
    piece.voice = voice;
    piece.updated_at = iso(now);
    this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'media',
      person,
      JSON.stringify({ voice: link, beats: given }),
    );
    const left = new Set(voice.takes.map((t) => t.link));
    const gone = [...new Set(before.map((t) => t.link))].filter((l) => !left.has(l) && l !== link);
    return {
      uploads: this.#uploadsOf(piece),
      replaced: gone.map((l) => this.#unused(l)).filter((l): l is string => !!l),
    };
  }

  /**
   * Takes for a Reel's beats the newer recording of the same lines that another Reel of its experiment
   * made since, as the person asked on the upload page (ADR-0091). Answers the files no piece uses any more.
   */
  async pieceVoiceUse(
    person: string,
    id: string,
  ): Promise<{ uploads: Uploads; replaced: string[] }> {
    const piece = this.#uploadable(id);
    const spoken = spokenBeats(piece) ?? [];
    const newer = fresher(piece.voice, spoken, this.#sources(piece));
    const [first] = newer;
    if (!first) throw new Refusal('There is no newer recording of these lines to use.');
    const before = piece.voice?.takes ?? [];
    const now = this.#now();
    const takes = [...before, ...shared(newer, lineIn(spoken))];
    piece.voice = {
      takes: keptTakes(
        { takes },
        piece.beats.map((b) => b.beat),
      ),
    };
    piece.updated_at = iso(now);
    this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'media',
      person,
      JSON.stringify({
        voice: first.take.link,
        beats: newer.map((n) => n.beat),
        from: first.from,
      }),
    );
    const left = new Set(piece.voice.takes.map((t) => t.link));
    const gone = [...new Set(before.map((t) => t.link))].filter((l) => !left.has(l));
    return {
      uploads: this.#uploadsOf(piece),
      replaced: gone.map((l) => this.#unused(l)).filter((l): l is string => !!l),
    };
  }

  /** The other Reels of a piece's experiment that have a voiceover, whose recordings its beats can take. */
  #sources(piece: Piece): Source[] {
    if (!piece.experiment) return [];
    return this.#allPieces()
      .filter(
        (p) =>
          p.id !== piece.id &&
          p.experiment === piece.experiment &&
          p.kind === 'reel' &&
          p.status !== 'rejected' &&
          p.voice?.takes.length,
      )
      .map((p) => ({
        id: p.id,
        title: p.brief?.title ?? p.id,
        beats: p.beats.map((b) => ({ beat: b.beat, line: b.line })),
        voice: p.voice,
      }));
  }

  /**
   * The upload page's view of a piece; where CMOKit makes its Reel, and so puts its voiceover together
   * beat by beat, with the recordings other Reels of its experiment offer it.
   */
  #uploadsOf(piece: Piece): Uploads {
    return uploads(piece, this.#joinsTakes(piece) ? this.#sources(piece) : null);
  }

  /** Whether CMOKit puts a piece's voiceover together from takes: a Reel it makes (ADR-0091). */
  #joinsTakes(piece: Piece): boolean {
    return piece.kind === 'reel' && this.#rendering() && this.#makerOf(piece) === 'cmokit';
  }

  /**
   * A file a save replaced, once no piece of the brand uses it any more, so it can go; null while a
   * beat or a voiceover of any piece still links it, as the Reels of an experiment share their clips.
   */
  #unused(link: string | null): string | null {
    if (!link) return null;
    return this.#allPieces().some((p) => mediaLinks(p).includes(link)) ? null : link;
  }

  #uploadable(id: string): Piece {
    const piece = this.#piece(id);
    if (piece.status === 'rejected')
      throw new Refusal(`Piece ${piece.id} was rejected, so it takes no clips.`);
    return piece;
  }

  /**
   * What is done and what is left on the brand's work in flight, for the status card: an experiment
   * named, or every proposed or running one, with their pieces; the other pieces in progress; and the
   * Meta setup when a boost is in view, read again from Meta. It changes nothing, here or at Meta.
   */
  async workStatus(filter: { experiment?: string } = {}, link?: string): Promise<WorkStatus> {
    const now = iso(this.#now());
    const named = !!filter.experiment;
    const experiments = await Promise.all(
      (named
        ? [this.#experiment(filter.experiment!)]
        : this.#experiments().filter((e) => e.status === 'proposed' || e.status === 'running')
      ).map((e) => this.#shown(e)),
    );
    const pieces = await this.piecesList();
    const boosts = this.#boosts();
    const inView = new Set(experiments.map((e) => e.id));
    const boosting =
      experiments.some((e) => e.design?.vehicle === 'paid') ||
      boosts.some((b) =>
        pieces.some(
          (p) => p.id === b.piece && (!named || (p.experiment && inView.has(p.experiment))),
        ),
      );
    let setup: SetupRead = null;
    if (boosting && this.#deps.meta) {
      try {
        setup = { pieces: (await this.setupCheck('meta', link)).pieces };
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        setup = { error: error.message };
      }
    }
    return workStatus({
      experiments,
      pieces,
      boosts,
      setup,
      now,
      named,
      stepsOf: (p) => this.#making(p).steps,
    });
  }

  /**
   * Marks one step of making and posting a piece done, on the person's tap on the make card. Done on
   * the post step finds the post on the brand's Instagram account by its caption and records it, and
   * is refused until the post is there. With no Instagram connected, or no caption saved to find it by,
   * Done on the post step records the piece as posted, now, on its first platform. The clips step is
   * marked a beat at a time, by Got it on each beat still to get, and is done once every beat is ready.
   */
  async pieceStep(
    person: string,
    id: string,
    step: string,
    beat?: number,
    upload?: string,
  ): Promise<Making> {
    const making_ = (p: Piece) => this.#making(p, upload);
    const step_ = oneOf(step, MAKE_STEPS, 'step');
    let piece = this.#piece(id);
    if (!onMakeCard(piece))
      throw new Refusal(
        `Piece ${piece.id} is ${piece.status}; only an approved piece is made and posted.`,
      );
    const shown = making_(piece).steps.find((s) => s.step === step_);
    if (!shown) throw new Refusal(`Piece ${piece.id} has no ${step_} step.`);
    if (step_ === 'render')
      throw new Refusal(
        'CMOKit marks the video made once it has made it. Tap Make it on the make card.',
      );
    if (step_ === 'clips') {
      if (beat === undefined) throw new Refusal('Give the beat whose clip the person has got.');
      const found = shown.beats?.find((b) => b.beat === beat);
      if (!found) throw new Refusal(`Piece ${piece.id} has no clip to get for beat ${beat}.`);
      if (found.ready) return making_(piece);
      if (found.upload)
        throw new Refusal(
          `CMOKit puts this Reel together from the clips kept on CMOKit. Upload beat ${beat}'s clip on the upload page.`,
        );
      const now = this.#now();
      piece.captured[String(beat)] = iso(now);
      piece.updated_at = iso(now);
      this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
      this.#sql.all(
        'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
        piece.id,
        now,
        'made',
        person,
        JSON.stringify({ step: step_, beat }),
      );
      return making_(piece);
    }
    if (piece.made[step_]) return making_(piece);
    const findable =
      !!this.#deps.instagram &&
      piece.kind !== 'story' &&
      piece.platforms.includes('instagram') &&
      !!captionKey(piece.handoff?.caption ?? '') &&
      this.#sql.all('SELECT 1 FROM connections WHERE vendor = ?', INSTAGRAM).length > 0;
    if (step_ === 'post' && findable) {
      const { account, unclear } = await this.postsFind(person);
      piece = this.#piece(id);
      if (piece.made.post) return making_(piece);
      // A post the person gave Claude the link of is found already.
      if (!piece.posts.some((post) => post.platform === 'instagram' && post.url)) {
        if (unclear.some((u) => u.pieces.includes(piece.id))) {
          throw new Refusal(
            `More than one piece has this caption, so CMOKit can't tell which post on @${account} is this one. Tell Claude the post's link.`,
          );
        }
        throw new Refusal(
          `CMOKit doesn't see it on @${account} yet, under the caption saved here. Instagram can take a minute after you share; tap Done again once it is up.`,
        );
      }
    }
    if (step_ === 'post' && piece.status !== 'posted') {
      await this.pieceSave(person, { id: piece.id, signal: 'posted' });
      piece = this.#piece(id);
    }
    const now = this.#now();
    piece.made[step_] = iso(now);
    piece.updated_at = iso(now);
    this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
    this.#sql.all(
      'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
      piece.id,
      now,
      'made',
      person,
      JSON.stringify({ step: step_ }),
    );
    return making_(piece);
  }

  #piece(id: string | undefined): Piece {
    const row = id ? this.#sql.all('SELECT record FROM pieces WHERE id = ?', id)[0] : undefined;
    if (!row) throw new Refusal(`There is no piece ${id ?? '(no id given)'}.`);
    return JSON.parse(row.record as string) as Piece;
  }

  async piecesList(
    filter: {
      week?: string;
      status?: string;
      format?: string;
      audience?: string;
      offer?: string;
      kind?: string;
      experiment?: string;
    } = {},
  ): Promise<Piece[]> {
    if (filter.week !== undefined) filter = { ...filter, week: this.#week(filter.week) };
    return this.#allPieces()
      .filter((p) =>
        Object.entries(filter).every(
          ([name, value]) => value === undefined || p[name as keyof typeof filter] === value,
        ),
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  /** Every piece, as kept. */
  #allPieces(): Piece[] {
    return this.#sql
      .all('SELECT record FROM pieces')
      .map((row) => JSON.parse(row.record as string) as Piece);
  }

  async signals(
    piece: string,
  ): Promise<{ at: string; kind: string; person: string; data: Record<string, unknown> }[]> {
    return this.#sql
      .all('SELECT * FROM signals WHERE piece = ? ORDER BY at, rowid', piece)
      .map((row) => ({
        at: iso(row.at as number),
        kind: row.kind as string,
        person: row.person as string,
        data: JSON.parse(row.data as string),
      }));
  }

  // Results (ADR-0025, ADR-0032).

  /**
   * Results for the pieces posted in a period: registrations, check-ins and revenue read from the
   * event platform for events starting from the period's first day to 90 days after its last, joined
   * to pieces by `utm_content`, beside the numbers the person reported. Grouped by format, audience,
   * kind and offer, with each group's count of pieces for the review's rule of evidence.
   */
  async resultsRead(period: { from: string; to: string }) {
    const from = Date.parse(isoDate(period.from));
    const to = Date.parse(isoDate(period.to)) + DAY;
    if (!(from < to)) throw new Refusal('from must be on or before to.');
    const key = await this.#eventKey();
    const counted = new Map<
      string,
      { registrations: number; check_ins: number; revenue: number; currency: string | null }
    >();
    const unattributed = { registrations: 0, check_ins: 0, revenue: null as Money | null };
    const read: { event: string; name: string; start: string }[] = [];
    if (key) {
      const events = await this.#deps.events.list(key, {
        after: iso(from),
        before: iso(to + 90 * DAY),
      });
      for (const event of events) {
        const found: Tally = await this.#deps.events.tally(key, event.id);
        read.push({ event: event.id, name: event.name, start: event.start });
        for (const [content, count] of Object.entries(found.byContent)) {
          const into = counted.get(content) ?? {
            registrations: 0,
            check_ins: 0,
            revenue: 0,
            currency: found.currency,
          };
          into.registrations += count.registrations;
          into.check_ins += count.checkIns;
          into.revenue += count.revenue;
          counted.set(content, into);
        }
        unattributed.registrations += found.unattributed.registrations;
        unattributed.check_ins += found.unattributed.checkIns;
        if (found.currency && found.unattributed.revenue) {
          unattributed.revenue = {
            amount:
              (unattributed.revenue?.amount ?? 0) +
              major(found.unattributed.revenue, found.currency),
            currency: found.currency.toUpperCase(),
          };
        }
      }
    }
    // The pieces are read after the event platform answers, so a piece saved meanwhile (posted,
    // reported) is written back with its new numbers, not the ones read before the calls (ADR-0030).
    const all = await this.piecesList();
    const pieces = all.filter((p) =>
      p.posts.some((post) => {
        const at = Date.parse(post.at);
        return at >= from && at < to;
      }),
    );
    if (key) {
      const known = new Set(all.map((p) => p.id));
      for (const [content, count] of counted) {
        if (known.has(content)) continue;
        unattributed.registrations += count.registrations;
        unattributed.check_ins += count.check_ins;
      }
      for (const piece of pieces) {
        const count = counted.get(piece.id);
        piece.results = {
          registrations: count?.registrations ?? 0,
          check_ins: count?.check_ins ?? 0,
          revenue: count?.currency
            ? {
                amount: major(count.revenue, count.currency),
                currency: count.currency.toUpperCase(),
              }
            : null,
          read_at: iso(this.#now()),
        };
        this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
      }
    }
    const boosted = this.#sql
      .all('SELECT record FROM boosts ORDER BY at')
      .map((r) => JSON.parse(r.record as string) as Boost)
      .filter((b) => b.piece && b.status === 'running');
    const rows = pieces.map((p) => ({
      id: p.id,
      week: p.week,
      offer: p.offer,
      format: p.format,
      kind: p.kind,
      audience: p.audience,
      experiment: p.experiment ?? null,
      posted: p.posts.map((post) => post.at),
      // The Reels a newer post replaced, with their numbers as Instagram counted them before deleting them.
      replaced: p.posts
        .filter((post) => post.replaced_at)
        .map((post) => ({
          posted: post.at,
          deleted: post.removed_at ?? null,
          numbers: post.numbers ?? null,
        })),
      trial: p.posts.some((post) => post.trial === true),
      events: p.results,
      reported: p.reported,
      // Sends per reach, the share rate Instagram ranks discovery by, from the numbers reported.
      sends_per_reach: rate(p.reported.shares ?? 0, p.reported.reach ?? 0),
      // Each boost's results as boost_results last read them (PAID-06).
      paid: boosted
        .filter((b) => b.piece === p.id)
        .map((b) => ({
          boost: b.id,
          start: b.start,
          end: b.end,
          currency: b.ad_account.currency,
          results: b.results ?? null,
        })),
    }));
    return {
      period: { from: isoDate(period.from), to: isoDate(period.to) },
      event_platform: key ? 'read' : 'not connected',
      events_read: read,
      pieces: rows,
      by_format: group(rows, 'format'),
      by_audience: group(rows, 'audience'),
      by_kind: group(rows, 'kind'),
      by_offer: group(rows, 'offer'),
      // What the event platform counted that no piece brought; unknown, not 0, where none is connected.
      unattributed: key ? unattributed : null,
      // Running experiments whose read date has come, each with its goal's result per piece (ADR-0056).
      experiments_due: await this.#due(),
    };
  }

  // Experiments and their decision records (CNT-33, ADR-0056).

  /**
   * Saves one step of an experiment's decision record: proposed with its hypothesis, the evidence and
   * the options passed over; designed with how it runs and is judged, copying the offer's goal; analyzed
   * with its result, labelled by the read of its win bar; concluded with the next decision; or abandoned
   * with a reason. It never starts one: only the person's Start on the plan card does (CNT-34). A
   * concluded or abandoned record is never rewritten, and a design is fixed once it starts.
   */
  async experimentSave(person: string, input: ExperimentInput): Promise<ExperimentShown> {
    if (input.step === 'started')
      throw new Refusal(
        'Only the person starts an experiment, by tapping Start or Approve the week on the plan card. Show it to them with experiment_show or plan_show.',
      );
    const step = oneOf(input.step, EXPERIMENT_SAVES, 'step');
    const now = iso(this.#now());
    let experiment: Experiment;
    if (step === 'proposed') {
      if (input.id)
        throw new Refusal(
          'An experiment is proposed once; leave out its id, or save its design with step designed.',
        );
      const count = this.#sql.all('SELECT COUNT(*) AS n FROM experiments')[0]?.n as number;
      experiment = {
        id: `EXP-${String(count + 1).padStart(3, '0')}`,
        status: 'proposed',
        hypothesis: text(input.hypothesis, 'hypothesis').trim(),
        why: text(input.why, 'evidence and why this one, as why').trim(),
        options: options(input.options),
        supersedes: null,
        offer: null,
        goal: null,
        design: null,
        pieces: [],
        result: null,
        next: null,
        abandoned: null,
        history: [],
        created_at: now,
        updated_at: now,
      };
      if (input.supersedes !== undefined)
        experiment.supersedes = this.#experiment(input.supersedes).id;
      if (input.offer !== undefined) experiment.offer = (await this.#offer(input.offer)).id;
    } else {
      experiment = this.#experiment(input.id);
      if (experiment.status === 'concluded' || experiment.status === 'abandoned') {
        throw new Refusal(
          `Experiment ${experiment.id} is ${experiment.status} and is never rewritten; propose a new one that supersedes it.`,
        );
      }
      switch (step) {
        case 'designed': {
          if (experiment.status !== 'proposed')
            throw new Refusal(
              `Experiment ${experiment.id}'s design is fixed once it starts; abandon it and propose a refinement that supersedes it.`,
            );
          if (input.offer !== undefined) experiment.offer = (await this.#offer(input.offer)).id;
          if (input.options !== undefined) experiment.options = options(input.options);
          experiment.goal = null;
          if (experiment.offer) {
            const offer = await this.#offer(experiment.offer);
            if (!offer.goal)
              throw new Refusal(
                `Offer ${offer.id} has no goal yet. Ask the person what it is for, propose it with brand_change, then design the experiment.`,
              );
            experiment.goal = offer.goal;
          }
          experiment.design = design(input.design, experiment.goal);
          break;
        }
        case 'analyzed': {
          if (experiment.status !== 'running')
            throw new Refusal(
              `Experiment ${experiment.id} has not started, so there is nothing to analyze.`,
            );
          const shown = await this.#shown(experiment);
          if (!shown.due)
            throw new Refusal(
              shown.read_on
                ? `Experiment ${experiment.id} is read on ${shown.read_on}, not before.`
                : `Experiment ${experiment.id} has no read date yet: it is read ${shown.words!.reads}.`,
            );
          let label: (typeof RESULT_LABELS)[number];
          if (shown.read) {
            if (input.label !== undefined && input.label !== shown.read.label)
              throw new Refusal(
                `CMOKit labels it ${shown.read.label.replace('_', ' ')} from its win bar: ${shown.read.why} Leave out the label.`,
              );
            label = shown.read.label;
          } else {
            label = oneOf(
              input.label,
              RESULT_LABELS,
              "label, which CMOKit can't work out with fewer than two pieces,",
            );
          }
          experiment.result = {
            against_prediction: text(
              input.against_prediction,
              'result against the prediction, as against_prediction',
            ).trim(),
            label,
          };
          break;
        }
        case 'concluded':
          if (!experiment.result)
            throw new Refusal(`Analyze experiment ${experiment.id} before concluding it.`);
          experiment.next = {
            decision: oneOf(input.decision, DECISIONS, 'decision'),
            why: text(input.reason, 'reason for the decision, as reason').trim(),
          };
          experiment.status = 'concluded';
          break;
        case 'abandoned':
          experiment.abandoned = text(input.reason, 'reason it is abandoned, as reason').trim();
          experiment.status = 'abandoned';
          break;
      }
    }
    this.#keepExperiment(experiment, step, person, now);
    return this.#shown(experiment);
  }

  /**
   * The brand's experiments, oldest first, by status, offer, or words in the variable or the metric,
   * each with its pieces, its read date and whether it has come, and the read of its win bar, so earlier
   * decisions are read before a new experiment is proposed.
   */
  async experimentsList(
    filter: { status?: string; offer?: string; variable?: string; metric?: string } = {},
  ): Promise<{ experiments: ExperimentShown[] }> {
    const has = (value: string | undefined, words: string | undefined) =>
      !words || (value ?? '').toLowerCase().includes(words.toLowerCase());
    const shown = await Promise.all(this.#experiments().map((e) => this.#shown(e)));
    const experiments = shown.filter(
      (e) =>
        (!filter.status || e.status === filter.status) &&
        (!filter.offer || e.offer === filter.offer) &&
        has(e.design?.variable, filter.variable) &&
        has(e.words?.metric, filter.metric),
    );
    return { experiments };
  }

  /** A week's plan for the plan card: its pieces in order and the experiments they are for. It changes nothing. */
  async planShow(week: string): Promise<Plan> {
    const id = this.#week(week);
    const pieces = (await this.piecesList()).filter((p) => p.week === id);
    const ids = [...new Set(pieces.flatMap((p) => (p.experiment ? [p.experiment] : [])))];
    return this.#plan(
      { id, ...weekDays(id) },
      pieces,
      ids.map((e) => this.#experiment(e)),
    );
  }

  /** One experiment for the plan card, with its pieces. It changes nothing. */
  async experimentShow(id: string): Promise<Plan> {
    const experiment = this.#experiment(id);
    return this.#plan(
      null,
      (await this.piecesList()).filter((p) => p.experiment === experiment.id),
      [experiment],
    );
  }

  /**
   * Starts the experiment its plan card showed, by the person who tapped Start there (CNT-34). Only the
   * card calls it. seen is the fingerprint of what the card showed: anything changed since is refused,
   * so the person starts only what they saw. One already running is left as it is.
   */
  async experimentsStart(person: string, input: { ids: string[]; seen: string }): Promise<Plan> {
    if (!Array.isArray(input.ids) || !input.ids.length)
      throw new Refusal('Name the experiments to start.');
    const experiments = input.ids.map((id) => this.#experiment(id));
    const view = await this.experimentShow(experiments[0]!.id);
    if (experiments.some((e) => !view.experiments.some((v) => v.id === e.id)))
      throw new Refusal('Start only the experiments the card shows.');
    if (view.seen !== input.seen)
      throw new Refusal(
        'The plan changed after this card showed it. Ask Claude to show it again, and start what you see.',
      );
    for (const experiment of experiments) {
      if (experiment.status === 'running') continue;
      if (experiment.status !== 'proposed')
        throw new Refusal(
          `Experiment ${experiment.id} is ${experiment.status}, so it can't start.`,
        );
      if (!experiment.design)
        throw new Refusal(
          `Experiment ${experiment.id} has no design yet. Ask Claude to design it first.`,
        );
    }
    const now = iso(this.#now());
    for (const experiment of experiments.filter((e) => e.status === 'proposed')) {
      experiment.status = 'running';
      this.#keepExperiment(experiment, 'started', person, now);
    }
    return this.experimentShow(experiments[0]!.id);
  }

  /**
   * Approves a week's plan as the plan card showed it, by the person who tapped Approve the week there
   * (CNT-34): starts every experiment waiting and approves every brief waiting, together. Only the card
   * calls it. seen is the fingerprint of what the card showed: anything changed since is refused, so the
   * person approves only what they saw. With nothing waiting, it records nothing and answers the plan.
   */
  async planApprove(person: string, input: { week: string; seen: string }): Promise<Plan> {
    const view = await this.planShow(input.week);
    if (!view.waiting.experiments.length && !view.waiting.briefs.length) return view;
    if (view.seen !== input.seen)
      throw new Refusal(
        'The plan changed after this card showed it. Ask Claude to show it again, and approve what you see.',
      );
    const experiments = view.waiting.experiments.map((id) => this.#experiment(id));
    const pieces = view.waiting.briefs.map((id) => this.#piece(id));
    const now = this.#now();
    this.#sql.transaction(() => {
      for (const experiment of experiments) {
        experiment.status = 'running';
        this.#keepExperiment(experiment, 'started', person, iso(now));
      }
      for (const piece of pieces) this.#approvePiece(piece, person, now);
    });
    return this.planShow(input.week);
  }

  async #plan(week: Plan['week'], pieces: Piece[], records: Experiment[]): Promise<Plan> {
    const { context } = await this.brandRead();
    const experiments = await Promise.all(records.map((e) => this.#shown(e)));
    // What the card shows, hashed, so Approve or Start is refused if any of it changed since, even within
    // the same moment. A piece's updated_at moves whenever its brief, beats or hand-off are saved again.
    const seen = (
      await hash(
        JSON.stringify({
          pieces: pieces.map(({ id, status, brief, offer, experiment, updated_at }) => ({
            id,
            status,
            brief,
            offer,
            experiment,
            updated_at,
          })),
          experiments: records.map(({ id, status, hypothesis, design }) => ({
            id,
            status,
            hypothesis,
            design,
          })),
        }),
      )
    ).slice(0, 16);
    const briefs = week
      ? await Promise.all(pieces.map((p) => (p.brief ? this.pieceShow(p.id) : null)))
      : pieces.map(() => null);
    return {
      week,
      pieces: pieces.map((p, i) => ({
        id: p.id,
        title: p.brief?.title ?? null,
        format: p.format,
        kind: p.kind,
        audience: p.audience,
        offer: p.offer,
        offer_name: context.offers.find((o) => o.id === p.offer)?.name ?? p.offer,
        experiment: p.experiment,
        status: p.status,
        brief: briefs[i]!,
      })),
      experiments,
      waiting: {
        experiments: experiments
          .filter((e) => e.status === 'proposed' && e.design)
          .map((e) => e.id),
        briefs: week
          ? pieces.filter((p) => p.status === 'drafted' && p.brief && !p.approved).map((p) => p.id)
          : [],
      },
      seen,
    };
  }

  #keepExperiment(
    experiment: Experiment,
    step: (typeof EXPERIMENT_STEPS)[number],
    person: string,
    now: string,
  ) {
    experiment.history.push({ step, at: now, by: person });
    experiment.updated_at = now;
    const { pieces: _pieces, ...record } = experiment as ExperimentShown;
    for (const computed of ['read_on', 'due', 'words', 'read'] as const)
      delete (record as Partial<ExperimentShown>)[computed];
    this.#sql.all(
      'INSERT INTO experiments (id, record) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET record = excluded.record',
      experiment.id,
      JSON.stringify(record),
    );
  }

  /** this or next week, from today, or an ISO week as given. */
  #week(value: string): string {
    const week = resolveWeek(value, iso(this.#now()).slice(0, 10));
    if (!week) throw new Refusal('week must be this, next, or an ISO week such as 2026-W46.');
    return week;
  }

  #experiments(): Experiment[] {
    return this.#sql
      .all('SELECT record FROM experiments ORDER BY id')
      .map((row) => ({ ...JSON.parse(row.record as string), pieces: [] }) as Experiment);
  }

  #experiment(id: string | undefined): Experiment {
    const row = id
      ? this.#sql.all('SELECT record FROM experiments WHERE id = ?', id)[0]
      : undefined;
    if (!row) throw new Refusal(`There is no experiment ${id ?? '(no id given)'}.`);
    return { ...JSON.parse(row.record as string), pieces: [] } as Experiment;
  }

  /** An experiment with its pieces, its read date, its design in words and the read of its win bar. */
  async #shown(experiment: Experiment): Promise<ExperimentShown> {
    const pieces = (await this.piecesList()).filter((p) => p.experiment === experiment.id);
    const boosts = this.#boosts();
    const read_on = readOn(experiment, pieces, boosts);
    const today = iso(this.#now()).slice(0, 10);
    const running = experiment.status === 'running' || experiment.result !== null;
    return {
      ...experiment,
      pieces: pieces.map((p) => p.id),
      read_on,
      due:
        experiment.status === 'running' &&
        !experiment.result &&
        read_on !== null &&
        read_on <= today,
      words: experiment.design ? designWords(experiment.design, experiment.goal) : null,
      read:
        running && experiment.design
          ? judge(experiment.design, pieces, {
              goal: experiment.goal,
              joins: this.#joins(),
              boosts,
            })
          : null,
    };
  }

  #boosts(): Boost[] {
    return this.#sql
      .all('SELECT record FROM boosts ORDER BY at DESC')
      .map((r) => JSON.parse(r.record as string) as Boost);
  }

  /** Waitlist joins by the piece they came from, by utm_content. */
  #joins(): Map<string, number> {
    const joins = new Map<string, number>();
    for (const row of this.#sql.all('SELECT source FROM waitlist WHERE source IS NOT NULL')) {
      const content = (JSON.parse(row.source as string) as Record<string, string>).utm_content;
      if (content) joins.set(content, (joins.get(content) ?? 0) + 1);
    }
    return joins;
  }

  async #offer(id: string): Promise<Offer> {
    const { context } = await this.brandRead();
    const offer = context.offers.find((o) => o.id === id);
    if (!offer)
      throw new Refusal(
        `No offer ${id} is in the brand context; the offers are ${context.offers.map((o) => o.id).join(', ') || 'none yet'}.`,
      );
    return offer;
  }

  /**
   * Running experiments whose read date has come and that are not yet analyzed, each with its goal's
   * result for each of its pieces as far as it is counted (joins from the waitlist by utm_content,
   * registrations and ticket revenue as the event platform was last read, and the rest as reported;
   * null where nothing is counted yet), and the read of its win bar.
   */
  async #due() {
    const due = (await this.experimentsList()).experiments.filter((e) => e.due);
    if (!due.length) return [];
    const joins = this.#joins();
    const pieces = await this.piecesList();
    return due.map((e) => ({
      id: e.id,
      hypothesis: e.hypothesis,
      offer: e.offer,
      goal: e.goal,
      read_on: e.read_on,
      metric: e.words!.metric,
      win_bar: e.words!.win_bar,
      tiebreakers: e.words!.tiebreakers,
      counted_from: e.goal ? GOAL_SOURCES[e.goal.result] : null,
      pieces: pieces
        .filter((p) => p.experiment === e.id)
        .map((p) => ({ id: p.id, result: e.goal ? goalResult(e.goal.result, p, joins) : null })),
      read: e.read,
    }));
  }

  // The waitlist (LEAD-04, ADR-0043). Joining gives no access; a user of the brand activates each person.

  /** The site addresses, as https origins, whose pages may add people to the waitlist. */
  async waitlistSites(): Promise<string[]> {
    return JSON.parse(this.#setting('waitlist_sites') ?? '[]') as string[];
  }

  /** Sets the site addresses whose pages may add people; each is kept as its https origin. */
  async waitlistSetSites(sites: string[]): Promise<string[]> {
    const origins = [
      ...new Set(
        sites
          .map((site) => site.trim())
          .filter(Boolean)
          .map(siteOrigin),
      ),
    ];
    if (origins.length > MAX_SITES)
      throw new Refusal(`A waitlist takes joins from at most ${MAX_SITES} site addresses.`);
    this.#set('waitlist_sites', JSON.stringify(origins));
    return origins;
  }

  /**
   * Puts a person on the waitlist, or finds them there, and returns their referral code and place in
   * line. A code they arrived with counts toward its owner only when it is another person's on this
   * list. Where they first came from stays.
   */
  async waitlistJoin(email: string, details: WaitlistDetails = {}): Promise<WaitlistJoined> {
    const key = email.trim().toLowerCase();
    const found = this.#sql.all('SELECT code FROM waitlist WHERE email = ?', key)[0];
    if (found)
      return {
        code: found.code as string,
        joined: false,
        place: this.#place(found.code as string),
      };
    const referrer = details.ref
      ? this.#sql.all('SELECT code FROM waitlist WHERE code = ?', details.ref)[0]
      : undefined;
    const code = randomToken()
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 10);
    const source =
      details.source && Object.keys(details.source).length ? JSON.stringify(details.source) : null;
    this.#sql.all(
      `INSERT INTO waitlist (email, shown, joined_at, code, referred_by, activated_at, source, page)
      VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
      key,
      email.trim(),
      this.#now(),
      code,
      (referrer?.code as string | undefined) ?? null,
      source,
      details.page ?? null,
    );
    return { code, joined: true, place: this.#place(code) };
  }

  /**
   * Everyone on the waitlist, ranked by their boost (people who joined through their link, and the
   * brand's recent Reels their proved handle commented on), then by who joined first.
   */
  async waitlistList(): Promise<WaitlistEntry[]> {
    return this.#ranked().map((row) => ({
      email: row.shown as string,
      joined: iso(row.joined_at as number),
      referrals: Number(row.referrals),
      activated: row.activated_at === null ? null : iso(row.activated_at as number),
      declined:
        row.declined_at === null || row.declined_at === undefined
          ? null
          : iso(row.declined_at as number),
      // A handle typed into an older form was never proved, so only a proved one shows.
      instagram: row.instagram_id === null ? null : (row.instagram as string | null),
      engaged: Number(row.engaged ?? 0),
      source: row.source ? (JSON.parse(row.source as string) as Record<string, string>) : {},
    }));
  }

  /** The waitlist in the order its users see it. */
  #ranked(): Row[] {
    return this.#sql
      .all(`SELECT * FROM (SELECT w.shown, w.code, w.joined_at, w.activated_at, w.declined_at, w.instagram, w.instagram_id, w.source,
        w.rowid AS position, (SELECT COUNT(*) FROM waitlist r WHERE r.referred_by = w.code) AS referrals,
        CASE WHEN w.instagram_id IS NULL THEN 0 ELSE COALESCE(w.engaged, 0) END AS engaged
      FROM waitlist w) ORDER BY referrals + engaged DESC, joined_at ASC, position ASC`);
  }

  /** A person's place in that order among those still waiting; null once they are activated or declined. */
  #place(code: string): number | null {
    const waiting = this.#ranked().filter(
      (row) => row.activated_at === null && row.declined_at === null,
    );
    const at = waiting.findIndex((row) => row.code === code);
    return at === -1 ? null : at + 1;
  }

  /**
   * Activates a person on the waitlist; found is false for an address not on it. Safe to repeat. A
   * declined person is refused: restoring them first keeps one deliberate step between the two.
   */
  async waitlistActivate(email: string): Promise<{ found: boolean }> {
    const key = email.trim().toLowerCase();
    const row = this.#sql.all('SELECT declined_at FROM waitlist WHERE email = ?', key)[0];
    if (!row) return { found: false };
    if (row.declined_at !== null)
      throw new Refusal('That person was declined. Restore them before activating them.');
    this.#sql.all(
      'UPDATE waitlist SET activated_at = ? WHERE email = ? AND activated_at IS NULL',
      this.#now(),
      key,
    );
    return { found: true };
  }

  /**
   * Declines a person on the waitlist, or restores a declined one with `declined` false; found is false
   * for an address not on it. Declining only hides them from the waiting list: nothing is sent, and they
   * keep their code and their place in the ranking. An activated person cannot be declined. Safe to repeat.
   */
  async waitlistDecline(email: string, declined = true): Promise<{ found: boolean }> {
    const key = email.trim().toLowerCase();
    const row = this.#sql.all('SELECT activated_at FROM waitlist WHERE email = ?', key)[0];
    if (!row) return { found: false };
    if (declined && row.activated_at !== null)
      throw new Refusal('That person is already activated, so they cannot be declined.');
    if (declined)
      this.#sql.all(
        'UPDATE waitlist SET declined_at = ? WHERE email = ? AND declined_at IS NULL',
        this.#now(),
        key,
      );
    else this.#sql.all('UPDATE waitlist SET declined_at = NULL WHERE email = ?', key);
    return { found: true };
  }

  /**
   * Whether a user of the brand activated a person on its waitlist who proved this Instagram handle,
   * for the Instagram account with this ID (ADR-0048). The first account to sign in with a proved
   * handle keeps that person's place, by its ID, so a handle given up later and taken by someone else
   * activates nobody new, and the person is still found after changing their handle.
   */
  async waitlistActivatedInstagram(id: string, handle: string): Promise<boolean> {
    if (
      this.#sql.all(
        'SELECT 1 FROM waitlist WHERE instagram_user = ? AND activated_at IS NOT NULL',
        id,
      ).length > 0
    )
      return true;
    return (
      this.#sql.all(
        `UPDATE waitlist SET instagram_user = ? WHERE rowid = (SELECT rowid FROM waitlist WHERE instagram = ?
        AND instagram_id IS NOT NULL AND instagram_user IS NULL AND activated_at IS NOT NULL LIMIT 1) RETURNING 1`,
        id,
        handle.replace(/^@/, '').toLowerCase(),
      ).length > 0
    );
  }

  /** Whether a user of the brand activated this address on its waitlist. */
  async waitlistActivated(email: string): Promise<boolean> {
    return (
      this.#sql.all(
        'SELECT 1 FROM waitlist WHERE email = ? AND activated_at IS NOT NULL',
        email.trim().toLowerCase(),
      ).length > 0
    );
  }

  /**
   * Takes a person who deleted their CMOKit account off the waitlist: the entry for their address and
   * any entry whose Instagram handle they proved and signed in with (ADR-0053). Safe to repeat.
   */
  async waitlistForget(email: string | null, instagramUser: string | null): Promise<void> {
    if (email) this.#sql.all('DELETE FROM waitlist WHERE email = ?', email.trim().toLowerCase());
    if (instagramUser)
      this.#sql.all('DELETE FROM waitlist WHERE instagram_user = ?', instagramUser);
  }

  // Instagram (ADR-0045). Only the brand connects its account. A person on the waitlist proves their
  // handle by commenting their code on one of the brand's Reels, and the comments on its recent Reels
  // then move them up.

  /**
   * Starts connecting the brand's Instagram, or with `ads` its Meta ad accounts (ADR-0054), and
   * returns the one-time value Meta hands back to finish it.
   */
  async instagramStart(person: string, kind: InstagramStart['kind'] = 'brand'): Promise<string> {
    this.#sql.all('DELETE FROM instagram_starts WHERE expires_at <= ?', this.#now());
    const token = randomToken();
    this.#sql.all(
      'INSERT INTO instagram_starts (hash, kind, subject, back, expires_at) VALUES (?, ?, ?, NULL, ?)',
      await hash(token),
      kind,
      person,
      this.#now() + INSTAGRAM_START_MS,
    );
    return token;
  }

  /** The start a value names, used up, while it is unexpired. */
  async instagramTake(token: string): Promise<InstagramStart | undefined> {
    const tokenHash = await hash(token);
    const row = this.#sql.all(
      `SELECT subject, kind FROM instagram_starts WHERE hash = ? AND kind IN ('brand', 'ads') AND expires_at > ?`,
      tokenHash,
      this.#now(),
    )[0];
    this.#sql.all('DELETE FROM instagram_starts WHERE hash = ?', tokenHash);
    return row
      ? { person: row.subject as string, kind: row.kind as InstagramStart['kind'] }
      : undefined;
  }

  /**
   * Keeps the brand's own Instagram account, by its ID, with the portfolio's token sealed, and the Page
   * it is linked to with that Page's token sealed, for its messages (ADR-0062). Without a Page, any kept
   * before is forgotten, as this sign-in did not share it.
   */
  async instagramSave(
    person: string,
    id: string,
    username: string,
    token: string,
    page: InstagramPage | null = null,
  ): Promise<void> {
    const keep = `INSERT INTO connections (vendor, identifier, name, sealed, connected_by, connected_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (vendor) DO UPDATE SET identifier = excluded.identifier, name = excluded.name, sealed = excluded.sealed,
         connected_by = excluded.connected_by, connected_at = excluded.connected_at`;
    this.#sql.all(
      keep,
      INSTAGRAM,
      id,
      `@${username}`,
      await this.#deps.vault.seal(token),
      person,
      this.#now(),
    );
    if (page)
      this.#sql.all(
        keep,
        MESSAGES,
        page.id,
        page.name,
        await this.#deps.vault.seal(page.token),
        person,
        this.#now(),
      );
    else this.#sql.all('DELETE FROM connections WHERE vendor = ?', MESSAGES);
  }

  /**
   * Forgets the brand's Instagram account, its Page and their tokens, and any replies drafted, after
   * revoking the portfolio's token at Meta. Handles people already proved stay theirs.
   */
  async instagramDisconnect(): Promise<void> {
    await this.#revokeAtMeta([INSTAGRAM]);
    this.#sql.all('DELETE FROM connections WHERE vendor IN (?, ?)', INSTAGRAM, MESSAGES);
    this.#sql.all('DELETE FROM message_drafts');
    this.#sql.all('DELETE FROM settings WHERE name = ?', 'instagram_counted');
  }

  // Meta ad accounts (ADR-0054), connected on the account page with the same Meta app and its ads
  // configuration. The portfolio's token is sealed with the brand's connections, and the ad accounts
  // it was given are kept beside it, as Meta reported them when the brand connected.

  /** Keeps the token for the brand's ad accounts sealed, and the ad accounts it was given, which may be none. */
  async metaSave(
    person: string,
    id: string,
    token: string,
    adAccounts: AdAccount[],
  ): Promise<void> {
    const name = adAccounts.length ? adAccounts.map((a) => a.name).join(', ') : 'no ad account yet';
    this.#sql.all(
      `INSERT INTO connections (vendor, identifier, name, sealed, connected_by, connected_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (vendor) DO UPDATE SET identifier = excluded.identifier, name = excluded.name, sealed = excluded.sealed,
         connected_by = excluded.connected_by, connected_at = excluded.connected_at`,
      META,
      id,
      name,
      await this.#deps.vault.seal(token),
      person,
      this.#now(),
    );
    this.#set('meta_ad_accounts', JSON.stringify(adAccounts));
  }

  /** The brand's Meta ad accounts, if it connected them. */
  async metaAds(): Promise<MetaAds | null> {
    if (!this.#sql.all('SELECT 1 FROM connections WHERE vendor = ?', META).length) return null;
    return { adAccounts: JSON.parse(this.#setting('meta_ad_accounts') ?? '[]') as AdAccount[] };
  }

  /**
   * Reads the brand's Meta setup again and gives each piece of the paid skill's setup chain as ready
   * or not, with the browser guide that fixes it (PAID-04). It changes nothing, here or at Meta, and it
   * keeps nothing: Meta's answer is the state. `link` is where the brand connects Meta ads.
   */
  async setupCheck(
    platform: string,
    link?: string,
  ): Promise<{ platform: PaidPlatform; checked_at: string; pieces: SetupPiece[] }> {
    const checked = oneOf(platform, PAID_PLATFORMS, 'platform');
    const { pieces } = await this.#paidSetup(link);
    return { platform: checked, checked_at: iso(this.#now()), pieces };
  }

  /**
   * The setup chain's pieces, and once they are all there, what a boost runs on: the token, the ad
   * account, and the Page with the brand's Instagram account.
   */
  async #paidSetup(link?: string): Promise<{
    pieces: SetupPiece[];
    ready?: {
      token: string;
      account: MetaAdAccount;
      page: MetaPage & { instagram: { id: string; username: string } };
    };
  }> {
    const ads = this.#deps.meta;
    if (!ads) throw new Refusal('This server does not offer Meta ads.');
    const done = (pieces: SetupPiece[]) => ({ pieces });
    const row = this.#sql.all(
      'SELECT identifier, sealed FROM connections WHERE vendor = ?',
      META,
    )[0];
    const connection = (detail: string): SetupPiece => ({
      piece: 'meta ads',
      ready: false,
      detail,
      ...(link ? { link } : {}),
    });
    if (!row)
      return done([
        connection(
          'Not connected: the brand connects its ad accounts, Pages and Instagram account with Meta.',
        ),
      ]);

    let assets: MetaAssets;
    const token = await this.#deps.vault.open(row.sealed as string);
    try {
      assets = await ads.assets(token, row.identifier as string);
    } catch (error) {
      if (error instanceof MetaError && TOKEN_ERRORS.has(error.code ?? -1)) {
        return done([
          connection(`Meta refused CMOKit's access: ${error.message} Connect Meta ads again.`),
        ]);
      }
      if (error instanceof MetaError) throw new Refusal(`Meta could not be read: ${error.message}`);
      throw error;
    }

    const brand = this.#sql.all(
      'SELECT identifier, name FROM connections WHERE vendor = ?',
      INSTAGRAM,
    )[0];
    const handle = brand ? (brand.name as string).replace(/^@/, '').toLowerCase() : null;
    const ours = (ig: { id: string; username: string }) =>
      !brand || ig.id === brand.identifier || ig.username === handle;
    const page = assets.pages.find((p) => p.instagram && ours(p.instagram));
    const linked = assets.pages.filter((p) => p.instagram);

    const pieces: SetupPiece[] = [
      { piece: 'meta ads', ready: true, detail: 'Connected.' },
      { piece: 'business portfolio', ready: true, detail: 'The brand connected through one.' },
      assets.pages.length
        ? {
            piece: 'facebook page',
            ready: true,
            detail: `Shared: ${assets.pages.map((p) => p.name).join(', ')}.`,
          }
        : {
            piece: 'facebook page',
            ready: false,
            detail: 'No Page was shared. Create one, or connect Meta ads again and pick it.',
            guide: 'MG-3',
          },
      page
        ? {
            piece: 'instagram linked to the page',
            ready: true,
            detail: `@${page.instagram!.username} is linked to ${page.name}.`,
          }
        : linked.length
          ? {
              piece: 'instagram linked to the page',
              ready: false,
              guide: 'MG-4',
              detail: `The shared Pages are linked to ${linked.map((p) => `@${p.instagram!.username}`).join(', ')}, not @${handle}.`,
            }
          : {
              piece: 'instagram linked to the page',
              ready: false,
              guide: brand ? 'MG-4' : 'MG-1',
              detail: brand
                ? `@${handle} is a professional account, but no shared Page is linked to it.`
                : 'No shared Page has an Instagram account. A personal account must become professional first, then be linked.',
            },
    ];

    const active = assets.adAccounts.filter((a) => a.code === 1);
    if (!active.length) {
      pieces.push(
        assets.adAccounts.length
          ? {
              piece: 'ad account',
              ready: false,
              guide: 'MG-7',
              detail: `None is active: ${assets.adAccounts.map((a) => `${a.name} is ${a.status}${a.disableReason ? ` (reason ${a.disableReason})` : ''}`).join('; ')}.`,
            }
          : {
              piece: 'ad account',
              ready: false,
              detail:
                'No ad account was shared. Create one in the portfolio, or connect Meta ads again and pick it.',
            },
      );
      return done(pieces);
    }
    const ig = page?.instagram?.id;
    const account =
      active.find(
        (a) => ig && a.instagram.includes(ig) && a.tasks.some((t) => ADVERTISE.includes(t)),
      ) ?? active[0]!;
    pieces.push({
      piece: 'ad account',
      ready: true,
      detail: `${account.name} is active, in ${account.currency}.`,
    });
    const advertises = account.tasks.some((t) => ADVERTISE.includes(t));
    pieces.push(
      !ig
        ? {
            piece: 'ad account can run instagram ads',
            ready: false,
            detail: 'It needs the Instagram account linked to a Page first.',
          }
        : !account.instagram.includes(ig)
          ? {
              piece: 'ad account can run instagram ads',
              ready: false,
              guide: 'MG-6',
              detail: `${account.name} is not assigned to @${page!.instagram!.username}.`,
            }
          : !advertises
            ? {
                piece: 'ad account can run instagram ads',
                ready: false,
                guide: 'MG-6',
                detail: `CMOKit has no task on ${account.name} that runs ads.`,
              }
            : {
                piece: 'ad account can run instagram ads',
                ready: true,
                detail: `${account.name} can run ads as @${page!.instagram!.username}.`,
              },
    );
    pieces.push(
      account.funded
        ? { piece: 'payment method', ready: true, detail: `${account.name} has one.` }
        : !account.tasks.includes('MANAGE')
          ? // Meta shows the payment method only to a token with the Manage task.
            {
              piece: 'payment method',
              ready: false,
              guide: 'MG-5',
              detail: `CMOKit can't see whether ${account.name} has one; check its payment settings.`,
            }
          : {
              piece: 'payment method',
              ready: false,
              guide: 'MG-5',
              detail: `${account.name} has none, so its ads would save but not deliver.`,
            },
    );
    pieces.push(
      account.spendCap !== '0'
        ? {
            piece: 'spend limit',
            ready: true,
            detail: `${account.spendCap} in the smallest unit of ${account.currency}.`,
          }
        : {
            piece: 'spend limit',
            ready: false,
            detail:
              'None set. Suggest one before the first campaign, and set the one the person names.',
          },
    );
    const usable = page && account.instagram.includes(ig!) && advertises;
    return {
      pieces,
      ...(usable
        ? {
            ready: {
              token,
              account,
              page: page as MetaPage & { instagram: { id: string; username: string } },
            },
          }
        : {}),
    };
  }

  // Boosts (ADR-0054): one of the brand's posts run as an ad in its own ad account. The model proposes
  // one; it runs only when the person approves it on the boost card, which alone calls boostApprove.

  /**
   * Checks the setup, the post and what the person asked for, and keeps it as a proposal for the boost
   * card to show with its Approve button. Nothing changes at Meta.
   */
  async boostPropose(
    person: string,
    input: BoostInput,
    link?: string,
    /** True for one of a paid test's boosts, proposed with the others by boostProposeTest (ADR-0090). */
    together = false,
  ): Promise<{ boost: Boost }> {
    const now = this.#now();
    const platform = oneOf(input.platform, PAID_PLATFORMS, 'platform');
    const budget = Number(input.budget);
    if (!(budget > 0))
      throw new Refusal("Give the budget as an amount above zero, in the ad account's currency.");
    const per = oneOf(input.per, ['day', 'total'] as const, 'per');
    const start = input.start ? Math.max(Date.parse(isoDate(input.start)), now) : now;
    const end = Date.parse(isoDate(text(input.end, 'end')));
    if (!(end > start + 3_600_000))
      throw new Refusal('The end must come at least an hour after the start.');
    // Meta's rule: a daily budget runs for more than a day.
    if (input.per === 'day' && !(end > start + DAY))
      throw new Refusal(
        'A daily budget needs more than a day between the start and the end. Give a later end, or a total budget.',
      );
    const name = oneOf(input.audience ?? 'primary', AUDIENCES, 'audience');
    const saved = (await this.brandRead()).context.targeting?.[name];
    const given = input.countries?.length ? { countries: input.countries } : {};
    if (!saved && !given.countries) {
      throw new Refusal(
        `The ${name} audience has no targeting saved. Ask the person where it is and its ages, and save it with brand_change, or give countries for a one-off test.`,
      );
    }
    const aim = targeting({
      ...(given.countries ? given : { countries: saved?.countries, place: saved?.place }),
      age_min: input.age_min ?? saved?.age_min,
      age_max: input.age_max ?? saved?.age_max,
      languages: saved?.languages,
    });
    const own = !given.countries && input.age_min === undefined && input.age_max === undefined;
    const categories = (input.special_ad_categories ?? []).map((c) =>
      oneOf(c, SPECIAL_AD_CATEGORIES, 'special_ad_categories'),
    );
    const piece = input.piece ? this.#piece(input.piece) : null;
    const goal = oneOf(input.goal ?? 'engagement', BOOST_GOALS, 'goal');
    const code = input.ad_code?.trim() || null;
    // A partnership ad runs the creator's post as it is, for engagement on it.
    if (code && goal !== 'engagement')
      throw new Refusal(
        `A partnership ad of a creator's post runs for engagement on the post. Boost the brand's own post for ${goal}.`,
      );
    const tracked = goal === 'visits' ? (piece?.links.instagram ?? null) : null;
    if (goal === 'visits' && !tracked) {
      throw new Refusal(
        piece
          ? `${piece.id} isn't posted on Instagram, so it has no Instagram link to send people to.`
          : "A boost for visits sends people to a piece's tracked link. Give the piece it promotes.",
      );
    }
    const tested = input.experiment || piece?.experiment || null;
    const experiment = tested ? this.#experiment(tested) : null;
    if (experiment && (experiment.status === 'concluded' || experiment.status === 'abandoned')) {
      throw new Refusal(
        `${experiment.id} is ${experiment.status}. Propose a new experiment that supersedes it, or boost with no experiment.`,
      );
    }
    if (experiment && !experiment.design)
      throw new Refusal(
        `${experiment.id} has no design yet. Save its design with experiment_save first.`,
      );
    // A paid test's pieces are boosted together, as one A/B test, never one on its own (ADR-0090).
    if (experiment?.design?.vehicle === 'paid' && !together) {
      const { pieces: planned, posted } = testPieces(
        await this.piecesList({ experiment: experiment.id }),
      );
      if (planned.length > 1)
        throw new Refusal(
          `${experiment.id} is a paid test of ${planned.length} pieces, boosted together as one A/B test once all are posted (${posted.length} of ${planned.length} are). Then call boost_propose with experiment ${experiment.id} and no post or piece.`,
        );
    }

    const { pieces, ready } = await this.#paidSetup(link);
    const missing = pieces.find((p) => !p.ready && p.piece !== 'spend limit');
    if (missing || !ready) {
      const first = missing ?? pieces.find((p) => !p.ready)!;
      throw new Refusal(
        `Not ready to boost: ${first.piece}: ${first.detail}${first.guide ? ` The paid skill's guide ${first.guide} fixes it.` : ''} Run setup_check after fixing it.`,
      );
    }
    const { token, account } = ready;
    const languages: BoostAudience['languages'] = [];
    for (const language of aim.languages ?? []) {
      const found = await this.#deps.meta!.locales(token, language).catch(meta);
      const match = found.find((l) => l.name.toLowerCase() === language.toLowerCase());
      if (!match) {
        throw new Refusal(
          `Meta has no language named ${language}.${
            found.length
              ? ` Its closest: ${found
                  .slice(0, 5)
                  .map((l) => l.name)
                  .join(', ')}.`
              : ''
          } Save the audience's languages by Meta's names.`,
        );
      }
      languages.push({ key: match.key, name: match.name });
    }
    // Meta runs an ad aimed at the EU only once it says who pays for it and who it benefits, both together.
    const eu =
      (aim.countries ?? []).some((c) => (EU as readonly string[]).includes(c)) ||
      (aim.place ? (EU as readonly string[]).includes(aim.place.country) : false);
    let dsa: Boost['dsa'] = null;
    if (eu) {
      const payor = input.payor?.trim() || account.dsa?.payor || '';
      const beneficiary = input.beneficiary?.trim() || account.dsa?.beneficiary || '';
      if (!payor || !beneficiary) {
        throw new Refusal(
          'An ad aimed at the EU must say who pays for it and who it benefits. Ask the person, and give both as payor and beneficiary, such as the business that pays and the brand it promotes.',
        );
      }
      dsa = { payor, beneficiary };
    }
    let post: { id: string; link: string; caption: string; kind: string };
    if (code) {
      if (!account.business)
        throw new Refusal(
          `${account.name} belongs to no business portfolio, which Meta needs to find a creator's post by its partnership ad code. The paid skill's guide MG-2 fixes it.`,
        );
      const found = await this.#deps
        .meta!.partnership(token, account.business, ready.page.instagram.id, code)
        .catch(meta);
      if (!found)
        throw new Refusal(
          "Meta found no Instagram post for that partnership ad code. Ask the creator to copy it again from the post (the paid skill's guide MG-8).",
        );
      if (found.eligibility !== 'AD_READY')
        throw new Refusal(
          `Meta can't run that post as an ad now (${found.eligibility}): ${found.errors.join('; ') || 'it gave no reason'}.`,
        );
      post = { id: found.id, link: found.link, caption: found.caption, kind: found.kind };
    } else {
      post = await this.#post(input.post || (piece && postOf(piece)?.url) || '');
      const can = await this.#deps.meta!.boostable(token, post.id).catch(meta);
      if (!can.eligible)
        throw new Refusal(
          `Meta can't boost that post: ${can.reasons.join('; ') || 'it gave no reason'}.`,
        );
    }

    const tests = experiment ? await this.#shown(experiment) : null;
    const currency = account.currency;
    const current = account.spendCap === '0' ? null : major(Number(account.spendCap), currency);
    const limit = input.spend_limit ?? current;
    if (limit === null)
      throw new Refusal(
        `${account.name} has no spend limit. Suggest one, and give the one the person names as spend_limit.`,
      );
    if (!(limit > 0)) throw new Refusal('Give the spend limit as an amount above zero.');
    const days = Math.ceil((end - start) / DAY);
    const most = per === 'day' ? round(budget * days, currency) : budget;

    const boost: Boost = {
      id: `b${randomToken()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 9)}`,
      platform,
      status: 'proposed',
      piece: piece?.id ?? null,
      goal,
      link: tracked,
      inbox: goal === 'messages' ? ready.page.instagram.username : null,
      experiment: tests?.words
        ? {
            id: tests.id,
            hypothesis: tests.hypothesis,
            metric: tests.words.metric,
            win_bar: tests.words.win_bar,
            read_on: tests.read_on,
            reads: tests.words.reads,
          }
        : null,
      post: { id: post.id, link: post.link, caption: post.caption, kind: post.kind },
      ad_account: { id: account.id, name: account.name, currency },
      budget: { amount: budget, per },
      most,
      start: iso(start),
      end: iso(end),
      audience: {
        name: own ? name : null,
        countries: aim.countries ?? [],
        place: aim.place ?? null,
        age_min: aim.age_min ?? 18,
        age_max: aim.age_max ?? 65,
        languages,
      },
      dsa,
      partnership: code ? { code } : null,
      special_ad_categories: categories,
      spend_limit: { amount: limit, current },
      proposed_by: person,
      proposed_at: iso(now),
      expires_at: iso(now + PROPOSAL_MS),
    };
    this.#boostSave(boost);
    return { boost };
  }

  /**
   * Proposes a paid test's boosts together (ADR-0090): one for each of its pieces, once all are posted,
   * each with the same budget, dates, audience and goal, for the person to approve as one on the boost
   * card. Approving runs them as one of Meta's A/B tests, so each person sees one piece. It changes
   * nothing at Meta.
   */
  async boostProposeTest(
    person: string,
    input: BoostInput,
    link?: string,
  ): Promise<{ test: BoostTestShown }> {
    const experiment = this.#experiment(text(input.experiment, 'experiment'));
    if (experiment.design?.vehicle !== 'paid')
      throw new Refusal(
        `${experiment.id} isn't a paid test. Boost one of its posts with post or piece.`,
      );
    if (input.post || input.piece || input.ad_code)
      throw new Refusal(
        `A paid test boosts all its pieces: give experiment ${experiment.id} alone, with no post, piece or ad code.`,
      );
    const { pieces, posted } = testPieces(await this.piecesList({ experiment: experiment.id }));
    if (pieces.length < 2)
      throw new Refusal(
        `${experiment.id} has ${pieces.length === 1 ? 'one piece' : 'no piece'}, so there is nothing to test it against. Boost a post with post or piece.`,
      );
    if (pieces.length > TEST_MOST)
      throw new Refusal(
        `${experiment.id} has ${pieces.length} pieces, and a paid test runs at most ${TEST_MOST}.`,
      );
    const waiting = pieces.filter((p) => !posted.includes(p));
    if (waiting.length)
      throw new Refusal(
        `${experiment.id}'s pieces are boosted together once all are posted, and ${waiting.join(', ')} ${waiting.length === 1 ? "isn't" : "aren't"} yet.`,
      );
    const { ready } = await this.#paidSetup(link);
    if (ready && !ready.account.business)
      throw new Refusal(
        `${ready.account.name} belongs to no business portfolio, which Meta's A/B test needs. The paid skill's guide MG-2 fixes it.`,
      );
    // One start for all of them, so each boost runs the same dates.
    const start = iso(
      input.start ? Math.max(Date.parse(isoDate(input.start)), this.#now()) : this.#now(),
    );
    const id = `t${randomToken()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 9)}`;
    const boosts: Boost[] = [];
    for (const piece of pieces)
      boosts.push(
        (
          await this.boostPropose(
            person,
            { ...input, piece, experiment: experiment.id, start },
            link,
            true,
          )
        ).boost,
      );
    for (const boost of boosts) {
      boost.test = { id, boosts: boosts.map((b) => b.id) };
      this.#boostSave(boost);
    }
    return { test: this.#testShown(id) };
  }

  /** A paid test's boosts, as its card shows them, by the test's id. */
  #testShown(id: string): BoostTestShown {
    const { boosts, first } = this.#testBoosts(id);
    return {
      id,
      boosts,
      most: round(
        boosts.reduce((sum, b) => sum + b.most, 0),
        first.ad_account.currency,
      ),
    };
  }

  /** A paid test's boosts, in the order it holds them. */
  #testBoosts(id: string): { boosts: Boost[]; first: Boost } {
    const all = this.#boosts().filter((b) => b.test?.id === id);
    const [first] = all;
    if (!first?.test) throw new Refusal(`There is no paid test ${id || '(no id given)'}.`);
    // Its first boost holds the order; the boosts share the dates, account and expiry the callers read.
    const order = first.test.boosts;
    return { boosts: all.toSorted((a, b) => order.indexOf(a.id) - order.indexOf(b.id)), first };
  }
  /**
   * What the boost form on the make card offers for a posted piece (ADR-0049, ADR-0054), worked out the
   * way boostPropose checks it, so the form asks only for what can be proposed: the audiences with their
   * targeting saved, the goals the post can be boosted for with the one its offer is judged by first,
   * where visits and messages send people, the ad account's currency and spend limit, and an end a week out. When the setup, the audience or the experiment isn't ready, it says what to ask
   * Claude in the chat instead, and the card shows that in place of the form. It changes nothing.
   */
  async boostOptions(id: string, link?: string): Promise<BoostOptions> {
    const piece = this.#piece(id);
    const { test } = this.#making(piece);
    if (test && test.posted < test.of)
      return {
        piece: piece.id,
        ready: false,
        chat: `boost ${test.experiment} once all ${test.of} of its pieces are posted`,
      };
    const post = postOf(piece)?.url ?? null;
    if (!post) return { piece: piece.id, ready: false, chat: 'record this post on Instagram' };
    const tested = piece.experiment ? this.#experiment(piece.experiment) : null;
    if (
      tested &&
      (tested.status === 'concluded' || tested.status === 'abandoned' || !tested.design)
    ) {
      return {
        piece: piece.id,
        ready: false,
        chat: `decide which experiment this boost tests, as ${tested.id} can't take it`,
      };
    }
    const { context } = await this.brandRead();
    const { pieces, ready } = await this.#paidSetup(link);
    const missing = pieces.find((p) => !p.ready && p.piece !== 'spend limit');
    if (missing || !ready)
      return { piece: piece.id, ready: false, chat: 'help you finish the Meta setup for boosts' };
    const { account } = ready;
    // An audience aimed at the EU needs who pays and who benefits; the form offers it only where the ad
    // account already says both.
    const inEu = (t: Targeting) =>
      (t.countries ?? []).some((c) => (EU as readonly string[]).includes(c)) ||
      (t.place ? (EU as readonly string[]).includes(t.place.country) : false);
    const audiences = AUDIENCES.filter((name) => {
      const saved = context.targeting?.[name];
      return saved && (!inEu(saved) || account.dsa);
    });
    if (!audiences.length)
      return { piece: piece.id, ready: false, chat: 'save who your audience is for boosts' };
    const offer = context.offers.find((o) => o.id === piece.offer);
    const tracked = piece.links.instagram ?? null;
    const visits = offer?.goal && offer.goal.result !== 'follows' && tracked;
    const limit =
      account.spendCap === '0' ? null : major(Number(account.spendCap), account.currency);
    return {
      piece: piece.id,
      ready: true,
      post,
      goal: visits ? 'visits' : 'engagement',
      goals: tracked ? ['engagement', 'visits', 'messages'] : ['engagement', 'messages'],
      link: tracked,
      instagram: ready.page.instagram.username,
      experiment: tested?.id ?? null,
      currency: account.currency,
      account: account.name,
      spend_limit: limit,
      audiences,
      end: iso(this.#now() + 7 * DAY).slice(0, 10),
      ...(test && test.posted === test.of
        ? { test: { experiment: test.experiment, of: test.of } }
        : {}),
    };
  }

  /**
   * Runs a proposed boost, as the person approved it on the boost card: sets the ad account's spend
   * limit where it changes, then makes the campaign, ad set, creative and ad at Meta. The campaign is
   * made paused and started last, so a boost that fails partway spends nothing.
   */
  async boostApprove(
    person: string,
    id: string,
  ): Promise<{ boost: Boost } | { test: BoostTestShown }> {
    // A paid test is approved as one, by its own id or any of its boosts' (ADR-0090).
    const test = id.startsWith('t') ? id : this.#boost(id).test?.id;
    if (test) return this.#exclusive(test, () => this.#approveTest(person, test));
    return this.#exclusive(id, () => this.#approve(person, id));
  }

  /**
   * Runs a paid test's boosts as the person approved them on the boost card (ADR-0090): sets the spend
   * limit where it changes, makes each boost's campaign paused, makes Meta's A/B test of them in the
   * brand's business portfolio, so each person sees one, and only then starts them. A refusal before
   * they all start pauses any that did, so nothing spends.
   */
  async #approveTest(person: string, id: string): Promise<{ test: BoostTestShown }> {
    const { boosts, first, ready, ads, business } = await this.#testReady(id);
    const { token, account } = ready;
    const shares = cellShares(boosts.length);
    const started: Boost[] = [];
    for (const boost of boosts) {
      boost.approved_by = person;
      boost.approved_at = iso(this.#now());
      boost.made = {};
    }
    const campaign = (boost: Boost) => ({
      campaign: boost.made?.campaign ?? '',
      ad_set: boost.made?.ad_set ?? '',
    });
    try {
      const limit = minor(first.spend_limit.amount, first.ad_account.currency);
      if (String(limit) !== account.spendCap)
        await ads.spendCap(token, account.id, first.spend_limit.amount);
      for (const boost of boosts)
        await ads.boost(token, { ...this.#metaPlan(boost, ready), hold: true }, (made) => {
          Object.assign(boost.made ?? {}, made);
        });
      const study = await ads.test(token, business, {
        name: `CMOKit test ${id}${first.experiment ? ` (${first.experiment.id})` : ''}`,
        start: first.start,
        end: first.end,
        cells: boosts.map((b, i) => ({
          name: b.piece ?? b.id,
          campaign: campaign(b).campaign,
          share: shares[i] ?? 0,
        })),
      });
      for (const boost of boosts) boost.test = { id, boosts: boosts.map((b) => b.id), study };
      for (const boost of boosts) {
        await ads.change(token, campaign(boost), { status: 'ACTIVE' });
        started.push(boost);
      }
      for (const boost of boosts) boost.status = 'running';
    } catch (error) {
      if (!(error instanceof MetaError)) throw error;
      // The test runs whole or not at all: any that started is paused again, so nothing spends.
      for (const boost of started)
        await ads.change(token, campaign(boost), { status: 'PAUSED' }).catch(() => undefined);
      for (const boost of boosts) {
        boost.status = 'failed';
        boost.failure = `Meta refused: ${error.message} The campaigns made for the test are paused, so nothing spends.`;
      }
    }
    for (const boost of boosts) this.#boostSaveAfter(boost);
    return { test: this.#testShown(id) };
  }

  /** A paid test's boosts, checked as ready to run as approved: all proposed, unexpired, on the setup they were proposed for. */
  async #testReady(id: string) {
    const { boosts, first } = this.#testBoosts(id);
    const waiting = boosts.find((b) => b.status !== 'proposed');
    if (waiting)
      throw new Refusal(`That test's boosts are ${waiting.status}, not waiting for approval.`);
    if (Date.parse(first.expires_at) <= this.#now()) {
      for (const boost of boosts) this.#boostSave({ ...boost, status: 'expired' });
      throw new Refusal(
        'That proposal expired. Propose the test again, so its numbers are read afresh.',
      );
    }
    const { pieces, ready } = await this.#paidSetup();
    const missing = pieces.find((p) => !p.ready && p.piece !== 'spend limit');
    const ads = this.#deps.meta;
    if (!ads || missing || ready?.account.id !== first.ad_account.id || !ready.account.business) {
      throw new Refusal(
        `The setup changed since the test was proposed${missing ? `: ${missing.piece}: ${missing.detail}` : ''}. Run setup_check, then propose it again.`,
      );
    }
    return { boosts, first, ready, ads, business: ready.account.business };
  }

  async #approve(person: string, id: string): Promise<{ boost: Boost }> {
    const boost = this.#boost(id);
    if (boost.change) return this.#changeApprove(person, boost);
    if (boost.status !== 'proposed')
      throw new Refusal(`That boost is ${boost.status}, not waiting for approval.`);
    if (Date.parse(boost.expires_at) <= this.#now()) {
      boost.status = 'expired';
      this.#boostSave(boost);
      throw new Refusal(
        'That proposal expired. Propose the boost again, so its numbers are read afresh.',
      );
    }
    const { pieces, ready } = await this.#paidSetup();
    const missing = pieces.find((p) => !p.ready && p.piece !== 'spend limit');
    if (missing || !ready || ready.account.id !== boost.ad_account.id) {
      throw new Refusal(
        `The setup changed since the boost was proposed${missing ? `: ${missing.piece}: ${missing.detail}` : ''}. Run setup_check, then propose it again.`,
      );
    }
    const ads = this.#deps.meta!;
    const { token, account } = ready;
    boost.approved_by = person;
    boost.approved_at = iso(this.#now());
    boost.made = {};
    try {
      // Meta reads the limit in the currency's smallest unit and takes it written in the currency itself.
      const limit = minor(boost.spend_limit.amount, boost.ad_account.currency);
      if (String(limit) !== account.spendCap)
        await ads.spendCap(token, account.id, boost.spend_limit.amount);
      await ads.boost(token, this.#metaPlan(boost, ready), (made) => {
        Object.assign(boost.made!, made);
      });
      boost.status = 'running';
    } catch (error) {
      if (!(error instanceof MetaError)) throw error;
      boost.status = 'failed';
      boost.failure = `Meta refused: ${error.message}${boost.made.campaign ? ' The campaign it made is paused, so it spends nothing.' : ''}`;
    }
    this.#boostSaveAfter(boost);
    return { boost };
  }

  /** A boost in Meta's own terms, for the brand's setup as it reads now. */
  #metaPlan(
    boost: Boost,
    ready: { account: MetaAdAccount; page: MetaPage & { instagram: { id: string } } },
  ): MetaBoostPlan {
    const { account, page } = ready;
    return {
      account: account.id,
      page: page.id,
      instagram: page.instagram.id,
      media: boost.post.id,
      name: `CMOKit boost ${boost.id}${boost.piece ? ` (${boost.piece})` : ''}`,
      budget: minor(boost.budget.amount, boost.ad_account.currency),
      per: boost.budget.per,
      start: boost.start,
      end: boost.end,
      audience: {
        countries: boost.audience.countries,
        place: boost.audience.place
          ? { address: boost.audience.place.address, radius_km: boost.audience.place.radius_km }
          : null,
        age_min: boost.audience.age_min,
        age_max: boost.audience.age_max,
        locales: boost.audience.languages.map((l) => l.key),
      },
      ...(boost.dsa ? { dsa: boost.dsa } : {}),
      special_ad_categories: boost.special_ad_categories,
      ...(boost.goal === 'visits' && boost.link ? { link: boost.link } : {}),
      ...(boost.goal === 'messages' ? { messages: true } : {}),
      ...(boost.partnership ? { code: boost.partnership.code } : {}),
    };
  }

  /** One boost, or a paid test's boosts, as CMOKit keeps them now, by id: what the card shows when seen again (ADR-0049). */
  async boostShow(id: string): Promise<{ boost: Boost } | { test: BoostTestShown }> {
    if (id.startsWith('t')) return { test: this.#testShown(id) };
    return { boost: this.#boost(id) };
  }

  /**
   * The brand's boosts, newest first, or a piece's, with the results of each running one read again
   * from Meta and kept with it, so the weekly review reads them with the piece's (PAID-06).
   */
  async boostResults(filter: { piece?: string } = {}): Promise<{ boosts: Boost[] }> {
    const boosts = this.#sql
      .all('SELECT record FROM boosts ORDER BY at DESC')
      .map((r) => JSON.parse(r.record as string) as Boost)
      .filter((b) => !filter.piece || b.piece === filter.piece);
    const running = boosts.filter(
      (b) => (b.status === 'running' || b.status === 'paused') && b.made?.ad,
    );
    if (running.length) {
      const { ads, token } = await this.#ads("read the boosts' results");
      for (const boost of running) {
        const results = {
          ...(await ads.results(token, boost.made!.ad!).catch(meta)),
          read_at: iso(this.#now()),
        };
        // The boost is read again after Meta answers, so a pause or change made meanwhile stays (ADR-0030).
        const row = this.#sql.all('SELECT record FROM boosts WHERE id = ?', boost.id)[0];
        if (!row) continue;
        const now = JSON.parse(row.record as string) as Boost;
        now.results = results;
        this.#boostSave(now);
        boosts[boosts.indexOf(boost)] = now;
      }
    }
    return { boosts };
  }

  /**
   * Pauses, restarts or stops a running boost, or changes its budget or end. Pausing, stopping, a lower
   * budget and an earlier end only lower spend, so they take effect at once. A restart, a higher budget or
   * a later end can raise it, so it waits on the boost card for the person's approval, as a proposal does.
   */
  async boostChange(
    person: string,
    id: string,
    input: BoostChangeInput,
  ): Promise<{ boost: Boost }> {
    return this.#exclusive(id, () => this.#change(person, id, input));
  }

  async #change(person: string, id: string, input: BoostChangeInput): Promise<{ boost: Boost }> {
    const boost = this.#boost(id);
    if (
      (boost.status !== 'running' && boost.status !== 'paused') ||
      !boost.made?.campaign ||
      !boost.made.ad_set
    ) {
      throw new Refusal(`That boost is ${boost.status}, so there is nothing running to change.`);
    }
    const now = this.#now();
    if (Date.parse(boost.end) <= now)
      throw new Refusal('That boost has ended. Propose a new one to run it again.');
    const action =
      input.action === undefined
        ? undefined
        : oneOf(input.action, ['pause', 'restart', 'stop'] as const, 'action');
    const asked = input.budget !== undefined || input.end !== undefined;
    if (action && asked)
      throw new Refusal(
        'Pause, restart or stop the boost, or change its budget or end: one at a time.',
      );
    if (!action && !asked)
      throw new Refusal(
        'Say what to change: pause, restart or stop the boost, or give a new budget or end.',
      );
    // One of a test's boosts is paused or stopped alone, but never given more to spend than the others (ADR-0090).
    if (boost.test && (action === 'restart' || asked))
      throw new Refusal(
        `${boost.id} is one of the paid test ${boost.test.id}'s boosts, which run alike. Pause or stop it, or propose the test again.`,
      );
    const made = { campaign: boost.made.campaign, ad_set: boost.made.ad_set };
    const { currency } = boost.ad_account;
    // A new ask replaces a change still waiting for approval.
    delete boost.change;

    if (action === 'restart') {
      if (boost.status !== 'paused') throw new Refusal('That boost is running, not paused.');
      return this.#changePropose(person, boost, { restart: true, most: boost.most });
    }
    if (action) {
      if (action === 'pause' && boost.status === 'paused')
        throw new Refusal('That boost is already paused.');
      const { ads, token } = await this.#ads('change the boost');
      await ads
        .change(token, made, { status: action === 'pause' ? 'PAUSED' : 'ARCHIVED' })
        .catch(meta);
      boost.status = action === 'pause' ? 'paused' : 'stopped';
      boost.changed = { by: person, at: iso(now) };
      this.#boostSaveAfter(boost);
      return { boost };
    }

    const budget = input.budget === undefined ? boost.budget.amount : Number(input.budget);
    if (!(budget > 0))
      throw new Refusal("Give the budget as an amount above zero, in the ad account's currency.");
    const end =
      input.end === undefined ? Date.parse(boost.end) : Date.parse(isoDate(text(input.end, 'end')));
    if (!(end > now + 3_600_000)) throw new Refusal('The end must be at least an hour from now.');
    const start = Date.parse(boost.start);
    // Meta's rule: a daily budget runs for more than a day.
    if (boost.budget.per === 'day' && !(end > start + DAY))
      throw new Refusal(
        'A daily budget needs more than a day between the start and the end. Give a later end.',
      );
    const most =
      boost.budget.per === 'day'
        ? round(budget * Math.ceil((end - start) / DAY), currency)
        : budget;
    const change = {
      ...(budget !== boost.budget.amount ? { budget } : {}),
      ...(end !== Date.parse(boost.end) ? { end: iso(end) } : {}),
    };
    if (!('budget' in change) && !('end' in change))
      throw new Refusal('That is the budget and end the boost already has.');
    if (budget > boost.budget.amount || end > Date.parse(boost.end))
      return this.#changePropose(person, boost, { ...change, most });

    const { ads, token } = await this.#ads('change the boost');
    await ads
      .change(token, made, {
        ...(change.budget !== undefined
          ? { budget: { amount: minor(change.budget, currency), per: boost.budget.per } }
          : {}),
        ...(change.end ? { end: change.end } : {}),
      })
      .catch(meta);
    Object.assign(boost, {
      budget: { ...boost.budget, amount: budget },
      end: iso(end),
      most,
      changed: { by: person, at: iso(now) },
    });
    this.#boostSaveAfter(boost);
    return { boost };
  }

  /** Keeps a change that can raise spend for the boost card to show with its Approve button. */
  #changePropose(
    person: string,
    boost: Boost,
    change: { restart?: true; budget?: number; end?: string; most: number },
  ): { boost: Boost } {
    const now = this.#now();
    boost.change = {
      ...change,
      proposed_by: person,
      proposed_at: iso(now),
      expires_at: iso(now + PROPOSAL_MS),
    };
    this.#boostSave(boost);
    return { boost };
  }

  /** Makes a change the person approved on the boost card, exactly as it shows. */
  async #changeApprove(person: string, boost: Boost): Promise<{ boost: Boost }> {
    const change = boost.change!;
    if (Date.parse(change.expires_at) <= this.#now()) {
      delete boost.change;
      this.#boostSave(boost);
      throw new Refusal('That change expired. Ask for it again, so it is read afresh.');
    }
    if (
      (boost.status !== 'running' && boost.status !== 'paused') ||
      !boost.made?.campaign ||
      !boost.made.ad_set
    ) {
      throw new Refusal(`That boost is ${boost.status}, so there is nothing running to change.`);
    }
    const { ads, token } = await this.#ads('change the boost');
    const { currency } = boost.ad_account;
    await ads
      .change(
        token,
        { campaign: boost.made.campaign, ad_set: boost.made.ad_set },
        {
          ...(change.restart ? { status: 'ACTIVE' as const } : {}),
          ...(change.budget !== undefined
            ? { budget: { amount: minor(change.budget, currency), per: boost.budget.per } }
            : {}),
          ...(change.end ? { end: change.end } : {}),
        },
      )
      .catch(meta);
    if (change.restart) boost.status = 'running';
    if (change.budget !== undefined) boost.budget = { ...boost.budget, amount: change.budget };
    if (change.end) boost.end = change.end;
    boost.most = change.most;
    boost.changed = { by: person, at: iso(this.#now()) };
    delete boost.change;
    this.#boostSaveAfter(boost);
    return { boost };
  }

  /** The Meta ads client and the brand's token, to do `what` with. */
  async #ads(what: string): Promise<{ ads: MetaAdsApp; token: string }> {
    const ads = this.#deps.meta;
    const row = this.#sql.all('SELECT sealed FROM connections WHERE vendor = ?', META)[0];
    if (!ads || !row) throw new Refusal(`Connect Meta ads again to ${what}.`);
    return { ads, token: await this.#deps.vault.open(row.sealed as string) };
  }

  /**
   * Finds the brand's approved pieces among the recent posts on its Instagram account, each by the
   * caption saved on it, and records each post found on its piece: posted, with its link, its media ID,
   * when it went up and its cover. A post found once is not found again, and a post whose caption
   * matches more than one piece is left for the person to say which. A Story is not among an account's
   * posts, so it is never found.
   */
  async postsFind(person: string): Promise<PostsFound> {
    const instagram = this.#deps.instagram;
    const row = this.#sql.all(
      'SELECT identifier, name, sealed FROM connections WHERE vendor = ?',
      INSTAGRAM,
    )[0];
    if (!instagram || !row)
      throw new Refusal(
        "Connect the brand's Instagram account first, so CMOKit can find what was posted.",
      );
    const all = await this.piecesList();
    const seen = new Set(
      all
        .flatMap((p) => p.posts.flatMap((post) => [post.media, post.url && shortcode(post.url)]))
        .filter(Boolean),
    );
    const candidates = all.filter(
      (p) =>
        (p.status === 'approved' || p.status === 'posted') &&
        p.kind !== 'story' &&
        p.platforms.includes('instagram') &&
        captionKey(p.handoff?.caption ?? ''),
    );
    const media = await instagram
      .recent(await this.#deps.vault.open(row.sealed as string), row.identifier as string)
      .catch(meta);
    const answer: PostsFound = {
      account: (row.name as string).replace(/^@/, ''),
      found: [],
      waiting: [],
      unclear: [],
    };
    const now = this.#now();
    for (const post of media.slice().reverse()) {
      if (!post.at || seen.has(post.id) || seen.has(shortcode(post.link))) continue;
      const matched = candidates.filter(
        (p) =>
          post.at >= p.created_at &&
          captionKey(post.caption).includes(captionKey(p.handoff!.caption!)),
      );
      if (matched.length > 1)
        answer.unclear.push({ link: post.link, pieces: matched.map((p) => p.id) });
      if (matched.length !== 1) continue;
      const piece = this.#piece(matched[0]!.id);
      const recorded = {
        url: post.link,
        media: post.id,
        ...(post.cover ? { cover: post.cover } : {}),
      };
      // A post marked done on the make card before CMOKit could find it gets its link now.
      const unlinked = piece.posts.find((p) => p.platform === 'instagram' && !p.url && !p.media);
      if (unlinked) Object.assign(unlinked, recorded, { at: post.at });
      else piece.posts.push({ platform: 'instagram', at: post.at, ...recorded });
      piece.status = 'posted';
      piece.made.post ??= iso(now);
      piece.updated_at = iso(now);
      this.#sql.all('UPDATE pieces SET record = ? WHERE id = ?', JSON.stringify(piece), piece.id);
      this.#sql.all(
        'INSERT INTO signals (piece, at, kind, person, data) VALUES (?, ?, ?, ?, ?)',
        piece.id,
        now,
        'posted',
        person,
        JSON.stringify({
          platform: 'instagram',
          posted_at: post.at,
          url: post.link,
          media: post.id,
          found: true,
        }),
      );
      answer.found.push({
        piece: piece.id,
        link: post.link,
        cover: post.cover,
        at: post.at,
        kind: post.kind,
      });
    }
    for (const p of candidates) {
      const piece = this.#piece(p.id);
      if (!piece.posts.some((post) => post.platform === 'instagram' && post.url))
        answer.waiting.push({ piece: piece.id, caption: piece.handoff!.caption! });
    }
    return answer;
  }

  /** One of the brand's Instagram posts, by its link or media ID, as the brand's Instagram connection reads it. */
  async #post(post: string): Promise<{ id: string; link: string; caption: string; kind: string }> {
    const instagram = this.#deps.instagram;
    const row = this.#sql.all(
      'SELECT identifier, sealed FROM connections WHERE vendor = ?',
      INSTAGRAM,
    )[0];
    if (!instagram || !row)
      throw new Refusal(
        "Connect the brand's Instagram account first, so CMOKit can find the post.",
      );
    if (!post.trim()) throw new Refusal('Give the post to boost: its Instagram link.');
    const found = await instagram
      .post(
        await this.#deps.vault.open(row.sealed as string),
        row.identifier as string,
        post.trim(),
      )
      .catch(meta);
    if (!found)
      throw new Refusal(
        "That post is not among the brand's recent Instagram posts. Give its link as Instagram shows it.",
      );
    return found;
  }

  #boost(id: string): Boost {
    const row = this.#sql.all('SELECT record FROM boosts WHERE id = ?', id)[0];
    if (!row) throw new Refusal(`There is no boost ${id || '(no id given)'}.`);
    return JSON.parse(row.record as string) as Boost;
  }

  /**
   * Runs an approval or change of one boost, refusing a second while the first waits on Meta, so a
   * double approval cannot make two campaigns (ADR-0030).
   */
  async #exclusive<T>(id: string, run: () => Promise<T>): Promise<T> {
    if (this.#busy.has(id))
      throw new Refusal(
        'That boost is being changed at Meta right now. Read it again in a moment.',
      );
    this.#busy.add(id);
    try {
      return await run();
    } finally {
      this.#busy.delete(id);
    }
  }

  /** Saves a boost after a call to Meta, keeping the results boost_results read meanwhile (ADR-0030). */
  #boostSaveAfter(boost: Boost): void {
    const row = this.#sql.all('SELECT record FROM boosts WHERE id = ?', boost.id)[0];
    const results = row ? (JSON.parse(row.record as string) as Boost).results : undefined;
    if (results) boost.results = results;
    this.#boostSave(boost);
  }

  #boostSave(boost: Boost): void {
    this.#sql.all(
      'INSERT INTO boosts (id, at, record) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET record = excluded.record',
      boost.id,
      Date.parse(boost.proposed_at),
      JSON.stringify(boost),
    );
  }

  /**
   * Revokes at Meta the portfolio tokens of the connections named, so a disconnected or erased brand's
   * tokens stop working there too. A token two connections share is revoked only when both go. Meta's
   * refusal, or Meta being out of reach, never stops the disconnect: it is logged, and the token is
   * forgotten here all the same.
   */
  async #revokeAtMeta(vendors: (typeof INSTAGRAM | typeof META)[]): Promise<void> {
    const apps = { [INSTAGRAM]: this.#deps.instagram, [META]: this.#deps.meta };
    const failed = (error: unknown) => {
      console.error("Revoking a brand's token at Meta failed:", error);
    };
    const tokens = new Map<string, string>();
    for (const row of this.#sql.all(
      'SELECT vendor, sealed FROM connections WHERE vendor IN (?, ?)',
      INSTAGRAM,
      META,
    )) {
      const token = await this.#deps.vault.open(row.sealed as string).catch(failed);
      if (token) tokens.set(row.vendor as string, token);
    }
    const kept = new Set(
      [...tokens]
        .filter(([vendor]) => !vendors.includes(vendor as typeof INSTAGRAM))
        .map(([, token]) => token),
    );
    for (const vendor of vendors) {
      const token = tokens.get(vendor);
      const app = apps[vendor];
      if (!token || !app?.revoke || kept.has(token)) continue;
      kept.add(token);
      await app.revoke(token).catch(failed);
    }
  }

  /** Forgets the brand's Meta ad accounts and their token, after revoking it at Meta. The ad accounts at Meta are unchanged. */
  async metaDisconnect(): Promise<void> {
    await this.#revokeAtMeta([META]);
    this.#sql.all('DELETE FROM connections WHERE vendor = ?', META);
    this.#sql.all('DELETE FROM settings WHERE name = ?', 'meta_ad_accounts');
  }

  // The brand's Instagram messages (ADR-0062), read live from Meta through the Page its account is linked
  // to. CMOKit keeps none of their messages: only the replies drafted for them, until each is sent. A
  // reply goes out only when a person taps Send on it on the messages card, within Instagram's 24 hours
  // of their last message, and never automatically.

  /** The brand's recent Instagram conversations, newest first, each with its latest messages and any reply drafted. */
  async messagesRead(): Promise<Inbox> {
    const { instagram, page, account, handle } = await this.#messaging();
    return this.#inbox(
      handle,
      account,
      await instagram.threads(page, account).catch(messagesRefused),
    );
  }

  /**
   * Keeps the replies drafted for some of the brand's conversations, each by its conversation's ID, and
   * answers the inbox with them. Each answers the newest message from them as it stands now, so a draft
   * goes stale when they write again. Nothing is sent.
   */
  async messagesShow(
    person: string,
    drafts: { conversation?: unknown; text?: unknown }[] = [],
  ): Promise<Inbox> {
    const { instagram, page, account, handle } = await this.#messaging();
    const threads = await instagram.threads(page, account).catch(messagesRefused);
    for (const draft of drafts) {
      const conversation = typeof draft.conversation === 'string' ? draft.conversation : '';
      const thread = threads.find((t) => t.id === conversation);
      if (!thread)
        throw new Refusal(
          `There is no conversation ${conversation || '(no id given)'} among the brand's recent Instagram messages.`,
        );
      const theirs = thread.messages.find((m) => m.from !== account);
      if (!theirs)
        throw new Refusal(
          `@${thread.with.username} has not written to the brand, so there is nothing to answer.`,
        );
      const text = replyText(draft.text);
      this.#sql.all(
        `INSERT INTO message_drafts (conversation, answers, text, saved_by, saved_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (conversation) DO UPDATE SET answers = excluded.answers, text = excluded.text, saved_by = excluded.saved_by, saved_at = excluded.saved_at`,
        thread.id,
        theirs.id,
        text,
        person,
        this.#now(),
      );
    }
    return this.#inbox(handle, account, threads);
  }

  /**
   * Sends a reply in one of the brand's conversations, as the person tapped Send on it on the messages
   * card. It answers the message `answers` names: when they wrote again since, when the brand already
   * answered, or when Instagram's 24 hours have passed, nothing is sent.
   */
  async messageSend(
    person: string,
    input: { conversation?: unknown; text?: unknown; answers?: unknown },
  ): Promise<{ sent: { to: string }; inbox: Inbox }> {
    const { instagram, page, account, handle } = await this.#messaging();
    const conversation = typeof input.conversation === 'string' ? input.conversation : '';
    if (!conversation) throw new Refusal('Name the conversation to answer.');
    const text = replyText(input.text);
    const thread = await instagram.thread(page, account, conversation).catch(messagesRefused);
    const who = `@${thread.with.username}`;
    const theirs = thread.messages.find((m) => m.from !== account);
    if (!theirs || !thread.with.id)
      throw new Refusal(
        `${who} has not written to the brand, so there is nothing to answer. Nothing was sent.`,
      );
    if (thread.messages[0]?.from === account)
      throw new Refusal(`The brand already answered ${who}'s last message. Nothing was sent.`);
    if (theirs.id !== input.answers)
      throw new Refusal(
        `${who} wrote again since this reply was drafted. Read it first: nothing was sent.`,
      );
    if (this.#now() >= Date.parse(theirs.at) + REPLY_WINDOW_MS) {
      throw new Refusal(
        `The reply window closed: Instagram lets CMOKit reply only within 24 hours of ${who}'s last message. Nothing was sent.`,
      );
    }
    const id = await instagram.reply(page, thread.with.id, text).catch(messagesRefused);
    this.#sql.all(
      'INSERT OR REPLACE INTO messages_sent (message, conversation, sent_by, sent_at) VALUES (?, ?, ?, ?)',
      id,
      conversation,
      person,
      this.#now(),
    );
    this.#sql.all('DELETE FROM message_drafts WHERE conversation = ?', conversation);
    // Meta may list the conversation before it shows the reply, so the answer shows it already.
    const threads = await instagram.threads(page, account).catch(messagesRefused);
    const listed = threads.find((t) => t.id === conversation);
    if (listed && listed.messages[0]?.from !== account)
      listed.messages.unshift({ id, from: account, text, at: iso(this.#now()) });
    return { sent: { to: thread.with.username }, inbox: this.#inbox(handle, account, threads) };
  }

  /** What reading the brand's messages needs: Meta's app, the brand's Page with its token, and its account's ID and handle. */
  async #messaging(): Promise<{
    instagram: InstagramApp;
    page: InstagramPage;
    account: string;
    handle: string;
  }> {
    const instagram = this.#deps.instagram;
    const row = this.#sql.all(
      'SELECT identifier, name FROM connections WHERE vendor = ?',
      INSTAGRAM,
    )[0];
    if (!instagram || !row)
      throw new Refusal(
        "Connect the brand's Instagram account first, so CMOKit can read its messages.",
      );
    const kept = this.#sql.all(
      'SELECT identifier, name, sealed FROM connections WHERE vendor = ?',
      MESSAGES,
    )[0];
    if (!kept)
      throw new Refusal(
        "Disconnect Instagram on the setup card, then connect it again, so CMOKit can read the brand's messages.",
      );
    const page = {
      id: kept.identifier as string,
      name: kept.name as string,
      token: await this.#deps.vault.open(kept.sealed as string),
    };
    return {
      instagram,
      page,
      account: row.identifier as string,
      handle: (row.name as string).replace(/^@/, ''),
    };
  }

  /** The inbox as the messages card shows it, from Meta's conversations, the drafts kept and who sent each reply. */
  #inbox(handle: string, account: string, threads: DirectThread[]): Inbox {
    const drafts = new Map(
      this.#sql
        .all('SELECT conversation, answers, text, saved_at FROM message_drafts')
        .map((row) => [row.conversation as string, row]),
    );
    const senders = new Map(
      this.#sql
        .all('SELECT message, sent_by FROM messages_sent')
        .map((row) => [String(row.message), String(row.sent_by)]),
    );
    const now = this.#now();
    return {
      account: handle,
      threads: threads
        .filter((t) => t.with.id && t.messages.length)
        .map((t) => {
          const theirs = t.messages.find((m) => m.from !== account);
          const closes = theirs ? Date.parse(theirs.at) + REPLY_WINDOW_MS : NaN;
          const state: InboxThread['state'] =
            t.messages[0]!.from === account || !theirs
              ? 'replied'
              : now < closes
                ? 'new'
                : 'closed';
          const kept = drafts.get(t.id);
          return {
            id: t.id,
            with: t.with.username,
            state,
            closes: Number.isNaN(closes) ? null : iso(closes),
            answers: theirs?.id ?? null,
            messages: t.messages
              .slice()
              .reverse()
              .map((m) => {
                const by = m.from === account ? senders.get(m.id) : undefined;
                return {
                  from: m.from === account ? ('brand' as const) : ('them' as const),
                  text: m.text,
                  at: m.at,
                  ...(by === undefined ? {} : { by }),
                };
              }),
            draft: kept
              ? {
                  text: kept.text as string,
                  saved: iso(kept.saved_at as number),
                  stale: state === 'replied' || kept.answers !== theirs?.id,
                }
              : null,
            link: `https://ig.me/m/${encodeURIComponent(t.with.username)}`,
          };
        }),
    };
  }

  /** The brand's own Instagram account, if it connected one. */
  async instagramAccount(): Promise<InstagramAccount | null> {
    const row = this.#sql.all('SELECT name FROM connections WHERE vendor = ?', INSTAGRAM)[0];
    if (!row) return null;
    const counted = this.#setting('instagram_counted');
    return {
      username: (row.name as string).replace(/^@/, ''),
      counted: counted ? JSON.parse(counted) : null,
    };
  }

  /**
   * Reads the comments on the brand's recent Reels. A comment that carries a person's code ties the
   * commenter's handle to that person, unless either is tied already: the first proof stands. Then each
   * tied person is counted for the Reels their handle commented on.
   */
  async instagramCount(): Promise<{ reels: number; people: number }> {
    const instagram = this.#deps.instagram;
    const row = this.#sql.all(
      'SELECT identifier, sealed FROM connections WHERE vendor = ?',
      INSTAGRAM,
    )[0];
    if (!instagram || !row) throw new Refusal("Connect the brand's Instagram account first.");
    const token = await this.#deps.vault.open(row.sealed as string);
    const { reels, comments } = await instagram
      .reelComments(token, row.identifier as string)
      .catch((error) => {
        if (error instanceof MetaError)
          throw new Refusal(`Instagram could not be read: ${error.message}`);
        throw error;
      });

    const codes = new Set(
      this.#sql
        .all('SELECT code FROM waitlist WHERE instagram_id IS NULL')
        .map((r) => r.code as string),
    );
    for (const { username, text } of comments) {
      const code = text.match(/[A-Za-z0-9]+/g)?.find((word) => codes.has(word));
      if (!code) continue;
      if (
        this.#sql.all(
          'SELECT 1 FROM waitlist WHERE instagram = ? AND instagram_id IS NOT NULL',
          username,
        ).length > 0
      )
        continue;
      // instagram_id marks a proved handle; a commenter has no ID CMOKit can read, so it holds the handle.
      this.#sql.all(
        'UPDATE waitlist SET instagram = ?, instagram_id = ? WHERE code = ?',
        username,
        username,
        code,
      );
      codes.delete(code);
    }

    const per = new Map<string, Set<string>>();
    for (const { reel, username } of comments)
      per.set(username, (per.get(username) ?? new Set()).add(reel));
    this.#sql.all('UPDATE waitlist SET engaged = NULL');
    let people = 0;
    for (const [username, commented] of per) {
      people += this.#sql.all(
        'UPDATE waitlist SET engaged = ? WHERE instagram = ? AND instagram_id IS NOT NULL RETURNING 1',
        commented.size,
        username,
      ).length;
    }
    this.#set('instagram_counted', JSON.stringify({ at: iso(this.#now()), reels, people }));
    return { reels, people };
  }

  // The funnel (ADR-0050): visits to the brand's pages, then the waitlist's stages, per page and source.

  /** Counts one opening of a page on one of the brand's sites. Nothing about who opened it is kept. */
  async funnelVisit(page: string, source: Record<string, string> = {}): Promise<void> {
    await this.#visits.add({ day: new Date(this.#now()).toISOString().slice(0, 10), page, source });
  }

  /**
   * Visits, joins, proved handles and activations from the first day to the last, both included, for
   * each page and source. A join counts on the day it happened; its proof and activation count whenever
   * they happened, so a period's people are followed to where they are now.
   */
  async funnelRead(range: { from: string; to: string }): Promise<Funnel> {
    const from = isoDate(range.from).slice(0, 10);
    const to = isoDate(range.to).slice(0, 10);
    if (from > to) throw new Refusal('The first day comes after the last.');
    const rows = new Map<string, FunnelRow>();
    const row = (page: string, source: Record<string, string>) => {
      const key = `${page} ${sourceKey(source)}`;
      let found = rows.get(key);
      if (!found)
        rows.set(
          key,
          (found = {
            page,
            source,
            visits: 0,
            joined: 0,
            proved: 0,
            activated: 0,
            join_rate: null,
          }),
        );
      return found;
    };
    for (const count of await this.#visits.counts(from, to))
      row(count.page, count.source).visits += count.visits;
    const start = Date.parse(`${from}T00:00:00Z`);
    const end = Date.parse(`${to}T00:00:00Z`) + DAY;
    for (const person of this.#sql.all(
      'SELECT page, source, instagram_id, activated_at FROM waitlist WHERE joined_at >= ? AND joined_at < ?',
      start,
      end,
    )) {
      const found = row(
        (person.page as string | null) ?? '',
        person.source ? (JSON.parse(person.source as string) as Record<string, string>) : {},
      );
      found.joined += 1;
      if (person.instagram_id !== null) found.proved += 1;
      if (person.activated_at !== null) found.activated += 1;
    }
    const totals = {
      visits: 0,
      joined: 0,
      proved: 0,
      activated: 0,
      join_rate: null as number | null,
    };
    for (const r of rows.values()) {
      r.join_rate = rate(r.joined, r.visits);
      totals.visits += r.visits;
      totals.joined += r.joined;
      totals.proved += r.proved;
      totals.activated += r.activated;
    }
    totals.join_rate = rate(totals.joined, totals.visits);
    return {
      from,
      to,
      counting_since: await this.#visits.since(),
      totals,
      rows: [...rows.values()].sort((a, b) => b.visits - a.visits || b.joined - a.joined),
    };
  }

  // Export and closing (ADR-0030).

  async exportAll(): Promise<{ json: string; markdown: string }> {
    const { version, context } = await this.brandRead();
    const pieces = await this.piecesList();
    const history = await this.brandHistory();
    const { tables } = await this.backup();
    const record = {
      ...readableRecords(tables),
      visits: await this.#visits.counts('0000-01-01', '9999-12-31'),
    };
    const experiments = (await this.experimentsList()).experiments;
    const lines = [`# Brand context, version ${version}`, ''];
    for (const section of SECTIONS) {
      if (context.sections[section])
        lines.push(`## ${section}`, '', context.sections[section]!, '');
    }
    lines.push(
      '## offers',
      '',
      ...context.offers.map(
        (o) =>
          `- **${o.name}** (\`${o.id}\`, ${o.pattern})${o.destination ? `: ${o.destination}` : ''}`,
      ),
      '',
    );
    lines.push(
      '# History',
      '',
      ...history.map((v) => `- Version ${v.version}, ${v.at}, by ${v.approved_by}: ${v.reason}`),
      '',
    );
    lines.push(
      '# Pieces',
      '',
      ...pieces.map((p) => `- ${p.id}: ${p.week}, ${p.offer}, ${p.format} ${p.kind}, ${p.status}`),
      '',
    );
    lines.push(
      '# Experiments',
      '',
      ...experiments.map(
        (e) =>
          `- ${e.id} (${e.status}): ${e.hypothesis}${e.next ? ` Decided: ${e.next.decision}, ${e.next.why}` : ''}`,
      ),
      '',
    );
    return { json: JSON.stringify(record, null, 2), markdown: lines.join('\n') };
  }

  /**
   * Every row of every table the object keeps, as stored, with the schema version they are at, for the
   * nightly backup (NFR-07). Credentials stay sealed as they are kept (HST-04).
   */
  async backup(): Promise<StoreBackup> {
    const tables: StoreBackup['tables'] = {};
    for (const name of storeTables(this.#sql)) {
      tables[name] = this.#sql.all(`SELECT * FROM "${name}"`).map((row) => ({ ...row }));
    }
    return { version: schemaVersion(this.#sql), tables };
  }

  /**
   * Replaces everything the object holds with a nightly copy (NFR-07): every table is dropped, made
   * again at the copy's schema version, filled with its rows, then brought to the latest version, all
   * in one transaction, so a copy the store can't hold leaves it as it was. A table the copy holds that
   * its version's migrations don't make, as an older store's visit counts were made outside them, is
   * filled once the later migration that makes it has run. Credentials come back sealed as they were
   * copied.
   */
  async restore(copy: StoreBackup): Promise<{ rows: Record<string, number> }> {
    if (!Number.isInteger(copy.version) || copy.version < 0 || copy.version > MIGRATIONS.length) {
      throw new Refusal(
        `The copy is at schema version ${copy.version}, which this code doesn't know.`,
      );
    }
    const rows: Record<string, number> = {};
    this.#sql.transaction(() => {
      for (const name of storeTables(this.#sql)) this.#sql.all(`DROP TABLE "${name}"`);
      schemaVersion(this.#sql);
      for (const migration of MIGRATIONS.slice(0, copy.version))
        applyMigration(this.#sql, migration, this.#now);
      const waiting = new Map(
        Object.entries(copy.tables).filter(([table]) => table !== 'migrations'),
      );
      fillTables(this.#sql, waiting, rows);
      for (const migration of MIGRATIONS.slice(copy.version)) {
        applyMigration(this.#sql, migration, this.#now);
        fillTables(this.#sql, waiting, rows);
      }
      if (waiting.size) {
        throw new Refusal(
          `The copy holds ${[...waiting.keys()].join(', ')}, which no version of a brand's records keeps.`,
        );
      }
    });
    return { rows };
  }

  /**
   * Does again, after a restore, what deleting accounts did to this brand since the copy (ADR-0053):
   * each deleted person leaves it, and waitlist entries whose address or Instagram account hashes to
   * one of `forgotten` go. Safe to repeat.
   */
  async forgetAgain(people: string[], forgotten: string[]): Promise<void> {
    for (const person of people) if (await this.isUser(person)) await this.leave(person);
    if (!forgotten.length) return;
    const gone = new Set(forgotten);
    for (const row of this.#sql.all('SELECT email, instagram_user FROM waitlist')) {
      const email = row.email as string | null;
      const instagram = row.instagram_user as string | null;
      if (email && gone.has(await forgottenHash('email', email)))
        this.#sql.all('DELETE FROM waitlist WHERE email = ?', email);
      if (instagram && gone.has(await forgottenHash('instagram', instagram)))
        this.#sql.all('DELETE FROM waitlist WHERE instagram_user = ?', instagram);
    }
  }

  /**
   * A copy of the brand for recording its cards on CI's local stack (ADR-0058): its brand context,
   * pieces, plans and results as stored, and none of its people's records. Waitlist entries keep their
   * times, sources and referrals under made-up addresses, so counts read true, and each connection is
   * its service and display name alone. It changes nothing.
   */
  async snapshot(): Promise<BrandCopy> {
    const { version, tables } = await this.backup();
    const kept: StoreBackup['tables'] = {};
    for (const table of COPIED) if (tables[table]) kept[table] = tables[table];
    kept.settings = (tables.settings ?? []).filter((row) =>
      COPIED_SETTINGS.includes(row.name as string),
    );
    const waitlist = tables.waitlist ?? [];
    const codes = new Map(waitlist.map((row, i) => [row.code as string, `joined${i + 1}`]));
    kept.waitlist = waitlist.map((row, i) => ({
      email: `joined${i + 1}@example.com`,
      shown: `joined${i + 1}@example.com`,
      code: `joined${i + 1}`,
      referred_by: row.referred_by ? (codes.get(row.referred_by as string) ?? null) : null,
      joined_at: row.joined_at ?? null,
      activated_at: row.activated_at ?? null,
      declined_at: row.declined_at ?? null,
      source: row.source ?? null,
      engaged: row.engaged ?? null,
    }));
    const connected = (tables.connections ?? []).map((row) => ({
      vendor: row.vendor as string,
      name: row.name as string,
    }));
    return { version, tables: kept, connected };
  }

  /**
   * Puts a recorded clip on the beat whose screen option asked for its moment, or holds this piece's
   * earlier recording of it (ADR-0058): the option's media becomes the new clip's link, saved as a media
   * signal by the recording run, so the change is in the piece's history and its video shows as made from
   * an older clip. Only this piece's option changes; another piece that links the earlier recording keeps
   * it. Answers the piece, and the earlier recording once no piece links it, so it can go.
   */
  async pieceClip(
    by: string,
    id: string,
    beat: number,
    moment: string,
    link: string,
  ): Promise<{ piece: Piece; replaced: string | null }> {
    const piece = this.#piece(id);
    const found = piece.beats.find((b) => b.beat === beat);
    const option = found?.options.find(
      (o) =>
        o.source === 'screen' &&
        o.state !== 'dropped' &&
        (o.media === `moment: ${moment}` ||
          o.media === link ||
          recordingOf(o.media, id, beat, moment)),
    );
    if (!found || !option)
      throw new Refusal(
        `Beat ${beat} of piece ${id} has no screen option for the moment ${moment}.`,
      );
    if (option.media === link) return { piece, replaced: null };
    const before = option.media.startsWith('moment: ') ? null : option.media;
    const options = found.options.map((o) =>
      o === option ? { ...o, media: link, watched: false } : o,
    );
    const saved = await this.pieceSave(by, { id, signal: 'media', beats: [{ beat, options }] });
    return { piece: saved, replaced: this.#unused(before) };
  }

  // Which copy of a card is the newest (ADR-0049): an older copy in the chat says it was replaced.

  /**
   * Records that Claude showed a card of this subject, such as one piece's brief, and answers when, later
   * than any copy shown before it.
   */
  async cardShown(subject: string): Promise<number> {
    const before = await this.cardLatest(subject);
    const at = Math.max(this.#now(), (before ?? 0) + 1);
    this.#sql.all('INSERT OR REPLACE INTO cards_shown (subject, at) VALUES (?, ?)', subject, at);
    return at;
  }

  /** When Claude last showed a card of this subject, or null if it never has. */
  async cardLatest(subject: string): Promise<number | null> {
    const row = this.#sql.all('SELECT at FROM cards_shown WHERE subject = ?', subject)[0];
    return row ? Number(row.at) : null;
  }

  /**
   * Spends a card's tap address by its id (ADR-0089): true the first time, false when it was spent
   * before. An address is kept until it lapses (until, in seconds since 1970), then forgotten, since a
   * lapsed one is refused anyway.
   */
  async tapSpend(id: string, until: number): Promise<boolean> {
    this.#sql.all('DELETE FROM taps_spent WHERE until * 1000 < ?', this.#now());
    if (this.#sql.all('SELECT 1 FROM taps_spent WHERE id = ?', id).length) return false;
    this.#sql.all('INSERT INTO taps_spent (id, until) VALUES (?, ?)', id, until);
    return true;
  }

  // A card's taps by their keys (ADR-0081): a tap that arrives twice, at CMOKit and through Claude, is
  // applied once, and the second gets the first one's answer.

  /**
   * Starts a person's card call under its key: new, the first time; running, while that first call has
   * no answer yet; or done, with the answer it gave. A key that came with another tool is a new call.
   * Keys older than a tap's address are forgotten.
   */
  async cardCallBegin(
    person: string,
    key: string,
    tool: string,
  ): Promise<{ state: 'new' | 'running' } | { state: 'done'; answer: unknown }> {
    this.#sql.all('DELETE FROM card_calls WHERE at < ?', this.#now() - CARD_CALL_MS);
    const row = this.#sql.all(
      'SELECT tool, answer FROM card_calls WHERE person = ? AND key = ?',
      person,
      key,
    )[0];
    if (row && row.tool === tool)
      return row.answer === null
        ? { state: 'running' }
        : { state: 'done', answer: JSON.parse(String(row.answer)) };
    this.#sql.all(
      'INSERT OR REPLACE INTO card_calls (person, key, tool, answer, at) VALUES (?, ?, ?, NULL, ?)',
      person,
      key,
      tool,
      this.#now(),
    );
    return { state: 'new' };
  }

  /** Keeps the answer a person's card call gave, for the same tap made again. */
  async cardCallDone(person: string, key: string, answer: unknown): Promise<void> {
    this.#sql.all(
      'UPDATE card_calls SET answer = ? WHERE person = ? AND key = ?',
      JSON.stringify(answer),
      person,
      key,
    );
  }

  /** Forgets a card call that saved nothing, so the same tap made again runs. */
  async cardCallForget(person: string, key: string): Promise<void> {
    this.#sql.all('DELETE FROM card_calls WHERE person = ? AND key = ?', person, key);
  }

  // The card trace (ADR-0049): what CMOKit saw of the brand's cards, hop by hop, to find where a tap stops.

  /** Keeps one row of the card trace, and only the latest TRACE_ROWS. */
  async traceAdd(row: Omit<TraceRow, 'at'>): Promise<void> {
    this.#sql.all(
      'INSERT INTO card_trace (at, source, event, fields) VALUES (?, ?, ?, ?)',
      this.#now(),
      row.source,
      row.event,
      JSON.stringify(row.fields),
    );
    this.#sql.all(
      'DELETE FROM card_trace WHERE id <= (SELECT MAX(id) FROM card_trace) - ?',
      TRACE_ROWS,
    );
  }

  /** The card trace's latest rows, oldest first, from a time on when given. */
  async traceRead(filter: { since?: string; limit?: number } = {}): Promise<TraceRow[]> {
    const since = filter.since ? Date.parse(filter.since) : 0;
    if (Number.isNaN(since))
      throw new Refusal(
        'Give the time to read from as an ISO date and time, such as 2026-01-01T09:00:00Z.',
      );
    const limit = Math.min(Math.max(Math.floor(filter.limit ?? 100), 1), TRACE_ROWS);
    return this.#sql
      .all(
        'SELECT at, source, event, fields FROM card_trace WHERE at >= ? ORDER BY id DESC LIMIT ?',
        since,
        limit,
      )
      .reverse()
      .map((r) => ({
        at: iso(r.at as number),
        source: r.source as TraceSource,
        event: r.event as string,
        fields: JSON.parse(r.fields as string) as TraceRow['fields'],
      }));
  }

  /**
   * Deletes everything the customer's object holds, after revoking its Meta tokens at Meta: every row
   * of every table, a table added later too, but the record of which schema changes it has had, so the
   * emptied store still opens at the latest version (HST-13, ADR-0053).
   */
  async erase(): Promise<void> {
    await this.#revokeAtMeta([INSTAGRAM, META]);
    for (const name of storeTables(this.#sql)) {
      if (name !== 'migrations') this.#sql.all(`DELETE FROM "${name}"`);
    }
  }

  /**
   * What deleting a person's account does to one of their brands (ADR-0053): a brand whose only user
   * they are is erased whole; from a brand that has other users, only what is theirs alone goes, their
   * pending invites with it.
   * erased says which. Safe to repeat.
   */
  async leave(person: string): Promise<{ erased: boolean }> {
    const others = this.#sql.all('SELECT 1 FROM users WHERE person <> ?', person).length > 0;
    if (!others) {
      await this.erase();
      return { erased: true };
    }
    for (const table of ['users', 'terms', 'claude', 'links'])
      this.#sql.all(`DELETE FROM ${table} WHERE person = ?`, person);
    this.#sql.all('DELETE FROM instagram_starts WHERE subject = ?', person);
    // An invite from someone no longer on the brand lets no one in (HST-21).
    this.#sql.all('DELETE FROM invites WHERE invited_by = ?', person);
    return { erased: false };
  }
}

/**
 * How a deletion record names an address or Instagram account a deleted person was forgotten by on a
 * waitlist, so the record holds neither (ADR-0053).
 */
export function forgottenHash(kind: 'email' | 'instagram', value: string): Promise<string> {
  return hash(`${kind}:${kind === 'email' ? value.trim().toLowerCase() : value}`);
}

/** A site address as its https origin, as https://example.com, from what a person typed. */
function siteOrigin(site: string): string {
  const typed = /^[a-z][a-z0-9+.-]*:\/\//i.test(site) ? site : `https://${site}`;
  if (!URL.canParse(typed)) throw new Refusal(`${site} is not a site address.`);
  const url = new URL(typed);
  if (url.protocol !== 'https:' || url.username || url.password)
    throw new Refusal(`${site} must be an https address.`);
  return url.origin;
}

/** An audience's targeting, checked: countries or a place, not both, ages from 18 to 65, and languages by name. */
function targeting(input: Targeting): Targeting {
  const countries = (input.countries ?? []).map((c) => String(c).toUpperCase());
  if (countries.some((c) => !/^[A-Z]{2}$/.test(c)))
    throw new Refusal("Give the audience's countries as two-letter codes, such as US.");
  const place = input.place;
  if (countries.length && place)
    throw new Refusal('Aim the audience at countries or at a place, not both.');
  if (!countries.length && !place)
    throw new Refusal("Give the audience's countries, or a place and the distance around it.");
  let near: Place | undefined;
  if (place) {
    const country = String(place.country ?? '').toUpperCase();
    const radius = Number(place.radius_km);
    if (!String(place.address ?? '').trim())
      throw new Refusal(
        'Give the place as a street address, such as 1 Main St, Hudson, NY, US. Meta takes no PO box alone.',
      );
    if (!/^[A-Z]{2}$/.test(country))
      throw new Refusal("Give the place's country as a two-letter code, such as US.");
    // Meta's range for a radius around an address.
    if (!(radius >= 1 && radius <= 80))
      throw new Refusal('The distance around a place runs from 1 to 80 km.');
    near = { address: String(place.address).trim(), country, radius_km: radius };
  }
  const ageMin = input.age_min ?? 18;
  const ageMax = input.age_max ?? 65;
  if (!(
    Number.isInteger(ageMin) &&
    Number.isInteger(ageMax) &&
    ageMin >= 18 &&
    ageMax <= 65 &&
    ageMin <= ageMax
  )) {
    throw new Refusal('Ages run from 18 to 65, where 65 means 65 and over.');
  }
  const languages = (input.languages ?? []).map((l) => String(l).trim()).filter(Boolean);
  if (languages.length > 50) throw new Refusal('An audience takes at most 50 languages.');
  return {
    ...(countries.length ? { countries } : {}),
    ...(near ? { place: near } : {}),
    age_min: ageMin,
    age_max: ageMax,
    ...(languages.length ? { languages } : {}),
  };
}

function offers(list: Offer[]): Offer[] {
  const seen = new Set<string>();
  return list.map((offer) => {
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(offer.id ?? ''))
      throw new Refusal(
        `Offer id ${offer.id} must be lower-case letters, digits and hyphens; it is the campaign on every tracked link.`,
      );
    if (seen.has(offer.id)) throw new Refusal(`Offer id ${offer.id} appears twice.`);
    seen.add(offer.id);
    if (!offer.name?.trim()) throw new Refusal(`Offer ${offer.id} needs a name.`);
    if (offer.destination) {
      const problem = destinationProblem(offer.destination);
      if (problem) throw new Refusal(`Offer ${offer.id}'s destination ${problem}.`);
    }
    return {
      id: offer.id,
      name: offer.name.trim(),
      pattern: oneOf(offer.pattern, PATTERNS, 'pattern'),
      ...(offer.destination ? { destination: offer.destination } : {}),
      ...(offer.aliases?.length ? { aliases: offer.aliases } : {}),
      ...(offer.promote === false ? { promote: false } : {}),
      ...(offer.notes ? { notes: offer.notes } : {}),
      ...(offer.goal ? { goal: goal(offer.id, offer.goal) } : {}),
    };
  });
}

function goal(offer: string, given: Goal): Goal {
  const result = oneOf(given.result, GOAL_RESULTS, `Offer ${offer}'s goal result`);
  if (
    given.target !== undefined &&
    !(typeof given.target === 'number' && Number.isFinite(given.target) && given.target > 0)
  ) {
    throw new Refusal(`Offer ${offer}'s goal target must be a number above zero.`);
  }
  if (given.by !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(given.by))
    throw new Refusal(`Offer ${offer}'s goal date must be YYYY-MM-DD.`);
  if (given.by !== undefined) isoDate(given.by);
  return {
    result,
    ...(given.target !== undefined ? { target: given.target } : {}),
    ...(given.by !== undefined ? { by: given.by } : {}),
  };
}

function options(given: ExperimentInput['options']): Experiment['options'] {
  if (given === undefined) return [];
  if (!Array.isArray(given))
    throw new Refusal(
      'options must be a list, each with its option and the reason it was passed over.',
    );
  return given.map((o) => ({
    option: text(o?.option, 'option').trim(),
    reason: text(o?.reason, `reason ${o?.option ?? 'an option'} was passed over`).trim(),
  }));
}

/** A piece's beats as given to `piece_save`'s media signal: each numbered once, at most one pick each, and a why on every pick and drop. */
function beats(given: unknown): Beat[] {
  if (!Array.isArray(given) || given.length === 0)
    throw new Refusal('Give the beats: each with its number and its options.');
  const seen = new Set<number>();
  return given.map((b) => {
    const beat = (b as { beat?: unknown })?.beat;
    if (typeof beat !== 'number' || !Number.isInteger(beat) || beat < 1)
      throw new Refusal('Each beat needs its number, counting from 1.');
    if (seen.has(beat))
      throw new Refusal(`Beat ${beat} is given twice; give each beat once, with all its options.`);
    seen.add(beat);
    const { need, shot, chat, example, options } = b as {
      need?: unknown;
      shot?: unknown;
      chat?: unknown;
      example?: unknown;
      options?: unknown;
    };
    if (need !== undefined && typeof need !== 'string')
      throw new Refusal(`Beat ${beat}'s need must be a line of text.`);
    if (shot !== undefined && typeof shot !== 'string')
      throw new Refusal(`Beat ${beat}'s recording steps must be text.`);
    if (!Array.isArray(options))
      throw new Refusal(`Give beat ${beat}'s options as a list, empty if there are none yet.`);
    const list: MediaOption[] = options.map((o) => {
      const option = (o ?? {}) as Record<string, unknown>;
      const media = text(
        typeof option.media === 'string' ? option.media : undefined,
        `media of each option for beat ${beat}`,
      ).trim();
      const state = oneOf((option.state as string | undefined) ?? 'option', MEDIA_STATES, 'state');
      const why = typeof option.why === 'string' && option.why.trim() ? option.why.trim() : null;
      if (state !== 'option' && !why)
        throw new Refusal(`Say why ${media} was ${state} for beat ${beat}.`);
      if (option.watched !== undefined && typeof option.watched !== 'boolean')
        throw new Refusal('watched must be true or false.');
      return {
        media,
        source: oneOf(option.source as string | undefined, MEDIA_SOURCES, 'source'),
        watched: option.watched === true,
        state,
        why,
      };
    });
    if (list.filter((o) => o.state === 'picked').length > 1)
      throw new Refusal(
        `Beat ${beat} has more than one pick; pick one, and leave or drop the rest.`,
      );
    const replayed = chatOf(chat, beat);
    const shown = exampleOf(example, beat);
    return {
      beat,
      seconds: null,
      need: typeof need === 'string' && need.trim() ? need.trim() : null,
      text: null,
      line: null,
      ...(typeof shot === 'string' && shot.trim() ? { shot: shot.trim() } : {}),
      ...(replayed ? { chat: replayed } : {}),
      ...(shown ? { example: shown } : {}),
      options: list,
    };
  });
}

/** A beat's chat as `piece_save` gives it, or undefined when it gives none. */
function chatOf(given: unknown, beat: number): Chat | undefined {
  if (given === undefined || given === null) return undefined;
  if (typeof given !== 'object' || Array.isArray(given))
    throw new Refusal(`Give beat ${beat}'s chat as its title, asked, answer and tap.`);
  const field = (name: 'title' | 'asked' | 'answer' | 'tap'): string | null => {
    const value = (given as Record<string, unknown>)[name];
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') throw new Refusal(`Beat ${beat}'s chat ${name} must be text.`);
    return value.trim() || null;
  };
  const asked = field('asked');
  if (!asked) throw new Refusal(`Beat ${beat}'s chat needs what was asked.`);
  return { title: field('title'), asked, answer: field('answer'), tap: field('tap') };
}

/** A beat's example as `piece_save` gives it, or undefined when it gives none. */
function exampleOf(given: unknown, beat: number): Example | undefined {
  if (given === undefined || given === null) return undefined;
  const list = (given as { boosts?: unknown }).boosts;
  if (
    typeof given !== 'object' ||
    Array.isArray(given) ||
    !Array.isArray(list) ||
    !list.length ||
    list.length > 4
  ) {
    throw new Refusal(`Give beat ${beat}'s example as its boosts, one to four.`);
  }
  const amount = (value: unknown, name: string, whole = false): number => {
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < 0 ||
      (whole && !Number.isInteger(value))
    ) {
      throw new Refusal(
        `Beat ${beat}'s example ${name} must be ${whole ? 'a whole number' : 'a number'} of zero or more.`,
      );
    }
    return value;
  };
  return {
    boosts: list.map((b) => {
      const boost = (b ?? {}) as Record<string, unknown>;
      const status = oneOf(
        boost.status as string | undefined,
        ['proposed', 'running'] as const,
        'example boost status',
      );
      const budget = amount(boost.budget, 'budget');
      const days = amount(boost.days, 'days', true);
      if (!budget || !days)
        throw new Refusal(
          `Beat ${beat}'s example boosts each need a budget a day and the days they run.`,
        );
      const results = boost.results as Record<string, unknown> | undefined | null;
      if (status === 'running' && !results)
        throw new Refusal(`Beat ${beat}'s running example boost needs its results.`);
      if (status === 'proposed' && (results || boost.change))
        throw new Refusal(`Beat ${beat}'s proposed example boost has no results or change yet.`);
      const change =
        boost.change === undefined || boost.change === null ? null : amount(boost.change, 'change');
      if (change !== null && change <= budget)
        throw new Refusal(`Beat ${beat}'s example change is a higher budget a day than ${budget}.`);
      if (
        boost.caption !== undefined &&
        boost.caption !== null &&
        typeof boost.caption !== 'string'
      )
        throw new Refusal(`Beat ${beat}'s example caption must be text.`);
      return {
        status,
        budget,
        days,
        caption:
          typeof boost.caption === 'string' && boost.caption.trim() ? boost.caption.trim() : null,
        results: results
          ? {
              spend: amount(results.spend, 'spend'),
              reach: amount(results.reach, 'reach', true),
              impressions: amount(results.impressions, 'impressions', true),
              link_clicks: amount(results.link_clicks, 'link clicks', true),
            }
          : null,
        change,
        ring: boost.ring === true,
      };
    }),
  };
}

/** One line of a brief's beat sheet: a beat's seconds, on-screen text, spoken line and shot need, and how to record it. */
type SheetLine = Pick<Beat, 'beat' | 'seconds' | 'text' | 'line' | 'need' | 'shot'>;

/** A Markdown table, which a brief's notes never hold: the beat sheet is the piece's beats. */
const TABLE = /^\s*\|.*\|\s*$\n^\s*\|?\s*:?-{3,}/m;

/** The brief as `piece_save` gives it on drafted and edited: its fields, and its beat sheet. */
function briefOf(given: BriefInput | undefined): { brief: Brief; sheet: SheetLine[] } {
  if (!given || typeof given !== 'object' || Array.isArray(given))
    throw new Refusal(
      'Give the brief as its fields: title, emotion, structure, seconds, cut, promote, ai, flags, notes and beats.',
    );
  const line = (value: unknown, name: string): string | null => {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') throw new Refusal(`The brief's ${name} must be text.`);
    return value.trim() || null;
  };
  const number = (value: unknown, name: string): number | null => {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
      throw new Refusal(`The brief's ${name} must be a number of zero or more.`);
    return value;
  };
  const title = line(given.title, 'title');
  if (!title) throw new Refusal("Give the brief its title, such as the piece's working name.");
  const notes = line(given.notes, 'notes');
  if (notes && TABLE.test(notes))
    throw new Refusal("Keep the beat sheet in the brief's beats, not as a table in its notes.");
  if (given.promote !== undefined && given.promote !== null && typeof given.promote !== 'boolean')
    throw new Refusal("The brief's promote must be true or false.");
  let ai: Brief['ai'] = null;
  if (given.ai !== undefined && given.ai !== null) {
    if (typeof given.ai !== 'object')
      throw new Refusal("Give the brief's ai as its level and check.");
    ai = {
      level: oneOf(given.ai.level as string | undefined, AI_LEVELS, 'ai level'),
      check: line(given.ai.check, 'AI check'),
    };
  }
  if (
    given.flags !== undefined &&
    (!Array.isArray(given.flags) || given.flags.some((f) => typeof f !== 'string' || !f.trim()))
  ) {
    throw new Refusal("Give the light check's flags as a list of text, empty for none.");
  }
  const seconds = number(given.seconds, 'seconds');
  const cut =
    given.cut === undefined || given.cut === null ? null : oneOf(given.cut as string, CUTS, 'cut');
  const brief: Brief = {
    title,
    emotion: line(given.emotion, 'emotion'),
    structure: line(given.structure, 'structure'),
    seconds: seconds || null,
    ...(cut ? { cut } : {}),
    promote: typeof given.promote === 'boolean' ? given.promote : null,
    ai,
    flags: ((given.flags ?? []) as string[]).map((f) => f.trim()),
    notes,
  };
  const beats = given.beats ?? [];
  if (!Array.isArray(beats))
    throw new Refusal(
      "Give the brief's beats as a list: each beat's number, seconds, on-screen text, spoken line and shot need.",
    );
  const seen = new Set<number>();
  const sheet = beats.map((b): SheetLine => {
    const beat = b?.beat;
    if (typeof beat !== 'number' || !Number.isInteger(beat) || beat < 1)
      throw new Refusal("Each of the brief's beats needs its number, counting from 1.");
    if (seen.has(beat)) throw new Refusal(`Beat ${beat} is in the brief twice.`);
    seen.add(beat);
    const from = number(b.from, `beat ${beat} from`);
    const to = number(b.to, `beat ${beat} to`);
    if ((from === null) !== (to === null))
      throw new Refusal(`Give beat ${beat} both from and to, or neither.`);
    if (from !== null && to !== null && to <= from)
      throw new Refusal(`Beat ${beat} must end after it starts.`);
    const shot = line(b.shot, `beat ${beat} recording steps`);
    return {
      beat,
      seconds: from !== null && to !== null ? { from, to } : null,
      text: line(b.text, `beat ${beat} on-screen text`),
      line: line(b.line, `beat ${beat} spoken line`),
      need: line(b.need, `beat ${beat} shot need`),
      ...(shot ? { shot } : {}),
    };
  });
  return { brief, sheet };
}

/**
 * The beats with a saved brief's beat sheet laid over them, keeping each beat's media: the sheet is the
 * whole of it, so a beat it leaves out keeps only its media, shot need and recording steps.
 */
function mergeSheet(beats: Beat[], sheet: SheetLine[]): Beat[] {
  const merged = beats.map((b) => {
    const s = sheet.find((l) => l.beat === b.beat);
    // How to record a beat is not the brief's wording, so a sheet without it keeps the beat's.
    const shot = s?.shot ?? b.shot;
    return {
      ...b,
      seconds: s?.seconds ?? null,
      text: s?.text ?? null,
      line: s?.line ?? null,
      need: s?.need ?? b.need,
      ...(shot ? { shot } : {}),
    };
  });
  for (const s of sheet)
    if (!merged.some((b) => b.beat === s.beat)) merged.push({ ...s, options: [] });
  return merged.sort((a, b) => a.beat - b.beat);
}

/**
 * Saves a piece's hand-off values, as `piece_save` gives them with the brief: all of them at once,
 * so a value left out is cleared. Each beat's on-screen text is the brief's beat sheet's.
 */
function withHandoff(piece: Piece, given: HandoffInput): void {
  if (!given || typeof given !== 'object')
    throw new Refusal('Give the hand-off values as an object.');
  const line = (value: unknown, name: string): string | null => {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') throw new Refusal(`${name} must be text.`);
    return value.trim() || null;
  };
  const hooks = (given.hooks ?? []).map((h, i) => {
    const hookText = line(h?.text, `Hook ${i + 1}'s on-screen text`);
    if (!hookText) throw new Refusal(`Give hook ${i + 1}'s on-screen text.`);
    return {
      text: hookText,
      line: line(h?.line, `Hook ${i + 1}'s spoken line`),
      frame: line(h?.frame, `Hook ${i + 1}'s first frame`),
    };
  });
  if (
    given.alt_text !== undefined &&
    (!Array.isArray(given.alt_text) ||
      given.alt_text.some((a) => typeof a !== 'string' || !a.trim()))
  ) {
    throw new Refusal('Give alt_text as a list of text, one for each photo or slide.');
  }
  const altText = (given.alt_text ?? []).map((a) => a.trim());
  const tooLong = altText.findIndex((a) => a.length > 100);
  if (tooLong >= 0)
    throw new Refusal(
      `Alt text ${tooLong + 1} is ${altText[tooLong]!.length} characters; keep each under 100.`,
    );
  let music: Handoff['music'] = null;
  if (given.music !== undefined) {
    const search = line(given.music?.search, "The music's search words");
    if (!search) throw new Refusal("Give the music's search words, even once a track is picked.");
    music = {
      search,
      title: line(given.music?.title, "The track's title"),
      artist: line(given.music?.artist, "The track's artist"),
    };
  }
  piece.handoff = {
    hooks,
    script: line(given.script, 'The script'),
    cover: line(given.cover, "The cover's text"),
    caption: line(given.caption, 'The caption'),
    alt_text: altText,
    story: line(given.story, "The Story sticker's text"),
    comment_word: line(given.comment_word, 'The comment word'),
    music,
  };
}

function design(given: ExperimentInput['design'], goal: Goal | null): Design {
  if (!given || typeof given !== 'object')
    throw new Refusal(
      'Give the design: variable, held, metric, prediction, vehicle, detects, win_bar, tiebreakers and certainty.',
    );
  const field = (name: 'variable' | 'held' | 'prediction' | 'detects') =>
    text(
      typeof given[name] === 'string' ? (given[name] as string) : undefined,
      `design's ${name}`,
    ).trim();
  const metric = metricOf(given.metric, 'metric', goal);
  const bar = given.win_bar as Partial<WinBar> | undefined;
  if (!bar || typeof bar !== 'object') throw new Refusal('Give the win bar as at_least and times.');
  const rates = RATES.includes(metric.count);
  const atLeast = rates ? 0 : bar.at_least;
  if (!Number.isInteger(atLeast) || (atLeast as number) < 0)
    throw new Refusal("The win bar's at_least must be a whole number of results, 0 or more.");
  if (typeof bar.times !== 'number' || !(bar.times > 1))
    throw new Refusal("The win bar's times must be a number above 1, such as 1.5.");
  const tiebreakers = given.tiebreakers ?? [];
  if (!Array.isArray(tiebreakers))
    throw new Refusal('tiebreakers must be a list of metrics, in order.');
  return {
    variable: field('variable'),
    held: field('held'),
    metric,
    prediction: field('prediction'),
    vehicle: oneOf(given.vehicle as string, VEHICLES, 'vehicle'),
    detects: field('detects'),
    win_bar: { at_least: atLeast as number, times: bar.times },
    tiebreakers: tiebreakers.map((t, i) => metricOf(t, `tiebreaker ${i + 1}`, goal)),
    certainty: oneOf(given.certainty as string, CERTAINTIES, 'certainty'),
  };
}

/** A metric as given, checked: a count CMOKit can read, divided by what it can be divided by. */
function metricOf(given: unknown, name: string, goal: Goal | null): Metric {
  const metric = given as Partial<Metric> | undefined;
  if (!metric || typeof metric !== 'object')
    throw new Refusal(`Give the ${name} as a count and what it is per.`);
  const count = oneOf(metric.count, COUNTS, `The ${name}'s count`);
  const per = oneOf(metric.per, PERS, `The ${name}'s per`);
  if (count === 'goal' && !goal)
    throw new Refusal(`The ${name} counts the goal, but the experiment's offer has no goal.`);
  if (RATES.includes(count) && per !== 'piece')
    throw new Refusal(`${countWords(count, goal)} is already a rate, so the ${name} is per piece.`);
  if (!RATES.includes(count) && per === 'piece' && count !== 'goal')
    throw new Refusal(
      `Divide the ${name}'s ${countWords(count, goal)} by reach or dollar so pieces with different reach compare fairly.`,
    );
  return { count, per };
}

/** The totals one group of pieces is given: each number summed over the pieces that have it. */
interface Totals {
  pieces: number;
  registrations: number | null;
  check_ins: number | null;
  views: number | null;
  reported_conversions: number | null;
}

/** A sum that stays unknown (null) until a piece gives a number, so nothing counted never reads as 0. */
const plus = (total: number | null, value: number | undefined): number | null =>
  value === undefined ? total : (total ?? 0) + value;

/**
 * The pieces' totals by format, audience, kind or offer. A number is the sum over the pieces that have
 * it, read from the event platform or reported by the person, and null where none in the group does.
 */
function group(
  rows: { [key: string]: unknown; events: Piece['results']; reported: Piece['reported'] }[],
  by: 'format' | 'audience' | 'kind' | 'offer',
): Record<string, Totals> {
  const groups: Record<string, Totals> = {};
  for (const row of rows) {
    const into = (groups[row[by] as string] ??= {
      pieces: 0,
      registrations: null,
      check_ins: null,
      views: null,
      reported_conversions: null,
    });
    into.pieces += 1;
    into.registrations = plus(into.registrations, row.events?.registrations);
    into.check_ins = plus(into.check_ins, row.events?.check_ins);
    into.views = plus(into.views, row.reported.views);
    into.reported_conversions = plus(into.reported_conversions, row.reported.conversions);
  }
  return groups;
}

/**
 * When each beat's line came to the teleprompter's band in a take, as the upload page sends it: a list
 * of seconds from the take's start, one a beat, the first from 0, each later than the one before. Anything
 * else is not kept, so the video cuts as it would for a recording chosen as a file.
 */
export function beatStarts(given: unknown): number[] | null {
  if (!Array.isArray(given) || given.length < 1 || given.length > MAX_BEAT_STARTS) return null;
  const at = given.map(Number);
  if (at.some((t) => !Number.isFinite(t) || t < 0) || at.some((t, i) => i > 0 && t <= at[i - 1]!))
    return null;
  return at.map((t) => Math.round(t * 1000) / 1000);
}

/**
 * The beats a take of some beats gives, by number, from what the page sent: each a beat with a spoken
 * line, in order, with none twice; null for a take of every beat, when none were sent.
 */
function takeBeats(given: unknown, spoken: number[] | null): number[] | null {
  if (given === undefined || given === null) return null;
  if (!spoken)
    throw new Refusal('Only a Reel whose every beat has a spoken line takes a beat at a time.');
  if (!Array.isArray(given) || !given.length || given.length > spoken.length)
    throw new Refusal('Name the beats this recording reads.');
  const numbers = given.map(Number);
  const at = numbers.map((b) => spoken.indexOf(b));
  if (at.some((i, k) => i < 0 || (k > 0 && i !== (at[k - 1] ?? -2) + 1)))
    throw new Refusal('A recording reads beats one after another, each with a spoken line.');
  return numbers;
}

/**
 * A take as kept: its file, who and when, the beats it gives, and the lines it read; a take of the
 * whole script, giving no beats, keeps the script as read. Starts are kept one a beat, or, for a take
 * of the whole script, as they came.
 */
function takeOf(
  link: string,
  by: string,
  at: string,
  beats: number[],
  starts: number[] | null,
  lines: string[],
  script: string | undefined,
): Take {
  return {
    link,
    by,
    at,
    beats,
    ...(starts && (starts.length === beats.length || !beats.length) ? { starts } : {}),
    ...(beats.length ? { lines } : script ? { script } : {}),
  };
}

/** A beat's spoken line, by its number, among a Reel's paced beats. */
const lineIn =
  (spoken: { beat: number; line: string }[]) =>
  (beat: number): string =>
    spoken.find((b) => b.beat === beat)?.line ?? '';

/** The most beats a take says the starts of: more than any Reel has. */
const MAX_BEAT_STARTS = 60;

function oneOf<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  name: string,
): T {
  if (!allowed.includes(value as T))
    throw new Refusal(`${name} must be one of ${allowed.join(', ')}`);
  return value as T;
}

function text(value: string | undefined, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Refusal(`Give the ${name}.`);
  return value;
}

function isoDate(value: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new Refusal(`${value} is not a date.`);
  return new Date(at).toISOString().slice(0, value.length <= 10 ? 10 : 24);
}

/** A share to three decimals, or null with nothing to divide by. */
function rate(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 1000 : null;
}

/** Whether a piece's video is made, from its clips, text and voice as they are now. */
function madeAsItIs(piece: Piece): boolean {
  return piece.render?.status === 'ready' && piece.render.print === renderPrint(piece);
}

/** Marks the posts a new one replaces, by when each went up (ADR-0028). */
function markReplaced(posts: Piece['posts'], ats: string[] | undefined, at: string): void {
  for (const old of posts)
    if (old.platform === 'instagram' && ats?.includes(old.at)) old.replaced_at = at;
}

/** A post's day as the card names it, such as Dec 18. */
function day(at: string): string {
  return new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** Whether a render asked for now would only replace the video with the same one: made as it is, and not asked for again. */
function madeAlready(piece: Piece, again: boolean): boolean {
  return !again && madeAsItIs(piece);
}

function iso(at: number): string {
  return new Date(at).toISOString();
}

/** Minor units to the currency's main unit, by the number of decimals the currency has. */
/** A caption's first 80 characters, in lower case with its spacing evened out, which a post found by it must contain. */
/**
 * The upload a post goes on with: the one it started before its run stopped, so it can't be published
 * twice, or a new one from the video's link, kept with `keep` before anything waits on it.
 */
async function reelUpload(
  instagram: InstagramApp,
  token: string,
  account: string,
  reel: { video: string; caption: string; earlier: string | undefined },
  keep: (upload: string) => void,
): Promise<string> {
  if (reel.earlier) return reel.earlier;
  const begun = await instagram
    .reelStart(token, account, { video: reel.video, caption: reel.caption })
    .catch(meta);
  keep(begun);
  return begun;
}

/**
 * The account's post with this caption that went up at or after `since`, for a Reel Instagram published
 * before the run that asked for it stopped; null while Instagram doesn't list it yet.
 */
async function postedSince(
  instagram: InstagramApp,
  token: string,
  account: string,
  since: string,
  caption: string,
): Promise<InstagramPost | null> {
  const media = await instagram.recent(token, account).catch(meta);
  return (
    media.find((m) => m.at >= since && captionKey(m.caption).includes(captionKey(caption))) ?? null
  );
}

function captionKey(caption: string): string {
  return caption.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);
}

/** A Meta refusal to read or answer the brand's messages, as what to do about it. */
function messagesRefused(error: unknown): never {
  if (error instanceof MetaError) {
    throw new Refusal(
      `Instagram refused: ${error.message}. If messages are not on yet: ${MESSAGE_SWITCH}`,
    );
  }
  throw error;
}

/** A reply's text, trimmed, as Instagram takes it. */
function replyText(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new Refusal('Write the reply first: it is empty.');
  if ([...text].length > MESSAGE_MAX)
    throw new Refusal(
      `The reply is ${[...text].length} characters, and Instagram takes at most ${MESSAGE_MAX.toLocaleString('en')}.`,
    );
  return text;
}

/** A Meta refusal, as the person's to hear. */
function meta(error: unknown): never {
  if (error instanceof MetaError)
    throw new Refusal(`Meta refused: ${error.message}${error.detail ? ` (${error.detail})` : ''}`);
  throw error;
}

/** The digits after the point in a currency, as Intl knows them; two for one it doesn't. */
function digitsOf(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', {
        style: 'currency',
        currency: currency.toUpperCase(),
      }).resolvedOptions().maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** An amount in a currency's smallest unit, as Meta takes budgets and spend limits. */
function minor(amount: number, currency: string): number {
  return Math.round(amount * 10 ** digitsOf(currency));
}

function round(amount: number, currency: string): number {
  return major(minor(amount, currency), currency);
}

function major(minor: number, currency: string): number {
  let digits = 2;
  try {
    digits =
      new Intl.NumberFormat('en', {
        style: 'currency',
        currency: currency.toUpperCase(),
      }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    // A currency Intl does not know keeps two decimals.
  }
  return minor / 10 ** digits;
}
