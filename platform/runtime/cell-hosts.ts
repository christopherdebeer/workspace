/**
 * Cells with an address of their own (ADR-0096 amendment A2). Pure data, no SDK,
 * so services, infra and browser bundles can all import it.
 *
 * Being on this list makes a host as trusted as `<owner>-<name>.on.parc.land`:
 * it may sign people in for its cell, frame the consent screen and call `/mcp`.
 * So it is exact names, reviewed in git, and never a pattern or a runtime write.
 */
export interface CellRef {
  owner: string;
  name: string;
}

export const CELL_HOSTS: Readonly<Record<string, CellRef>> = {
  'shelved.parc.land': { owner: 'c15r', name: 'shelved' },
};

/** The cell a listed host belongs to. */
export const cellAtHost = (host: string): CellRef | null => (Object.prototype.hasOwnProperty.call(CELL_HOSTS, host) ? CELL_HOSTS[host] : null);

/**
 * The cell a host serves: one on the list, or `<owner>-<name>` under `suffix`
 * (e.g. ".on.parc.land"). Owners have no hyphen, so the first one splits them.
 */
export function cellForHost(host: string, suffix: string | undefined): CellRef | null {
  const listed = cellAtHost(host);
  if (listed) return listed;
  if (!suffix || !host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  const i = label.indexOf('-');
  return i > 0 ? { owner: label.slice(0, i), name: label.slice(i + 1) } : null;
}

/** May this `Origin` make a cell's cross-origin calls to the apex? */
export function isCellOrigin(origin: string | undefined, suffix: string | undefined): origin is string {
  if (!origin || !suffix || !origin.startsWith('https://')) return false;
  return origin.endsWith(suffix) || cellAtHost(origin.slice('https://'.length)) !== null;
}
