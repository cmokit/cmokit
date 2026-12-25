# CMOKit — Requirements

Each requirement carries a stable id. Ids are never reused. Decision records cite these ids; these
requirements cite no decision record.

## Out of scope

| Topic | Boundary |
|---|---|
| Hosting a site | CMOKit sits in front of a site its owner builds and hosts. The self-hosted engine runs no service for anyone. Hosted CMOKit serves a customer's landing page, waitlist, referral links and messages, and builds or hosts nothing else of the customer's site. |
| A page builder or CMS | Pages are made with whatever builds the site: a static site generator, a CMS or anything else. |
| A warehouse or BI layer | Conversion and revenue are read in the analytics tool they already land in. |
| Ad budgets and ad accounts | Paid acquisition is part of the loop. Ads run on the ad platforms, such as Meta and LinkedIn, in the person's own ad account, where CMOKit traffics them after their approval and within the budget they set, analyzes how they perform and plans the next round, and automates more of that as the person allows. The ad account, the budget and the money stay the person's; CMOKit holds no ad account of its own and never sets or raises a budget. |
| Editing and posting video | Posts are scheduled in the person's own tools, and published there, or, for a Reel CMOKit made, from its make card on the person's tap. A Reel is put together either by CMOKit, from the person's own clips, on-screen text and voiceover, or by the person in their own editing app, as they choose; any other editing stays in their tools. CMOKit posts nothing on its own. It sends a direct message only when a person taps Send on a reply they approved. |
| Compliance review | The content check flags claims a person may want to look at twice. It blocks nothing, gives no legal advice and is not a compliance engine. |
| Payment records | The payment processor is the system of record for subscriptions, invoices and charges. CMOKit counts credits, in the product's units, and keeps nothing about money. |
| The product itself | CMOKit reaches a product through its published API and its identity provider, and receives from it only usage. |
| Running in an adopter's own cloud | CMOKit runs on Cloudflare. An audited adopter relies on Cloudflare's own audit reports for it, and one that cannot use Cloudflare cannot use CMOKit's lifecycle. |
| Software with no hosted part | A skill or tool that runs entirely on a user's machine cannot have its access revoked. CMOKit gates only what a product hosts. |

## Serving — `SRV-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **SRV-01** | CMOKit works in front of a site on any host, built with any static site generator or CMS, with no change to how the site is built or hosted. | Must | Proposed |
| **SRV-02** | A variant is a page of the site, so a new variant is a content change rather than a change to CMOKit. | Must | Proposed |
| **SRV-03** | A visitor sees their assigned variant on first paint, with no flash of another. | Must | Proposed |
| **SRV-04** | A site works, showing its default variant, when every bought tool is unreachable. | Must | Proposed |
| **SRV-05** | Every query parameter a page is requested with reaches the page unchanged, through every variant and redirect; CMOKit removes only its own preview parameter. | Must | Proposed |

## Experiments — `EXP-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **EXP-01** | A visitor is assigned a variant once and keeps it across visits. | Must | Proposed |
| **EXP-02** | Whether a variant wins is decided by the experimentation tool's statistics, not by CMOKit. | Must | Proposed |
| **EXP-03** | A variant can be retired by a content change alone. | Should | Proposed |
| **EXP-04** | Visits by agents are labeled as such and kept out of experiment results. | Must | Proposed |
| **EXP-05** | A person or an agent plans, starts, reads and ends an experiment from CMOKit — its configuration, its command line and its MCP server — without opening the experimentation tool. | Must | Proposed |
| **EXP-06** | Starting or ending an experiment is a reviewed change to the configuration, which a person approves like any other. | Must | Proposed |

