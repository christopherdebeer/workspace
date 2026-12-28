import * as React from 'react';
import styled from '../styled';
import { theme } from '../theme';
import type { PublicProfile } from '../types';

const Wrap = styled.div`position: relative; flex: none; margin-left: 4px;`;
const Face = styled.button`display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; background: none; cursor: pointer; -webkit-tap-highlight-color: transparent; & > span { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: ${theme.moss}; color: #fff8e9; font: 600 18px/1 ${theme.serif}; } &[aria-expanded="true"] > span { box-shadow: 0 0 0 3px ${theme.mossSoft}; } &:focus-visible { outline: 3px solid ${theme.gold}; border-radius: 50%; }`;
/** Catches a tap outside, so it closes the menu and does nothing else. */
const Behind = styled.div`position: fixed; z-index: 19; inset: 0;`;
const Drop = styled.div`position: absolute; z-index: 20; top: calc(100% + 6px); right: 0; width: 232px; padding: 6px; border: 1px solid ${theme.line}; border-radius: 16px; background: ${theme.paperRaised}; box-shadow: 0 16px 40px rgba(72,53,37,.24);`;
const Who = styled.div`padding: 10px 12px 11px; margin-bottom: 5px; border-bottom: 1px solid ${theme.line}; & strong, & span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } & strong { font: 600 18px/1.25 ${theme.serif}; } & span { margin-top: 2px; color: ${theme.quiet}; font-size: 13px; }`;
const Item = styled.button`display: block; width: 100%; min-height: 44px; padding: 10px 12px; border: 0; border-radius: 10px; background: none; color: ${theme.ink}; font-size: 15px; font-weight: 600; text-align: left; cursor: pointer; &:hover { background: ${theme.mossSoft}; } &:focus-visible { outline: 3px solid ${theme.gold}; outline-offset: -3px; } &[data-last="true"] { color: ${theme.clay}; }`;

export interface AccountActions {
  onEditProfile: () => void;
  onMyPage: () => void;
  onSettings: () => void;
  onSignOut: () => void;
}

/** The reader, top right, and everything about their account under them. */
export function AccountMenu({ profile, onEditProfile, onMyPage, onSettings, onSignOut }: AccountActions & {
  /** Missing while it loads, or if it could not. Signing out still works. */
  profile?: PublicProfile;
}): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const wrap = React.useRef<HTMLDivElement>(null);
  const face = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const outside = (event: Event): void => { if (!wrap.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent): void => { if (event.key === 'Escape') { setOpen(false); face.current?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('focusin', outside); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', key); };
  }, [open]);
  // Focus goes back to the face first, so a sheet opened from here returns it there.
  const choose = (action: () => void) => (): void => { face.current?.focus(); setOpen(false); action(); };
  return (
    <Wrap ref={wrap}>
      <Face ref={face} type="button" aria-label="Your account" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{profile ? profile.displayName.slice(0, 1).toUpperCase() : <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><circle cx="9" cy="5.5" r="3.5" /><path d="M2 17c0-4 3-6.5 7-6.5s7 2.5 7 6.5z" /></svg>}</span>
      </Face>
      {open ? <><Behind onClick={() => setOpen(false)} /><Drop>
        {profile ? <Who><strong>{profile.displayName}</strong><span>@{profile.handle}</span></Who> : null}
        {profile ? <Item type="button" onClick={choose(onEditProfile)}>Edit profile</Item> : null}
        {profile ? <Item type="button" onClick={choose(onMyPage)}>See my shelves as others do</Item> : null}
        <Item type="button" onClick={choose(onSettings)}>Settings</Item>
        <Item type="button" data-last="true" onClick={choose(onSignOut)}>Sign out</Item>
      </Drop></> : null}
    </Wrap>
  );
}
