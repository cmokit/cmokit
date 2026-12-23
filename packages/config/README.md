# @cmokit/config

A CMOKit site's configuration: `defineConfig` for its `cmokit.config.ts`, which is bundled into the
edge and the lifecycle when they are deployed. Each experiment declares its goal and its status:
`draft`, `running` or `ended`. Only a running experiment assigns visitors. Each sequence declares
the event that captures a lead into it, the events that end it, and its messages, each a template
in `messages/` sent some time after the one before. A visit records the campaign parameters, any
the site names in `analytics.params` and its waitlist's referral parameter. A waitlist declares the
event that joins it, its activation message and the link that message gives.

```ts
import { defineConfig } from '@cmokit/config';

export default defineConfig({
  analytics: { posthog: { key: 'phc_…', project: 12345 }, params: ['plan'] },
  experiments: [{
    flag: 'landing', path: '/', variants: { b: '/variants/landing/b/' },
    goal: 'signup', status: 'running',
  }],
  messaging: {
    from: 'hello@example.com', address: 'Company, street, city, country',
    sendgrid: { unsubscribeGroup: 12345 },
  },
  sequences: [{
    name: 'welcome', start: 'signup', stop: ['trial_started'],
    messages: [{ template: 'welcome', after: '0m' }, { template: 'follow-up', after: '3d' }],
  }],
  waitlist: { event: 'waitlist_joined', template: 'you-are-in', link: 'https://app.example.com/' },
});
```

The same package holds what the edge, the lifecycle, the Astro integration and the `cmokit`
command must agree on: the paths and cookie names they share, the campaign parameters a visit
records, and the checks a configuration must pass. It has no dependencies, so the Workers that
bundle it carry only what they import.

Part of [CMOKit](https://github.com/cmokit/cmokit), an opinionated, open-source growth engine for
subscription businesses.
