// Runs the brand-sprint evals (ADR-0052) against the brand-sprint skill, with CMOKit's own
// sprint as the founder's answers. It calls Claude through Anthropic's API, so it needs
// credentials and costs money: it prints the cost of each run. Not part of `npm test` or CI. On a
// laptop that is ANTHROPIC_API_KEY or `ant auth login`; in CI, workload identity federation
// (.github/workflows/brand-sprint-evals.yml). The SDK finds whichever is there.
//
//   npm run eval:brand-sprint                       every scenario
//   npm run eval:brand-sprint -- contradiction      one or more, by name
//
// A scenario whose judged check fails runs twice more; the check fails on two of three runs.
//
// EVAL_MODEL sets the model running the skill (default claude-opus-5-5); EVAL_HELPER_MODEL the one
// playing the founder and judging (default claude-sonnet-5-5). Transcripts go to .evals/brand-sprint/.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import {
  TRIALS,
  check,
  combine,
  needsRerun,
  ranOutOfTurns,
  tallies,
  type Result,
} from './evals/brand-sprint/checks.ts';
import { PENDING } from './evals/brand-sprint/fixtures.ts';
import { Usage, render, run, type Client, type Models } from './evals/brand-sprint/harness.ts';
import { SCENARIOS, type Scenario } from './evals/brand-sprint/scenarios.ts';

/** The scenarios named, every one when none is, or the line that says which names are unknown. */
export function pick(names: string[]): { chosen: Scenario[] } | { unknown: string } {
  const unknown = names.filter((n) => !SCENARIOS.some((s) => s.name === n));
  if (unknown.length > 0)
    return {
      unknown: `No scenario ${unknown.join(', ')}. Scenarios: ${SCENARIOS.map((s) => s.name).join(', ')}.`,
    };
  return { chosen: names.length > 0 ? SCENARIOS.filter((s) => names.includes(s.name)) : SCENARIOS };
}

/** Where a run's transcript and results go: a file name and its text. */
export type Write = (file: string, text: string) => void;

export interface Outcome {
  scenario: Scenario;
  results: Result[];
  runs: number;
  usage: Usage;
  tally: ReturnType<typeof tallies> | null;
  error: string | null;
}

interface Trial {
  client: Client;
  models: Models;
  scenario: Scenario;
  usage: Usage;
  write: Write;
}

// A scenario runs once. If a judged check fails and no code check does, it runs twice more and the
// judged check fails only on two of three (ADR-0052); a code check fails on any one failure.
async function once({ client, models, scenario, usage, write }: Trial, trial: number) {
  const finished = await run(client, models, usage, scenario);
  const tag = trial === 1 ? scenario.name : `${scenario.name}.run${trial}`;
  write(`${tag}.md`, `# ${scenario.summary} (run ${trial})\n\n${render(finished.turns)}\n`);
  // A run cut off before Claude answered the planted line is an error, never judged or rerun.
  const cutOff = ranOutOfTurns(scenario, finished);
  const results: Result[] = [];
  if (!cutOff) {
    for (const name of scenario.checks)
      results.push(await check(client, models, usage, finished, name));
  }
  write(`${tag}.json`, JSON.stringify({ ...finished, scenario, models, results }, null, 2));
  if (cutOff) throw new Error(cutOff);
  return { finished, results };
}

/** One scenario, run and judged, with its reruns; an error ends it and is reported, never thrown. */
export async function evaluate(
  client: Client,
  models: Models,
  scenario: Scenario,
  write: Write,
): Promise<Outcome> {
  const trial: Trial = { client, models, scenario, usage: new Usage(), write };
  try {
    const first = await once(trial, 1);
    const runs = [first.results];
    if (needsRerun(first.results)) {
      const more = await Promise.all(
        Array.from({ length: TRIALS - 1 }, (_, i) => once(trial, i + 2)),
      );
      runs.push(...more.map((m) => m.results));
    }
    return {
      scenario,
      results: combine(runs),
      runs: runs.length,
      usage: trial.usage,
      tally: tallies(first.finished),
      error: null,
    };
  } catch (error) {
    return {
      scenario,
      results: [],
      runs: 0,
      usage: trial.usage,
      tally: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

const costOf = (cost: number | null) =>
  cost === null ? 'cost unknown for this model' : `$${cost.toFixed(2)}`;

/** What one scenario's outcome prints. */
function lines({ scenario, results, runs, usage, tally, error }: Outcome): string[] {
  const head = `${scenario.name}: ${scenario.summary} (${runs > 1 ? `${runs} runs, ` : ''}${costOf(usage.cost())})`;
  if (error) return [head, `  ERROR ${error}`];
  return [
    head,
    ...results.map((r) => `  ${r.pass ? 'pass' : 'FAIL'} ${r.check}: ${r.why}`),
    ...(tally
      ? [
          `  ${tally.claudeReplies} replies from Claude, ${tally.corrections} corrections, ${tally.skips} skips`,
        ]
      : []),
  ];
}

/** What the run prints, and whether any scenario failed. */
export function report(outcomes: Outcome[], out: string): { lines: string[]; failed: boolean } {
  const total = outcomes.reduce((sum, o) => sum + (o.usage.cost() ?? 0), 0);
  return {
    lines: [...outcomes.flatMap(lines), `\nAbout $${total.toFixed(2)} in all. Transcripts: ${out}`],
    failed: outcomes.some((o) => o.error !== null || o.results.some((r) => !r.pass)),
  };
}

if (import.meta.main) {
  const picked = pick(process.argv.slice(2));
  if ('unknown' in picked) {
    console.error(picked.unknown);
    process.exit(2);
  }
  const models: Models = {
    skill: process.env.EVAL_MODEL ?? 'claude-opus-5-5',
    helper: process.env.EVAL_HELPER_MODEL ?? 'claude-sonnet-5-5',
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const out = join(import.meta.dirname, '..', '.evals', 'brand-sprint', stamp);
  mkdirSync(out, { recursive: true });
  console.log(
    `Brand-sprint evals: skill on ${models.skill}, founder and judge on ${models.helper}.`,
  );
  console.log(
    `Exercises with no real CMOKit answer yet, which the founder skips:\n${PENDING.map((p) => `  - ${p}`).join('\n')}\n`,
  );
  const client = new Anthropic({ maxRetries: 4 });
  const write: Write = (file, text) => writeFileSync(join(out, file), text);
  const outcomes = await Promise.all(
    picked.chosen.map((scenario) => evaluate(client, models, scenario, write)),
  );
  const { lines: printed, failed } = report(outcomes, out);
  console.log(printed.join('\n'));
  process.exit(failed ? 1 : 0);
}
