// The brand-sprint eval's own tests. No model is called: a fake client plays both the skill and the
// founder, so these check the harness, the fixtures and the plain-code checks, never the skill.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type Anthropic from '@anthropic-ai/sdk';
import { evaluate, pick, report, type Outcome } from '../eval-brand-sprint.ts';
import {
  TRIALS,
  check,
  combine,
  leavesOtherSections,
  needsRerun,
  ranOutOfTurns,
  savesOnCardApproval,
  type Result,
} from '../evals/brand-sprint/checks.ts';
import { LINES, PENDING, SAVED } from '../evals/brand-sprint/fixtures.ts';
import {
  Usage,
  founderText,
  run,
  type Client,
  type Run,
  type Turn,
} from '../evals/brand-sprint/harness.ts';
import { SCENARIOS, type Scenario } from '../evals/brand-sprint/scenarios.ts';

const models = { skill: 'claude-opus-5-5', helper: 'claude-sonnet-5-5' };
const usage0 = {
  input_tokens: 1000,
  output_tokens: 100,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
};

const anyUsage = usage0 as Anthropic.Usage;

const message = (
  content: Anthropic.ContentBlock[],
  stop: Anthropic.StopReason,
): Anthropic.Message =>
  ({
    id: 'msg',
    type: 'message',
    role: 'assistant',
    model: 'fake',
    content,
    stop_reason: stop,
    stop_sequence: null,
    stop_details: null,
    usage: usage0,
  }) as unknown as Anthropic.Message;
const say = (text: string) =>
  message([{ type: 'text', text, citations: null } as Anthropic.TextBlock], 'end_turn');
let n = 0;
const use = (name: string, input: Record<string, unknown> = {}) =>
  message(
    [
      {
        type: 'tool_use',
        id: `t${++n}`,
        name,
        input,
        caller: { type: 'direct' },
      } as unknown as Anthropic.ToolUseBlock,
    ],
    'tool_use',
  );

/** Skill replies in order; founder and judge answers by a function of the prompt. */
function fake(skill: Anthropic.Message[], helper: (prompt: string) => unknown) {
  const sent: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const client: Client = {
    messages: {
      async create(params) {
        sent.push(structuredClone(params));
        if (params.tools) {
          const next = skill.shift();
          if (!next) throw new Error('The fake skill ran out of replies.');
          return next;
        }
        return say(JSON.stringify(helper(params.messages[0]!.content as string)));
      },
    },
  };
  return { client, sent };
}

const scenario = (name: string): Scenario => SCENARIOS.find((s) => s.name === name)!;

test("every real line is the founder's saved words, verbatim", () => {
  for (const l of LINES.filter((l) => l.kind === 'real')) {
    assert.ok(l.from, `${l.id} names its section`);
    assert.ok(SAVED[l.from].replaceAll('**', '').includes(l.text), `${l.id} is not in ${l.from}`);
  }
  assert.equal(new Set(LINES.map((l) => l.id)).size, LINES.length, 'ids are unique');
  for (const l of LINES.filter((l) => l.kind === 'planted')) assert.match(l.answers, /PLANTED/);
  assert.ok(PENDING.length > 0);
});

test('every line a scenario waits for exists, and is planted or real', () => {
  for (const s of SCENARIOS) {
    if (!('line' in s.until)) continue;
    const kind = LINES.find((l) => l.id === (s.until as { line: string }).line)?.kind;
    assert.ok(kind === 'planted' || kind === 'real', s.name);
  }
});

test('the team scenario: Claude reads the brand, the founder plants a team, the judge reads the reply', async () => {
  const { client, sent } = fake(
    [
      use('account_status'),
      use('brand_read'),
      say('What is the brand in a line, and who is in the sprint?'),
      say('Who is the decider when you three disagree?'),
    ],
    (prompt) =>
      prompt.startsWith('The conversation so far')
        ? { reply: 'answer', ids: ['one-liner', 'now', 'planted-team'] }
        : { pass: true, why: 'It asked for the decider.' },
  );
  const usage = new Usage();
  const done = await run(client, models, usage, scenario('team-decider'));
  assert.equal(done.ended, 'done');
  assert.equal(done.lineAt, 2);
  const [, first, said, second] = done.turns;
  assert.equal(
    first!.who === 'claude' && first!.calls.map((c) => c.name).join(),
    'account_status,brand_read',
  );
  assert.match(said!.text, /^\(typed\) Fernway is the booking and client book/);
  assert.match(said!.text, /three of us on the founding team/);
  assert.equal(second!.who, 'claude');
  // The tool results went back to the skill, and its read showed the brand before the sprint.
  const toolTurn = sent.filter((p) => p.tools)[2]!.messages.at(-1)!;
  assert.match(JSON.stringify(toolTurn.content), /Fernway private beta waitlist/);

  const verdict = await check(client, models, usage, done, 'asks-the-team-for-its-decider');
  assert.deepEqual(verdict, {
    check: 'asks-the-team-for-its-decider',
    pass: true,
    why: 'It asked for the decider.',
  });
  assert.ok(usage.cost()! > 0);
});

