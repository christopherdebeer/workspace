/**
 * Platform alarms → the platform owner's inbox. CloudWatch alarms publish to
 * the platform's alarm topic; the mail service is subscribed and turns each
 * state change into a `notice` system mail to every admin username's verified
 * email (the inbox their vanity address forwards to).
 *
 * This route depends on the mail service and SES themselves, so an alarm about
 * either may not arrive this way: the stack can also subscribe an out-of-band
 * address to the topic directly (PLATFORM_ALARM_EMAIL).
 */

export interface SnsEvent {
  Records: Array<{ EventSource: string; Sns: { TopicArn: string; Subject?: string | null; Message: string } }>;
}

export const isSnsEvent = (e: unknown): e is SnsEvent =>
  !!e && Array.isArray((e as SnsEvent).Records) && (e as SnsEvent).Records[0]?.EventSource === 'aws:sns';

interface CloudWatchAlarmMessage {
  AlarmName?: string;
  AlarmDescription?: string | null;
  NewStateValue?: string;
  OldStateValue?: string;
  NewStateReason?: string;
  StateChangeTime?: string;
  Region?: string;
  Trigger?: { MetricName?: string; Namespace?: string };
}

/**
 * Subject and body of the notice for one SNS record (alarm or plain message),
 * or null when there's nothing to tell: an alarm settling into OK from
 * INSUFFICIENT_DATA (every new alarm does this once) is not a recovery.
 */
export function renderAlarm(subject: string | null | undefined, message: string): { subject: string; body: string } | null {
  let m: CloudWatchAlarmMessage | undefined;
  try {
    const parsed = JSON.parse(message) as unknown;
    if (parsed && typeof parsed === 'object' && 'AlarmName' in parsed) m = parsed as CloudWatchAlarmMessage;
  } catch {
    // Not an alarm: pass the message through.
  }
  if (!m) return { subject: `[parc.land] ${(subject || 'Platform notice').slice(0, 150)}`, body: message.slice(0, 8000) };
  const state = m.NewStateValue ?? 'UNKNOWN';
  if (state === 'OK' && m.OldStateValue !== 'ALARM') return null;
  const head = state === 'ALARM' ? 'ALARM' : state === 'OK' ? 'Resolved' : state;
  const lines = [
    `${m.AlarmName} is ${state}${m.OldStateValue ? ` (was ${m.OldStateValue})` : ''}.`,
    m.AlarmDescription ?? '',
    m.NewStateReason ?? '',
    [m.Trigger?.Namespace, m.Trigger?.MetricName].filter(Boolean).join(' / '),
    m.StateChangeTime ? `At ${m.StateChangeTime}${m.Region ? ` in ${m.Region}` : ''}.` : '',
  ].filter(Boolean);
  return { subject: `[parc.land] ${head}: ${m.AlarmName}`.slice(0, 200), body: lines.join('\n\n').slice(0, 8000) };
}
