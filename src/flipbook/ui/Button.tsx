import type { ButtonHTMLAttributes, ComponentType, MouseEvent, ReactNode, Ref } from 'react';
import { LoaderCircle } from '../icons';
import { Tooltip } from './Tooltip';

export type Icon = ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>;
type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'className' | 'style'> & { ref?: Ref<HTMLButtonElement> };

export type ButtonProps = Native & {
  look?: 'plain' | 'main' | 'approve' | 'danger';
  size?: 'md' | 'lg';
  icon?: Icon;
  busy?: boolean;
  submit?: boolean;
  children: ReactNode;
};

export function Button({ look = 'plain', size = 'md', icon: Face, busy, submit, onClick, children, ...rest }: ButtonProps) {
  const off = busy || rest['aria-disabled'] === true || rest['aria-disabled'] === 'true';
  const click = (e: MouseEvent<HTMLButtonElement>) => (off ? e.preventDefault() : onClick?.(e));
  return (
    <button {...rest} type={submit ? 'submit' : 'button'} className="fb-btn" data-look={look} data-size={size} aria-busy={busy || undefined} aria-disabled={off || undefined} onClick={click}>
      {busy ? <LoaderCircle className="fb-spin" aria-hidden /> : Face && <Face aria-hidden />}
      {children}
    </button>
  );
}

export type IconButtonProps = Native & { label: string; icon: Icon; pressed?: boolean; hint?: string };

export function IconButton({ label, icon: Face, pressed, hint, ...rest }: IconButtonProps) {
  return (
    <Tooltip text={label} hint={hint}>
      <button {...rest} type="button" className="fb-icon" aria-label={label} aria-pressed={pressed}>
        <Face aria-hidden />
      </button>
    </Tooltip>
  );
}

export function TextLink({ children, href, ...rest }: Native & { href?: string; children: ReactNode }) {
  if (href !== undefined) return <a className="fb-link" href={href}>{children}</a>;
  return (
    <button {...rest} type="button" className="fb-link">
      {children}
    </button>
  );
}
