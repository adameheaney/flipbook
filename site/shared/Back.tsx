type Sheet = [x: number, y: number, size: number, turn: number, fill: string];

const PILES: Record<string, { ground: string; notes: Sheet[] }> = {
  board: { ground: '#24507c', notes: [[-140, 250, 620, -9, '#1b3f66'], [560, -210, 720, 8, '#3a72a8']] },
  price: { ground: '#f29cc8', notes: [[-190, -200, 640, 7, '#f7bddb'], [590, 180, 660, -8, '#e983b6']] },
  color: { ground: '#f29cc8', notes: [[-190, -200, 640, 7, '#f7bddb'], [590, 180, 660, -8, '#f754bc']] },
  make: { ground: '#f0b23c', notes: [[-120, 190, 680, 6, '#f7cf7d'], [620, -260, 640, -7, '#d98f1a']] },
  done: { ground: '#1f6b52', notes: [[-210, -160, 660, -7, '#2f8a6b'], [540, 210, 700, 9, '#17523f']] },
  close: { ground: '#16335a', notes: [[-250, 190, 560, -10, '#24507c'], [-330, -230, 520, 8, '#1d4270'], [770, -200, 560, 9, '#24507c'], [735, 375, 275, -8, '#f754bc']] },
};

export const Back = ({ of }: { of: string }) => (
  <svg className="site-paint" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" style={{ background: PILES[of].ground }} aria-hidden="true">
    {PILES[of].notes.map(([x, y, size, turn, fill]) => <path key={`${x} ${y}`} d="M3 3H73L97 27V97H3Z" fill={fill} stroke={fill} strokeWidth={6} strokeLinejoin="round" transform={`translate(${x} ${y}) rotate(${turn} ${size / 2} ${size / 2}) scale(${size / 100})`} />)}
  </svg>
);
