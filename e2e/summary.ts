// The job summary for a recording run (ADR-0057): where the clips are, and each flow's steps, so a
// pull request's checks page says what was recorded.
//
//     node e2e/summary.ts <artifact-url> >> "$GITHUB_STEP_SUMMARY"

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Recording } from './clips.ts';

/** The summary's Markdown, for these recordings and the artifact that holds them, if one was uploaded. */
export function summary(recordings: Recording[], url: string | undefined): string {
  return [
    '## Recordings',
    '',
    url ? `Every clip, still and caption: [recordings](${url}).` : 'No artifact was uploaded.',
    '',
    ...recordings.map(
      ({ name, clips }) => `- **${name}**: ${clips.map((c) => c.title).join('; ')}`,
    ),
  ].join('\n');
}

/** The recordings the reporter kept in `dir`, in the order of their files' names. */
export function recordingsIn(dir: string): Recording[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .toSorted()
    .map((f) => {
      const recording: Recording = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      return recording;
    });
}

if (import.meta.main) console.log(summary(recordingsIn('test-results/clips'), process.argv[2]));
