// Cloudflare Email Sending as the sender of sign-in codes (ADR-0080), through the issuer Worker's
// send_email binding, which takes no key: the domain is set up for sending in its Cloudflare zone, and
// the binding may send only from the code address. A code is transactional mail, in no unsubscribe
// group, so unsubscribing from a lead's sequence never stops a sign-in (ADR-0018).

import type { CodeMail } from './index.ts';

/** The send_email binding, as much of it as a code needs. */
export interface SendEmail {
  send(message: {
    from: { email: string; name: string };
    to: string;
    subject: string;
    text: string;
  }): Promise<{ messageId: string }>;
}

/** Sends codes from `from`, which must be on a domain set up for Email Sending. */
export function emailCodes(binding: SendEmail, from: string): CodeMail {
  return {
    async sendCode(to, code) {
      await binding.send({
        from: { email: from, name: 'CMOKit' },
        to,
        subject: `${code} is your CMOKit sign-in code`,
        text: `Your CMOKit sign-in code is ${code}.\n\nIt works for ten minutes. If you didn't ask for it, you can ignore this email.`,
      });
    },
  };
}
