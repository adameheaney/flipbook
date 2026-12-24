import { useEffect, useRef, useState } from 'react';
import { catalogCheckLine } from '../../ruleCatalog';
import type { RuleEffect } from '../../ruleEffect';
import { effectSummary } from '../../ruleEffect';
import { originLine, parseItems } from '../../ruleText';
import { levelOf } from '../../rulesSheet';
import type { RuleLevel, Standard } from '../../types';
import { Trash2 } from '../icons';
import { Button, Chip, Field, Segments } from '../ui';
import { atEnd } from './atEnd';
import { Changed } from './Changed';
import { patternProblem, type RuleEdit } from './rules';

const EXAMPLES = ['Every list has an empty state that says what to do next.', 'Icons sit left of their label.', 'Anything that deletes asks before it does.'];

type Props = { edit: RuleEdit; effect?: RuleEffect; changed: '' | 'changed' | 'gone'; busy: string; set: (rule: Standard) => void; save: (mine?: boolean) => void; cancel: () => void; takeTheirs: () => void; remove?: () => void };

export function RuleForm({ edit, effect, changed, busy, set, save, cancel, takeTheirs, remove }: Props) {
  const { rule, base } = edit;
  const first = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  const [items, setItems] = useState((rule.items ?? []).join(', '));
  useEffect(() => atEnd(first.current), []);
  const pattern = rule.check?.pattern ?? '';
  const problem = patternProblem(pattern);
  const ready = rule.rule.trim() && !problem;
  const put = (change: Partial<Standard>) => {
    if (!busy) set({ ...rule, ...change });
  };
  const check = (change: { pattern?: string; message?: string }) => {
    const next = { ...rule.check, pattern, ...change };
    if (!next.message) delete next.message;
    put({ check: next.pattern ? next : undefined });
  };
  const from = base ? originLine(rule.source) : '';
  const checks = !effect ? [] : effect.checks.length ? effectSummary(effect).checks.map((c) => c.line) : [catalogCheckLine({ checks: [] } as never)];
  return (
    <section
      data-editing=""
      onKeyDown={(e) => {
        if (busy) return;
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          if (ready && !changed) save();
        }
      }}
    >
      <Field label="Short name" value={rule.title} onChange={(title) => put({ title })} placeholder="Empty lists explain themselves" maxLength={120} />
      <div className="fb-rule-form">
        <Field ref={first} label="What should your agent always do?" help="Say it plainly, so a design can be checked against it." rows={4} value={rule.rule} onChange={(text) => put({ rule: text })} />
        {!base && !rule.rule && <div className="fb-first-ideas">{EXAMPLES.map((x) => <Chip key={x} on={false} onClick={() => { put({ rule: x }); setTimeout(() => atEnd(first.current)); }}>{x}</Chip>)}</div>}
        <div className="fb-rule-pick">
          <b>Strength</b>
          <Segments<RuleLevel> label="Strength" value={levelOf(rule)} onChange={(level) => put({ level })} options={[{ id: 'must', label: 'Must' }, { id: 'prefer', label: 'Prefer' }]} />
          <small>{levelOf(rule) === 'must' ? 'Always, no exceptions.' : 'Unless the request asks for something else.'}</small>
        </div>
        <div className="fb-rule-pick">
          <b>Sent with</b>
          <Segments<Standard['scope']> label="Sent with" value={rule.scope} onChange={(scope) => put({ scope })} options={[{ id: 'all', label: 'Everything' }, { id: 'component', label: 'Components' }, { id: 'page', label: 'Scenes and shells' }]} />
        </div>
        <details open={Boolean(base?.items?.length || base?.check?.pattern) || undefined}>
          <summary>Only some designs, or a check on the code</summary>
          <Field label="Only these designs" help="Their names, with commas. Leave it empty for all of them." placeholder="Avatar, Button" value={items} onChange={(text) => { setItems(text); const list = parseItems(text); put({ items: list.length ? list : undefined }); }} />
          <Field label="Look for this in the code" help="A regular expression. A design that has it is reported." placeholder="cursor:\s*pointer" spellCheck={false} value={pattern} error={problem} onChange={(text) => check({ pattern: text })} />
          {pattern && <Field label="And say" placeholder="Keep the default cursor on clickable things." value={rule.check?.message ?? ''} onChange={(message) => check({ message })} />}
        </details>
        {(checks.length > 0 || from) && <div className="fb-rule-facts">{checks.map((line) => <p key={line}>{line}</p>)}{from && <p dir="auto">{from}</p>}</div>}
        {changed && <Changed what="rule" how={changed} />}
        <div className="fb-doc-do">
          {changed ? (
            <>
              <Button look="main" busy={busy === 'save'} disabled={!ready} onClick={() => save(true)}>Keep mine</Button>
              <Button aria-disabled={Boolean(busy) || undefined} onClick={takeTheirs}>{changed === 'gone' ? 'Let it go' : 'Take the new one'}</Button>
            </>
          ) : (
            <Button look="main" busy={busy === 'save'} disabled={!ready} onClick={() => save()}>{base ? 'Save' : 'Add rule'}</Button>
          )}
          <Button aria-disabled={Boolean(busy) || undefined} onClick={cancel}>Cancel</Button>
          {remove && !changed && <Button look="danger" icon={Trash2} busy={busy === 'remove'} onClick={remove}>Delete rule</Button>}
        </div>
      </div>
    </section>
  );
}
