# Tandem signaling

Tandem uses PeerJS Cloud by default. This optional [PeerServer](https://github.com/peers/peerjs-server) instance lets both browsers use an endpoint you operate. It brokers WebRTC connection setup. The portfolio serves the game and the host browser runs the flight. Peer discovery is disabled.

## Test on one computer

Use Node.js 22 or newer and npm. From this directory, run

```sh
npm ci
npm start
```

The service listens on `127.0.0.1:9000` with path `/` and the standard key `peerjs`. Override the listener using `HOST` and `PORT` if necessary. Stop it with Ctrl+C.

For a local test, temporarily set `projects/runtime/tandem/signaling-config.js` in the portfolio to

```js
globalThis.TANDEM_PEER_OPTIONS = Object.freeze({
  host: '127.0.0.1',
  port: 9000,
  secure: false,
  path: '/'
});
```

In a second terminal, serve the static files from the repository root.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [Tandem](http://127.0.0.1:8000/projects/tandem.html), click **Invite pilot**, and open the copied link in another browser on the same machine. Each pilot should see **Ready**. A phone resolves `127.0.0.1` to itself, so use the deployment setup below for a phone.

To restore PeerJS Cloud, set the browser configuration back to

```js
globalThis.TANDEM_PEER_OPTIONS = Object.freeze({});
```

## Connect from another device

1. Run a single PeerServer process behind a trusted reverse proxy. For a proxy on the same host, keep the default loopback listener. Set `TRUST_PROXY=true` only when the proxy controls incoming forwarding headers.
2. Terminate TLS at the proxy on a dedicated hostname with a trusted certificate. Forward HTTP requests and WebSocket upgrades to `http://127.0.0.1:9000`, preserving paths and query strings. Rate-limit requests and connections. Avoid logging query strings that include PeerJS tokens. The default key is public, so use proxy access controls if access should be restricted.
3. Serve Tandem over HTTPS from a URL reachable by both players. Change the game's `signaling-config.js` to the following, replacing the example hostname with your proxy hostname.

```js
globalThis.TANDEM_PEER_OPTIONS = Object.freeze({
  host: 'signal.example.org',
  port: 443,
  secure: true,
  path: '/'
});
```

4. Reload the game and create a fresh invite. Scan the QR code with the phone's camera. The QR points at the game page. Both clients load the same signaling settings.

PeerServer does not provide TURN relay capacity. Networks that block direct WebRTC connections may still require a TURN service. Keep secrets out of the public browser configuration.

See the [PeerServer configuration reference](https://github.com/peers/peerjs-server#config--cli-options) and [PeerJS client options](https://peerjs.com/client/api/peer) for details.

## How joining works

Opening the portfolio or playing solo makes no request to PeerJS. **Invite pilot** loads the locally bundled PeerJS client. The host registers a random peer ID and shows a URL for the portfolio game. The room ID and a separate one-time ticket are in the URL fragment. The game removes the fragment on arrival. The guest sends the ticket over the WebRTC data channel. Canceling, replacing or using the QR invalidates it. Unused codes expire after five minutes.

The browsers disconnect from signaling after pairing. The host runs the simulation and the guest sends right-thruster input. Both pilots must press **Ready**. PeerJS uses its default ICE configuration, including STUN and TURN endpoints, unless the site operator supplies a custom configuration. Share an invite only with a trusted player. WebRTC peers may learn one another’s network addresses.

## Rebuild and test

The game and fonts are static files. The browser libraries are checked in with license notices. From the repository root, install the pinned tools and rebuild the two JavaScript bundles with

```sh
npm ci --prefix _tools/tandem
npm run vendor --prefix _tools/tandem
```

Run the deterministic flight checks and the two-browser test with

```sh
node tests/tandem-flight.cjs
python -m pip install playwright
python -m playwright install chromium
python tests/tandem.py
```

The Python test starts its own local PeerServer on port 9000, so stop any existing test instance first. It serves the portfolio, reads the QR from rendered pixels and controls a separate touch-enabled Chromium browser. The test supplies a local STUN responder and overrides only the server configuration. It needs no external signaling account.
