type Place = Pick<Location, 'protocol' | 'port'>;

const at = ({ protocol, port }: Place, app: string, host: string) => (protocol === 'flipbook:' ? app : `${protocol}//${host}${port ? `:${port}` : ''}`);

export const designsOrigin = (from: Place = window.location) => at(from, 'flipbook://designs', 'localhost');
export const appOrigin = (from: Place = window.location) => at(from, 'flipbook://localhost', '127.0.0.1');

export const FRAME_SANDBOX = 'allow-scripts allow-same-origin allow-forms';
export const FRAME_ALLOW = 'clipboard-write';
export const frameUrl = () => `${designsOrigin()}/frame`;
export const runtimeUrl = () => `${designsOrigin()}/designs`;
