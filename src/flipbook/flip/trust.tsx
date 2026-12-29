const TRUST = 'studio.trustNotice';

export const trusted = () => {
  try {
    return localStorage.getItem(TRUST) === 'seen';
  } catch {
    return false;
  }
};

export function trust() {
  try {
    localStorage.setItem(TRUST, 'seen');
  } catch {
  }
}

export const TrustNotice = () => (
  <>
    <p>Flipbook runs the code your agent writes on this computer, kept apart from Flipbook and your files. It can still load pictures and fonts from the web. Use agents and workspaces you trust.</p>
    <p>It already ran here when the designs were drawn. Approving puts it into your design system. You’re told this once.</p>
  </>
);
