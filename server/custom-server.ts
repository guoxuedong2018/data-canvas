/** Next.js and the shared collaboration protocol on one HTTP(S) port. */
import { createServer } from 'node:http';
import { parse } from 'node:url';
import next from 'next';
import { attachCollaborationServer } from './collaboration-server';

async function startServer() {
  const dev = process.env.NODE_ENV !== 'production';
  const hostname = '0.0.0.0';
  const port = Number(process.env.PORT || 3000);
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  const handleUpgrade = app.getUpgradeHandler();
  await app.prepare();

  const server = createServer(async (req, res) => {
    try {
      await handle(req, res, parse(req.url || '/', true));
    } catch (error) {
      console.error('Error handling request:', error);
      res.statusCode = 500;
      res.end('Internal Server Error');
    }
  });
  // Authentication comes from Sec-WebSocket-Protocol (or token query fallback),
  // project membership from the signed projectToken in the join message.
  const wss = attachCollaborationServer(server, '/ws');
  server.on('upgrade', (request, socket, head) => {
    if (parse(request.url || '/').pathname !== '/ws') {
      void handleUpgrade(request, socket, head);
    }
  });
  server.listen(port, hostname, () => {
    console.log(`Server running at http://${hostname}:${port}; WebSocket path /ws`);
  });

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    for (const client of wss.clients) client.terminate();
    wss.close(() => server.close(() => void app.close().finally(() => process.exit(0))));
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exitCode = 1;
});