## Measurement — `MSR-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **MSR-01** | Every visit records its channel and its variant. | Must | Proposed |
| **MSR-02** | A funnel has one conversion event until its volume shows it needs more. | Must | Proposed |
| **MSR-03** | The conversion event is also recorded server-side, so a blocked script does not lose it. | Must | Proposed |
| **MSR-04** | One identity follows a person from the first visit through conversion, free trial, payment and cancellation, so revenue is attributed to the channel and variant that produced it. | Must | Proposed |
| **MSR-05** | Cost of acquisition and lifetime value by channel and variant are readable in one place without a warehouse. | Must | Proposed |
| **MSR-06** | A person whose first contact is outside the site — a registry or marketplace listing, an install inside an agent — is attributed to that channel at their first step through a page CMOKit serves, such as authorization consent or checkout. | Must | Proposed |
| **MSR-07** | Margin by channel and variant — revenue less usage at a configured cost per unit — is readable in one place without a warehouse. | Must | Proposed |
| **MSR-08** | A visit records its campaign parameters and the functional parameters the site names in configuration, such as a referral code, and a conversion carries those of the visitor's first arrival, wherever on the site it happens. No URL sent to analytics carries a query string or fragment; the parameters a visit records travel as properties of their own. | Must | Proposed |

## Leads — `LEAD-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **LEAD-01** | A captured lead reaches the messaging tool with its channel and variant without a person acting. | Must | Proposed |
| **LEAD-02** | No secret that can write to a bought tool is ever sent to a browser. | Must | Proposed |
| **LEAD-03** | A lead is told what will be sent to them and can stop it in one step. | Must | Proposed |
| **LEAD-04** | A site can keep a waitlist. Joining gives no access: a maintainer activates each person, or declines them, which sends nothing and only takes them off those waiting; an activated person is then sent the site's activation message, and a product the site sells lets an activated person in. Each person on the list has a referral link of their own, which keeps every query parameter of the page they joined on, and the list is ranked by how many people joined through it. | Must | Proposed |

## Subscriptions — `SUB-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **SUB-01** | A person starts a free trial by choosing a plan and giving a payment method, in one hosted checkout step of the payment processor's. | Must | Proposed |
| **SUB-02** | A free trial converts to a paid subscription without the person acting, after a reminder before the first charge. | Must | Proposed |
| **SUB-03** | A customer manages its payment method, invoices and cancellation in a self-service customer portal, without contacting anyone. | Must | Proposed |
| **SUB-04** | A subscription that becomes unpaid after dunning, or is canceled and reaches the end of its billing period, revokes the customer's access in the product; reactivating the subscription restores it. | Must | Proposed |
| **SUB-05** | Plans, prices, entitlements, trial length and the grace period after a failed payment are configuration, not code. | Must | Proposed |
| **SUB-06** | Every webhook event from the payment processor is verified before it is acted on, and acting on it twice has the effect of acting once. | Must | Proposed |
| **SUB-07** | Lifecycle events — trial started, trial converted, payment failed, subscription canceled, subscription reactivated — reach analytics and messaging. | Must | Proposed |

## Customers and users — `CUS-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **CUS-01** | A customer is who pays: one customer at the payment processor, with one or more users. A person may be a user of several customers. A product without organizations has customers of one user. | Must | Proposed |
| **CUS-02** | Every subscription, credit grant, credit balance and change of access belongs to a customer. | Must | Proposed |
| **CUS-03** | A customer is created at its first checkout, with the person who paid as its first user. A person activated without paying, as in a closed beta, becomes CMOKit's customer with no checkout: CMOKit makes their first brand, a customer with them as its first user, and they create their own content and landing page experiments and run their own activation funnel. Each brand is a customer, and any of its users may add another. | Must | Proposed |
| **CUS-04** | Revenue from a customer is attributed to the channel and variant of the person who converted it. A user who joins later is attributed to the invitation that brought them. | Must | Proposed |
| **CUS-05** | Billing and credit balance messages go to a customer's billing contacts. Product messages go to its users. | Must | Proposed |