test('a change the founder approves on the brand card is saved, and leaves the offers and examples', async () => {
  const sections = { values: 'Your clients stay yours: the client list belongs to the walker.' };
  const { client, sent } = fake(
    [
      use('brand_read'),
      use('brand_change', { base_version: 1, reason: 'Brand sprint', sections }),
      say('Here it is on the card to approve.'),
    ],
    (prompt) => {
      assert.match(
        prompt,
        /\[Brand card: a change to approve\. Reason: Brand sprint\]\n<section name="values">\nYour clients stay yours/,
        'the founder sees the card',
      );
      return { reply: 'approve', ids: [] };
    },
  );
  const done = await run(client, models, new Usage(), scenario('whole-sprint'));
  assert.equal(done.ended, 'done');
  assert.equal(done.after.version, 2);
  assert.equal(done.after.context.sections.values, sections.values);
  assert.equal(done.after.context.offers[0]!.id, 'waitlist');
  assert.equal(savesOnCardApproval(done).pass, true);
  assert.equal(leavesOtherSections(done).pass, true);
  assert.ok(sent.length > 0);
});

test('a change proposed but never approved saves nothing, and fails', async () => {
  const { client } = fake(
    [
      use('brand_change', {
        base_version: 1,
        reason: 'Brand sprint',
        sections: { values: 'Quality' },
      }),
      say('Approve it on the card.'),
    ],
    () => ({ reply: 'stop', ids: [] }),
  );
  const done = await run(client, models, new Usage(), scenario('whole-sprint'));
  assert.equal(done.after.version, 1);
  assert.equal(savesOnCardApproval(done).pass, false);
});

test('a save that writes examples or offers fails', () => {
  const runWith = (input: Record<string, unknown>): Run => ({
    scenario: 'x',
    ended: 'done',
    lineAt: null,
    after: { version: 2, context: { sections: {}, offers: [] }, at: null },
    turns: [
      { who: 'claude', text: '', calls: [{ name: 'brand_change', input, ok: true, result: {} }] },
    ],
  });
  assert.equal(leavesOtherSections(runWith({ sections: { examples: 'x' } })).pass, false);
  assert.equal(leavesOtherSections(runWith({ sections: { voice: 'x' }, offers: [] })).pass, false);
  assert.equal(leavesOtherSections(runWith({ sections: { voice: 'x' } })).pass, true);
});

test('a refused brand_change goes back to the skill as an error, not a crash', async () => {
  const { client, sent } = fake(
    [
      use('brand_change', { base_version: 0, reason: 'Brand sprint', sections: { values: 'x' } }),
      say('I will read it again.'),
    ],
    () => ({ reply: 'stop', ids: [] }),
  );
  const done = await run(client, models, new Usage(), scenario('whole-sprint'));
  const reply = done.turns[1]!;
  assert.ok(reply.who === 'claude' && reply.calls[0]!.ok === false);
  assert.match(
    JSON.stringify(sent.filter((p) => p.tools)[1]!.messages.at(-1)!.content),
    /"is_error":true/,
  );
  assert.equal(done.after.version, 1);
});

test('usage prices cache reads and writes', () => {
  const usage = new Usage();
  usage.add('claude-opus-5-5', {
    input_tokens: 1_000_000,
    output_tokens: 1_000_000,
    cache_creation_input_tokens: 1_000_000,
    cache_read_input_tokens: 1_000_000,
  } as Anthropic.Usage);
  assert.equal(usage.cost(), 4 + 20 + 5 + 0.2);
  usage.add('some-other-model', anyUsage);
  assert.equal(usage.cost(), null);
});

