// The short form is lossless. Only repeated WebRTC boilerplate is in the
// dictionary. Each code still carries that pilot's complete session description.
const qrDictionary = new TextEncoder().encode(
  [
    'v=0',
    'o=- 0 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'a=extmap-allow-mixed',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    'a=candidate: 1 udp 2122260223 .local  typ host generation 0 ufrag  network-cost 999',
    'a=candidate: 1 udp 1686052607  typ srflx raddr 0.0.0.0 rport 0 generation 0 network-id 1',
    'a=end-of-candidates',
    'a=ice-ufrag:',
    'a=ice-pwd:',
    'a=ice-options:trickle',
    'a=fingerprint:sha-256 ',
    'a=setup:actpass',
    'a=setup:active',
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    ''
  ].join('\r\n')
);
function compactQR(token) {
  const raw = token.slice(0, 21) + atob(token.slice(21));
  const zip = qrCodec.deflateSync(
    Uint8Array.from(raw, ch => ch.charCodeAt(0)),
    { level: 8, dictionary: qrDictionary }
  );
  return 'TANDEM1.' + btoa(String.fromCharCode(...zip));
}
function expandQR(code) {
  const value = code.trim();
  if (!value.startsWith('TANDEM1.')) return value;
  if (value.length > 4096) throw Error();
  const bytes = Uint8Array.from(atob(value.slice(8)), ch => ch.charCodeAt(0));
  const data = qrCodec.inflateSync(bytes, { dictionary: qrDictionary, out: new Uint8Array(24561) });
  if (data.length < 22 || data.length > 24560) throw Error();
  const raw = String.fromCharCode(...data);
  return raw.slice(0, 21) + btoa(raw.slice(21));
}
function drawCode(token) {
  const canvas = $('qrDisplay'),
    value = compactQR(token);
  if (expandQR(value) !== token) throw Error('Pairing text did not round-trip.');
  canvas.setAttribute('aria-label', mode === 'host' ? 'Invite QR code' : 'Reply QR code');
  paintQR(canvas, value);
}
function paintQR(canvas, value) {
  const qr = qrcode(0, 'M');
  qr.addData(value, 'Byte');
  qr.make();
  const size = qr.getModuleCount(),
    pixel = 10,
    border = 4;
  canvas.width = canvas.height = (size + 2 * border) * pixel;

  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#050b1d';
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row, col)) ctx.fillRect((col + border) * pixel, (row + border) * pixel, pixel, pixel);
    }
}
act('saveCode', () => {
  const a = document.createElement('a');
  a.download = 'Tandem-' + (mode === 'host' ? 'Invite' : 'Reply') + '.png';
  a.href = $('qrDisplay').toDataURL('image/png');
  a.click();
});
act('zoomCode', () => enlargeQR($('qrDisplay')));
function enlargeQR(src) {
  const copy = $('bigCanvas');
  copy.width = src.width;
  copy.height = src.height;
  copy.getContext('2d').drawImage(src, 0, 0);
  $('qrBig').showModal();
}
$('qrBig').onclick = () => $('qrBig').close();
$('qrBig').onclose = () => {
  $('bigCanvas').width = 1;
};

let cameraSession = 0,
  videoStream = null,
  scanTimer = 0,
  scanBusy = false;
const qrImage = document.createElement('canvas'),
  qrPixels = qrImage.getContext('2d', { willReadFrequently: true });
