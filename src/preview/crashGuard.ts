import { Component, createContext, createElement, type ContextType, type ReactNode } from 'react';
import type { Crash } from './loadProblem.ts';
import { plainReactError } from './reactErrors.ts';

const CrashContext = createContext<(error: unknown) => void>(() => {});

export class Guard extends Component<{ children?: ReactNode }, { failed: boolean }> {
  static contextType = CrashContext;
  declare context: ContextType<typeof CrashContext>;
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.context(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type BoundaryProps = { example: string; tell?: (crash: Crash) => void; children?: ReactNode };
export class Boundary extends Component<BoundaryProps, { error: string }> {
  state = { error: '' };
  heard = false;
  crashed = (e: unknown) => {
    this.heard = true;
    this.setState(Boundary.getDerivedStateFromError(e));
  };
  static getDerivedStateFromError(e: unknown) {
    return { error: plainReactError(String((e as Error)?.message || e || 'Error')) };
  }
  componentDidMount() {
    this.tell();
  }
  componentDidUpdate(before: BoundaryProps) {
    if (this.state.error && before.children !== this.props.children) this.setState({ error: '' });
    else this.tell();
  }
  tell() {
    if (this.heard && !this.state.error) return;
    this.heard = false;
    this.props.tell?.({ example: this.props.example, said: this.state.error });
  }
  render() {
    if (this.state.error) return createElement('div', { className: 'pv-error' }, this.state.error);
    return createElement(CrashContext.Provider, { value: this.crashed }, this.props.children);
  }
}
