// How a call and its answer cross from the worker to a brand's object and back.
// JSON turns an argument left out into null, so a call made without an optional argument
// would arrive with null in its place and skip the default the method declares.
// The call names which arguments were left out, and the object puts them back.

/** The body of a call to a brand's object. */
export function encodeCall(args: unknown[]): string {
  return JSON.stringify({ args, undef: args.flatMap((a, i) => (a === undefined ? [i] : [])) });
}

/** The arguments of a call, as the caller gave them. A plain array, as older callers send, is taken as it is. */
export function decodeCall(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  const { args, undef } = body as { args: unknown[]; undef?: number[] };
  for (const i of undef ?? []) args[i] = undefined;
  return args;
}

/** The body of an answer. A result of undefined stays undefined: the key is left out. */
export function encodeResult(result: unknown): { result?: unknown } {
  return result === undefined ? {} : { result };
}
