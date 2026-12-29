'use strict';

// A camera reads an ordinary portfolio URL. Only the two browsers receive the
// fragment. The first half selects a peer, the second travels over the data channel.
(() => {
  const panel = $('invitePanel');
  const lifetime = 5 * 60 * 1000;
  const channel = 'tandem-v1';
  const expired = 'This code expired. Create a fresh invite to continue.';
  const unavailable = 'This invite is unavailable. Ask the host for a new code.';
  const cannotReach = 'Couldn’t reach the pairing service. Try again or choose another way to play.';
  const timedOut = 'Couldn’t connect the two devices. Leave both pages open and try again on the same Wi-Fi.';
  let attempt = null;

  function randomId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(
      ''
    );
  }

  function clearInvite() {
    if (attempt) {
      const old = attempt;
      attempt = null;
      clearTimeout(old.timeout);
      clearInterval(old.clock);
      old.peer?.destroy();
    }
    if ($('qrBig').open) $('qrBig').close();
    panel.classList.remove('showpass');
    show('invitePass', false);
    show('inviteLink', false);
    $('inviteLink').value = '';
    $('inviteQR').width = 1;
  }

  function fail(current, message) {
    if (attempt !== current) return;
    clearInvite();
    text('inviteStatus', message);
    show('tryAgain', message !== unavailable);
  }

  function present(current) {
    const url = new URL('../../tandem.html', location.href);
    url.hash = 'join=' + current.room + '.' + current.ticket;
    $('inviteLink').value = url.href;
    paintQR($('inviteQR'), url.href);
    $('inviteCopy').querySelector('span').textContent = 'Copy link';
    text('inviteStatus', '');
    panel.classList.add('showpass');
    show('invitePass', true);
    current.deadline = Date.now() + lifetime;
    function tick() {
      const left = Math.ceil((current.deadline - Date.now()) / 1000);
      if (left <= 0) {
        fail(current, expired);
        return;
      }
      text(
        'inviteCountdown',
        'One use · Expires in ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
      );
    }
    current.clock = setInterval(tick, 1000);
    tick();
  }

  // Once one pilot has joined, unregister both IDs. PeerJS keeps the WebRTC
  // channel alive after disconnecting from the signaling service.
  function connect(current, connection) {
    const peer = current.peer;
    const transport = {
      send(packet) {
        if (!connection.open) return false;
        try {
          connection.send(packet);
          return true;
        } catch {
          return false;
        }
      },
      close() {
        peer.destroy();
      }
    };
    const lost = () => {
      if (link === transport) leave('Your co-pilot disconnected.');
    };
    connection.on('close', lost);
    connection.on('error', lost);
    connection.on('data', packet => {
      if (link === transport) receive(packet);
    });
    current.peer = null;
    clearInvite();
    panel.close();
    peer.disconnect();
    changeConnection(transport, current.guest ? 'guest' : 'host', 'WebRTC');
  }

  function pair(current, connection) {
    if (
      attempt !== current ||
      current.connection ||
      connection.label !== channel ||
      connection.serialization !== 'json'
    ) {
      connection.close();
      return;
    }
    current.connection = connection;
    if (!current.guest) text('inviteStatus', 'Connecting to Pilot 2…');
    const release = () => {
      if (attempt !== current || current.connection !== connection) return;
      clearTimeout(current.timeout);
      current.connection = null;
      if (current.guest) fail(current, unavailable);
      else text('inviteStatus', 'Couldn’t connect. Scan again or try the same Wi-Fi.');
    };
    current.timeout = setTimeout(() => {
      if (current.guest) fail(current, timedOut);
      else {
        release();
        connection.close();
      }
    }, 18000);
    connection.on('close', release);
    connection.on('error', release);
    connection.on('open', () => {
      if (current.guest) connection.send({ k: 'join', ticket: current.ticket });
    });
    connection.once('data', packet => {
      if (attempt !== current || current.connection !== connection || !panel.open) return;
      if (current.guest) {
        if (packet?.k !== 'welcome') return fail(current, unavailable);
      } else {
        if (Date.now() >= current.deadline) return fail(current, expired);
        if (packet?.k !== 'join' || packet.ticket !== current.ticket) {
          release();
          connection.close();
          return;
        }
        connection.send({ k: 'welcome' });
      }
      connect(current, connection);
    });
  }

  async function begin(invitation) {
    clearInvite();
    const guest = invitation !== undefined;
    const current = { guest };
    attempt = current;
    text('inviteEyebrow', guest ? 'Multiplayer · Pilot 2' : 'Multiplayer · Pilot 1');
    text('inviteTitle', guest ? 'Join flight' : 'Invite a pilot');
    text(
      'inviteExplain',
      guest
        ? 'You fly the right thruster. Once connected, both pilots press Ready to launch.'
        : 'Have Pilot 2 scan this code with their phone camera and tap the link. You fly the left thruster. They fly the right.'
    );
    text('inviteStatus', guest ? 'Connecting to Pilot 1…' : 'Creating a private invite…');
    show('tryAgain', false);
    $('tryAgain').onclick = () => begin(invitation);
    if (!panel.open) panel.showModal();
    if (guest && !/^[a-f0-9]{32}\.[a-f0-9]{32}$/.test(invitation)) return fail(current, unavailable);
    if (!window.RTCPeerConnection)
      return fail(current, 'WebRTC is unavailable in this browser. Try a different browser or play solo.');
    current.timeout = setTimeout(() => fail(current, cannotReach), 13000);
    try {
      await import('./vendor/peerjs.min.js');
      if (attempt !== current) return;
      [current.room, current.ticket] = guest ? invitation.split('.') : [randomId(), randomId()];
      const peer = (current.peer = new Peer('tandem-' + (guest ? randomId() : current.room), TANDEM_PEER_OPTIONS));
      peer.on('error', err => {
        if (guest && err.type === 'peer-unavailable') fail(current, unavailable);
        else if (err.type !== 'webrtc' && err.type !== 'peer-unavailable') fail(current, cannotReach);
      });
      peer.on('disconnected', () => fail(current, cannotReach));
      peer.on('call', call => call.close());
      peer.on('connection', conn => {
        if (guest || !current.deadline) conn.close();
        else pair(current, conn);
      });
      peer.on('open', () => {
        if (attempt !== current) return;
        clearTimeout(current.timeout);
        if (guest) {
          const conn = peer.connect('tandem-' + current.room, {
            label: channel,
            serialization: 'json',
            reliable: true
          });
          if (conn) pair(current, conn);
          else fail(current, unavailable);
        } else {
          try {
            present(current);
          } catch {
            fail(current, 'Couldn’t draw the code. Try again or choose another way to play.');
          }
        }
      });
    } catch {
      fail(current, cannotReach);
    }
  }

  function cancel() {
    clearInvite();
    panel.close();
  }
  act('multi', () => {
    if (active()) return;
    if (link) return otherMultiplayer();
    warm();
    begin();
  });
  act('inviteCancel', cancel);
  act('inviteRetry', () => begin());
  act('inviteOptions', () => {
    cancel();
    otherMultiplayer();
  });
  act('inviteZoom', () => enlargeQR($('inviteQR')));
  act('inviteCopy', async () => {
    const input = $('inviteLink');
    const value = input.value;
    try {
      await navigator.clipboard.writeText(value);
      if (input.value === value) $('inviteCopy').querySelector('span').textContent = 'Copied!';
    } catch {
      if (input.value !== value) return;
      show('inviteLink', true);
      input.focus();
      input.select();
      text('inviteStatus', 'Select and copy this link to share it with one pilot.');
    }
  });
  panel.addEventListener('cancel', clearInvite);
  window.addEventListener('pagehide', cancel);

  // The portfolio's navigation bar wraps this game in a same-origin iframe.
  // Consume the fragment once, so a refresh won't try to claim the seat again.
  const page = window.frameElement?.matches('iframe[data-game]') ? parent : window;
  function acceptLink() {
    if (!page.location.hash.startsWith('#join=')) return;
    const invitation = page.location.hash.slice(6);
    page.history.replaceState(page.history.state, '', page.location.pathname + page.location.search);
    if (link || active()) {
      hint('Finish your current flight and disconnect before joining another pilot.');
      return;
    }
    if ($('pair').open) {
      closePending();
      $('pair').close();
    }
    if ($('info').open) $('info').close();
    begin(invitation);
  }
  page.addEventListener('hashchange', acceptLink);
  acceptLink();
})();
