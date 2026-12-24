import { createFlipbook } from './handlers.js';

export function flipbookServer() {
  return {
    name: 'flipbook-server',
    configureServer(server) {
      const flipbook = createFlipbook();
      server.middlewares.use(flipbook.handle);
      server.httpServer?.once('close', () => flipbook.close());
      server.httpServer?.once('listening', () => flipbook.listening(server.httpServer.address()));
    },
  };
}
