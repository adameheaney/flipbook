const SHOWN = 20;

export const LEAVE_OUT = 'leaveOut';

export const onPurpose = `If these are meant to go, because the person wants it or you added them by mistake, name them in ${LEAVE_OUT}.`;

export function leftOut(before, after) {
  const left = [...after];
  return before.filter((name) => {
    const at = left.indexOf(name);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

export function notNamed(lost, args, covers = (name, given) => name === given) {
  const given = Array.isArray(args[LEAVE_OUT]) ? args[LEAVE_OUT].map((x) => String(x).trim()).filter(Boolean) : [];
  return lost.filter((name) => !given.some((g) => covers(name, g)));
}

export const some = (names) => `${names.slice(0, SHOWN).join(', ')}${names.length > SHOWN ? ` and ${names.length - SHOWN} more` : ''}`;