## Credits — `CRD-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **CRD-01** | A product reports usage as usage events, each naming the user, the customer, a quantity and an idempotency key, and aggregated over a short period rather than sent per call. | Must | Proposed |
| **CRD-02** | The credit grants of each plan, top-up and free trial, and the rules for their rollover and expiry, are configuration. | Must | Proposed |
| **CRD-03** | A customer whose credit balance is exhausted loses access to metered features in the product; a credit grant that restores the balance restores that access. | Must | Proposed |
| **CRD-04** | The overage allowed between a customer's credit balance being exhausted and its metered features being blocked is configuration. | Must | Proposed |
| **CRD-05** | A credit balance falling below a configured threshold reaches analytics and the customer's billing contacts. | Must | Proposed |
| **CRD-06** | Usage is readable per user and per customer. | Must | Proposed |
| **CRD-07** | A user can buy a top-up from inside an agent session, through a link the product returns that carries their attribution. | Must | Proposed |
| **CRD-08** | A customer's shared credit balance can carry a usage limit per user, as configuration. | Should | Proposed |

## Product connection — `PRD-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **PRD-01** | A new user is given access through the product's own identity provider by a standard protocol: OpenID Connect for a person signing in, OAuth for an agent or MCP client acting for them. | Must | Proposed |
| **PRD-02** | What CMOKit asks of the product at each lifecycle event is configuration: which call, to which address. No code specific to one product lives in CMOKit. | Must | Proposed |
| **PRD-03** | CMOKit authenticates to the product as a client, holding only the privileges its calls need. | Must | Proposed |
| **PRD-04** | A product that is unreachable delays a change of access; it does not lose it. | Must | Proposed |
| **PRD-05** | Revoking a customer's access, or blocking its metered features, takes effect within a configured time for agent clients holding access tokens as well as for people signed in. Users of such a customer can still sign in to pay or buy a top-up. | Must | Proposed |

## Agents — `AGT-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **AGT-01** | Every page of a CMOKit site, and every page of CMOKit's own documentation, is also served as markdown, indexed by an `llms.txt`, with pricing as structured data. | Must | Proposed |
| **AGT-02** | CMOKit ships a skill that teaches a coding agent to use it correctly, and an MCP server, packaged together as one plugin. | Must | Proposed |
| **AGT-03** | The starter gives a product the means to ship its own skill, MCP server and plugin. | Must | Proposed |
| **AGT-04** | How correctly coding agents use a skill is measured by evals in CI, against more than one agent, and a release whose pass rate falls does not ship. | Must | Proposed |
| **AGT-05** | Installs by agents and first successful authenticated calls are funnel events, attributed to the agent client and registry where these can be told. | Must | Proposed |
| **AGT-06** | An agent can create, configure and run a CMOKit site locally with no prompts and no account at any bought tool. | Must | Proposed |

## The loop — `LOOP-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **LOOP-01** | An agent reads conversion and revenue by channel and variant on a schedule, and proposes the next variants as a change to the site: a change to its repository, or drafts in its CMS. | Must | Proposed |
| **LOOP-02** | No proposed variant reaches visitors until a person approves the change. | Must | Proposed |
| **LOOP-03** | The loop also proposes changes to a skill and its MCP tool descriptions, judged by their evals. | Should | Proposed |

## Hosted offering (`HST-`)

