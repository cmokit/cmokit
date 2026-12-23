// A stand-in for the issuer's send_email binding (ADR-0080), for the Worker tests (ADR-0075). It keeps
// each message it is given, a finished value, and answers them all at any address, newest last.

import { WorkerEntrypoint } from 'cloudflare:workers';

interface Message {
  from: { email: string; name: string };
  to: string;
  subject: string;
  text: string;
}

const sent: Message[] = [];

export default class Mail extends WorkerEntrypoint {
  async send(message: Message): Promise<{ messageId: string }> {
    sent.push(message);
    return { messageId: `stand-in-${sent.length}` };
  }

  async fetch(): Promise<Response> {
    return Response.json(sent);
  }
}
