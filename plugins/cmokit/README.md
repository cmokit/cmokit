# cmokit

A plugin for Claude's chat, on the web, desktop and mobile, that plans, writes and checks one brand's
Reels, carousels, photo posts and Stories, reports what worked in one weekly digest, and reviews how the
brand's waitlist page converts, proposing one change at a time. It holds three skills:
`content`, for everyday work; `brand-sprint`, which runs GV's Brand Sprint and a backwards press
release once for a new brand or a rebrand, self-guided or led by a facilitator, so the content skill doesn't carry it afterwards;
and `paid`, which sets up and fixes the brand's Meta and LinkedIn accounts for promoting its posts,
doing each step without an API in the agent's own browser, and promotes posts within a budget the
person approves. The ads run on Meta and LinkedIn, in the brand's own ad accounts.
Everything it keeps (the brand context, the pieces, their tracked links and results) lives
on CMOKit's content server, reached through CMOKit's connector, so every skill that serves the brand
reads the same context.

## What it needs

Set up on the web or the desktop app; everything after works on a phone.

| Needed | Where it is turned on |
|---|---|
| A plan with plugins (Pro, Max, Ultra, Team or Enterprise) | Your Claude plan |
| This plugin, added from this repository's marketplace | Customize, then Plugins, on the web or desktop |
| Code execution on | "Code execution and file creation" in Claude's settings |
| CMOKit's connector, signed in | Comes with the plugin; you sign in the first time a skill uses it |
| The brand's event calendar, connected once | The one-time link the skill gives you |
| For visuals: a Claude Design system, published as your default | Claude Design |
| Optional: a weekly scheduled task that writes the weekly digest | Any conversation |
| For `paid`: an agent with a browser, such as Claude in Chrome, to do setup steps that have no API | The agent you run Claude in; without one, you do those steps, guided one at a time |

The plugin declares CMOKit's hosted address, `https://mcp.cmokit.ai/mcp`, and signing in routes you
to your customer's records; if your account belongs to more than one customer, you choose which one
when you sign in. Add CMOKit to Claude by that address only: CMOKit's sign-in grants access to
`https://mcp.cmokit.ai/mcp`, so a customer's own path, `/customers/<slug>/mcp`, cannot sign in from Claude.
Where Claude runs the plugin somewhere that can't reach that address, add it yourself as a custom
connector in Claude's settings; the account page shows it to copy.
When something is missing, the skill says what and how to turn it on.

## Updates

The plugin carries no version, so every change merged into this repository reaches it, in step with
CMOKit's hosted server. Claude's apps update it on their own. In Claude Code, run
`claude plugin marketplace update cmokit` to update it, or turn on auto-update for the `cmokit`
marketplace, which is off by default for marketplaces outside Anthropic's own.

The decisions behind it are ADR-0021, ADR-0022, ADR-0024, ADR-0025, ADR-0029, ADR-0034, ADR-0050 and ADR-0054.
