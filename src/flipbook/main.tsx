import { api } from '../api';
import { subscribeEvents } from '../sharedEvents';
import { announceCompiled } from '../preview/compiledDesign';
import { warmDesigns } from '../designs/client';
import { keepLinksInWindow } from './shell/appLinks';
import { inDesktop } from './shell/desktop';
import { startShell } from './shell/start';

warmDesigns();
if (inDesktop()) keepLinksInWindow(document);

startShell({
  get: (path) => api('GET', path),
  post: (path, body) => api('POST', path, body),
  put: (path, body) => api('PUT', path, body),
  subscribe: (handlers) => subscribeEvents('app', handlers),
  redraw: announceCompiled,
  leave: (to = '#/activity') => {
    window.history.replaceState(null, '', to);
    window.location.reload();
  },
});