function stopCamera() {
  ++cameraSession;
  clearTimeout(scanTimer);
  const video = $('camera');
  if (videoStream) for (const track of videoStream.getTracks()) track.stop();
  videoStream = null;
  video.pause();
  video.srcObject = null;
  qrImage.width = qrImage.height = 1;
  const scanning = !$('reader').hidden;
  show('reader', false);
  show('lobby', true);
  if (scanning) {
    text('pairTitle', $('sendBlock').hidden ? 'Join flight' : 'Your invite');
    show('back', true);
  }
}
function clearQR() {
  stopCamera();
  if ($('qrBig').open) $('qrBig').close();
  $('qrDisplay').width = 1;
  $('qrFile').value = '';
  $('manual').open = false;
  setPairBusy(false);
}
function setPairBusy(busy) {
  scanBusy = busy;
  for (const id of ['scan', 'loadQR', 'makeOffer', 'makeAnswer', 'accept', 'stun']) $(id).disabled = busy;
}
function readPixels(source, width, height, limit, square = false) {
  const w = square ? Math.min(width, height) : width,
    h = square ? w : height;
  if (!w || !h) return '';
  const factor = Math.min(1, limit / Math.max(w, h));
  const ow = Math.max(1, Math.round(w * factor)),
    oh = Math.max(1, Math.round(h * factor));
  if (qrImage.width !== ow || qrImage.height !== oh) {
    qrImage.width = ow;
    qrImage.height = oh;
  }
  qrPixels.fillStyle = '#fff';
  qrPixels.fillRect(0, 0, ow, oh);
  qrPixels.drawImage(source, (width - w) * 0.5, (height - h) * 0.5, w, h, 0, 0, ow, oh);
  const pix = qrPixels.getImageData(0, 0, ow, oh);
  return jsQR(pix.data, ow, oh, { inversionAttempts: 'dontInvert' })?.data || '';
}
function takeQR(value) {
  if (!mode || scanBusy || !$('pair').open) return;
  const host = mode === 'host';
  let token;
  try {
    token = expandQR(value);
  } catch {}
  if (!token || !/^F1[oa]\./.test(token)) {
    text('message', 'For a web invite, use your phone’s camera. This scanner reads manual pairing codes.');
    return;
  }
  if (!token.startsWith(host ? 'F1a.' : 'F1o.')) {
    text(
      'message',
      host ? 'That’s an invite. Scan the other pilot’s reply.' : 'That’s a reply. Scan the host’s invite.'
    );
    return;
  }
  try {
    (host ? pending : new PeerLink())._read(token, host ? 'answer' : 'offer');
  } catch (e) {
    text('message', e.message);
    return;
  }
  stopCamera();
  $('incoming').value = token;
  $('manual').open = false;
  if (host) acceptReply();
  else generateOfferAnswer(false);
}
function cameraProblem(message, session) {
  if (session !== cameraSession) return;
  stopCamera();
  text('message', message);
}
async function startCamera(facing = 'environment') {
  if (!mode || scanBusy) return;
  stopCamera();
  const session = cameraSession;
  const video = $('camera'),
    host = mode === 'host';
  text('pairTitle', host ? 'Scan reply' : 'Scan invite');
  text('message', '');
  text('scanHelp', 'Allow camera access to scan a QR code.');
  show('lobby', false);
  show('reader', true);
  show('back', false);
  $('pair').scrollTop = 0;
  $('flipCamera').disabled = true;
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraProblem(
      'Camera unavailable here. Open the file in a browser, choose Use image, or paste the text.',
      session
    );
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } }
    });
    if (session !== cameraSession || !$('pair').open || document.hidden) {
      stream.getTracks().forEach(t => t.stop());
      return;
    }
    videoStream = stream;
    video.srcObject = stream;
    const track = stream.getVideoTracks()[0];
    track.onended = () => cameraProblem('The camera stopped. Try again or choose Use image.', session);
    await video.play();
    if (session !== cameraSession) return;
    const actual = track.getSettings?.().facingMode || facing;
    $('flipCamera').disabled = false;
    $('flipCamera').onclick = () => startCamera(actual === 'environment' ? 'user' : 'environment');
    text('scanHelp', host ? 'Frame the reply on the other device.' : 'Frame the host’s invite QR code.');
    const detect = () => {
      if (session !== cameraSession) return;
      try {
        if (video.readyState >= 2) {
          const result = readPixels(video, video.videoWidth, video.videoHeight, 800, true);
          if (result) takeQR(result);
        }
      } catch {
        cameraProblem('Camera image unavailable. Choose Use image or paste the text.', session);
        return;
      }
      if (session === cameraSession) scanTimer = setTimeout(detect, 170);
    };
    detect();
  } catch (e) {
    cameraProblem(
      e.name === 'NotAllowedError'
        ? 'Camera permission denied. Choose Use image or paste the text.'
        : 'Couldn’t start the camera. Choose Use image or paste the text.',
      session
    );
  }
}
act('scan', () => startCamera());
act('stopScan', () => {
  stopCamera();
  text('message', '');
});
$('pair').addEventListener('cancel', e => {
  if (!$('reader').hidden) {
    e.preventDefault();
    stopCamera();
    text('message', '');
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !$('reader').hidden) {
    stopCamera();
    text('message', 'Camera stopped. Scan again when you’re ready.');
  }
});
act('loadQR', () => $('qrFile').click());
$('qrFile').addEventListener('change', async () => {
  const file = $('qrFile').files[0];
  $('qrFile').value = '';
  if (!file || !mode || scanBusy) return;
  if (file.size > 20 * 1024 * 1024 || file.type === 'image/svg+xml') {
    text('message', 'Choose a screenshot or photo under 20 MB.');
    return;
  }
  const session = ++cameraSession;
  setPairBusy(true);
  text('message', 'Reading QR code…');
  const image = new Image(),
    url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    if (session !== cameraSession) return;
    const w = image.naturalWidth,
      h = image.naturalHeight;
    let result = readPixels(image, w, h, 1500);
    if (!result && Math.max(w, h) > 850) result = readPixels(image, w, h, 850);
    if (!result) throw Error();
    setPairBusy(false);
    takeQR(result);
  } catch {
    if (session === cameraSession) {
      setPairBusy(false);
      text('message', 'No readable QR code. Try a clear crop with the white border visible.');
    }
  } finally {
    URL.revokeObjectURL(url);
    image.removeAttribute('src');
    qrImage.width = qrImage.height = 1;
  }
});
