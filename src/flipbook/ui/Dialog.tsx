import { useId, useLayoutEffect, useReducer, useRef } from 'react';
import type { ReactNode } from 'react';
import { topDialog } from './topDialog';

type ModalProps = { open: boolean; label?: string; labelledBy?: string; className?: string; onClose: () => void; children: ReactNode };
type DialogProps = { open: boolean; title: string; onClose: () => void; children?: ReactNode; actions: ReactNode };

export function Modal({ open, label, labelledBy, className = '', onClose, children }: ModalProps) {
  const box = useRef<HTMLDialogElement>(null);
  const pressed = useRef(false);
  const [closed, again] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !open) return;
    if (!el.open) el.showModal();
    topDialog.add(el);
    return () => {
      topDialog.remove(el);
      el.close();
    };
  }, [open, closed]);
  return (
    <dialog
      ref={box}
      className={`fb-dialog ${className}`.trim()}
      aria-label={label}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => {
        if (e.target !== e.currentTarget || !open || e.currentTarget.open) return;
        onClose();
        again();
      }}
      onPointerDown={(e) => {
        pressed.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressed.current && e.target === e.currentTarget) onClose();
      }}
    >
      <div>{children}</div>
    </dialog>
  );
}

export function Dialog({ open, title, onClose, children, actions }: DialogProps) {
  const id = useId();
  return (
    <Modal open={open} labelledBy={id} onClose={onClose}>
      <h2 id={id}>{title}</h2>
      {children}
      <footer>{actions}</footer>
    </Modal>
  );
}
