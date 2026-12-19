// Whether a recorded screen's Example tag (ADR-0058) stands clear: nothing on the card may show through
// it or paint over it, whatever the card shows and however far it has scrolled. The recorder reads what
// paints at points spread over the tag, topmost first, and these decide; the browser does none of it.

/** A box on the screen, in CSS pixels from its top left. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * What paints at one point, as the recorder reads it: the tag itself, the opaque strip the tag sits on,
 * something that adds nothing there (the page's own backdrop, or a layer you can see through), or content.
 */
export type Layer = 'tag' | 'cover' | 'clear' | 'content';

/** Points spread evenly over `box`, `across` by `down`, each in the middle of its own share of it. */
export function pointsIn(box: Box, across = 5, down = 3): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (let row = 0; row < down; row++) {
    for (let col = 0; col < across; col++) {
      points.push({
        x: box.x + ((col + 0.5) * box.width) / across,
        y: box.y + ((row + 0.5) * box.height) / down,
      });
    }
  }
  return points;
}

/**
 * The points where content shows: at each point the first layer under the tag that adds anything must be
 * the opaque strip, so content is either hidden by the strip or never there. Content above the tag, or
 * under it with nothing opaque between, is a point the tag doesn't stand clear at.
 */
export function exposed(stacks: readonly (readonly Layer[])[]): number[] {
  return stacks.flatMap((stack, i) => {
    const first = stack.find((layer) => layer !== 'tag' && layer !== 'clear');
    return first === undefined || first === 'cover' ? [] : [i];
  });
}

/** Why a screen fails, if it does: how many points of the tag show content, out of all read. */
export function tagProblem(stacks: readonly (readonly Layer[])[]): string | null {
  const bad = exposed(stacks);
  if (bad.length === 0) return null;
  return `Content shows under the Example tag at ${bad.length} of ${stacks.length} points: the tag must sit on its opaque strip, above everything on the card.`;
}
