import type { ReactNode } from 'react';
import type { Run } from '../../types';
import { Check } from '../icons';
import { approvedName } from './cards';

export const Approved = ({ run, children }: { run: Run; children: ReactNode }) => (
  <div className="fb-approved">
    <p>
      <Check aria-hidden />
      Approved: <b>{approvedName(run)}</b>
    </p>
    <div>{children}</div>
  </div>
);
