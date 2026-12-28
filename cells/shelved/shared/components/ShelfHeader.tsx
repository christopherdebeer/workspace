import * as React from 'react';
import styled from '../styled';
import { theme } from '../theme';
import { PrimaryButton } from './Layout';

const Header = styled.header`
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 16px;
  padding: 10px 2px 22px;
`;
const Kicker = styled.div`
  color: ${theme.clay};
  font: 700 12px/1 ${theme.mono};
  letter-spacing: 0.16em;
  text-transform: uppercase;
  margin-bottom: 8px;
`;
const Title = styled.h1`
  margin: 0;
  font: 500 clamp(30px, 6vw, 56px)/1 ${theme.serif};
  letter-spacing: -0.045em;
`;

export function ShelfHeader({ onAdd }: { onAdd?: () => void }): React.JSX.Element {
  return (
    <Header>
      <div>
        <Kicker>Your bookshelf</Kicker>
        <Title>The books you live with.</Title>
      </div>
      {onAdd ? <PrimaryButton onClick={onAdd}>＋ add a book</PrimaryButton> : null}
    </Header>
  );
}
