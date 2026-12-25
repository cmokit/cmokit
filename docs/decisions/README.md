# Decision records

MADR 4.0.0 with the local rules in [ADR-0001](0001-documentation-structure.md). Start a new record
from [adr-template.md](adr-template.md).

| Record | Decision | Status |
|---|---|---|
| [0001](0001-documentation-structure.md) | Documentation structure | Proposed |
| [0002](0002-the-engine-is-a-dependency-a-site-is-content.md) | The engine is a dependency, and a site is content | Proposed |
| [0003](0003-the-server-part-runs-on-cloudflare-workers.md) | The server part runs on Cloudflare Workers alone | Proposed |
| [0004](0004-a-product-is-reached-by-calling-its-api.md) | A product's lifecycle is reached by calling its API, not by events it sends | Proposed |
| [0005](0005-a-product-reports-usage-and-cmokit-acts-on-the-balance.md) | A product reports usage to CMOKit, which debits the customer's credit ledger and acts on its balance | Proposed |
| [0006](0006-credits-are-a-ledger-of-cmokits-own-on-cloudflare.md) | Credits are a ledger of CMOKit's own, in a Durable Object per customer, and all of CMOKit's storage is on Cloudflare | Proposed |
| [0007](0007-typescript-on-node-for-everything.md) | TypeScript on Node for everything | Proposed |
| [0008](0008-the-environment-reaches-the-workers-through-variables-alone.md) | The deploying environment reaches the Workers through variables and secrets alone | Proposed |
| [0009](0009-a-variant-is-a-page-the-edge-chooses.md) | A variant is a page of the site, and the edge chooses which one a visitor is served | Proposed |
| [0010](0010-experiments-and-analytics-run-on-posthog.md) | Experiments and analytics run on PostHog, behind interfaces named for each job | Proposed |
| [0011](0011-packages-publish-javascript-built-from-their-source.md) | Packages publish JavaScript built from their TypeScript, and the repository runs the source | Proposed |
| [0012](0012-money-runs-on-stripe-alone.md) | Money runs on Stripe alone, behind a payments interface | Proposed |
| [0013](0013-experiments-are-declared-in-configuration-and-synced-to-the-tool.md) | Experiments are declared in CMOKit's configuration, and the deploy makes the experiments tool match | Proposed |
| [0014](0014-lead-messages-are-sequences-of-cmokits-own.md) | A lead's messages are a sequence declared in CMOKit's configuration, kept in a Durable Object per lead | Proposed |
| [0015](0015-email-is-sent-through-sendgrid.md) | Email is sent through SendGrid, behind the messaging interface | Proposed |
| [0016](0016-the-hosted-content-service-is-one-multi-tenant-deployment-on-cmokits-own-cloudflare.md) | The hosted content service is one multi-tenant deployment, on CMOKit's own Cloudflare account | Proposed |
| [0017](0017-hosted-cmokit-is-billed-and-gated-by-cmokits-own-lifecycle.md) | Hosted CMOKit is billed and gated by CMOKit's own lifecycle, and meters nothing yet | Proposed |
| [0018](0018-cmokit-accounts-sign-in-through-an-issuer-of-cmokits-own.md) | CMOKit accounts sign in through an issuer of CMOKit's own, with an email code, Google, GitHub or Meta, and no password | Proposed |
| [0019](0019-setup-is-a-conversation-that-hands-every-credential-to-a-page.md) | Setup is a conversation in Claude, and every credential is given on a page, never in the conversation | Proposed |
| [0020](0020-the-hosted-content-service-publishes-to-no-site.md) | The hosted content service publishes to no site, and a piece's destination is any URL | Proposed |
| [0021](0021-the-content-workflow-is-an-agent-skill-run-in-the-persons-own-claude.md) | The content workflow and its opinions are an agent skill, run in the person's own Claude | Proposed |
| [0022](0022-cmokits-chat-skills-are-one-plugin-cmokit-in-this-repositorys-marketplace.md) | CMOKit's chat skills are one plugin, cmokit, in this repository's marketplace | Proposed |
| [0023](0023-the-brand-context-is-kept-by-cmokits-server-and-read-through-its-connector.md) | The brand context is kept by CMOKit's server, versioned, and read through its connector before every draft | Proposed |
| [0024](0024-onboarding-picks-one-of-three-paths-by-what-the-brand-already-has.md) | Onboarding picks one of three paths by what the brand already has, and every path ends in the same closing steps | Proposed |
| [0025](0025-the-weekly-review-steers-the-next-plan-and-proposes-brand-context-changes.md) | The weekly review learns from each piece's signals and results, steering the next plan and proposing brand context changes, under one rule of evidence | Proposed |
| [0026](0026-pieces-come-in-four-formats-one-for-each-moment-of-what-is-sold.md) | Pieces come in four formats, one for each moment of what is sold | Proposed |
| [0027](0027-visual-identity-and-visuals-are-the-persons-claude-design-system.md) | Visual identity lives in the person's Claude Design design system, and visuals are made in Claude Design from it | Proposed |
| [0028](0028-posting-stays-with-the-persons-own-tools-and-so-does-editing-when-they-make-a-reel-in-edits.md) | The person posts each piece, from their own tools or by Post now on a Reel CMOKit made, and CMOKit records what was posted | Proposed |
| [0029](0029-a-small-remote-mcp-server-is-the-content-plugins-connector.md) | A small remote MCP server at one hosted address, where every call names its brand, is the content plugin's connector, and checks tokens it does not issue | Proposed |
| [0030](0030-the-content-server-keeps-each-customers-records-in-a-durable-object-of-its-own.md) | The content server keeps each customer's records in a Durable Object of its own, and stores nothing it can read elsewhere | Proposed |
| [0031](0031-a-tracked-link-is-the-destination-with-utm-parameters-naming-the-piece.md) | A tracked link is the destination's own URL with UTM parameters naming the piece, so content needs none of the engine | Proposed |
| [0032](0032-events-are-read-from-the-event-platform-luma-first-by-a-weekly-pull.md) | Events and registrations are read from the event platform behind an events interface, Luma first, by a pull when results are read | Proposed |
| [0033](0033-the-light-check-runs-in-the-skill-and-never-blocks.md) | The light check runs in the skill, a script and Claude's own reading, and never blocks | Proposed |
| [0034](0034-the-content-plugin-names-the-claude-settings-it-needs-and-says-when-one-is-missing.md) | The content plugin names the Claude settings it depends on, and says in plain words when one is missing | Proposed |
| [0035](0035-the-issuers-people-sessions-and-tokens-are-kept-in-d1-by-better-auth.md) | The issuer's people, sessions and tokens are kept in D1 by Better Auth | Proposed |
| [0036](0036-a-funnel-piece-is-measured-by-reading-the-sites-own-posthog-read-only.md) | A piece sent to a page the engine serves is measured by reading the site's own PostHog, read-only | Proposed |
| [0037](0037-platform-ai-content-rules-are-a-reviewed-file-in-the-skill-refreshed-monthly-in-ci.md) | Platforms' rules on AI-made content are a reviewed file in the content skill, refreshed monthly by a model in CI that proposes a pull request | Proposed |
| [0038](0038-a-pull-request-is-opened-ready-for-review-and-a-deterministic-policy-decides-whether-it-may-merge.md) | A pull request is opened ready for review, and a deterministic policy decides whether it may merge without the maintainer | Proposed |
| [0039](0039-beta-terms-are-accepted-on-a-one-time-page-and-kept-with-the-customer.md) | Beta terms are accepted on a one-time page the conversation links to, and kept with the customer | Superseded by ADR-0047 |
| [0040](0040-a-hosted-customers-landing-page-and-waitlist-are-served-by-cmokit-at-a-domain-the-customer-points-at-it.md) | A hosted customer's landing page and waitlist are served by CMOKit, at a custom domain the customer points at it | Proposed |
| [0041](0041-the-account-page-is-served-by-the-content-server-and-signs-in-through-the-issuer-as-an-oauth-client.md) | The account page is served by the content server, and signs in through the issuer as an OAuth client | Proposed |
| [0042](0042-hosted-cmokit-is-priced-per-brand-and-cmokits-own-account-page-activates-its-waitlist.md) | Hosted CMOKit is priced per brand, and CMOKit's own account page activates its waitlist | Proposed |
| [0043](0043-each-brands-waitlist-is-kept-by-the-content-server-and-any-page-on-its-sites-joins-it.md) | Each brand's waitlist is kept by the content server, and any page on the brand's sites joins it | Proposed |
| [0044](0044-a-brands-people-move-through-one-funnel-and-the-waitlist-is-its-first-stage.md) | A brand's people move through one funnel, and the waitlist is its first stage | Proposed |
| [0045](0045-a-brand-connects-instagram-through-unified-login-and-people-prove-their-handle-by-commenting-their-code.md) | A brand connects Instagram through Unified Login, and people prove their handle by commenting their code on its Reels | Proposed |
| [0046](0046-cmokits-own-pages-share-one-stylesheet-from-its-design-system-and-serve-their-fonts-themselves.md) | CMOKit's own pages share one stylesheet from its design system, and serve their fonts themselves | Proposed |
| [0047](0047-beta-terms-are-accepted-once-signed-in-when-due-and-kept-with-the-customer.md) | Beta terms are accepted once signed in, when due, and kept with the customer | Proposed |
| [0048](0048-creators-sign-in-with-instagram-and-cmokits-waitlist-lets-them-in-by-the-handle-they-proved.md) | Creators sign in with Instagram, and CMOKit's waitlist lets them in by the handle they proved | Proposed |
| [0049](0049-the-cards-claude-shows-are-mcp-apps-written-in-react-and-built-into-one-page-each.md) | The cards Claude shows are MCP Apps, written in React and built into one page each | Proposed |
| [0050](0050-a-brands-funnel-counts-visits-from-its-waitlist-form-as-daily-counts-behind-a-store-interface.md) | A brand's funnel counts visits from its waitlist form, as daily counts behind a store interface | Proposed |
| [0051](0051-the-account-page-is-react-rendered-on-the-server-and-hydrated-in-the-browser.md) | The account page is React, rendered on the server and hydrated in the browser | Proposed |
| [0052](0052-a-skill-is-evaluated-by-a-script-of-its-own-run-on-claude-only-when-a-maintainer-labels-the-pull-request.md) | A skill is evaluated by a script of its own, run on Claude only when a maintainer labels the pull request | Proposed |
| [0053](0053-a-person-deletes-their-account-on-the-account-page-which-erases-their-brands-and-their-sign-in.md) | A person deletes their account on the account page, which erases their brands and their sign-in | Proposed |
| [0054](0054-paid-promotion-runs-through-cmokits-tools-where-a-platform-has-an-api-and-the-agents-own-browser-where-it-has-none.md) | Paid promotion is set up and run by the person's agent, through CMOKit's tools where a platform has an API and the agent's own browser where it has none | Proposed |
| [0055](0055-a-pieces-music-is-picked-by-the-person-in-edits-from-the-skills-mood-and-search-words.md) | A piece's music is picked by the person in Edits, from the skill's mood and search words | Proposed |
| [0056](0056-an-experiment-is-a-decision-record-kept-by-the-content-server-and-judged-by-the-goal-of-the-offer-it-promotes.md) | An experiment is a decision record kept by the content server, and judged by the goal of the offer it promotes | Proposed |
| [0057](0057-the-cards-and-account-page-are-recorded-in-ci-from-passing-browser-runs-against-a-local-stand-in-stack.md) | The cards and account page are recorded in CI from passing browser runs against a local stand-in stack | Proposed |
| [0058](0058-marketing-clips-are-recorded-from-a-read-only-copy-of-a-brand-on-the-local-stack-and-kept-with-the-piece-they-are-for.md) | Marketing clips are recorded from a read-only copy of a brand on the local stack, and kept with the piece they are for | Proposed |
| [0059](0059-a-persons-clips-and-voiceover-are-uploaded-in-parts-on-the-account-page-and-kept-with-the-piece-they-are-for.md) | A person's clips and voiceover are uploaded in parts on the account page, and kept with the piece they are for | Proposed |
| [0060](0060-a-reel-is-put-together-by-cmokit-with-ffmpeg-in-a-cloudflare-container-or-by-the-person-in-edits-as-the-brand-chooses.md) | A Reel is put together by CMOKit, with FFmpeg in a Cloudflare Container, or by the person in Edits, as the brand chooses | Proposed |
| [0061](0061-a-kept-video-plays-on-the-card-that-shows-it-from-a-link-cmokit-signs-for-a-few-hours.md) | A kept video plays on the card that shows it, from a link CMOKit signs for a few hours | Proposed |
| [0062](0062-a-brands-instagram-messages-are-read-live-through-its-linked-page-and-a-reply-is-sent-only-by-a-tap-on-the-messages-card.md) | A brand's Instagram messages are read live through its linked Page, and a reply is sent only by a tap on the messages card | Proposed |
| [0063](0063-the-renderers-base-image-is-cmokits-own-copy-in-githubs-container-registry-pinned-by-digest.md) | The renderer's base image is CMOKit's own copy in GitHub's container registry, pinned by digest | Proposed |
| [0064](0064-logic-is-unit-tested-in-plain-functions-and-each-areas-coverage-is-held-to-a-floor-that-only-rises.md) | Logic is unit tested in plain functions, and each area's coverage is held to a floor that only rises | Proposed |
| [0065](0065-main-changes-only-through-a-pull-request-that-passes-one-required-check.md) | `main` changes only through a pull request that passes one required check, All gates | Proposed |
| [0066](0066-hosted-cmokit-deploys-each-merge-after-all-gates-pass-on-it-tagged-with-its-commit.md) | Hosted CMOKit deploys each merge to `main` once All gates pass on it, and each Worker version carries its commit | Proposed |
| [0067](0067-dependencies-and-actions-are-pinned-exactly-and-updated-monthly-after-a-cooldown.md) | Dependencies and actions are pinned exactly, and updated monthly after a cooldown | Proposed |
| [0068](0068-ci-checks-vulnerabilities-and-the-workflows-security-and-repository-settings-guard-the-rest.md) | CI checks vulnerabilities and the workflows' security, and repository settings guard the rest | Proposed |
| [0069](0069-apache-2-0-is-the-license-and-contributions-come-in-under-it-with-no-cla-or-sign-off.md) | Apache 2.0 is the license, and contributions come in under it with no CLA or sign-off | Proposed |
| [0070](0070-packages-are-versioned-each-on-its-own-with-changesets-and-released-when-ci-passes.md) | Packages are versioned each on its own with Changesets, and released when CI passes | Proposed |
| [0071](0071-published-interfaces-are-committed-and-a-change-to-one-is-reviewed.md) | Published interfaces are committed, and a change to one is reviewed | Proposed |
| [0072](0072-code-is-formatted-by-prettier-and-ci-fails-on-unformatted-code.md) | Code is formatted by Prettier, and CI fails on unformatted code | Proposed |
| [0073](0073-code-is-linted-by-oxlint-type-aware-with-a-budget-per-area-that-only-falls.md) | Code is linted by oxlint, type-aware, with a budget per area that only falls | Proposed |
| [0074](0074-unused-files-exports-and-dependencies-fail-ci.md) | Unused files, exports and dependencies fail CI | Proposed |
| [0075](0075-each-worker-is-tested-through-its-real-entry-point-in-cloudflares-local-runtime.md) | Each Worker is tested through its real entry point in Cloudflare's local runtime | Proposed |
| [0076](0076-a-pull-requests-changed-logic-lines-are-mutation-tested-and-held-to-80-percent.md) | A pull request's changed logic lines are mutation tested and held to 80% | Proposed |
| [0077](0077-a-leads-key-is-a-keyed-hash-under-a-secret-the-lifecycle-keeps.md) | A lead's key is a keyed hash of their address, under a secret the lifecycle makes and keeps | Proposed |
| [0078](0078-every-card-follows-nine-rules-of-one-design.md) | Every card follows nine rules of one design | Proposed |
| [0079](0079-the-backlog-is-github-issues-of-four-kinds-ordered-by-priority-labels-the-maintainer-sets.md) | The backlog is GitHub issues of four kinds, ordered by priority labels the maintainer sets | Proposed |
| [0080](0080-sign-in-codes-are-sent-through-cloudflare-email-sending-from-the-issuers-own-binding.md) | Sign-in codes are sent through Cloudflare Email Sending, from the issuer's own binding | Proposed |
| [0081](0081-a-card-tap-carries-one-key-and-the-content-server-applies-it-once.md) | A card's tap carries one key, and the content server applies it once | Proposed |
| [0082](0082-an-account-has-no-email-address-or-several-each-proven-and-one-of-them-primary.md) | An account has no email address or several, each proven, and one of them primary | Proposed |
| [0083](0083-the-hosted-deploy-checks-first-deploys-the-issuer-then-marks-restore-points-before-the-content-server.md) | The hosted deploy checks first, deploys the issuer, then marks every brand's restore point before the content server | Proposed |
| [0084](0084-hosted-cmokits-workers-send-every-event-to-a-tail-worker-that-keeps-a-year-of-logs-and-emails-on-failures.md) | Hosted CMOKit's Workers send every event to a tail Worker that keeps a year of logs and emails on failures | Proposed |
| [0085](0085-the-upload-test-takes-a-file-only-at-an-address-sealed-for-its-card-and-keeps-none.md) | The upload test takes a file only at an address sealed for its card, and keeps none of it | Proposed |
| [0086](0086-no-package-s-modules-import-each-other-in-a-cycle-by-the-imports-that-run.md) | No package's modules import each other in a cycle, by the imports that run | Proposed |
| [0087](0087-the-nightly-backup-copies-each-uploaded-clip-and-voiceover-once-and-an-operator-action-puts-lost-ones-back.md) | The nightly backup copies each uploaded clip and voiceover once, and an operator action puts lost ones back | Proposed |
| [0088](0088-a-sites-configuration-and-what-the-parts-share-are-a-package-of-their-own-with-no-dependencies.md) | A site's configuration and what the parts share are a package of their own, with no dependencies | Proposed |
| [0089](0089-a-card-tap-address-works-once-for-an-hour-and-each-tap-is-an-audit-log-line.md) | A card's tap address works once, for an hour, and each tap is an audit log line | Proposed |
| [0090](0090-a-paid-tests-pieces-are-boosted-together-as-one-meta-ab-test.md) | A paid test's pieces are boosted together, as one Meta A/B test | Proposed |
| [0091](0091-a-reels-voiceover-is-put-together-beat-by-beat-and-a-line-another-reel-recorded-is-not-recorded-again.md) | A Reel's voiceover is put together beat by beat, and a line another Reel recorded is not recorded again | Proposed |

## Status of this corpus

**Every record is `proposed`, apart from one superseded record.** None is `accepted` yet.

Acceptance is the maintainer's call alone, and it is not a claim that a record was reviewed. It
means what the record decides is built, has been evaluated, and has run in production for a while,
so a changed mind from then on becomes a superseding record that leaves the old reasoning in place.

So a new record starts `proposed`, and a session or contributor never moves it. When the maintainer
accepts records, the change is a pull request of its own that touches nothing but statuses: the
records' `status` lines and this index's Status column. CI fails any other pull request that
changes a status, and any new record that does not start `proposed` (ADR-0001).
