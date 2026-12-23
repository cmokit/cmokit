// Hosted CMOKit's watch (ADR-0084): the tail Worker the issuer and the content server send their events
// to, deployed first by the deploy-hosted workflow so both can name it. It keeps a year of log lines in
// the locked logs bucket and emails the operator when a request fails.
import { createWatchWorker } from '@cmokit/content/watch';

export default createWatchWorker();
