const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const BUTTON_PRESETS = [
  {
    notes: 'Solid: filled accent surface, the conventional primary action.',
    vars: `--_bg: var(--color-accent);
    --_bg-hover: var(--color-accent-hover);
    --_fg: var(--color-on-accent);
    --_border: var(--color-accent);
    --_radius: var(--control-radius);
    --_weight: var(--font-weight-medium);`,
  },
  {
    notes: 'Outline: transparent surface with an accent border, for secondary emphasis.',
    vars: `--_bg: var(--color-bg);
    --_bg-hover: color-mix(in oklab, var(--color-accent) 8%, var(--color-bg));
    --_fg: var(--color-accent);
    --_border: var(--color-accent);
    --_radius: var(--radius-sm);
    --_weight: var(--font-weight-medium);`,
  },
  {
    notes: 'Pill: fully rounded and heavier weight, a more expressive call to action.',
    vars: `--_bg: var(--color-text);
    --_bg-hover: color-mix(in oklab, var(--color-text) 85%, var(--color-bg));
    --_fg: var(--color-bg);
    --_border: var(--color-text);
    --_radius: var(--radius-full);
    --_weight: var(--font-weight-semibold);`,
  },
  {
    notes: 'Soft: tinted accent surface with accent text, quieter on dense screens.',
    vars: `--_bg: color-mix(in oklab, var(--color-accent) 12%, var(--color-bg));
    --_bg-hover: color-mix(in oklab, var(--color-accent) 20%, var(--color-bg));
    --_fg: var(--color-accent-hover);
    --_border: transparent;
    --_radius: var(--control-radius);
    --_weight: var(--font-weight-medium);`,
  },
];

const isButtonLike = (name) => /(button|link|chip|tag|badge|toggle|switch|cta|action|pill)$/i.test(String(name || ''));

export function sampleFiles(name, index, note, kind = 'component') {
  if (kind === 'shell') return shellFiles(name, note);
  return isButtonLike(name) ? buttonFiles(name, index, note) : cardFiles(name, index, note);
}

function shellFiles(name, note) {
  const cls = `ds-${kebab(name)}`;
  const tsx = `import type { ReactNode } from 'react';
import './${name}.css';

export type ${name}NavItem = { id: string; label: string };
export type ${name}Props = {
  /** The navigation items, in order. */
  nav?: ${name}NavItem[];
  /** The id of the item for the page being shown. */
  current?: string;
  /** The page title in the top bar. */
  title?: string;
  /** The page. */
  children?: ReactNode;
};

export function ${name}({ nav = [], current, title = '', children }: ${name}Props) {
  return (
    <div className="${cls}">
      <nav className="${cls}-nav" aria-label="Main">
        {nav.map((item) => (
          <a key={item.id} href={'#' + item.id} className="${cls}-link" aria-current={item.id === current ? 'page' : undefined}>
            {item.label}
          </a>
        ))}
      </nav>
      <header className="${cls}-bar">
        <h1 className="${cls}-title">{title}</h1>
      </header>
      <main className="${cls}-page">{children}</main>
    </div>
  );
}
`;
  const css = `.${cls} { display: grid; grid-template-columns: calc(var(--space-12) * 4) minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); min-block-size: 100%; background: var(--color-bg); color: var(--color-text); }
.${cls}-nav { grid-row: 1 / 3; display: flex; flex-direction: column; gap: var(--space-1, 4px); padding: var(--space-3, 12px); border-inline-end: 1px solid var(--color-border); }
.${cls}-link { padding: var(--space-2, 8px); border-radius: var(--radius-sm); color: inherit; text-decoration: none; }
.${cls}-link[aria-current='page'] { background: var(--color-accent); color: var(--color-on-accent); }
.${cls}-link:focus-visible { outline: var(--focus-ring-width) solid var(--color-accent); outline-offset: var(--focus-ring-offset); }
.${cls}-bar { padding: var(--space-3, 12px); border-block-end: 1px solid var(--color-border); }
.${cls}-title { margin: 0; font-size: var(--font-size-lg, 18px); }
.${cls}-page { min-inline-size: 0; padding: var(--space-4, 16px); }
@media (max-width: 600px) { .${cls} { grid-template-columns: minmax(0, 1fr); } .${cls}-nav { grid-row: auto; flex-direction: row; overflow-x: auto; border-inline-end: 0; border-block-end: 1px solid var(--color-border); } }
`;
  const demo = `import type { ReactNode } from 'react';
import { ${name} } from './${name}';

const NAV = [{ id: 'home', label: 'Home' }, { id: 'projects', label: 'Projects' }, { id: 'settings', label: 'Settings' }];

export default function Demo({ children, ...props }: { children?: ReactNode; current?: string; title?: string }) {
  return <${name} nav={NAV} current="home" title="Home" {...props}>{children}</${name}>;
}
`;
  const spec = {
    description: 'The app frame: a side navigation and a top bar around the page.',
    props: [
      { name: 'nav', type: `${name}NavItem[]`, description: 'The navigation items.' },
      { name: 'current', type: 'string', description: 'The id of the current item.' },
      { name: 'title', type: 'string', description: 'The page title in the top bar.' },
    ],
    slots: [
      { prop: 'current', type: 'string', options: ['home', 'projects', 'settings'], description: 'Nav item marked current' },
      { prop: 'title', type: 'string', description: 'Page title in the top bar' },
    ],
    examples: [
      { id: 'home', label: 'Home', props: {} },
      { id: 'settings', label: 'Settings', props: { current: 'settings', title: 'Settings' } },
      { id: 'long-title', label: 'Long title', props: { title: 'Quarterly revenue by region, compared with last year' } },
    ],
    states: [{ id: 'default', label: 'Default', via: {} }],
    transitions: [],
    uses: { components: [] },
  };
  const notes = 'Plain frame: a side navigation and a top bar around the page.';
  return { files: { [`${name}.tsx`]: tsx, [`${name}.css`]: css, [`${name}.demo.tsx`]: demo }, spec, notes: note ? `${notes} (Sample engine: notes are recorded but not interpreted.)` : notes };
}

