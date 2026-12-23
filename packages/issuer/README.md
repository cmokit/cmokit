# @cmokit/issuer

CMOKit's issuer, as a Cloudflare Worker: the sign-in a person's Claude sends them to when it
connects to the content server (ADR-0018). It keeps no password.

- **Ways in:** Instagram, through the Meta app's Unified Login (ADR-0048), a six-digit code by email,
  Google, GitHub or Meta. A code works for ten minutes and five tries. Each way in belongs to one
  person, and a person has no email address or several, each proven (ADR-0082). A sign-in at a
  provider whose email address a person has proven joins that person.
- **Routing:** the content plugin declares one hosted address, and every call names its brand
  (ADR-0029), so Claude's token names the person and no customer. The account page's sign-in picks
  one: with one customer the sign-in finishes; with several the person chooses; with none it names
  no customer.
- **Clients:** Claude, by its Client ID Metadata Document, or a client that registers dynamically.
  Every redirect a client names must be Claude's callback or a loopback address.
- **Protocol:** people, ways in, sessions, client registration, PKCE, codes and tokens are Better
  Auth's, kept in a D1 database with access and refresh tokens, authorization codes and email codes
  hashed (ADR-0035). Tokens are issued for one audience,
  the content server's.

A deployment's Worker:

```ts
import { createIssuerWorker } from '@cmokit/issuer/worker';

const { Issuer, Identity, Person } = createIssuerWorker();

export { Identity, Person };
export default Issuer;
```

The content server's Worker reaches it over a service binding named `ISSUER`. Its bindings,
variables and secrets are in the [deployment reference](../../docs/reference/deployment.md).