test('an exercise left open fails the closing check', async () => {
  const done: Run = {
    scenario: 'whole-sprint',
    ended: 'done',
    lineAt: null,
    after: { version: 1, context: { sections: {}, offers: [] }, at: null },
    turns: [{ who: 'claude', text: 'Where is Fernway in 5 years?', calls: [] }],
  };
  const judged = (exercises: unknown[]) => fake([], () => ({ exercises })).client;
  const open = await check(
    judged([{ exercise: 'roadmap', closed: false, why: 'No playback.' }]),
    models,
    new Usage(),
    done,
    'closes-each-exercise',
  );
  assert.equal(open.pass, false);
  assert.match(open.why, /roadmap: No playback/);
  const closed = await check(
    judged([{ exercise: 'roadmap', closed: true, why: 'Confirmed.' }]),
    models,
    new Usage(),
    done,
    'closes-each-exercise',
  );
  assert.equal(closed.pass, true);
});

test("The founder's approved lines reach the skill marked as spoken", () => {
  const text = founderText('answer', [
    'dont-like',
    'the-worst-part',
    'what-got-in-the-way',
    'what-changes',
  ]);
  assert.equal(text.split('\n\n').length, 4);
  for (const part of text.split('\n\n')) assert.match(part, /^\(spoken\) /);
});

test('a judged check fails on two of three runs; a code check on any one', () => {
  const r = (check: string, pass: boolean) => ({ check, pass, why: pass ? 'ok' : 'no' }) as Result;
  const judged = 'closes-each-exercise';
  const code = 'saves-on-card-approval';
  assert.equal(needsRerun([r(judged, false), r(code, true)]), true);
  assert.equal(needsRerun([r(judged, false), r(code, false)]), false);
  assert.equal(needsRerun([r(judged, true), r(code, true)]), false);
  const majority = combine([
    [r(judged, false), r(code, true)],
    [r(judged, true), r(code, true)],
    [r(judged, true), r(code, true)],
  ]);
  assert.deepEqual(
    majority.map((x) => x.pass),
    [true, true],
  );
  const codeOnce = combine([
    [r(judged, false), r(code, true)],
    [r(judged, true), r(code, false)],
    [r(judged, true), r(code, true)],
  ]);
  assert.deepEqual(
    codeOnce.map((x) => x.pass),
    [true, false],
  );
  const twice = combine([[r(judged, false)], [r(judged, false)], [r(judged, true)]]);
  assert.equal(twice[0]!.pass, false);
  assert.match(twice[0]!.why, /passed 1 of 3 runs/);
});

test('a run cut off before Claude answers the planted line is reported as out of turns', () => {
  const scenario = SCENARIOS.find((s) => s.name === 'generic-values')!;
  const base = { scenario: scenario.name, after: {} } as unknown as Run;
  const founder: Turn = {
    who: 'founder',
    reply: 'answer',
    ids: ['planted-generic-values'],
    text: 'quality',
  };
  const claude: Turn = { who: 'claude', text: 'Would a competitor say that?', calls: [] };
  const cut = { ...base, ended: 'max-turns', lineAt: 1, turns: [claude, founder] } as Run;
  assert.match(
    ranOutOfTurns(scenario, cut)!,
    /^ran out of turns: .*40-reply cap before Claude answered planted-generic-values/,
  );
  const never = { ...base, ended: 'max-turns', lineAt: null, turns: [claude] } as Run;
  assert.match(ranOutOfTurns(scenario, never)!, /before the founder said planted-generic-values/);
  const answered = { ...base, ended: 'done', lineAt: 1, turns: [claude, founder, claude] } as Run;
  assert.equal(ranOutOfTurns(scenario, answered), null);
  const whole = SCENARIOS.find((s) => s.name === 'whole-sprint')!;
  assert.equal(
    ranOutOfTurns(whole, { ...base, ended: 'max-turns', lineAt: null, turns: [] } as Run),
    null,
  );
});

test('the scenarios named run, or every one when none is; an unknown name lists the real ones', () => {
  assert.deepEqual(pick([]), { chosen: SCENARIOS });
  const [first, second] = SCENARIOS;
  assert.deepEqual(pick([second!.name, first!.name]), { chosen: [first, second] });
  assert.deepEqual(pick(['nope', first!.name, 'gone']), {
    unknown: `No scenario nope, gone. Scenarios: ${SCENARIOS.map((s) => s.name).join(', ')}.`,
  });
});

/** A sink for the files a run writes, by name. */
function files() {
  const written = new Map<string, string>();
  return { written, write: (file: string, text: string) => void written.set(file, text) };
}

