/** A single WebRTC data link. Exchange the two tokens privately, out of band. */
class PeerLink {
  constructor({ onOpen = () => {}, onMessage = () => {}, onClose = () => {}, onProgress = () => {} } = {}) {
    Object.assign(this, { onOpen, onMessage, onClose, onProgress });
  }

  get open() {
    return this.channel?.readyState === 'open';
  }

  // Bind each answer to one invitation, so an old reply cannot consume a fresh offer.
  _read(token, type) {
    const name = type === 'offer' ? 'invite' : 'reply';
    const invalid = new Error('Paste the complete ' + name + ' from the other player.');
    if (typeof token !== 'string' || token.length > 32768) throw invalid;
    const parts = token.replace(/\s/g, '').split('.');
    if (parts.length !== 3 || parts[0] !== 'F1' + type[0] || !/^[0-9a-f]{16}$/.test(parts[1])) throw invalid;
    let sdp;
    try {
      sdp = atob(parts[2]);
    } catch {
      throw invalid;
    }
    if (
      !sdp.startsWith('v=0') ||
      (sdp.match(/^m=/gm) || []).length !== 1 ||
      !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp) ||
      !/^a=candidate:/m.test(sdp)
    )
      throw invalid;
    if (type === 'answer' && parts[1] !== this.id) throw new Error('This reply belongs to another invite.');
    return { id: parts[1], description: { type, sdp } };
  }

  _start(useStun, id) {
    this.close();
    if (typeof RTCPeerConnection !== 'function') throw new Error('WebRTC is unavailable. Try a current browser.');
    this.id = id;
    const pc = (this.pc = new RTCPeerConnection({
      iceServers: useStun === true ? [{ urls: 'stun:stun.l.google.com:19302' }] : []
    }));
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      clearTimeout(this.dropTimer);
      if (pc.connectionState === 'disconnected') {
        this.onProgress('Link interrupted. Waiting for the other player…');
        this.dropTimer = setTimeout(() => this._lost(pc, 'Lost contact with the other player.'), 6000);
      }
      if (['failed', 'closed'].includes(pc.connectionState))
        this._lost(pc, 'Direct connection failed. Try a fresh invite on the same Wi-Fi.');
    };
    pc.ondatachannel = e => this._bind(pc, e.channel);
    return pc;
  }

  _bind(pc, ch) {
    if (this.pc !== pc || this.channel || ch.label !== 'forma-1') {
      ch.close();
      return;
    }
    this.channel = ch;
    ch.onopen = () => {
      if (this.pc !== pc) return;
      clearTimeout(this.waitTimer);
      this.onOpen();
    };
    ch.onclose = () => this._lost(pc, 'The other player disconnected.');
    ch.onerror = () => this._lost(pc, 'The data connection ended.');
    ch.onmessage = ({ data }) => {
      if (this.pc !== pc || typeof data !== 'string' || data.length > 32768) return;
      let obj;
      try {
        obj = JSON.parse(data);
      } catch {
        return;
      }
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) this.onMessage(obj);
    };
  }

  // A single exchange needs all the usable network routes in the local description.
  async _token(pc, desc) {
    this._check(pc);
    this.onProgress('Finding connection routes…');
    await pc.setLocalDescription(desc);
    this._check(pc);
    if (pc.iceGatheringState !== 'complete')
      await new Promise(resolve => {
        const finish = (this.finishGather = () => {
          clearTimeout(timer);
          pc.onicegatheringstatechange = null;
          this.finishGather = null;
          resolve();
        });
        const timer = setTimeout(finish, 5500);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') finish();
        };
      });
    this._check(pc);
    const { sdp, type } = pc.localDescription;
    if (!/^a=candidate:/m.test(sdp)) {
      this.close();
      throw new Error('No network routes found. Check your Wi-Fi and browser permissions.');
    }
    return 'F1' + type[0] + '.' + this.id + '.' + btoa(sdp);
  }

  _check(pc) {
    if (this.pc !== pc) throw new Error('Pairing cancelled.');
  }

  async offer(useStun = false) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');
    const pc = this._start(useStun, id);
    this._bind(pc, pc.createDataChannel('forma-1'));
    return this._token(pc, await pc.createOffer());
  }

  async answer(token, useStun = false) {
    const { id, description } = this._read(token, 'offer');
    const pc = this._start(useStun, id);
    try {
      await pc.setRemoteDescription(description);
    } catch {
      if (this.pc === pc) this.close();
      throw new Error('Unreadable invite. Ask for a new one.');
    }
    const reply = await this._token(pc, await pc.createAnswer());
    this._wait(pc, 120000);
    return reply;
  }

  async accept(token) {
    const pc = this.pc;
    if (pc?.signalingState !== 'have-local-offer') throw new Error('Create a new invite first.');
    const { description } = this._read(token, 'answer');
    try {
      await pc.setRemoteDescription(description);
    } catch {
      throw new Error('Unreadable reply. Check that you copied the whole token.');
    }
    this._check(pc);
    this._wait(pc, 25000);
  }

  _wait(pc, ms) {
    if (this.pc === pc && !this.open)
      this.waitTimer = setTimeout(() => {
        this._lost(pc, 'Connection timed out. Try a fresh invite or use the same Wi-Fi.');
      }, ms);
  }

  send(obj) {
    if (!this.open || this.channel.bufferedAmount > 65536) return false;
    try {
      const data = JSON.stringify(obj);
      if (data.length > 32768) return false;
      this.channel.send(data);
      return true;
    } catch {
      return false;
    }
  }

  _lost(pc, reason) {
    if (this.pc !== pc) return;
    this.close();
    this.onClose(reason);
  }

  close() {
    const { pc, channel } = this;
    this.pc = this.channel = null;
    clearTimeout(this.waitTimer);
    clearTimeout(this.dropTimer);
    this.finishGather?.();
    channel?.close();
    pc?.close();
  }
}