What hosted CMOKit must do, and how a customer is set up for it. A self-hosted adopter runs the engine on an account of its own; a hosted customer sets up none and moves no domain to CMOKit.

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **HST-01** | CMOKit's content service is offered hosted. A customer sets it up with a CMOKit account, a subscription and, where it has them, its event platform and its site's analytics, and nothing more: no terminal, no repository work and no Cloudflare account of the customer's own. | Must | Proposed |
| **HST-02** | A person has one CMOKit account. They create it and sign in to it with an email address, or with Instagram, Google, GitHub or Meta, and add more ways in on the account page, each of which signs them in to that same account. A sign-in with a way in that is not yet theirs, which makes an account nobody activated, asks whether they are new to CMOKit, and one who already uses it signs in the way they did before, which joins the new account to theirs; it can also join from its own page. An account needs no email address. It can have several, each proven and each signing in to it, and one of them is primary. Signing in with Google, GitHub or Meta at an address the person has already proven reaches that same account without the account page. Signing in identifies the person and grants CMOKit nothing else at that provider. Signing in with Instagram identifies the person by their own Meta login, not by a business account they manage, which others may manage too. | Must | Proposed |
| **HST-03** | Setup is guided in the person's own Claude, including subscribing and connecting the event platform and the site's analytics; each connection is connected and disconnected on its own page in the browser, which the conversation links to. | Must | Proposed |
| **HST-04** | A credential a customer gives CMOKit never passes through a conversation with a model. It is granted through the vendor's own authorization, or entered on a page of CMOKit's that the conversation links to, and it is held for that customer alone, encrypted, never logged and never shown again. | Must | Proposed |
| **HST-05** | A person's Claude reaches CMOKit on their behalf through an authorization the person grants by signing in and can revoke, never through a key the person copies. | Must | Proposed |
| **HST-08** | A solo creator runs CMOKit from the Claude account they already have, through its plugins and connectors, alongside any other plugins they use. | Must | Proposed |
| **HST-09** | CMOKit's hosted services run no model inference. Model work happens in the customer's own Claude account, so what the hosted services cost is storage, compute and bought tools. | Must | Proposed |
| **HST-10** | Each customer's data, credentials and connections are kept apart from every other customer's: nothing done for one customer reads or changes another's. A person who is a user of several customers names the one each action is for, and nothing done for one reaches another. On the account page they switch between their brands in one step, without signing in again. | Must | Proposed |
| **HST-11** | Everything the hosted offering does, anyone can do by deploying the same open-source packages to a Cloudflare account of their own. No feature is hosted only. | Must | Proposed |
| **HST-12** | A customer subscribes to hosted CMOKit, and manages and cancels its subscription, without contacting anyone. | Must | Proposed |
| **HST-13** | A customer can export everything CMOKit holds for it, in a readable form, and close its account, which deletes what CMOKit holds. | Must | Proposed |
| **HST-14** | CMOKit is its own first customer: its own site, on GitHub Pages, is built with CMOKit, and the short-form content that markets CMOKit to creators is made with the content plugin. | Must | Proposed |
| **HST-15** | While hosted CMOKit is in a closed beta, a user accepts its beta terms, on a page of CMOKit's that the conversation links to, before using anything but their account's status, and accepts each new version of them again. | Must | Proposed |
| **HST-16** | A hosted customer's landing page, waitlist, referral links and messages are run for it by CMOKit, with no Cloudflare account, repository or deploy of the customer's own, and no domain or DNS moved to CMOKit. | Must | Proposed |
| **HST-17** | A customer views and manages its profile, its brand context and the settings its CMOKit skills use, on CMOKit's account page at `app.cmokit.ai`, where an activated person's account is. | Must | Proposed |
| **HST-18** | A hosted customer gives its CMOKit-hosted landing page a custom domain of its own by adding a record at its own DNS provider, as landing page platforms such as Unbounce allow. cmokit.ai, CMOKit's own, is the first; every customer after it needs this. | Must | Proposed |
| **HST-19** | One account supports several brands, and each brand has its own social media connections. A brand may have none yet: its brand context, content and landing page work without them. | Must | Proposed |
| **HST-20** | Connecting a brand's social media account lets CMOKit work with it for that brand. It never makes that account anyone's way in. | Must | Proposed |
| **HST-21** | A brand's user invites another person to it, such as a creator inviting someone who helps run their brand, or a client inviting the marketing associate who runs its campaigns. Each keeps their own account. Once they accept, the invited person reads and changes that brand from their own Claude, signed in as themselves, and reaches none of the inviter's other brands. | Must | Proposed |
| **HST-22** | A person with several brands works on them at the same time, one in each Claude conversation, project or channel, without choosing a brand at sign-in or switching between them. Each place names its brand once, in a line in its instructions, and every action there is for that brand. When a place names none and the person has more than one, or names one that two of their brands share, CMOKit asks which instead of guessing, and every answer about a brand says which brand it is. | Must | Proposed |

## Content (`CNT-`)

