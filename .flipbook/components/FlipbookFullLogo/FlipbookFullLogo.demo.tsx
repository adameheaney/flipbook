import { FlipbookFullLogo, type FlipbookFullLogoProps } from './FlipbookFullLogo';

export default function Demo(props: FlipbookFullLogoProps) {
  return (
    <div style={{ inlineSize: '60rem', maxInlineSize: '100%' }}>
      <FlipbookFullLogo {...props} />
    </div>
  );
}
