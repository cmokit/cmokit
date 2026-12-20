// The status rules of ADR-0001 that compare a change with the branch it goes into: a new record
// starts `proposed`, and an existing record's status changes only in a pull request that changes
// nothing but statuses, which the maintainer asks for. Read by scripts/check-decisions.ts.

/** A record's status, from its front matter, or undefined when it has none. */
export function statusOf(text: string): string | undefined {
  const [, front = ''] = text.match(/^---\n([\s\S]*?)\n---\n/) ?? [];
  return front.match(/^status:\s*"?([^"\n]*)"?\s*$/m)?.[1];
}

/** A record with its status blanked, so two versions compare equal when only the status differs. */
const withoutStatus = (text: string) => text.replace(/^(---\n[\s\S]*?^status:)[^\n]*$/m, '$1');

/** The index with every row's status cell blanked. */
const withoutStatusCells = (index: string) =>
  index.replace(/^(\| \[\d{4}\]\([^)]+\) \| .+? \| ).+? \|$/gm, '$1 |');

export interface Corpus {
  /** Each record's text, by file name (`NNNN-title.md`). */
  records: Map<string, string>;
  /** `docs/decisions/README.md`. */
  index: string;
}

/**
 * What breaks the status rules, comparing the corpus a change would leave (`head`) with the branch it
 * goes into (`base`). `changed` lists every path the change touches, relative to the repository's root.
 */
export function statusProblems(base: Corpus, head: Corpus, changed: string[]): string[] {
  const problems: string[] = [];
  const moved: string[] = [];
  for (const [file, text] of head.records) {
    const before = base.records.get(file);
    const status = statusOf(text);
    if (before === undefined) {
      if (status !== 'proposed')
        problems.push(`${file}: a new record starts "proposed", not "${status}"`);
      continue;
    }
    if (statusOf(before) !== status) moved.push(`${file}: "${statusOf(before)}" to "${status}"`);
  }
  if (moved.length === 0) return problems;

  // A status change is its own pull request: records whose only change is their status, and the index.
  const others = changed.filter(
    (path) => !/^docs\/decisions\/(\d{4}-[a-z0-9-]+|README)\.md$/.test(path),
  );
  const reworded = [...head.records]
    .filter(
      ([file, text]) =>
        base.records.has(file) && withoutStatus(base.records.get(file)!) !== withoutStatus(text),
    )
    .map(([file]) => file);
  const added = [...head.records.keys()].filter((file) => !base.records.has(file));
  const indexReworded = withoutStatusCells(base.index) !== withoutStatusCells(head.index);
  if (others.length || reworded.length || added.length || indexReworded) {
    const also = [
      ...others,
      ...reworded.map((f) => `docs/decisions/${f}`),
      ...added.map((f) => `docs/decisions/${f}`),
      ...(indexReworded ? ['docs/decisions/README.md beyond its status column'] : []),
    ];
    for (const line of moved) {
      problems.push(
        `${line}: a record's status changes only in a pull request that changes nothing but statuses, which the maintainer asks for; this one also changes ${also.join(', ')}`,
      );
    }
  }
  return problems;
}
