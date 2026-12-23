// The account page (ADR-0041, ADR-0051), in React: the same components render it on the server and
// make it interactive in the browser, from one view the server builds. On a phone it is three tabs,
// Home, Waitlist and Account, each at a path of its own, and a piece's upload page with none; every
// change posts a form to the server, which answers with the tab the change was made on and a notice.
// Until a new creator's setup is done, Home leads them through it, each step marked done from what the
// server holds.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { SHOWN, type AccountTab, type AccountView } from '../../src/pages.ts';
import type { WaitlistEntry } from '../../src/customer.ts';
import { goesWithIt } from '../../src/brand-deletion.ts';
import { Badge } from '../ui/badge.tsx';
import { Button, buttonVariants } from '../ui/button.tsx';
import { CopyBlock } from '../ui/copy-block.tsx';
import { Input, Label, Textarea } from '../ui/input.tsx';
import { MarkdownText } from '../ui/markdown.tsx';
import { Notice } from '../ui/notice.tsx';
import { cn } from '../ui/cn.ts';
import { UploadPage } from './upload.tsx';

type Customer = NonNullable<AccountView['customer']>;
type Waitlist = NonNullable<Customer['waitlist']>;

/** What a person sees for a brand they never named, such as the first one made when they were activated. */
const UNNAMED_BRAND = 'Unnamed brand';

const ACCESS: Record<string, string> = {
  trial: 'Free trial',
  active: 'Active',
  lapsed: 'Lapsed: pay to reopen your records',
};

const TABS: { tab: AccountTab; path: string; label: string }[] = [
  { tab: 'home', path: '/', label: 'Home' },
  { tab: 'waitlist', path: '/waitlist', label: 'Waitlist' },
  { tab: 'account', path: '/account', label: 'Account' },
];

/** A new creator's setup: two steps here, the rest in Claude Desktop (ADR-0024, ADR-0029), and the page their Reels send people to (ADR-0050). */
const SETUP = [
  'Sign in',
  'Name your brand',
  'Add CMOKit to Claude Desktop',
  'Sign in from Claude',
  'Set up your brand',
  'Measure your page',
  'Plan your first Reel',
];

const CLAUDE_STEPS = [
  'Open Claude Desktop and go to Customize, then Plugins. It needs Claude Pro or higher.',
  "Add CMOKit's marketplace, cmokit/cmokit on GitHub, then add the cmokit plugin.",
  'Turn on "Code execution and file creation" in Claude\'s settings.',
  'Ask Claude to set up your brand with CMOKit. Sign in when it asks, the same way you signed in here.',
];

const brandName = (name: string | null): string => name ?? UNNAMED_BRAND;
const day = (at: string): string => at.slice(0, 10);
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function Portal({ view, tab }: { view: AccountView; tab: AccountTab }) {
  const [notice, setNotice] = useState(view.notice);
  // The notice came with the address a change sent the person back to; without it, a reload shows none.
  useEffect(() => {
    if (view.notice && location.search) history.replaceState(null, '', location.pathname);
  }, [view.notice]);
  const shownNotice = notice && (
    <Notice tone={notice.tone} onDismiss={() => setNotice(undefined)} className="mb-5">
      {notice.text}
    </Notice>
  );
  // A piece's upload page stands alone, with no tab bar; a piece it can't show leaves the notice alone.
  if (tab === 'upload') {
    return (
      <Shell>
        {shownNotice}
        {view.upload ? (
          <UploadPage view={view.upload} />
        ) : (
          <Note>
            <Link href="/">Your account</Link>
          </Note>
        )}
      </Shell>
    );
  }
  // A brand's new invite link stands alone too, in a block with a button that copies it.
  if (tab === 'invite') {
    return (
      <Shell>
        {shownNotice}
        {view.invite ? (
          <InviteLink invite={view.invite} />
        ) : (
          <Note>
            <Link href="/account">Your account</Link>
          </Note>
        )}
      </Shell>
    );
  }
  // The page after a brand is deleted stands alone, on the brand the person is on now.
  if (tab === 'deleted') {
    return (
      <Shell>
        {view.deleted ? (
          <BrandDeleted deleted={view.deleted} />
        ) : (
          <Note>
            <Link href="/">Your account</Link>
          </Note>
        )}
      </Shell>
    );
  }
  const c = view.customer;
  // Deleting a brand takes two pages of its own: what goes with it, then the typed confirmation.
  if (tab === 'delete' && c && view.deleting) {
    return (
      <Shown.Provider value={c.slug}>
        <Shell>
          {shownNotice}
          <DeleteBrandStep
            c={c}
            name={brandName(c.brands.find((b) => b.slug === c.slug)?.name ?? null)}
            step={view.deleting}
          />
        </Shell>
      </Shown.Provider>
    );
  }
  if (!c) {
    return (
      <Shell>
        {shownNotice}
        {view.join !== undefined ? <NotActivated view={view} /> : <NoCustomer view={view} />}
      </Shell>
    );
  }
  const tabs = TABS.filter((t) => t.tab !== 'waitlist' || c.waitlist);
  const shown = tabs.some((t) => t.tab === tab) ? tab : 'home';
  const name = brandName(c.brands.find((b) => b.slug === c.slug)?.name ?? null);
  return (
    <Shown.Provider value={c.slug}>
      <Shell tabs={<TabBar tabs={tabs} shown={shown} />}>
        {shownNotice}
        {shown === 'waitlist' ? (
          <WaitlistTab w={c.waitlist!} />
        ) : shown === 'account' ? (
          <AccountTabView c={c} name={name} view={view} />
        ) : (
          <HomeTab c={c} name={name} email={view.email} />
        )}
      </Shell>
    </Shown.Provider>
  );
}