function buttonFiles(name, index, note) {
  const cls = `ds-${kebab(name)}`;
  const preset = BUTTON_PRESETS[index % BUTTON_PRESETS.length];
  const tsx = `import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LoaderCircle } from 'lucide-react';
import { motionTokens } from '@tokens';
import './${name}.css';

const swap = { duration: motionTokens.duration.base, ease: motionTokens.easing.standard };

export type ${name}Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  /** Visual size. */
  size?: 'sm' | 'md';
  /** Shows a spinner and blocks activation while work is in progress. */
  loading?: boolean;
  children: ReactNode;
};

export function ${name}({ size = 'md', loading = false, disabled, className, children, onClick, ...rest }: ${name}Props) {
  return (
    <button
      type="button"
      {...rest}
      className={['${cls}', className].filter(Boolean).join(' ')}
      data-size={size}
      data-part="root"
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      disabled={disabled}
      onClick={loading ? undefined : onClick}
    >
      <AnimatePresence initial={false}>
        {loading && (
          <motion.span
            key="spinner"
            className="${cls}__spinner"
            aria-hidden="true"
            initial={{ opacity: 0, width: 0, scale: 0.6 }}
            animate={{ opacity: 1, width: 'auto', scale: 1 }}
            exit={{ opacity: 0, width: 0, scale: 0.6 }}
            transition={swap}
          >
            <LoaderCircle className="${cls}__icon" />
          </motion.span>
        )}
      </AnimatePresence>
      <motion.span layout="position" transition={swap} className="${cls}__label" data-part="label">
        {children}
      </motion.span>
    </button>
  );
}
`;
  const css = `.${cls} {
    ${preset.vars}

  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--control-gap);
  min-block-size: var(--control-height-md);
  padding-inline: var(--control-padding-inline-md);
  border: var(--border-width) solid var(--_border);
  border-radius: var(--_radius);
  background-color: var(--_bg);
  color: var(--_fg);
  font-family: var(--font-family-sans);
  font-size: var(--control-font-size-md);
  font-weight: var(--_weight);
  line-height: var(--font-line-tight);
  cursor: pointer;
  transition:
    background-color var(--motion-duration-fast) var(--motion-easing-standard),
    transform var(--motion-duration-fast) var(--motion-easing-standard),
    opacity var(--motion-duration-base) var(--motion-easing-standard);

  &[data-size='sm'] {
    min-block-size: var(--control-height-sm);
    padding-inline: var(--control-padding-inline-sm);
    font-size: var(--control-font-size-sm);
  }

  &:hover {
    background-color: var(--_bg-hover);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: var(--focus-ring-width) solid var(--color-focus);
    outline-offset: var(--focus-ring-offset);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &[data-loading] {
    cursor: progress;

    & .${cls}__label {
      opacity: 0.6;
    }
  }
}

.${cls}__spinner {
  display: inline-flex;
  overflow: hidden;
}

.${cls}__icon {
  inline-size: var(--control-icon-md);
  block-size: var(--control-icon-md);
  animation: ${cls}-spin var(--motion-duration-spin) linear infinite;
}

.${cls}__label {
  transition: opacity var(--motion-duration-base) var(--motion-easing-standard);
}

@keyframes ${cls}-spin {
  to {
    rotate: 1turn;
  }
}

@media (prefers-reduced-motion: reduce) {
  .${cls},
  .${cls}__label {
    transition: none;
  }

  .${cls}__icon {
    animation-duration: var(--motion-duration-spin-reduced);
  }
}
`;
  const demo = `import { ${name}, type ${name}Props } from './${name}';

// Only the props ${name} has: examples written for another component pass others, which must not reach the DOM.
export default function Demo({ children = 'Save changes', size, loading, disabled }: Partial<${name}Props>) {
  return (
    <${name} size={size} loading={loading} disabled={disabled}>
      {children}
    </${name}>
  );
}
`;
  const spec = {
    description: 'Triggers an action. Sample engine output.',
    props: [
      { name: 'size', type: "'sm' | 'md'", default: "'md'", description: 'Visual size.' },
      { name: 'loading', type: 'boolean', default: 'false', description: 'Shows a spinner and blocks activation.' },
      { name: 'disabled', type: 'boolean', default: 'false', description: 'Native disabled state.' },
      { name: 'children', type: 'ReactNode', description: 'Label content.' },
    ],
    examples: [
      { id: 'medium', label: 'Medium', props: {} },
      { id: 'small', label: 'Small', props: { size: 'sm' } },
      { id: 'short-label', label: 'Short label', props: { children: 'OK' } },
      { id: 'long-label', label: 'Long label', props: { children: 'Save all changes and continue' }, note: 'Checks that a long label keeps its padding.' },
      { id: 'small-long-label', label: 'Small, long label', props: { size: 'sm', children: 'Save all changes and continue' } },
    ],
    states: [
      { id: 'default', label: 'Default', via: {} },
      { id: 'hover', label: 'Hover', via: { pseudo: 'hover' } },
      { id: 'focus', label: 'Focus', via: { pseudo: 'focus-visible' } },
      { id: 'active', label: 'Pressed', via: { pseudo: 'active' } },
      { id: 'loading', label: 'Loading', via: { props: { loading: true } } },
      { id: 'disabled', label: 'Disabled', via: { props: { disabled: true } } },
    ],
    transitions: [
      { from: 'default', to: 'hover', trigger: 'Pointer enters', duration: 'motion-duration-fast', easing: 'motion-easing-standard', properties: ['background-color'] },
      { from: 'hover', to: 'active', trigger: 'Pointer down', duration: 'motion-duration-fast', easing: 'motion-easing-standard', properties: ['transform'] },
      { from: 'default', to: 'focus', trigger: 'Keyboard focus', duration: '', easing: '', properties: ['outline'] },
      { from: 'active', to: 'loading', trigger: 'Action starts', duration: 'motion-duration-base', easing: 'motion-easing-standard', properties: ['spinner enters', 'label shifts'] },
      { from: 'loading', to: 'default', trigger: 'Action completes', duration: 'motion-duration-base', easing: 'motion-easing-standard', properties: ['spinner exits', 'label shifts'] },
      { from: 'default', to: 'disabled', trigger: 'Action unavailable', duration: 'motion-duration-base', easing: 'motion-easing-standard', properties: ['opacity'] },
    ],
    uses: { components: [] },
  };
  return {
    files: { [`${name}.tsx`]: tsx, [`${name}.css`]: css, [`${name}.demo.tsx`]: demo },
    spec,
    notes: note ? `${preset.notes} (Sample engine: notes are recorded but not interpreted.)` : preset.notes,
  };
}