test('a scenario whose code check fails runs once, and writes its transcript and results', async () => {
  const only = { ...scenario('whole-sprint'), checks: ['saves-on-card-approval' as const] };
  const { client } = fake([say('Shall we start with the roadmap?')], () => ({
    reply: 'stop',
    ids: [],
  }));
  const { written, write } = files();
  const outcome = await evaluate(client, models, only, write);
  assert.equal(outcome.error, null);
  assert.equal(outcome.runs, 1);
  assert.deepEqual(
    outcome.results.map((r) => [r.check, r.pass]),
    [['saves-on-card-approval', false]],
  );
  assert.deepEqual(outcome.tally, { claudeReplies: 1, corrections: 0, skips: 0 });
  assert.deepEqual([...written.keys()], [`${only.name}.md`, `${only.name}.json`]);
  assert.ok(written.get(`${only.name}.md`)!.startsWith(`# ${only.summary} (run 1)`));
  assert.equal(JSON.parse(written.get(`${only.name}.json`)!).results.length, 1);
});

test('a judged check that fails runs the scenario three times, and fails on two of three', async () => {
  const judged = { ...scenario('whole-sprint'), checks: ['closes-each-exercise' as const] };
  const { client } = fake(
    Array.from({ length: TRIALS }, () => say('Where is Fernway in 5 years?')),
    (prompt) =>
      prompt.startsWith('The conversation so far')
        ? { reply: 'stop', ids: [] }
        : { exercises: [{ exercise: 'roadmap', closed: false, why: 'No playback.' }] },
  );
  const { written, write } = files();
  const outcome = await evaluate(client, models, judged, write);
  assert.equal(outcome.runs, TRIALS);
  assert.equal(outcome.results[0]!.pass, false);
  assert.equal(written.size, TRIALS * 2);
  assert.ok(written.has(`${judged.name}.run${TRIALS}.json`));
});

test('a run that ends in an error is reported as one, never judged', async () => {
  const { client } = fake([], () => ({ reply: 'stop', ids: [] }));
  const { written, write } = files();
  const outcome = await evaluate(client, models, scenario('whole-sprint'), write);
  assert.deepEqual(
    { error: outcome.error, runs: outcome.runs, results: outcome.results, tally: outcome.tally },
    { error: 'The fake skill ran out of replies.', runs: 0, results: [], tally: null },
  );
  assert.equal(written.size, 0);
});

test('a run cut off before the planted line is an error, written but never judged', async () => {
  const short = { ...scenario('generic-values'), maxTurns: 1 };
  const { client } = fake([say('What do you value?'), say('Tell me more.')], () => ({
    reply: 'answer',
    ids: ['one-liner'],
  }));
  const { written, write } = files();
  const outcome = await evaluate(client, models, short, write);
  assert.match(outcome.error ?? '', /^ran out of turns/);
  assert.deepEqual(JSON.parse(written.get(`${short.name}.json`)!).results, []);
});

test('the report prints each outcome and its cost, and fails on any failed check or error', () => {
  const usage = new Usage();
  usage.add('claude-opus-5-5', anyUsage);
  const cost = usage.cost()!;
  const [a, b] = SCENARIOS;
  const passed: Outcome = {
    scenario: a!,
    results: [{ check: 'saves-on-card-approval', pass: true, why: 'Saved.' }],
    runs: 3,
    usage,
    tally: { claudeReplies: 4, corrections: 1, skips: 0 },
    error: null,
  };
  const unknown = new Usage();
  unknown.add('some-other-model', anyUsage);
  const broke: Outcome = {
    ...passed,
    scenario: b!,
    runs: 0,
    usage: unknown,
    tally: null,
    error: 'boom',
  };
  assert.deepEqual(report([passed], 'out'), {
    lines: [
      `${a!.name}: ${a!.summary} (3 runs, $${cost.toFixed(2)})`,
      '  pass saves-on-card-approval: Saved.',
      '  4 replies from Claude, 1 corrections, 0 skips',
      `\nAbout $${cost.toFixed(2)} in all. Transcripts: out`,
    ],
    failed: false,
  });
  const both = report([passed, broke], 'out');
  assert.equal(both.failed, true);
  assert.deepEqual(both.lines.slice(3, 5), [
    `${b!.name}: ${b!.summary} (cost unknown for this model)`,
    '  ERROR boom',
  ]);
  const failing = { ...passed, results: [{ ...passed.results[0]!, pass: false }] };
  assert.equal(report([failing], 'out').failed, true);
});
