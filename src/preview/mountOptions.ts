import type { Extent, Framing } from './frameFit';
import type { Crash, LoadFailure } from './loadProblem';
import type { Force } from './previewLayers';
import type { KeptValue, Theme } from '../types';

export type MountHost = {
  win: Window;
  doc: Document;
  distance: () => number;
  wait: (waiting: boolean, moves?: boolean) => void;
  drawing?: (on: boolean) => void;
};

export type MountOptions = {
  dir: string;
  name: string;
  mode: 'grid' | 'single';
  state?: string;
  props?: Record<string, unknown>;
  override?: Record<string, unknown>;
  force?: Force;
  vars?: Record<string, string>;
  tokensAt?: string;
  theme: Theme;
  mapProps?: (props: Record<string, unknown>) => Record<string, unknown>;
  version: string;
  fill?: boolean;
  thumb?: boolean;
  framed?: boolean;
  reset?: boolean;
  restart?: boolean;
  plays?: 'shown' | 'cued';
  probe?: boolean;
  shell?: boolean;
  spotlight?: string;
  over?: Framing['over'];
  onSize: (seen: Extent) => void;
  onFail?: (failure: LoadFailure | null) => void;
  onCrash?: (crash: Crash) => void;
  remembers?: Record<string, KeptValue>;
  onKeep?: (key: string, value: KeptValue) => void;
  onLead?: (to: string) => void;
};
export type Mounted = { setState: (id: string) => void; setProps: (props: Record<string, unknown>) => void; setOverride: (override: Record<string, unknown>) => void; setForce: (force: Force) => void; setVars: (vars: Record<string, string>) => void; setFramed: (framed: boolean) => void; setOver: (over: Framing['over']) => void; setSpotlight: (part: string) => void; setRemembers: (values: Record<string, KeptValue>) => void; cue: () => boolean; playing: () => boolean; destroy: () => void };