A creator or small business grows a paying audience through short-form video, Instagram Reels and
TikTok first. Two early users anchor these requirements: CMOKit marketing itself to creators, and a
small business selling paid in-person events. The person using the content plugin is not a developer,
and works in claude.ai, the Claude desktop app and the Claude mobile app.

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **CNT-01** | A brand context holds the brand's positioning and what it sells; its audiences; its values, and what it will and will not say or claim; its voice and tone, with vocabulary to use and avoid, signature phrases and rhythm; approved and rejected examples; and a list of AI tells to avoid. | Must | Proposed |
| **CNT-02** | A brand has one primary audience and at most one secondary. Each records the situation its people are in, what they want, what stops them from buying, where they spend time and what they say in their own words, drawn from real customers, comments and messages, never from an invented demographic persona. | Must | Proposed |
| **CNT-03** | An audience may carry a few platform facts, so that content and the brand's ads on the ad platforms aim at the same people: location and radius, a minimum age, language, and for LinkedIn only, job titles or industries. | Should | Proposed |
| **CNT-04** | The brand context is bootstrapped at setup by a short, guided brand strategy exercise held in conversation, which one person working alone completes in one or two sittings. It drafts from what the person already has, such as a brand book, their site and past posts, and the person confirms it before anything is written from it. | Must | Proposed |
| **CNT-05** | Nothing in the brand context is invented. What the person has neither supplied nor confirmed is left empty and asked about, not guessed. | Must | Proposed |
| **CNT-06** | The brand context is read before anything is written, and every draft is checked against the brand's voice and its list of AI tells before the person sees it. | Must | Proposed |
| **CNT-07** | Every edit the person makes to a draft, every rejection with its reason, every approval and every result is kept as a signal for the brand it belongs to. | Must | Proposed |
| **CNT-08** | Changes to the brand context are proposed from those signals, each with the signals behind it, and a change takes effect only when the person approves it. | Must | Proposed |
| **CNT-09** | The brand context belongs to the person. They can see and edit all of it at any time, see every change made to it with when and why, undo any change, and take it with them in a readable form. | Must | Proposed |
| **CNT-10** | Content is planned backwards from what is being sold. Each week's plan starts from the events, offers and launches being promoted, and with nothing to promote there is no content beyond a small evergreen reserve. | Must | Proposed |
| **CNT-11** | An event sold on an event platform is read from that platform, with its page, its date and its capacity, and is never entered a second time. A registration on the platform is the event's conversion. | Must | Proposed |
| **CNT-12** | A piece has one job, one audience, one call to action, one destination and one tracked link, which differs only by the platform the piece is posted on. | Must | Proposed |
| **CNT-13** | Every piece is one of a small, fixed set of formats: teaser, spotlight, recap and community question. | Must | Proposed |
| **CNT-14** | Each piece is written in full: its hook, timed beats, on-screen text, caption, call to action and shot list, with the visuals it needs made in the brand's own visual identity. It names the media for each beat or slide, picked with the person from what they have or, for a beat that shows the product itself, a screen recording of it, and keeps every option considered for each with the piece: which the person saw, which was picked and which were dropped, each with why. It suggests its music: the kind, mood, tempo and search words for a track the person picks in the platform's own editor for the piece's mood and pacing, which the person may leave out when the voice carries the piece, with a reminder to pick one the platform allows in ads when the piece may be promoted and uses a track. | Must | Proposed |
| **CNT-15** | Real people and real footage are the default. Nothing written invents a person, a testimonial or a result. | Must | Proposed |
| **CNT-16** | Nothing is posted without a person's approval. Nothing is posted automatically, and no direct message is automated. | Must | Proposed |
| **CNT-17** | Each approved piece is handed off as steps the person follows in order: for a Reel CMOKit makes, its clips to upload and the video made from them to watch, change, save and post; otherwise, the values their own editing and posting tools take, ready to copy. What was posted, where and when, is recorded so that its results can be attributed. | Must | Proposed |
| **CNT-18** | A light check flags health or cure claims, before-and-after claims and testimonials with no consent noted, and reminds the person about music rights, flagging a track that cannot run in ads on a piece that may be promoted. It never blocks, and it is not a compliance review. A platform's own rules on content made with AI are checked separately. | Must | Proposed |
| **CNT-19** | Results are read weekly, per piece, per format and per audience, so that the audiences learn from use as the voice does. | Must | Proposed |
| **CNT-20** | An event's real capacity and remaining places can make its copy urgent, and nothing invents scarcity; its check-ins can feed its recap. | Should | Proposed |
| **CNT-21** | Content works with none of CMOKit's experiment features configured. Where CMOKit's measurement is present, a piece's tracked link joins it, so its visits and conversions are attributed like any other channel's. | Must | Proposed |
| **CNT-22** | A person plans, reviews, approves and records content, and reads its results, in claude.ai, the Claude desktop app and the Claude mobile app, with no terminal and no local files. The skill keeps nothing in files of its own: what it keeps is in CMOKit. | Must | Proposed |
| **CNT-23** | The Claude settings the content plugin depends on are listed. When one is missing, the person is told in plain words what is missing and how to turn it on, and the plugin does what it can without it. | Must | Proposed |
| **CNT-24** | How well the content skill writes in a brand's voice is measured by evals in CI, on invented brands: how closely its drafts match the brand's approved examples, and how many of the brand's AI tells they carry. A release whose scores fall does not ship. | Must | Proposed |
| **CNT-25** | An eval plays a series of a person's edits through learning from use, and shows the brand context improving: the changes proposed match the pattern of the edits, and drafts written after they are approved need fewer edits. | Must | Proposed |
| **CNT-26** | Evals also check the content opinions: one call to action per piece, no invented person, testimonial or result, and the light check flagging what it is meant to flag. | Should | Proposed |
| **CNT-27** | CMOKit's coding-agent skill can read a customer's brand context, so the variant pages it writes speak in the same voice, to the same audiences, as the brand's content. Experiments work without it. | Should | Proposed |
| **CNT-28** | Each week's plan is shaped by the results so far: it leans towards the formats, audiences and hooks whose pieces converted, keeps a share of pieces for trying something new, and acts on a difference only when enough pieces stand behind it. | Must | Proposed |
| **CNT-29** | Before a piece is drafted or handed off for posting, how its images, video and voice were made is known, and checked against each target platform's current rules on content made with AI, kept in one shared file that gives each rule's source, quoted evidence and the date it was last verified. A use a platform prohibits stops the piece from being handed off for posting until it is revised, and a rule not recently verified is never presented as settled. | Must | Proposed |
| **CNT-30** | The shared rules on content made with AI are checked against their sources every month by an automated process, which proposes any change for a person to review before it takes effect. | Must | Proposed |
| **CNT-31** | The content skill's guidance on experiments and their timing, what each platform rewards and measures, the craft of hooks and stories, emotional connection, and drawing out a creator's own stories and words rests on research kept with the skill, each part giving its sources, their dates and how strong the evidence is, and the date it is next reviewed: the platform part monthly, the experiment part quarterly, the rest yearly. A part past that date is named for review, and its findings are never presented as current. | Should | Proposed |
| **CNT-32** | Each thing a brand promotes carries the goal it is promoted for, which its pieces are judged by: joins to the brand's waitlist, registrations or ticket sales for an event, purchases or bookings, or reaching new people with nothing to sell yet, with a target and a date when the person has one. The person confirms it, and no experiment for it is designed without it. | Must | Proposed |
| **CNT-33** | Every experiment a brand runs keeps a decision record: its hypothesis and the evidence behind it, the options considered and why each was passed over, the one thing changed and what was held the same, the result it is judged by with its prediction, win bar, read date and how sure the read can be, its result against the prediction, and what was decided next and why. A record is never rewritten once it closes, and the brand's earlier records are read before a new experiment is proposed, so a question already decided is tested again only with new evidence. | Must | Proposed |
| **CNT-34** | Every step that records a decision, a value to paste or a number is a card backed by CMOKit's tools; Claude drafts and interprets, and a person's tap records the decision. A piece's brief is approved only by a tap on its brief card, or on Approve the week on the plan card that shows it. The brief card shows the piece as a storyboard, each beat's clip beside its words. Once a brief has been approved, a save that changes only what follows from its words, such as a beat's timing, its shot or the notes, keeps the approval; a save that changes what the audience sees or hears asks again about those changes alone, each shown in place with its old words struck and counted once with the other parts the same edit changed, and Approve approves them together, naming how many, or the person approves them one at a time. A change to a spoken line of a Reel whose voiceover is recorded asks for the voiceover again, naming the beats that say something new, and the make card waits while any change waits for approval. How a Reel CMOKit makes is cut, tight or natural, is part of what the audience sees: the brief card shows it with its beats drawn as their shots, and the person changes it there like the brief's words. Approving a Reel CMOKit makes starts its video once its clips and voiceover are in; a change to the brand context is approved, and an experiment started, only by a tap on their card. Text a person edits and saves on an approved piece's upload page, a beat's on-screen text or the voiceover's script, is their approval of the brief with that change. The week's plan card shows each drafted brief, and one tap there starts the week's experiments and approves its briefs together. The server works out what is arithmetic: the week a plan is for, the day an experiment is read, whether its win bar was met and its label. | Must | Proposed |
| **CNT-35** | Once a week, on a day the person picks, they get one digest: last week's results, the one change they point to, and next week's plan with every piece's brief drafted, with the week's questions asked together at its end. The first digest of each month also reviews the month: what was adopted, what to stop, and any brand context changes. No planning session is needed. | Must | Proposed |
| **CNT-36** | Outside the digest, the person is told only what needs them: a step only they can do, a post doing at least twice the brand's usual reach, an experiment's result that changes the plan, something broken, or an offer coming up with nothing planned for it. Everything else is recorded without a message. | Must | Proposed |
| **CNT-37** | The content skill reads results, analyzes experiments, plans the week, designs its experiments and drafts every brief on its own. The person approves the plan, each brief, each brand context change and any spend, and only they tell their stories, film, record their voice and post. A kind of decision taken in words moves to the skill only when the person says so, and a decision taken on a card never does. | Must | Proposed |
| **CNT-38** | A person puts a piece's clips and a Reel's voiceover into CMOKit from their phone, on one page the make card links, one card at a time that they swipe or step through in any order, with where they are and what is ready shown over them: each beat that needs a clip has its one instruction and takes a video of any length up to 1 GB, and the voiceover is recorded on the page, or chosen as a recording: its card shows the whole script to read through, and a teleprompter switch scrolls it through a reading band at a speed they set with a slider, from slower to faster, and its text at a size they set with a second slider, from smaller to larger, to practice without recording, starting after a 3, 2, 1 countdown when they press Play, with Pause or a tap on the text, Back to the start of the beat or the one before, Next, Start over and a tap on any beat, then records a take after a 3, 2, 1 countdown while it scrolls, which they can pause and resume, with the buttons or a tap on the text, to listen back before saving; a take read to the beats shows where each beat starts in it, and the video cuts each beat there. Where CMOKit makes the Reel, the voiceover is put together beat by beat: a beat, or a run of beats, is recorded alone, after the end of the beat before plays, and played back on into the beat after; a beat whose line another Reel of the same experiment recorded word for word takes that recording; the card lists each beat with where its recording comes from, and the make and brief cards name the beats left to record. Each file lands on its beat or as the voiceover the moment it is sent, replaces any upload before it, and is shown to the brand's users alone. From any card they can edit its on-screen text or the script, and saving it approves that change, or leave a question for Claude, which keeps their place, answers it in the chat and links back to that card. | Must | Proposed |
| **CNT-39** | Each brand has a default for who puts its Reels together, CMOKit or the person in Edits, which the person sets when the brand is set up and changes any time, and every Reel's make card switches that one Reel the other way in one tap. A Reel CMOKit makes is rendered from its uploaded clips, on-screen text and voiceover as a vertical video for each hook, which the person watches, changes and has made again, saves, posts to Instagram from the make card with one tap, or finishes in Edits. | Must | Proposed |
| **CNT-40** | Every clip and video a card asks the person to look at or approve plays on that card, on their phone, with one tap and no sign-in; where the card can't play it, one tap opens a page that plays it at once. It stays private to the brand's users: a link that plays it without a sign-in names that one file and stops working on its own. | Must | Proposed |
| **CNT-41** | A brand's Instagram direct messages show in the person's Claude, newest first, each new one with the time left to answer it, and Claude drafts a reply to each in the brand's voice. A reply is sent only when the person taps Send on it on its card, within the time Instagram allows after the person's last message; one they wrote again since is shown to the person first, and nothing is sent once the time has passed. CMOKit keeps no message, only the replies drafted until each is sent. Messages come with the brand's one Instagram connection, with no separate connection to set up. | Should | Proposed |