const CARD_PRESETS = [
  {
    notes: 'Raised: a white surface lifted by a shadow, with a filled accent action. The familiar card.',
    vars: `--_bg: var(--color-surface);
    --_fg: var(--color-text);
    --_muted: var(--color-text-muted);
    --_border: transparent;
    --_edge: transparent;
    --_radius: var(--surface-radius);
    --_shadow: var(--shadow-md);
    --_action-bg: var(--color-accent);
    --_action-fg: var(--color-on-accent);`,
  },
  {
    notes: 'Ruled: flat, outlined, square corners and an accent edge on the left; the action is a quiet text link.',
    vars: `--_bg: var(--color-bg);
    --_fg: var(--color-text);
    --_muted: var(--color-text-muted);
    --_border: var(--color-border);
    --_edge: var(--color-accent);
    --_radius: var(--radius-sm);
    --_shadow: none;
    --_action-bg: transparent;
    --_action-fg: var(--color-accent);`,
  },
  {
    notes: 'Inverted: dark surface with light text and a light action, for the one card that must stand out.',
    vars: `--_bg: var(--color-text);
    --_fg: var(--color-bg);
    --_muted: color-mix(in oklab, var(--color-bg) 72%, var(--color-text));
    --_border: var(--color-text);
    --_edge: transparent;
    --_radius: var(--surface-radius);
    --_shadow: var(--shadow-sm);
    --_action-bg: var(--color-bg);
    --_action-fg: var(--color-text);`,
  },
  {
    notes: 'Tinted: an accent-tinted surface with no border, quieter on dense screens.',
    vars: `--_bg: color-mix(in oklab, var(--color-accent) 10%, var(--color-bg));
    --_fg: var(--color-text);
    --_muted: var(--color-text-muted);
    --_border: transparent;
    --_edge: transparent;
    --_radius: var(--surface-radius);
    --_shadow: none;
    --_action-bg: var(--color-accent);
    --_action-fg: var(--color-on-accent);`,
  },
];

