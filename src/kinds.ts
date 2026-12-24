import type { Kind } from './types';

export type ItemSection = 'components' | 'scenes' | 'shells';
type KindInfo = {
  dir: string;
  section: ItemSection;
  noun: string;
  nouns: string;
  title: string;
  titles: string;
  icon: 'component' | 'scene' | 'shell';
  wide: boolean;
  example: string;
  placeholder: string;
  what: string;
  lede: string;
  empty: string;
};

export const KINDS: Record<Kind, KindInfo> = {
  component: {
    dir: 'components',
    section: 'components',
    noun: 'component',
    nouns: 'components',
    title: 'Component',
    titles: 'Components',
    icon: 'component',
    wide: false,
    example: 'TextField',
    placeholder: 'Text field',
    what: 'One reusable piece of UI: examples of how it looks, and the states it can be in.',
    lede: 'The reusable pieces of UI in this design system, each with its examples and states.',
    empty: 'A component is one reusable piece of UI, with examples of how it looks and the states it can be in. Name one, then describe what you want.',
  },
  page: {
    dir: 'pages',
    section: 'scenes',
    noun: 'scene',
    nouns: 'scenes',
    title: 'Scene',
    titles: 'Scenes',
    icon: 'scene',
    wide: true,
    example: 'SettingsPage',
    placeholder: 'Settings page',
    what: 'A page or larger composition built from your components, drawn inside an app shell.',
    lede: 'Pages and larger compositions built from your components, drawn inside an app shell.',
    empty: 'A scene is a page or any larger composition built from your components. Name one, then describe what it should show.',
  },
  shell: {
    dir: 'shells',
    section: 'shells',
    noun: 'app shell',
    nouns: 'app shells',
    title: 'App shell',
    titles: 'App shells',
    icon: 'shell',
    wide: true,
    example: 'AppShell',
    placeholder: 'App shell',
    what: "The app's frame around every page: its navigation, its top bar and the region pages sit in.",
    lede: "Your app's frames: the navigation and top bar every page sits in. The default one is drawn around every scene that names no other.",
    empty: "An app shell is your app's frame: its navigation and top bar, with a region every page sits in. Scenes are drawn inside it. Name one, then describe it.",
  },
};

export const ITEM_KINDS = Object.keys(KINDS) as Kind[];
export const KIND_OF = Object.fromEntries(ITEM_KINDS.map((k) => [KINDS[k].section, k])) as Record<ItemSection, Kind>;
export const isItemKind = (kind: unknown): kind is Kind => typeof kind === 'string' && Object.hasOwn(KINDS, kind);
export const isWide = (kind: string | undefined) => isItemKind(kind) && KINDS[kind].wide;
export const kindOfSection = (section: string): Kind | null => (Object.hasOwn(KIND_OF, section) ? KIND_OF[section as ItemSection] : null);
export const kindOfDirPath = (dir: string): Kind | null => ITEM_KINDS.find((k) => dir.startsWith(`${KINDS[k].dir}/`)) || null;
export const layoutKind = (kind: string | undefined) => (isWide(kind) ? 'page' : kind || 'component');
