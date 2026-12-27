import { useEffect, useState } from 'react';
import { Page } from '../shared/Page';
import { Asked, Need } from './Rest';
import { yours, type System } from './Systems';
import { Steps, Ways } from './Ways';
import './download.css';

export function Download({ system: first }: { system?: System }) {
  const [system, setSystem] = useState<System>(first ?? 'windows');
  useEffect(() => setSystem(first ?? yours()), [first]);
  return (
    <Page now="download">
      <Ways system={system} onSystem={setSystem} />
      <Steps system={system} />
      <Need />
      <Asked />
    </Page>
  );
}
