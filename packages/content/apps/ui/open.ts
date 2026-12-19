// Opens a page outside Claude by the host's open-link, which Claude confirms with its own Open link
// dialog. One tap can reach the card as two clicks (a phone's ghost click, or a second tap while the
// dialog comes up), and each would put up its own dialog. So the same link opens once: a second ask
// while the first is still with the host, or just after, gets the first one's answer.
import { type App } from '@modelcontextprotocol/ext-apps';

/** How long after the host answers that the same link still counts as the same tap. */
const SAME_TAP_MS = 1500;

const asking = new Map<string, Promise<boolean>>();

/** Asks the host to open url, once for a burst of taps; true when the host opened it. */
export function openLink(app: App, url: string): Promise<boolean> {
  const already = asking.get(url);
  if (already) return already;
  const asked = app.openLink({ url }).then(
    (answer) => !answer.isError,
    () => false,
  );
  asking.set(url, asked);
  void asked.then(() =>
    setTimeout(() => {
      if (asking.get(url) === asked) asking.delete(url);
    }, SAME_TAP_MS),
  );
  return asked;
}
