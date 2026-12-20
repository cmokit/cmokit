// Gives a workflow's later steps the operator token (NFR-07), derived on the runner from the
// production environment's CREDENTIAL_KEY, as the content server derives it: GitHub masks it in every
// log first, and it goes to the job's environment file and nowhere else. Run only with CREDENTIAL_KEY
// and GITHUB_ENV set, in the step before the one that calls the operator path.

import { appendFileSync } from 'node:fs';
import { operatorToken } from '../packages/content/src/operator.ts';

/** The workflow commands that mask the token and hand it to the job's later steps. */
export async function handOver(
  env: NodeJS.ProcessEnv,
  write: (line: string) => void,
  append: (file: string, line: string) => void,
): Promise<string | undefined> {
  const { CREDENTIAL_KEY: key, GITHUB_ENV: file } = env;
  if (!key || !file) return 'Run with CREDENTIAL_KEY and GITHUB_ENV set, in a workflow step.';
  const token = await operatorToken(key);
  write(`::add-mask::${token}`);
  append(file, `OPERATOR_TOKEN=${token}\n`);
  return undefined;
}

if (import.meta.main) {
  const problem = await handOver(
    process.env,
    (line) => console.log(line),
    (file, line) => appendFileSync(file, line),
  );
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
}
