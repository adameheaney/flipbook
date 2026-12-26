const SHOWN = 20;

export const LEAVE_OUT = 'leaveOut';

export function notNamed(lost, args, covers = (name, given) => name === given) {
  const given = Array.isArray(args[LEAVE_OUT]) ? args[LEAVE_OUT].map((x) => String(x).trim()).filter(Boolean) : [];
  return lost.filter((name) => !given.some((g) => covers(name, g)));
}

export const some = (names) => `${names.slice(0, SHOWN).join(', ')}${names.length > SHOWN ? ` and ${names.length - SHOWN} more` : ''}`;