## Paid promotion (`PAID-`)

A brand pays to promote what it has already posted. The ads run on the ad platforms, Meta for
Instagram and Facebook, and LinkedIn, in the brand's own ad accounts. Most creators run a personal account beside a business one they barely use, and few have
the accounts, links and roles that promoting a post needs.

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **PAID-01** | A brand promotes its posts with paid ads, which run on the ad platforms: Meta, for Instagram and Facebook, and LinkedIn. They run in the brand's own ad accounts there, and are set up and run from the person's own Claude. | Must | Proposed |
| **PAID-02** | Promotion works from what the brand has: personal and business accounts alike. CMOKit knows which account types, Pages, ad accounts, links and roles each platform needs before a post can be promoted, and takes the brand from what it has to what it needs, saying what each change does before it is made. | Must | Proposed |
| **PAID-03** | Setting up and running promotion is guided in the conversation and done for the person. They do two things themselves: sign in to the platform, and enter payment card details, each on the platform's own page, opened for them with exact instructions. | Must | Proposed |
| **PAID-04** | A setup check finds what is missing or wrong in a brand's paid setup, such as an account type, a link, a role, a payment method or a post that cannot be promoted, and gives each problem with its fix, step by step. It runs before every spend and whenever the person says something is not working, and fixes what it can. | Must | Proposed |
| **PAID-05** | Nothing is spent without the person's approval of that spend: the post, budget, dates, audience and spend limit. A spend limit is suggested before the first campaign. | Must | Proposed |
| **PAID-06** | A promotion's results are read with the brand's content results, per piece, in the weekly review. | Must | Proposed |
| **PAID-07** | A brand and a creator promote a post together as a partnership ad, from either one's post. | Should | Proposed |

