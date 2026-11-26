import http from 'node:http';
import { attachCollaborationServer } from './collaboration-server';

try {
  process.loadEnvFile();
} catch {
  // Optional local .env file; container environments supply variables directly.
}
const port = Number(process.env.WS_PORT || 3001);
const server = http.createServer((req, res) => {
  if (req.url !== '/health') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: 'ok', connections: wss.clients.size }));
});
const wss = attachCollaborationServer(server);
server.listen(port, () => console.log(`WebSocket server is running on ws://localhost:${port}`));

function stop() {
  for (const client of wss.clients) client.terminate();
  wss.close(() => server.close(() => process.exit(0)));
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
