export const NOT_INVITED = 'Shelved is by invitation. Ask someone who uses it for a link to their group.';

/** What to tell a signed-in reader when a tool call fails.
 *
 *  Sign-in only says who someone is; whether they may use the tools is decided
 *  separately. A refusal arrives as `grant_denied`, or as an unknown target,
 *  because the gateway will not resolve a tool the caller cannot see. */
export function explainFailure(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err ?? '');
  if (/grant_denied|not authorised|unknown (target|capability)/i.test(message)) {
    return NOT_INVITED;
  }
  // Keep the cell's own sentence, not the gateway's framing around it.
  return message.replace(/^[\s\S]*?failed \(status \d+\): /, '') || 'Something went wrong. Please try again.';
}