## Non-functional — `NFR-`

| Id | Requirement | Priority | Status |
|---|---|---|---|
| **NFR-01** | A site adopts CMOKit by adding a dependency and configuration, and upgrades by changing a version. | Must | Proposed |
| **NFR-03** | Every bought tool sits behind an interface, so a business can use another vendor for the same job. | Should | Proposed |
| **NFR-04** | A business can run CMOKit's whole test suite with no account at any bought tool. | Must | Proposed |
| **NFR-05** | Every secret CMOKit's own deployment runs with is supplied by the deploying environment, never committed and never logged. A credential a customer gives CMOKit, such as an event platform's key, is not one of these: it is held as `HST-04` requires. | Must | Proposed |
| **NFR-06** | Every part of CMOKit scales to zero: with no traffic and no events it runs nothing but its nightly backup (`NFR-07`), and costs nothing beyond that run's and its bought tools' own charges. | Must | Proposed |
| **NFR-07** | Every record CMOKit keeps of a customer or a person is copied each night to storage outside the store it lives in, which no one, CMOKit's own deploy included, can change or delete for 90 days; each copy is deleted the day after. Short-lived sign-in values, which a restore makes again by signing in, screen recordings, which are made again by recording them, and rendered videos, which are made again by rendering the clips and voiceover the backup keeps, are the only records left out. An operator can put back any one customer's records as they were at a restore point taken each night and before each deploy in the last 30 days, or as a night's copy holds them, without touching any other customer's, and can undo it; a restore never brings back a person who deleted their account. A drill proves both ways back every quarter and keeps its result. | Must | Proposed |
| **NFR-08** | Every change to how CMOKit keeps a customer's records is a numbered migration in code: it runs once on each customer's records, as one transaction, is recorded with when it ran, and either finishes or leaves the records as they were. Records newer than the running code are never written by it. | Must | Proposed |
