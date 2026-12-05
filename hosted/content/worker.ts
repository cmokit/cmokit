// Hosted CMOKit's content server (ADR-0016, ADR-0029): the open-source content server, deployed to
// CMOKit's own Cloudflare account by the deploy-hosted workflow. `Access` is what the billing
// lifecycle's PRODUCT binding names (ADR-0004, ADR-0017). Its pages wear CMOKit's own look (ADR-0046),
// its waitlist, setup, boost, make and status tools show the cards the package's build makes (ADR-0049), bundled as text by
// the `Text` rule in wrangler.jsonc, and its account page is the React one the build makes (ADR-0051).
/// <reference path="./html.d.ts" />
import { createContentWorker, issuerTokens } from '@cmokit/content/worker';
import waitlist from '@cmokit/content/apps/waitlist.html';
import setup from '@cmokit/content/apps/setup.html';
import boost from '@cmokit/content/apps/boost.html';
import make from '@cmokit/content/apps/make.html';
import status from '@cmokit/content/apps/status.html';
import brief from '@cmokit/content/apps/brief.html';
import brand from '@cmokit/content/apps/brand.html';
import plan from '@cmokit/content/apps/plan.html';
import { portal } from '@cmokit/content/apps/portal.js';
import { fonts } from '../fonts/fonts.ts';

const { worker, Customer, Access } = createContentWorker({ tokens: issuerTokens, fonts, apps: { waitlist, setup, boost, make, status, brief, brand, plan }, portal });

export { Customer, Access };
export default worker;
