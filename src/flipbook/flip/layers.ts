export type Layers = { place: string; wanted: string; drawing: string; shown: string };

export const firstLayer = (place: string, wanted: string): Layers => ({ place, wanted, drawing: wanted, shown: '' });

export function nextLayers(now: Layers, place: string, wanted: string): Layers {
  if (now.place !== place) return firstLayer(place, wanted);
  if (now.wanted === wanted) return now;
  return { ...now, wanted, drawing: now.shown === now.drawing ? wanted : now.drawing };
}

export function layerWaits(now: Layers, place: string, version: string, waits: boolean): Layers {
  if (now.place !== place) return now;
  if (waits) return now.shown === version ? { ...now, shown: '' } : now;
  return now.drawing === version && now.shown !== version ? { ...now, shown: version, drawing: now.wanted } : now;
}

export const layerFails = (now: Layers, place: string, version: string): Layers => (now.place === place && now.drawing === version && now.wanted !== version ? { ...now, drawing: now.wanted } : now);

export const layersOf = ({ drawing, shown }: Layers) => (shown && shown !== drawing ? [shown, drawing] : [drawing]);
