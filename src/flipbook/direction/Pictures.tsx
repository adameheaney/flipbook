import { useState } from 'react';
import type { ReactNode } from 'react';
import { hostOf, imageUrl, type Pin } from '../../board';
import type { Entry, Flavor, Pattern } from '../../directionCatalog';
import { FlavorSpecimen } from '../../ideas/FlavorSpecimen';
import { PatternPreview } from '../../ideas/PatternPreview';

export const ShotOrLetter = ({ image, name }: { image?: string; name: string }) => (image ? <img src={image} alt="" loading="lazy" decoding="async" draggable={false} /> : <b>{name[0]}</b>);

export const logoOf = (entry: Entry) => ('logo' in entry.data ? entry.data.logo : undefined);

export function IdeaPicture({ entry, playing }: { entry: Entry; playing: boolean }) {
  const image = 'image' in entry.data ? entry.data.image : '';
  if (entry.type === 'flavor') return <FlavorSpecimen specimen={(entry.data as Flavor).specimen} />;
  if (entry.type === 'pattern') return <PatternPreview id={'preview' in entry.data ? (entry.data as Pattern).preview : undefined} size="large" playing={playing} />;
  return <ShotOrLetter image={image} name={entry.name} />;
}

export function PinPicture({ pin, entry, playing, ideas }: { pin: Pin; entry?: Entry; playing: boolean; ideas: 'here' | 'reading' | 'failed' }) {
  if (entry) return <IdeaPicture entry={entry} playing={playing} />;
  if (pin.image && !pin.imageMissing) return <img data-own="" src={imageUrl(pin.image)} alt="" loading="lazy" decoding="async" draggable={false} />;
  if (pin.kind === 'pick' && ideas === 'reading') return <i className="fb-sk" />;
  if (pin.kind === 'pick' && ideas === 'failed' && !pin.note) return <i className="fb-media-none" />;
  return pin.note ? <q>{pin.note}</q> : <b>{pin.title[0]}</b>;
}

type CardProps = { name: string; line: string; kind: string; logo?: string; tags?: string[]; onOpen: () => void; picture: (playing: boolean) => ReactNode; children: ReactNode };

export function Card({ name, line, kind, logo, tags = [], onOpen, picture, children }: CardProps) {
  const [playing, setPlaying] = useState(false);
  const live = { onPointerEnter: () => setPlaying(true), onPointerLeave: () => setPlaying(false), onFocus: () => setPlaying(true), onBlur: () => setPlaying(false) };
  return (
    <figure className="fb-idea" data-kind={kind} {...live}>
      <button type="button" className="fb-media" aria-label={`Look at ${name}`} aria-haspopup="dialog" onClick={onOpen}>
        <span aria-hidden="true">{picture(playing)}</span>
      </button>
      <figcaption>
        <b>{logo && <img className="fb-idea-logo" src={logo} alt="" loading="lazy" decoding="async" draggable={false} />}{name}</b>
        <span>{line}</span>
      </figcaption>
      {children}
      {tags.length > 0 && <ul className="fb-idea-tags" aria-label="Tags">{tags.map((t) => <li key={t}>{t}</li>)}</ul>}
    </figure>
  );
}

export const pinLine = (pin: Pin) => (pin.kind === 'pick' ? pin.note || pin.line || '' : pin.image && !pin.imageMissing ? pin.note : '') || (pin.link ? hostOf(pin.link) : '');
