import * as React from 'react';
import styled from '../styled';
import { theme } from '../theme';
import type { PublicProfile } from '../types';
import { AccountMenu, type AccountActions } from './AccountMenu';

const Nav = styled.header`display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 9px 0 17px; border-bottom: 1px solid ${theme.line};`;
const Brand = styled.button`display: flex; align-items: center; gap: 9px; border: 0; background: none; padding: 0; min-width: 44px; min-height: 44px; color: ${theme.ink}; cursor: pointer;`;
const Mark = styled.span`display: inline-grid; place-items: center; width: 31px; height: 31px; border-radius: 50% 50% 45% 45%; background: ${theme.clay}; color: white; font: 600 18px/1 ${theme.serif};`;
const Word = styled.span`font: 600 24px/1 ${theme.serif}; letter-spacing: -.025em; @media (max-width: 560px) { display: none; }`;
const Links = styled.nav`display: flex; align-items: center; gap: 4px; min-width: 0;`;
const Link = styled.button`min-height: 44px; border: 0; background: none; padding: 8px 10px; color: ${theme.quiet}; cursor: pointer; font-size: 13px; font-weight: 700; white-space: nowrap; @media (max-width: 560px) { padding: 7px 6px; font-size: 12px; }`;
const Active = styled(Link)`color: ${theme.ink}; box-shadow: inset 0 -2px ${theme.clay};`;
const Count = styled.span`display: inline-block; min-width: 18px; margin-left: 4px; padding: 0 5px; border-radius: 999px; background: ${theme.clay}; color: white; font-size: 12px; line-height: 18px; text-align: center;`;
const SignIn = styled(Link)`border: 1px solid ${theme.line}; border-radius: 999px; color: ${theme.moss};`;

export function BrandNav({ view, authed, waiting = 0, onBrowse, onShelf, onReaders, onSignIn, profile, account }: { view: 'discover' | 'shelf' | 'readers'; authed: boolean; /** Loans waiting on this reader. */ waiting?: number; onBrowse: () => void; onShelf: () => void; onReaders: () => void; onSignIn: () => void; profile?: PublicProfile; /** Needed once signed in. */ account?: AccountActions }): React.JSX.Element {
  const shelf = <>My shelf{waiting ? <Count aria-label={`${waiting} waiting for you`}>{waiting}</Count> : null}</>;
  return <Nav><Brand onClick={onBrowse} aria-label="Shelved home"><Mark>S</Mark><Word>Shelved</Word></Brand><Links>{view === 'discover' ? <Active onClick={onBrowse}>Browse</Active> : <Link onClick={onBrowse}>Browse</Link>}{view === 'readers' ? <Active onClick={onReaders}>Readers</Active> : <Link onClick={onReaders}>Readers</Link>}{view === 'shelf' ? <Active onClick={onShelf}>{shelf}</Active> : <Link onClick={onShelf}>{shelf}</Link>}{authed && account ? <AccountMenu profile={profile} {...account} /> : <SignIn onClick={onSignIn}>Sign in</SignIn>}</Links></Nav>;
}
