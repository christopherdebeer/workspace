/** A path on this cell, whether served from its own host or under parc.land. */
export const cellPath = (path: string): string => location.host.endsWith('.on.parc.land') ? path : `/@c15r/shelved${path}`;