function Shell({ children, tabs }: { children: ReactNode; tabs?: ReactNode }) {
  return (
    <div className={cn('min-h-dvh', tabs && 'pb-[calc(5.5rem+env(safe-area-inset-bottom))]')}>
      <header className="flex min-h-16 items-center border-b border-line px-4 pt-[env(safe-area-inset-top)]">
        <span className="inline-flex items-center gap-2 font-display text-lg font-semibold tracking-tight">
          <svg
            className="h-[1.375rem] w-[1.375rem] text-accent"
            viewBox="0 0 32 32"
            aria-hidden="true"
          >
            <circle
              cx="16"
              cy="16"
              r="10.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeDasharray="52 14"
              strokeLinecap="round"
              transform="rotate(-50 16 16)"
            />
          </svg>
          CMOKit
        </span>
      </header>
      <main className="mx-auto max-w-lg px-4 pt-6 pb-12">{children}</main>
      {tabs}
    </div>
  );
}

function TabBar({ tabs, shown }: { tabs: typeof TABS; shown: AccountTab }) {
  return (
    <nav
      aria-label="Account"
      className="fixed inset-x-0 bottom-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-lg auto-cols-fr grid-flow-col px-4">
        {tabs.map((t) => (
          <a
            key={t.tab}
            href={t.path}
            aria-current={t.tab === shown ? 'page' : undefined}
            className={cn(
              '-mt-px flex min-h-14 items-center justify-center border-t-2 text-sm font-semibold no-underline',
              t.tab === shown
                ? 'border-accent text-accent'
                : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {t.label}
          </a>
        ))}
      </div>
    </nav>
  );
}

function H1({ children }: { children: ReactNode }) {
  return (
    <h1 className="mb-4 font-display text-[1.625rem] leading-tight font-semibold tracking-tight text-balance">
      {children}
    </h1>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 border-t border-line pt-6">
      <h2 className="mb-3 font-display text-lg leading-tight font-semibold tracking-tight">
        {title}
      </h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Link({
  href,
  children,
  external,
}: {
  href: string;
  children: ReactNode;
  external?: boolean;
}) {
  return (
    <a
      href={href}
      className="text-accent underline decoration-1 underline-offset-[.18em] hover:text-accent-strong"
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
    </a>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

function Rows({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="m-0 list-none border-t border-line p-0">
      {children}
    </ul>
  );
}

function Row({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line py-3">
      <div className="flex min-w-0 flex-[1_1_14rem] flex-col [overflow-wrap:anywhere]">
        {children}
      </div>
      {end}
    </li>
  );
}

/** The brand the page shows, which every change made on it names, so it acts on that brand alone. */
const Shown = createContext<string | undefined>(undefined);

/** The hidden field naming the brand the page shows. */
function ShownField() {
  const slug = useContext(Shown);
  return slug ? <input type="hidden" name={SHOWN} value={slug} /> : null;
}

/** A form that posts to the server, which answers with the tab it was made on. */
function Post({
  action,
  children,
  className,
}: {
  action: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <form method="post" action={action} className={cn('space-y-3', className)}>
      <ShownField />
      {children}
    </form>
  );
}

function Wide({ children, primary }: { children: ReactNode; primary?: boolean }) {
  return (
    <Button type="submit" variant={primary ? 'primary' : 'outline'} size="md" className="w-full">
      {children}
    </Button>
  );
}

function SignedIn({ view }: { view: AccountView }) {
  const as = view.email ?? (view.handle ? `@${view.handle}` : null);
  return (
    <p>
      Signed in
      {as ? (
        <>
          {' '}
          as <strong className="font-semibold">{as}</strong>
        </>
      ) : null}
      .
    </p>
  );
}

function SignOut() {
  return (
    <Post action="/signout">
      <Wide>Sign out</Wide>
    </Post>
  );
}

/**
 * Deleting the account (ADR-0053): it names what goes and that it cannot be undone, and asks for the
 * word delete typed, so no tap alone deletes anything.
 */
function DeleteAccount({ from }: { from: 'home' | 'account' }) {
  return (
    <Section title="Delete your account">
      <p>
        Deleting your account deletes every brand you're the only member of. Brands you share stay
        with their other members. It cannot be undone.
      </p>
      {from === 'account' && <Note>Download your data above first if you want to keep it.</Note>}
      <Post action="/account/delete">
        <input type="hidden" name="from" value={from} />
        <Label htmlFor="delete-confirm">Type delete to confirm</Label>
        <Input
          id="delete-confirm"
          name="confirm"
          required
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Button type="submit" variant="danger" size="md" className="w-full">
          Delete my account
        </Button>
      </Post>
    </Section>
  );
}

function NotActivated({ view }: { view: AccountView }) {
  return (
    <div className="space-y-4">
      <H1>You're not activated yet</H1>
      <p>CMOKit is in a closed beta, and you can use it once you're activated from its waitlist.</p>
      {view.join && (
        <p>
          <Link href={view.join}>Join the waitlist</Link>
        </p>
      )}
      <SignedIn view={view} />
      {view.handle && (
        <p>
          To use CMOKit with Instagram, comment your waitlist code on one of CMOKit's Reels from @
          {view.handle}. Once you're activated, signing in with Instagram lets you in.
        </p>
      )}
      {view.addWay ? (
        <Post action="/ways">
          <p>
            Already use CMOKit with another way in? Sign in with it, and this sign-in joins that
            account.
          </p>
          <Wide primary>I already use CMOKit</Wide>
        </Post>
      ) : (
        <p>If you joined with another account, sign out and sign in with that one.</p>
      )}
      <SignOut />
      {view.deletable && <DeleteAccount from="home" />}
    </div>
  );
}

function NoCustomer({ view }: { view: AccountView }) {
  return (
    <div className="space-y-4">
      <H1>Your CMOKit account</H1>
      <SignedIn view={view} />
      <p>
        This account has no CMOKit subscription yet. Ask Claude to set CMOKit up, and come back here
        afterwards.
      </p>
      <SignOut />
      {view.deletable && <DeleteAccount from="home" />}
    </div>
  );
}

/** Where the brand's setup stands, from what the server holds, and the one step to take next; nothing once it is done. */
function Setup({ c, named, email }: { c: Customer; named: boolean; email: string | null }) {
  const setup = c.setup ?? { claude: true, measured: true, planned: true, home: '', connector: '' };
  const done = [
    true,
    named,
    setup.claude,
    setup.claude,
    c.brand.version > 0,
    setup.measured,
    setup.planned,
  ];
  const next = done.indexOf(false);
  if (next === -1) return null;
  return (
    <div className="space-y-4">
      <Note>
        Setup: step {next + 1} of {SETUP.length}
      </Note>
      <NextStep next={next} home={setup.home} connector={setup.connector} email={email} />
      <Rows label="Setup">
        {SETUP.map((label, i) => (
          <Row
            key={label}
            end={
              done[i] ? (
                <Badge>Done</Badge>
              ) : i === next || (i === 3 && next === 2) ? (
                <Badge variant="accent">Next</Badge>
              ) : (
                <Badge>Later</Badge>
              )
            }
          >
            <span>
              {i + 1}. {label}
            </span>
          </Row>
        ))}
      </Rows>
    </div>
  );
}

function StepTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="font-display text-lg leading-tight font-semibold tracking-tight">{children}</h2>
  );
}

function NextStep({
  next,
  home,
  connector,
  email,
}: {
  next: number;
  home: string;
  connector: string;
  email: string | null;
}) {
  if (next === 1) {
    return (
      <>
        <StepTitle>Name your brand</StepTitle>
        <p>It's the name you'll see here and in Claude.</p>
        <Post action="/brands/name">
          <input type="hidden" name="from" value="home" />
          <Label htmlFor="brand-first">Brand name</Label>
          <Input id="brand-first" name="name" maxLength={60} required autoComplete="organization" />
          <Wide primary>Save name</Wide>
        </Post>
      </>
    );
  }
  if (next <= 3) {
    const body = `${CLAUDE_STEPS.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nCMOKit's address in Claude: ${connector}\nYour CMOKit account: ${home}`;
    const mail = `mailto:${email ? encodeURIComponent(email) : ''}?subject=${encodeURIComponent('Set up CMOKit in Claude Desktop')}&body=${encodeURIComponent(body)}`;
    return (
      <>
        <StepTitle>Finish setup on a computer</StepTitle>
        <p>The rest of setup happens in Claude Desktop.</p>
        <ol className="list-decimal space-y-2 pl-5">
          {CLAUDE_STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <p>
          <Link href={mail}>Email these steps to myself</Link>
        </p>
        <Note>This step is marked done once your Claude connects.</Note>
      </>
    );
  }
  if (next === 4) {
    return (
      <>
        <StepTitle>Set up your brand in Claude</StepTitle>
        <p>
          In Claude Desktop, ask Claude to set up your brand with CMOKit. It asks about your brand,
          and saves its context here once you approve it.
        </p>
      </>
    );
  }
  if (next === 5) {
    return (
      <>
        <StepTitle>Measure your page</StepTitle>
        <p>
          Put your waitlist form on the page your Reels send people to. CMOKit then counts that
          page's visits beside its joins, and each week Claude tells you how it converts and the one
          change to try next.
        </p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>On the Waitlist tab, add your site's address.</li>
          <li>Copy the form shown there, and paste it into that page.</li>
          <li>Open the page once in your browser.</li>
        </ol>
        <p>
          <Link href="/waitlist">Go to the Waitlist tab</Link>
        </p>
        <Note>This step is marked done once a visit to your page is counted.</Note>
      </>
    );
  }
  return (
    <>
      <StepTitle>Plan your first Reel</StepTitle>
      <p>
        In Claude Desktop, ask Claude to plan this week's content with CMOKit. It writes your first
        Reel's brief.
      </p>
    </>
  );
}

/** The address Claude connects to, to add by hand where the plugin's own connector can't reach it. */
function ClaudeAddress({ connector, name }: { connector: string; name: string }) {
  return (
    <>
      <p>
        If Claude asks for CMOKit's address, or the plugin can't connect, add a custom connector in
        Claude's settings with this address. When you sign in, pick {name} at "Which brand?".
      </p>
      <CopyBlock text={connector} label="Copy the address" />
    </>
  );
}

function HomeTab({ c, name, email }: { c: Customer; name: string; email: string | null }) {
  const named = !c.rename || c.brands.find((b) => b.slug === c.slug)?.name != null;
  const { version, at, sections, offers } = c.brand;
  return (
    <div className="space-y-4">
      <H1>{name}</H1>
      <Setup c={c} named={named} email={email} />
      <p>
        Access: {ACCESS[c.access] ?? c.access}.
        {c.manage && (
          <>
            {' '}
            <Link href={c.manage}>Manage your subscription</Link>.
          </>
        )}
      </p>
      {c.terms && (
        <Section title="Beta terms">
          <p>
            {c.terms.accepted ? (
              <>
                You accepted{' '}
                <Link href={c.terms.url} external>
                  the beta terms
                </Link>
                , version {c.terms.version}.
              </>
            ) : (
              <>
                You have not accepted{' '}
                <Link href={c.terms.url} external>
                  the beta terms
                </Link>{' '}
                (version {c.terms.version}) yet.{' '}
                <Link href={c.terms.link ?? ''}>Read and accept them</Link>.
              </>
            )}
          </p>
        </Section>
      )}
      {c.setup && (
        <Section title="Claude">
          <ClaudeAddress connector={c.setup.connector} name={name} />
        </Section>
      )}
      <Section title="Connections">
        {c.connections.length ? (
          <ul className="list-disc space-y-2 pl-5">
            {c.connections.map((x) => (
              <li key={`${x.vendor}:${x.name}`}>
                {x.vendor}: {x.name}
              </li>
            ))}
          </ul>
        ) : (
          <p>Nothing connected yet.</p>
        )}
        {c.missing.length > 0 && (
          <>
            <p>Not connected yet:</p>
            <ul className="list-disc space-y-2 pl-5">
              {c.missing.map((m) => (
                <li key={m.label}>
                  {m.label}
                  {m.optional ? ' (optional)' : ''}: <Link href={m.link}>connect</Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
      {c.meta !== undefined && (
        <Section title="Meta ads">
          <MetaAds ads={c.meta} />
        </Section>
      )}
      <Section title="Brand context">
        {version === 0 ? (
          <p>No brand context yet. Ask Claude to build it with you.</p>
        ) : (
          <>
            <p>
              Version {version}
              {at ? `, approved ${day(at)}` : ''}.
            </p>
            {sections.map((s) => (
              <div key={s.title}>
                <h3 className="mb-1 font-semibold">{s.title}</h3>
                <MarkdownText text={s.text} />
              </div>
            ))}
            {offers.length > 0 && (
              <div>
                <h3 className="mb-1 font-semibold">Offers</h3>
                <ul className="list-disc space-y-2 pl-5">
                  {offers.map((o) => (
                    <li key={o}>{o}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        <p>To change your brand context or settings, ask Claude.</p>
      </Section>
    </div>
  );
}

/** Where a person on the waitlist came from, as the tracking tags of the page they joined on. */
function cameFrom(source: Record<string, string>): string {
  const tags = Object.entries(source);
  return tags.length
    ? `, came from ${tags.map(([name, value]) => `${name}=${value}`).join(' ')}`
    : '';
}

function Person({ p }: { p: WaitlistEntry }) {
  const status = p.activated ? (
    <Badge>Activated {day(p.activated)}</Badge>
  ) : p.declined ? (
    <Badge>Declined {day(p.declined)}</Badge>
  ) : (
    <form method="post" action="/waitlist/activate">
      <ShownField />
      <input type="hidden" name="email" value={p.email} />
      <Button type="submit" variant="primary">
        Activate
      </Button>
    </form>
  );
  return (
    <Row end={status}>
      <strong className="font-semibold">{p.email}</strong>
      <span className="text-sm text-muted">
        {p.instagram
          ? `Instagram @${p.instagram}, commented on ${plural(p.engaged, 'Reel')}, `
          : ''}
        joined {day(p.joined)}, {plural(p.referrals, 'referral')}
        {cameFrom(p.source)}
      </span>
    </Row>
  );
}

function WaitlistTab({ w }: { w: Waitlist }) {
  return (
    <div className="space-y-4">
      <H1>Waitlist</H1>
      <p>
        People join from a form on your site. Joining gives no access until you activate them.
        {w.grantsCmokit ? ' Activating someone here lets them sign in and use CMOKit.' : ''} CMOKit
        sends no email yet, so tell them yourself.
      </p>
      {w.people.length ? (
        <>
          <p>
            {w.people.length} on the waitlist, ranked by referrals plus Reels commented on, then who
            joined first.
          </p>
          <Rows label="Waitlist">
            {w.people.map((p) => (
              <Person key={p.email} p={p} />
            ))}
          </Rows>
        </>
      ) : (
        <p>Nobody is on the waitlist yet.</p>
      )}
      {w.instagram !== undefined && (
        <Section title="Instagram">
          <Instagram account={w.instagram} />
        </Section>
      )}
      <Section title="Your site">
        <Post action="/waitlist/sites">
          <Label htmlFor="waitlist-sites">Your site addresses, one per line</Label>
          <Textarea id="waitlist-sites" name="sites" rows={3} defaultValue={w.sites.join('\n')} />
          <Wide>Save site addresses</Wide>
        </Post>
        {w.sites.length ? (
          <>
            <p>
              Paste this into the page your Reels send people to, on{' '}
              {w.sites.length === 1 ? 'that site' : 'those sites'}. It counts the page's visits too,
              so you can see how it converts.
            </p>
            <CopyBlock text={w.snippet} label="Copy the form" />
          </>
        ) : (
          <p>Add your site's address first, and the form to paste into it shows here.</p>
        )}
      </Section>
    </div>
  );
}

/** The brand's Meta ad accounts, for promoting its posts: connect them, or disconnect them. */
function MetaAds({ ads }: { ads: Customer['meta'] }) {
  if (!ads) {
    return (
      <>
        <p>
          Connect Meta to promote your posts on Instagram and Facebook. Meta asks you to pick your
          business portfolio, its ad accounts, Pages and Instagram accounts. No ad runs without your
          approval.
        </p>
        <p>
          Use a computer: Meta connects ad accounts only in a computer's web browser, and on a phone
          it answers that you don't have access.
        </p>
        <Post action="/meta/connect">
          <Wide primary>Connect Meta ads</Wide>
        </Post>
      </>
    );
  }
  return (
    <>
      {ads.adAccounts.length ? (
        <ul className="list-disc space-y-2 pl-5">
          {ads.adAccounts.map((a) => (
            <li key={a.id}>
              {a.name}: {a.status}
              {a.currency ? `, ${a.currency}` : ''}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          Connected, but Meta shared no ad account. Connect again and pick one, or ask Claude to set
          one up.
        </p>
      )}
      <Post action="/meta/connect">
        <Wide>Connect again</Wide>
      </Post>
      <Post action="/meta/disconnect">
        <Wide>Disconnect Meta ads</Wide>
      </Post>
    </>
  );
}

/** The brand's Instagram account: connect it, count comments on its Reels, or disconnect it. */
function Instagram({ account }: { account: Waitlist['instagram'] }) {
  if (!account) {
    return (
      <>
        <p>
          Connect your brand's Instagram business or creator account. People on your waitlist then
          comment their code on your Reels, and each Reel they comment on moves them up.
        </p>
        <Post action="/instagram/connect">
          <Wide primary>Connect Instagram</Wide>
        </Post>
      </>
    );
  }
  const counted = account.counted
    ? `Last counted ${account.counted.at.slice(0, 16).replace('T', ' ')} UTC: ${plural(account.counted.people, 'person', 'people')} on your waitlist commented on your last ${plural(account.counted.reels, 'Reel')}.`
    : 'Not counted yet.';
  return (
    <>
      <p>{`Connected: @${account.username}. ${counted}`}</p>
      <Post action="/instagram/count">
        <Wide primary>Count comments on your Reels</Wide>
      </Post>
      <Post action="/instagram/disconnect">
        <Wide>Disconnect Instagram</Wide>
      </Post>
    </>
  );
}

/** The link a brand's user sends to invite someone to it (HST-21), made once and shown once. */
function InviteLink({ invite }: { invite: NonNullable<AccountView['invite']> }) {
  return (
    <div className="space-y-4">
      <H1>Invite someone to {invite.name ?? 'this brand'}</H1>
      <p>
        Send this link to the person you are inviting. CMOKit sends no email yet, so send it
        yourself. It works once, for a week.
      </p>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Invite link</p>
        <CopyBlock text={invite.link} label="Copy link" />
      </div>
      <p>
        They sign in with their own CMOKit account, or make one, and then become a user of this
        brand, as you are. Anyone with the link can accept it, so send it only to them.
      </p>
      <p>
        <Link href="/account">Back to your account</Link>
      </p>
    </div>
  );
}

/** The person's email addresses, their primary marked, each of the others made primary or removed (ADR-0082). */
function EmailAddresses({
  view,
  emails,
}: {
  view: AccountView;
  emails: NonNullable<AccountView['emails']>;
}) {
  return (
    <Section title="Email addresses">
      <p>
        {emails.length > 0
          ? 'Each address signs you in to this account. Your primary address is the one people on your brands see.'
          : "You don't need an email address. Add one to sign in with a code."}
      </p>
      {emails.length > 0 && (
        <Rows label="Email addresses">
          {emails.map((e) => (
            <Row
              key={e.address}
              end={
                e.primary ? (
                  <Badge>Primary</Badge>
                ) : view.editEmails ? (
                  <div className="flex gap-2">
                    <Post action="/emails/primary" className="space-y-0">
                      <input type="hidden" name="address" value={e.address} />
                      <Button type="submit" variant="outline" size="md">
                        Make primary
                      </Button>
                    </Post>
                    <Post action="/emails/remove" className="space-y-0">
                      <input type="hidden" name="address" value={e.address} />
                      <Button type="submit" variant="outline" size="md">
                        Remove
                      </Button>
                    </Post>
                  </div>
                ) : null
              }
            >
              <span>{e.address}</span>
            </Row>
          ))}
        </Rows>
      )}
      {view.addWay && (
        <Post action="/ways">
          <input type="hidden" name="kind" value="email" />
          <Wide>Add an email address</Wide>
        </Post>
      )}
    </Section>
  );
}

/** The other ways in, and, for an account with only one, a suggestion to add a second (ADR-0082). */
function WaysIn({ view, ways }: { view: AccountView; ways: string[] }) {
  return (
    <Section title="Ways in">
      {ways.length > 0 && (
        <>
          <p>Each of these signs you in to this same account.</p>
          <ul className="list-disc space-y-2 pl-5">
            {ways.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </>
      )}
      {view.addWay && view.alone && (
        <Note>{`Add a second way in, so you can still sign in if you can't use ${view.alone}.`}</Note>
      )}
      {view.addWay && (
        <Post action="/ways">
          <Wide>Add a way in</Wide>
        </Post>
      )}
    </Section>
  );
}

function AccountTabView({ c, name, view }: { c: Customer; name: string; view: AccountView }) {
  const others = c.brands.filter((b) => b.slug !== c.slug);
  const current = c.brands.find((b) => b.slug === c.slug)?.name ?? '';
  return (
    <div className="space-y-4">
      <H1>Account</H1>
      <SignedIn view={view} />
      {view.emails && <EmailAddresses view={view} emails={view.emails} />}
      {view.ways && <WaysIn view={view} ways={view.ways} />}
      <p>Brand: {name}.</p>
      {(c.addBrand || c.rename || c.invite || others.length > 0) && (
        <Section title="Brands">
          <p>
            Each brand has its own brand context, connections and content, and after the beta its
            own subscription.
          </p>
          <p>{name} (shown on this page)</p>
          {others.map((b) => (
            <Post
              key={b.slug}
              action="/brands/switch"
              className="flex items-center justify-between gap-3 space-y-0"
            >
              <input type="hidden" name="brand" value={b.slug} />
              <span>{brandName(b.name)}</span>
              <Button type="submit" variant="outline" size="md">
                Switch
              </Button>
            </Post>
          ))}
          {c.invite && (
            <Post action="/brands/invite">
              <Note>Invite someone who helps run {name}. They sign in with their own account.</Note>
              <Wide>Invite someone to {name}</Wide>
            </Post>
          )}
          {c.rename && (
            <Post action="/brands/name">
              <Label htmlFor="brand-rename">Name of the brand shown on this page</Label>
              <Input id="brand-rename" name="name" maxLength={60} required defaultValue={current} />
              <Wide>Rename</Wide>
            </Post>
          )}
          {c.addBrand && (
            <Post action="/brands">
              <Label htmlFor="brand-name">New brand's name</Label>
              <Input id="brand-name" name="name" maxLength={60} required />
              <Wide>Add a brand</Wide>
            </Post>
          )}
        </Section>
      )}
      {c.people && (
        <Section title={`People on ${name}`}>
          {c.people.users.map((u) =>
            u.you ? (
              <p key={u.person}>{u.label} (you)</p>
            ) : (
              <Post
                key={u.person}
                action="/brands/remove"
                className="flex items-center justify-between gap-3 space-y-0"
              >
                <input type="hidden" name="person" value={u.person} />
                <span className="min-w-0 break-words">{u.label}</span>
                <Button type="submit" variant="outline" size="md">
                  Remove
                </Button>
              </Post>
            ),
          )}
          {c.people.invites.length > 0 && <p>Invites not yet accepted:</p>}
          {c.people.invites.map((i) => (
            <Post
              key={i.id}
              action="/brands/invite/cancel"
              className="flex items-center justify-between gap-3 space-y-0"
            >
              <input type="hidden" name="invite" value={i.id} />
              <span className="min-w-0 break-words">
                Made by {i.by}, works until {day(i.expires)}
              </span>
              <Button type="submit" variant="outline" size="md">
                Cancel
              </Button>
            </Post>
          ))}
          <Note>
            Removing someone takes this brand away from them here and in Claude at once. What the
            brand holds stays.
          </Note>
        </Section>
      )}
      <Section title="Your data">
        <p>
          <Link href="/export">Download everything CMOKit holds for this brand</Link>
        </p>
        <SignOut />
      </Section>
      {c.deletable && (
        <Section title="Delete this brand">
          <p>Deletes {name} for everyone on it.</p>
          <ButtonLink href="/brands/delete" variant="danger">
            Delete {name}
          </ButtonLink>
        </Section>
      )}
      {view.deletable && <DeleteAccount from="account" />}
    </div>
  );
}

/** A link that looks like one of the page's buttons, for a step that opens a page rather than changes anything. */
function ButtonLink({
  href,
  variant,
  children,
}: {
  href: string;
  variant: 'primary' | 'outline' | 'ghost' | 'danger';
  children: ReactNode;
}) {
  return (
    <a href={href} className={cn(buttonVariants({ variant, size: 'md' }), 'w-full')}>
      {children}
    </a>
  );
}

/**
 * Deleting a brand (HST-13, HST-21): first what goes with it, its connections and the other people who
 * lose it named, then the word delete typed, so no tap alone deletes anything.
 */
function DeleteBrandStep({
  c,
  name,
  step,
}: {
  c: Customer;
  name: string;
  step: 'ask' | 'confirm';
}) {
  if (step === 'confirm') {
    return (
      <div className="space-y-4">
        <H1>This can't be undone</H1>
        <Post action="/brands/delete">
          <Label htmlFor="brand-delete-confirm">Type delete to confirm.</Label>
          <Input
            id="brand-delete-confirm"
            name="confirm"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <Button type="submit" variant="destructive" size="md" className="w-full">
            Delete brand
          </Button>
        </Post>
        <ButtonLink href="/account" variant="ghost">
          Cancel
        </ButtonLink>
      </div>
    );
  }
  const connected = [...new Set(c.connections.map((k) => k.label))];
  const others = (c.people?.users ?? []).filter((u) => !u.you).map((u) => u.label);
  return (
    <div className="space-y-4">
      <H1>Delete {name}?</H1>
      <ul className="list-disc space-y-2 pl-5">
        {goesWithIt(connected, others).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <Note>Your other brands and your sign-in stay.</Note>
      <ButtonLink href="/export" variant="outline">
        Download its data first
      </ButtonLink>
      <ButtonLink href="/brands/delete?step=confirm" variant="danger">
        Continue
      </ButtonLink>
      <ButtonLink href="/account" variant="ghost">
        Cancel
      </ButtonLink>
    </div>
  );
}

/** The page after a brand is deleted: which one, and the brand the person is on now. */
function BrandDeleted({ deleted }: { deleted: NonNullable<AccountView['deleted']> }) {
  const next = brandName(deleted.next);
  return (
    <div className="space-y-4">
      <div
        aria-hidden="true"
        className="mt-6 grid h-14 w-14 place-items-center rounded-full bg-sunk text-ink"
      >
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </div>
      <H1>{brandName(deleted.name)} is deleted</H1>
      <Note>You're on {next} now.</Note>
      <ButtonLink href="/" variant="primary">
        Go to {next}
      </ButtonLink>
    </div>
  );
}
