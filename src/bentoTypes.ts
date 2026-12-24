export type ShapeEl = {
  s?: number;
  d?: number;
  t?: string;
  x?: number;
  y?: number;
  w: number;
  h: number;
  tx?: number;
  fs?: number;
  fw?: number;
  c?: number[];
  al?: string;
  num?: boolean;
  bg?: number[];
  ctl?: boolean;
  br?: number;
  bd?: number;
  sh?: boolean;
};

export type Measured = {
  width: number;
  height?: number;
  shape: ShapeEl[];
};

