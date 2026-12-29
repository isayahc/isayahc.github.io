import { PeerServer } from 'peer';

const host = process.env.HOST?.trim() || '127.0.0.1';
const port = Number(process.env.PORT || '9000');
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const server = PeerServer({
  host,
  port,
  path: '/',
  key: 'peerjs',
  allow_discovery: false,
  proxied: process.env.TRUST_PROXY === 'true',
}, () => {
  console.log(`Tandem signaling listening on ${host} port ${port}`);
});

server.on('error', error => console.error('PeerServer error', error.message));
