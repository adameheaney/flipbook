import { FlipbookLogo, type FlipbookLogoProps } from './FlipbookLogo';

export default function Demo(props: FlipbookLogoProps) {
  return (
    <div style={{ inlineSize: '60rem', maxInlineSize: '100%' }}>
      <FlipbookLogo {...props} />
    </div>
  );
}
