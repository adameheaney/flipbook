import type { ReactNode } from 'react';

type BoxProps = { x: number; y: number; w: number; h: number; r?: number; className?: string };
const Box = ({ x, y, w, h, r = 8, className }: BoxProps) => <rect x={x} y={y} width={w} height={h} rx={r} className={className} />;
const Line = ({ x, y, w }: { x: number; y: number; w: number }) => <path d={`M${x} ${y}h${w}`} />;

const DRAWN = {
  scenes: (
    <>
      <g transform="rotate(5 130 110)">
        <Box x={48} y={22} w={166} h={176} r={12} />
      </g>
      <g className="fb-ghost-paper">
        <Box x={26} y={18} w={166} h={180} r={12} />
      </g>
      <path d="M26 44h166" />
      <Line x={40} y={31} w={26} />
      <Box x={42} y={60} w={134} h={62} />
      <circle cx={148} cy={82} r={9} className="fb-ghost-pop" />
      <path d="M42 114l34-30 26 24 16-12 36 26" />
      <Line x={42} y={140} w={112} />
      <Line x={42} y={156} w={134} />
      <Line x={42} y={172} w={82} />
    </>
  ),
  components: (
    <>
      <Box x={16} y={24} w={112} h={44} r={14} className="fb-ghost-solid" />
      <path d="M44 46h56" className="fb-ghost-inverse" />
      <Box x={150} y={28} w={66} h={36} r={18} />
      <circle cx={197} cy={46} r={11} className="fb-ghost-pop" />
      <Box x={16} y={92} w={200} h={46} r={12} />
      <Line x={34} y={115} w={58} />
      <Box x={16} y={164} w={28} h={28} r={8} />
      <path d="M23 178l5 6 10-12" />
      <Line x={58} y={178} w={92} />
    </>
  ),
  shells: (
    <>
      <Box x={16} y={22} w={204} h={172} r={14} />
      <path d="M16 56h204M72 56v138" />
      <circle cx={36} cy={39} r={6} className="fb-ghost-pop" />
      <Line x={148} y={39} w={18} />
      <Line x={178} y={39} w={24} />
      <Line x={32} y={82} w={24} />
      <Line x={32} y={102} w={18} />
      <Line x={32} y={122} w={24} />
      <path d="M92 76h108v98H92z" strokeDasharray="2 9" />
    </>
  ),
  tokens: (
    <>
      <circle cx={48} cy={56} r={30} className="fb-ghost-solid" />
      <circle cx={98} cy={56} r={30} className="fb-ghost-paper" />
      <circle cx={148} cy={56} r={30} className="fb-ghost-pop" />
      <path d="M20 176l26-66 26 66M29 154h34" />
      <circle cx={104} cy={156} r={19} />
      <path d="M123 137v39M160 178v-34q0-30 30-30h28" />
    </>
  ),
  rules: [34, 94, 154].map((y, i) => (
    <g key={y}>
      <Box x={18} y={y} w={34} h={34} r={10} className={i ? undefined : 'fb-ghost-solid'} />
      {!i && <path d={`M27 ${y + 17}l6 7 11-14`} className="fb-ghost-inverse" />}
      <Line x={70} y={y + 10} w={[118, 90, 134][i]} />
      <Line x={70} y={y + 26} w={[84, 122, 60][i]} />
    </g>
  )),
  mood: (
    <>
      <g transform="rotate(-7 78 82)">
        <Box x={18} y={34} w={114} h={88} r={12} />
        <circle cx={52} cy={64} r={10} className="fb-ghost-pop" />
        <path d="M18 108l38-28 26 20 18-12 32 24" />
      </g>
      <g transform="rotate(6 160 130)" className="fb-ghost-paper">
        <Box x={106} y={78} w={110} h={104} r={12} />
        <path d="M130 152l18-46 18 46M136 137h24" />
        <Line x={180} y={138} w={18} />
        <Line x={180} y={152} w={18} />
      </g>
    </>
  ),
};

export type BlankKind = keyof typeof DRAWN;

export function Blank({ kind, title, line, children }: { kind: BlankKind; title: string; line: string; children: ReactNode }) {
  return (
    <div className="fb-first">
      <div>
        <section data-ground="panel" className="fb-blank">
          <div>
            <h1>{title}</h1>
            <p>{line}</p>
            <div className="fb-doc-do">{children}</div>
          </div>
          <svg className="fb-ghost" viewBox="0 0 236 212" aria-hidden="true">{DRAWN[kind]}</svg>
        </section>
      </div>
    </div>
  );
}
