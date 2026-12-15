/**
 * Platform alarms → the platform owner: CloudWatch alarm state changes arrive
 * from the alarm topic and are mailed to every admin's verified email.
 */
import type { SES } from 'aws-sdk';
import { __setSes } from '../services/mail/ses';
import { createMemoryMailStore } from '../services/mail/store';
import { isSnsEvent, renderAlarm, type SnsEvent } from '../services/mail/alarms';

process.env.MAIL_DOMAIN = 'parc.land';
process.env.SERVICE_NAME = 'mail';
process.env.MAIL_SYSTEM_FROM = 'parc.land <no-reply@parc.land>';
process.env.MAIL_LINK_ORIGIN = 'https://parc.land';
process.env.MAIL_ADMIN_USERNAMES = 'c15r';
process.env.MAIL_CONFIGURATION_SET = 'parc-system-production';
process.env.ALARM_TOPIC_ARN = 'arn:aws:sns:us-east-1:1:PlatformAlarms';

import { handler, __setMailStore } from '../services/mail/service';

const alarm = {
  AlarmName: 'PlatformStack-MailErrorsAlarm',
  AlarmDescription: 'An error in 5 minutes in the mail service. Read them with platform.logs.',
  NewStateValue: 'ALARM',
  OldStateValue: 'OK',
  NewStateReason: 'Threshold Crossed: 1 datapoint [2.0] was greater than or equal to the threshold (1.0).',
  StateChangeTime: '2026-12-14T17:00:00.000+0000',
  Region: 'US East (N. Virginia)',
  Trigger: { MetricName: 'Errors', Namespace: 'AWS/Lambda' },
};
const snsEvent = (message: string, topic = process.env.ALARM_TOPIC_ARN!): SnsEvent => ({
  Records: [{ EventSource: 'aws:sns', Sns: { TopicArn: topic, Subject: 'ALARM: "x"', Message: message } }],
});

describe('alarm rendering', () => {
  it('turns an alarm state change into a readable notice', () => {
    const n = renderAlarm('ALARM', JSON.stringify(alarm))!;
    expect(n.subject).toBe('[parc.land] ALARM: PlatformStack-MailErrorsAlarm');
    expect(n.body).toContain('is ALARM (was OK)');
    expect(n.body).toContain('platform.logs');
    expect(renderAlarm('OK', JSON.stringify({ ...alarm, NewStateValue: 'OK', OldStateValue: 'ALARM' }))?.subject).toBe('[parc.land] Resolved: PlatformStack-MailErrorsAlarm');
    // A new alarm settling from INSUFFICIENT_DATA into OK is not news.
    expect(renderAlarm('OK', JSON.stringify({ ...alarm, NewStateValue: 'OK', OldStateValue: 'INSUFFICIENT_DATA' }))).toBeNull();
  });
  it('passes a plain message through', () => {
    expect(renderAlarm('Hello', 'plain text')).toEqual({ subject: '[parc.land] Hello', body: 'plain text' });
  });
  it('recognises SNS events only', () => {
    expect(isSnsEvent(snsEvent('x'))).toBe(true);
    expect(isSnsEvent({ Records: [{ eventSource: 'aws:ses' }] })).toBe(false);
  });
});

describe('alarm delivery', () => {
  const sent: Array<SES.SendEmailRequest> = [];
  beforeEach(async () => {
    sent.length = 0;
    const store = createMemoryMailStore();
    await store.seed('t');
    await store.setOwnerEmail('c15r', 'me@gmail.com');
    __setMailStore(store);
    __setSes({ sendEmail: (req: SES.SendEmailRequest) => (sent.push(req), { promise: async () => ({ MessageId: 'y' }) }) } as unknown as SES);
  });
  afterAll(() => __setSes(undefined));

  it("mails the admin's verified email on the system configuration set", async () => {
    await handler(snsEvent(JSON.stringify(alarm)));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      Source: 'parc.land <no-reply@parc.land>',
      Destination: { ToAddresses: ['me@gmail.com'] },
      ConfigurationSetName: 'parc-system-production',
      Message: { Subject: { Data: '[parc.land] ALARM: PlatformStack-MailErrorsAlarm' } },
    });
  });

  it('ignores any other topic', async () => {
    await handler(snsEvent(JSON.stringify(alarm), 'arn:aws:sns:us-east-1:1:Other'));
    expect(sent).toHaveLength(0);
  });
});
