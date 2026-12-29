type Sheet = [x: number, y: number, size: number, turn: number, fill: string];

const NOTES: Sheet[] = [[-250, 190, 560, -10, '#24507c'], [-330, -230, 520, 8, '#1d4270'], [770, -200, 560, 9, '#24507c'], [735, 375, 275, -8, '#f754bc']];

export const Back = () => (
  <svg className="site-paint" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" style={{ background: '#16335a' }} aria-hidden="true">
    {NOTES.map(([x, y, size, turn, fill]) => <path key={`${x} ${y}`} d="M3 3H73L97 27V97H3Z" fill={fill} stroke={fill} strokeWidth={6} strokeLinejoin="round" transform={`translate(${x} ${y}) rotate(${turn} ${size / 2} ${size / 2}) scale(${size / 100})`} />)}
  </svg>
);
