// The job summary for a recording run (ADR-0057): where the clips are, and each flow's steps, so a
// pull request's checks page says what was recorded.
//
//     node e2e/summary.ts <artifact-url> >> "$GITHUB_STEP_SUMMARY"

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Recording } from './clips.ts';

const SOURCE = 'test-results/clips';
const url = process.argv[2];
const recordings = (
  existsSync(SOURCE)
    ? readdirSync(SOURCE)
        .filter((f) => f.endsWith('.json'))
        .sort()
    : []
).map((f) => JSON.parse(readFileSync(join(SOURCE, f), 'utf8')) as Recording);

const lines = [
  '## Recordings',
  '',
  url ? `Every clip, still and caption: [recordings](${url}).` : 'No artifact was uploaded.',
  '',
];
for (const { name, clips } of recordings) {
  lines.push(`- **${name}**: ${clips.map((c) => c.title).join('; ')}`);
}
console.log(lines.join('\n'));
