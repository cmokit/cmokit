// The make card's boost form (ADR-0049, ADR-0054): what a posted piece's boost is for, its budget, its end, the audience it aims
// at, the ad account's spend limit where it has none, and whether the post is about one of Meta's special
// ad categories. Propose calls boost_propose, which changes nothing at Meta, and opens the boost card in
// place with the proposal and the most it can spend: only Approve there spends (PAID-05). The form asks
// only for what boost_options says can be proposed, and checks every value first, so Propose does not
// fail on something the person could have seen.
import { useState, type ReactNode } from 'react';
import { Button } from '../ui/button.tsx';
import { Input, Label, Select } from '../ui/input.tsx';
import { money } from '../boost/view.ts';
import {
  AUDIENCE_NAMES,
  CATEGORIES,
  boostArgs,
  boostFormOf,
  earliestEnd,
  goalName,
  testMost,
  type BoostForm as Form,
  type BoostOptions,
} from './view.ts';

export function BoostForm({
  options,
  busy,
  propose,
  cancel,
  said,
}: {
  options: Extract<BoostOptions, { ready: true }>;
  busy: boolean;
  propose(args: Record<string, unknown>): void;
  cancel(): void;
  /** What came of the last Propose, shown above its button. */
  said: ReactNode;
}) {
  const [form, setForm] = useState<Form>(() => boostFormOf(options));
  const [about, setAbout] = useState(false);
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const checked = boostArgs(options, form);
  const most = testMost(options, form);
  const label = 'text-xs font-medium text-muted';

  return (
    <form
      aria-label={options.test ? 'Boost the test' : 'Boost this post'}
      className="flex flex-col gap-3 rounded-md border border-line bg-surface p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if ('args' in checked) propose(checked.args);
      }}
    >
      <h3 className="m-0 text-base font-semibold">
        {options.test ? `Boost the test's ${options.test.of} posts` : 'Boost this post'}
      </h3>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="boost-goal" className={label}>
          Goal
        </Label>
        <Select
          id="boost-goal"
          value={form.goal}
          disabled={busy}
          onChange={(event) => set('goal', event.currentTarget.value as Form['goal'])}
        >
          {options.goals.map((g) => (
            <option key={g} value={g}>
              {goalName(options, g)}
            </option>
          ))}
        </Select>
        {form.goal === 'messages' && (
          <p className="m-0 text-xs text-muted">
            People tap Send message on the ad and land in your Instagram inbox.
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="boost-budget" className={label}>
            {options.test
              ? `Budget for each (${options.currency})`
              : `Budget (${options.currency})`}
          </Label>
          <Input
            id="boost-budget"
            type="number"
            inputMode="decimal"
            min="1"
            step="any"
            value={form.budget}
            disabled={busy}
            onChange={(event) => set('budget', event.currentTarget.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="boost-per" className={label}>
            Per
          </Label>
          <Select
            id="boost-per"
            value={form.per}
            disabled={busy}
            onChange={(event) => set('per', event.currentTarget.value as Form['per'])}
          >
            <option value="day">Day</option>
            <option value="total">Total</option>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="boost-end" className={label}>
            Ends
          </Label>
          <Input
            id="boost-end"
            type="date"
            min={earliestEnd(form.per)}
            value={form.end}
            disabled={busy}
            onChange={(event) => set('end', event.currentTarget.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="boost-audience" className={label}>
            Audience
          </Label>
          <Select
            id="boost-audience"
            value={form.audience}
            disabled={busy || options.audiences.length < 2}
            onChange={(event) => set('audience', event.currentTarget.value)}
          >
            {options.audiences.map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_NAMES[a] ?? a}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {options.spend_limit === null && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="boost-limit" className={label}>
            Spend limit for {options.account} ({options.currency})
          </Label>
          <Input
            id="boost-limit"
            type="number"
            inputMode="decimal"
            min="1"
            step="any"
            value={form.spendLimit}
            disabled={busy}
            onChange={(event) => set('spendLimit', event.currentTarget.value)}
          />
          <p className="m-0 text-xs text-muted">
            The most the ad account can ever spend. Meta stops every ad there once it is reached.
          </p>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={about}
          disabled={busy}
          className="h-4 w-4"
          onChange={(event) => {
            const on = event.currentTarget.checked;
            setAbout(on);
            if (!on) set('category', '');
          }}
        />
        About housing, jobs, credit or politics
      </label>
      {about && (
        <Select
          aria-label="Which one"
          value={form.category}
          disabled={busy}
          onChange={(event) => set('category', event.currentTarget.value as Form['category'])}
        >
          <option value="">Which one?</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
      )}
      {options.test && most !== null && (
        <p className="m-0 text-xs text-muted">
          All {options.test.of} together can spend at most {money(most, options.currency)}. A test
          runs at least 7 days.
        </p>
      )}
      {said}
      {'missing' in checked && form.budget.trim() !== '' && (
        <p className="m-0 text-xs text-muted">{checked.missing}</p>
      )}
      <div className="flex gap-2">
        <Button
          type="submit"
          variant="primary"
          size="md"
          className="flex-1"
          disabled={busy || 'missing' in checked || (about && !form.category)}
        >
          {busy ? 'Proposing…' : options.test ? 'Propose the test' : 'Propose'}
        </Button>
        <Button variant="outline" size="md" disabled={busy} onClick={cancel}>
          Cancel
        </Button>
      </div>
      <p className="m-0 text-xs text-muted">
        Opens the boost card with the proposal and its spend limit. Only Approve there spends.
      </p>
    </form>
  );
}
