import { canvasWaker, oncePerRefresh, watchShadows, type Shown } from './clock';

export const shownDesigns = new Map<number, Shown>();

oncePerRefresh(window, undefined, canvasWaker(() => shownDesigns.values()));
watchShadows(window);
