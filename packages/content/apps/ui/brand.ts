// The brand a card acts on (HST-21). Each tool's answer names the brand it is about, and a card's own
// calls name that same brand back, so a button acts on the brand the card shows, whatever other brands
// the account has.
let brand: string | undefined;

/** Keeps the brand a tool's answer names. */
export function keepBrand(result: unknown): void {
  const slug = (result as { structuredContent?: { brand?: { slug?: unknown } } } | null)
    ?.structuredContent?.brand?.slug;
  if (typeof slug === 'string') brand = slug;
}

/** A call to one of CMOKit's tools, naming the brand the card shows. */
export function withBrand<T extends { name: string; arguments?: Record<string, unknown> }>(
  call: T,
): T {
  return brand ? { ...call, arguments: { ...call.arguments, brand } } : call;
}
