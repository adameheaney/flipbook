import { useEffect, useRef, useState } from 'react';
import { failingNotes, newRule } from '../../rulesSheet';
import type { RuleEffect } from '../../ruleEffect';
import type { Standard } from '../../types';
import { Compass, Pencil, Plus, TriangleAlert } from '../icons';
import { useDoing } from '../item/useDoing';
import { addressOf, itemPlace, placeOf } from '../shell/address';
import { ruleAsk } from '../shell/asks';
import { useDoor, useLive, useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { go } from '../shell/useAddress';
import { Button, IconButton } from '../ui';
import { Blank } from '../shell/Blank';
import { Earlier } from './Earlier';
import { DocHead } from './Heads';
import { RuleForm } from './RuleForm';
import { reachLine, ruleChanged, savedRules, type RuleEdit } from './rules';
import { useDraft } from './useDraft';
import { writeOver } from './writeOver';
import { Exact } from '../shell/PlainLines';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const explore = () => go(placeOf('direction', { tab: 'rules', item: 'explore' }));

export function useRules() {
  const tools = useTools();
  const doer = useDoing(async () => {});
  const put = async (next: (now: Standard[]) => Standard[] | null, text: string) => {
    const written = await writeOver(tools, 'standards', 'standards', next);
    if (written?.step) doer.back(text, doer.undoStep(written.step), undefined, true);
    return Boolean(written);
  };
  return { ...doer, put };
}

export function RulesPage({ at, onList }: { at: string; onList?: () => void }) {
  const { api, toasts } = useTools();
  const { project } = useLive();
  const toAgent = useToAgent();
  const { standards: rules, artifacts } = project!;
  const { busy, doing, put } = useRules();
  const { draft: edit, now: current, set: setEdit, bring } = useDraft<RuleEdit>('rule');
  const [effects, setEffects] = useState<Record<string, RuleEffect>>({});
  const page = useRef<HTMLElement>(null);
  const focusTo = useRef('');
  useEffect(() => {
    let on = true;
    api.get<{ rules: Record<string, RuleEffect> }>('standards/effect').then((d) => on && setEffects(d.rules), () => {});
    return () => {
      on = false;
    };
  }, [api, rules, artifacts]);
  useEffect(() => {
    if (at) page.current?.querySelector(`[data-rule="${CSS.escape(at)}"]`)?.scrollIntoView({ block: 'center' });
  }, [at]);
  useEffect(() => {
    if (!focusTo.current || edit) return;
    const all = [...(page.current?.querySelectorAll<HTMLElement>('[data-part]') ?? [])];
    (all.find((b) => b.dataset.part === focusTo.current) ?? all.at(-1))?.focus();
    focusTo.current = '';
  });
  const leave = (id: string) => {
    focusTo.current = id;
    setEdit(null);
  };
  const add = () => setEdit({ rule: newRule(new Date()), base: null });
  useDoor('new-rule', () => !edit && add());
  const undoTo = (was: RuleEdit, put = bring) => ({ label: 'Undo', run: () => { put(was); go(placeOf('direction', { tab: 'rules' })); } });
  const cancel = (was: RuleEdit) => {
    const typed = was.base ? JSON.stringify(was.rule) !== JSON.stringify(was.base) : was.rule.rule.trim() || was.rule.title.trim();
    leave(was.rule.id);
    if (typed) toasts.show({ text: was.base ? 'Left it as it was' : 'Rule not added', action: undoTo(was) });
  };
  const save = (was: RuleEdit, mine = false) =>
    doing('save', async () => {
      const done = await put((now) => (!mine && ruleChanged(now, was) ? null : savedRules(now, was)), was.base ? `Saved “${was.rule.title.trim() || 'Untitled rule'}”` : 'Your agent follows it from the next round');
      if (done && current() === was) leave(was.rule.id);
    });
  const remove = (rule: Standard) =>
    doing('remove', async () => {
      const was = edit;
      await put((now) => now.filter((r) => r.id !== rule.id), `Deleted “${rule.title}”`);
      if (current() === was) leave(rule.id);
    });
  const takeTheirs = (mine: RuleEdit) => {
    const theirs = rules.find((r) => r.id === mine.base?.id);
    if (theirs) setEdit({ rule: theirs, base: theirs });
    else leave(mine.rule.id);
    toasts.show({ text: 'Yours is put aside', action: undoTo(mine, setEdit) });
  };
  const form = (key: string) => <RuleForm key={`${key}/${JSON.stringify(edit!.base)}`} edit={edit!} effect={effects[key]} busy={busy} set={(rule) => setEdit({ ...edit!, rule })} changed={ruleChanged(rules, edit!)} takeTheirs={() => takeTheirs(edit!)} save={(mine) => void save(edit!, mine)} cancel={() => cancel(edit!)} remove={edit!.base ? () => void remove(edit!.base!) : undefined} />;

  if (!rules.length && !edit) {
    return (
      <Blank kind="rules" title="No rules yet" line="A rule is for what your agent keeps getting wrong. Wait until something bothers you twice, or start from the ones Flipbook recommends.">
        <Button look="main" icon={Compass} data-part="" onClick={explore}>Explore rules</Button>
        <Button icon={Plus} onClick={add}>New rule</Button>
        <Earlier kind="rules" />
      </Blank>
    );
  }
  const notes = failingNotes(rules, effects);
  const loose = edit && !rules.some((r) => r.id === edit.base?.id);
  return (
    <article ref={page} className="fb-doc" data-ground="panel">
      <DocHead title="Rules" line="Short and strict. Your agent gets them with every round, on top of the brief." onList={onList}>
        <Earlier kind="rules" />
        <Button icon={Plus} data-part="" disabled={Boolean(edit)} onClick={add}>New rule</Button>
        <Button look="main" icon={Compass} onClick={explore}>Explore rules</Button>
      </DocHead>
      {loose && form(edit.rule.id)}
      {rules.map((r) => {
        if (edit?.base?.id === r.id) return form(r.id);
        const broken = notes.filter((n) => n.ruleId === r.id);
        return (
          <section key={r.id} data-rule={r.id} data-at={r.id === at || undefined}>
            <div>
              <h2>{r.title}</h2>
              <small>{reachLine(r)}</small>
            </div>
            <div className="fb-doc-text">
              <div className="fb-words" dir="auto">
                <p>{r.rule}</p>
                {broken.map((n) => (
                  <p key={`${n.kind}/${n.name}`} className="fb-rule-broken">
                    <TriangleAlert aria-hidden />
                    <span><a className="fb-link" href={addressOf(itemPlace(n.kind, n.name)!)}>{spoken(n.name)}</a> goes against this.</span>
                  </p>
                ))}
                {broken.length > 0 && <ForAgent onClick={() => void toAgent(ruleAsk(r, broken))} />}
                <Exact lines={broken.filter((n) => n.text).map((n) => `${n.name}: ${n.text}`)} />
              </div>
              <IconButton label={`Edit ${r.title}`} icon={Pencil} data-part={r.id} disabled={Boolean(edit)} onClick={() => setEdit({ rule: r, base: r })} />
            </div>
          </section>
        );
      })}
    </article>
  );
}