function cardFiles(name, index, note) {
  const cls = `ds-${kebab(name)}`;
  const preset = CARD_PRESETS[index % CARD_PRESETS.length];
  const tsx = `import type { HTMLAttributes, ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LoaderCircle } from 'lucide-react';
import { motionTokens } from '@tokens';
import './${name}.css';

const swap = { duration: motionTokens.duration.base, ease: motionTokens.easing.standard };

export type ${name}Props = Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> & {
  /** The heading. */
  title?: string;
  /** The text under the heading. */
  children?: ReactNode;
  /** The action's label. No label, no action. */
  action?: string;
  /** Called when the action is pressed. */
  onAction?: () => void;
  /** Visual size. */
  size?: 'sm' | 'md';
  /** The action is working: it shows a spinner and cannot be pressed again. */
  loading?: boolean;
  /** The action cannot be used. */
  disabled?: boolean;
};

export function ${name}({ title = 'Weekly report', children, action = 'Open report', onAction, size = 'md', loading = false, disabled = false, className, ...rest }: ${name}Props) {
  return (
    <article {...rest} className={['${cls}', className].filter(Boolean).join(' ')} data-size={size} data-part="root" aria-busy={loading || undefined}>
      <h3 className="${cls}__title" data-part="title">
        {title}
      </h3>
      {children && (
        <p className="${cls}__body" data-part="body">
          {children}
        </p>
      )}
      {action && (
        <button type="button" className="${cls}__action" data-part="action" disabled={disabled || loading} onClick={onAction}>
          <AnimatePresence initial={false}>
            {loading && (
              <motion.span key="spinner" className="${cls}__spinner" aria-hidden="true" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: 'auto' }} exit={{ opacity: 0, width: 0 }} transition={swap}>
                <LoaderCircle className="${cls}__icon" />
              </motion.span>
            )}
          </AnimatePresence>
          {action}
        </button>
      )}
    </article>
  );
}
`;
  const css = `.${cls} {
    ${preset.vars}

  display: grid;
  gap: var(--gap-related);
  inline-size: 100%;
  max-inline-size: 100%;
  min-inline-size: 0;
  padding: var(--inset-md);
  border: var(--border-width) solid var(--_border);
  border-inline-start: calc(var(--border-width) * 4) solid var(--_edge);
  border-radius: var(--_radius);
  background-color: var(--_bg);
  box-shadow: var(--_shadow);
  color: var(--_fg);
  font-family: var(--font-family-sans);

  &[data-size='sm'] {
    padding: var(--inset-sm);
  }
}

.${cls}__title {
  margin: 0;
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
  line-height: var(--font-line-tight);
  overflow-wrap: anywhere;
}

.${cls}[data-size='sm'] .${cls}__title {
  font-size: var(--font-size-md);
}

.${cls}__body {
  margin: 0;
  color: var(--_muted);
  font-size: var(--font-size-sm);
  line-height: var(--font-line-normal);
}

.${cls}__action {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: var(--control-gap);
  min-block-size: var(--control-height-md);
  margin-block-start: var(--gap-related);
  padding-inline: var(--control-padding-inline-md);
  border: 0;
  border-radius: var(--radius-sm);
  background-color: var(--_action-bg);
  color: var(--_action-fg);
  font: inherit;
  font-size: var(--control-font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    opacity var(--motion-duration-fast) var(--motion-easing-standard),
    transform var(--motion-duration-fast) var(--motion-easing-standard);

  &:hover {
    opacity: 0.88;
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: var(--focus-ring-width) solid var(--color-focus);
    outline-offset: var(--focus-ring-offset);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.${cls}__spinner {
  display: inline-flex;
  overflow: hidden;
}

.${cls}__icon {
  inline-size: var(--control-icon-md);
  block-size: var(--control-icon-md);
  animation: ${cls}-spin var(--motion-duration-spin) linear infinite;
}

@keyframes ${cls}-spin {
  to {
    rotate: 1turn;
  }
}

@media (prefers-reduced-motion: reduce) {
  .${cls}__action {
    transition: none;
  }

  .${cls}__icon {
    animation-duration: var(--motion-duration-spin-reduced);
  }
}
`;
  const demo = `import { ${name}, type ${name}Props } from './${name}';

// Only the props ${name} has: examples written for another component pass others, which must not reach the DOM.
export default function Demo({ title, children = 'Sales are up 12% on last week. Three regions are ahead of plan.', action, size, loading, disabled }: Partial<${name}Props>) {
  return (
    <div style={{ inlineSize: 'calc(var(--space-8) * 11)', maxInlineSize: '100%', minInlineSize: 0 }}>
      <${name} title={title} action={action} size={size} loading={loading} disabled={disabled}>
        {children}
      </${name}>
    </div>
  );
}
`;
  const spec = {
    description: 'A surface that sums something up, with one action. Sample engine output.',
    props: [
      { name: 'title', type: 'string', default: "'Weekly report'", description: 'The heading.' },
      { name: 'children', type: 'ReactNode', description: 'The text under the heading.' },
      { name: 'action', type: 'string', default: "'Open report'", description: "The action's label. An empty label leaves the action out." },
      { name: 'size', type: "'sm' | 'md'", default: "'md'", description: 'Visual size.' },
      { name: 'loading', type: 'boolean', default: 'false', description: 'The action shows a spinner and cannot be pressed.' },
      { name: 'disabled', type: 'boolean', default: 'false', description: 'The action cannot be used.' },
    ],
    examples: [
      { id: 'default', label: 'Default', props: {} },
      { id: 'small', label: 'Small', props: { size: 'sm' } },
      { id: 'no-action', label: 'No action', props: { action: '' } },
      { id: 'long-title', label: 'Long title', props: { title: 'Quarterly revenue by region, compared with the same quarter last year' }, note: 'Checks that a long title wraps inside the card.' },
      { id: 'short-text', label: 'Short text', props: { title: 'Invoices', children: '3 are due this week.', action: 'Pay now' } },
    ],
    states: [
      { id: 'default', label: 'Default', via: {} },
      { id: 'hover', label: 'Action hovered', via: { pseudo: 'hover' } },
      { id: 'focus', label: 'Action focused', via: { pseudo: 'focus-visible' } },
      { id: 'loading', label: 'Loading', via: { props: { loading: true } } },
      { id: 'disabled', label: 'Disabled', via: { props: { disabled: true } } },
    ],
    transitions: [
      { from: 'default', to: 'hover', trigger: 'Pointer enters the action', duration: 'motion-duration-fast', easing: 'motion-easing-standard', properties: ['opacity'] },
      { from: 'default', to: 'focus', trigger: 'Keyboard focus', duration: '', easing: '', properties: ['outline'] },
      { from: 'hover', to: 'loading', trigger: 'Action pressed', duration: 'motion-duration-base', easing: 'motion-easing-standard', properties: ['spinner enters'] },
      { from: 'loading', to: 'default', trigger: 'Work completes', duration: 'motion-duration-base', easing: 'motion-easing-standard', properties: ['spinner exits'] },
      { from: 'default', to: 'disabled', trigger: 'Action unavailable', duration: 'motion-duration-fast', easing: 'motion-easing-standard', properties: ['opacity'] },
    ],
    uses: { components: [] },
  };
  return {
    files: { [`${name}.tsx`]: tsx, [`${name}.css`]: css, [`${name}.demo.tsx`]: demo },
    spec,
    notes: note ? `${preset.notes} (Sample engine: notes are recorded but not interpreted.)` : preset.notes,
  };
}
