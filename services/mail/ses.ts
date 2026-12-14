/**
 * SES sending seam: lazy SDK v2 client + `__setSes` injector (architecture §1.x).
 */
import type { SES } from 'aws-sdk';

let client: SES | undefined;
export function __setSes(stub: SES | undefined): void {
  client = stub;
}
function getClient(): SES {
  if (!client) {
    const AWS = require('aws-sdk') as typeof import('aws-sdk');
    client = new AWS.SES({ apiVersion: '2010-12-01' });
  }
  return client;
}

export interface OutboundMail {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string[];
  configurationSet?: string;
}

export async function sendMail(mail: OutboundMail): Promise<string> {
  const res = await getClient()
    .sendEmail({
      Source: mail.from,
      Destination: { ToAddresses: [mail.to] },
      ReplyToAddresses: mail.replyTo,
      ConfigurationSetName: mail.configurationSet,
      Message: {
        Subject: { Data: mail.subject, Charset: 'UTF-8' },
        Body: { Text: { Data: mail.text, Charset: 'UTF-8' }, Html: { Data: mail.html, Charset: 'UTF-8' } },
      },
    })
    .promise();
  return res.MessageId;
}

/**
 * Send a prebuilt MIME message (forwards and relayed replies). `source` is the
 * envelope/From identity and must be on the platform domain: the role's
 * ses:FromAddress condition refuses anything else.
 */
export async function sendRaw(source: string, to: string[], raw: Buffer, configurationSet?: string): Promise<string> {
  const res = await getClient()
    .sendRawEmail({ Source: source, Destinations: to, RawMessage: { Data: raw }, ...(configurationSet ? { ConfigurationSetName: configurationSet } : {}) })
    .promise();
  return res.MessageId;
}
