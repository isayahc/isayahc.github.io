"""Exercise Tandem's scan-to-join flow in two independent Chromium processes.

From the repository root, with Node 22+ and Python 3.10+:
    npm ci --prefix _tools/tandem
    python -m pip install playwright
    python -m playwright install chromium
    python tests/tandem.py

Set CHROMIUM_PATH to use an existing browser. The test owns port 9000 and
starts local HTTP, PeerServer and STUN services. No public service is needed.
"""

from __future__ import annotations

import base64
import os
import socket
import struct
import subprocess
import time
from collections.abc import Iterator
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from socketserver import BaseRequestHandler, UDPServer
from threading import Thread

from playwright.sync_api import Browser, Frame, expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
LOCAL = '127.0.0.1'
SIGNALING = """globalThis.TANDEM_PEER_OPTIONS = Object.freeze({
  host:'127.0.0.1', port:9000, secure:false, path:'/',
  config:{iceServers:[{urls:'stun:127.0.0.1:%d'}]}
});"""


class StaticFiles(SimpleHTTPRequestHandler):
    """Serve portfolio assets without emitting every successful request to CI."""

    def log_request(self, code: int | str = '-', size: int | str = '-') -> None:
        """Keep HTTP failures in test output."""
        if isinstance(code, int) and code >= 400:
            super().log_request(code, size)


class LoopbackSTUN(BaseRequestHandler):
    """Return the sender's loopback socket for RFC 5389 binding requests."""

    def handle(self) -> None:
        """Echo the transaction ID with one XOR-MAPPED-ADDRESS attribute."""
        packet, sock = self.request
        ip, port = self.client_address
        cookie = 0x2112A442
        if ip != LOCAL or len(packet) < 20 or packet[:2] != b'\x00\x01':
            return
        if packet[4:8] != struct.pack('!I', cookie):
            return
        address = struct.pack('!HHHHI', 0x20, 8, 1, port ^ (cookie >> 16), 0x7F000001 ^ cookie)
        sock.sendto(struct.pack('!HH', 0x101, len(address)) + packet[4:20] + address, self.client_address)


@contextmanager
def services() -> Iterator[tuple[str, int]]:
    """Serve the portfolio and run its actual signaling server for this test."""
    handler = partial(StaticFiles, directory=str(ROOT))
    with socket.create_server((LOCAL, 9000)):
        pass  # Fail before starting Node if another process owns the test port.
    with (
        ThreadingHTTPServer((LOCAL, 0), handler) as site,
        UDPServer((LOCAL, 0), LoopbackSTUN) as stun,
        subprocess.Popen(['node', 'server.mjs'], cwd=ROOT / '_tools/tandem',
                         env={**os.environ, 'HOST': LOCAL, 'PORT': '9000'}) as peer,
    ):
        for server in (site, stun):
            Thread(target=server.serve_forever, daemon=True).start()
        try:
            for _ in range(100):
                if peer.poll() is not None:
                    raise RuntimeError('PeerServer exited. Run npm ci --prefix _tools/tandem first.')
                try:
                    with socket.create_connection((LOCAL, 9000), timeout=0.1):
                        break
                except ConnectionRefusedError:
                    time.sleep(0.05)
            else:
                raise RuntimeError('PeerServer did not start on port 9000.')
            yield f'http://{LOCAL}:{site.server_port}/projects/tandem.html', stun.server_address[1]
        finally:
            peer.terminate()
            site.shutdown()
            stun.shutdown()


def open_game(browser: Browser, url: str, stun: int, errors: list[str], *, phone: bool) -> Frame:
    """Load the real project wrapper using local signaling and real WebRTC."""
    page = browser.new_page(
        viewport={'width': 390, 'height': 844} if phone else {'width': 1360, 'height': 900},
        has_touch=phone, is_mobile=phone,
    )
    page.set_default_timeout(15000)
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Keep the browser's WebRTC implementation untouched. Change only server addresses.
    page.route('**/signaling-config.js', lambda route: route.fulfill(
        content_type='application/javascript', body=SIGNALING % stun))
    page.goto(url)
    iframe = page.locator('iframe[data-game]').element_handle()
    assert iframe
    frame = iframe.content_frame()
    assert frame
    frame.locator('#go').wait_for()
    return frame


def scan(host: Frame, project: str) -> str:
    """Decode the visible QR pixels and compare them with the copyable URL."""
    host.locator('#invitePanel[open]').wait_for()
    png = host.locator('#inviteQR').screenshot()
    url = host.evaluate("""async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        return readPixels(image, image.width, image.height, 1200);
    }""", base64.b64encode(png).decode('ascii'))
    assert url and url.startswith(project + '#join=') and not url.endswith('#join=')
    assert url == host.locator('#inviteLink').input_value()
    return url


def assert_unavailable(frame: Frame) -> None:
    """Verify a revoked or consumed link fails without claiming a seat."""
    expect(frame.locator('#invitePanel[open] #inviteStatus')).to_contain_text(
        'unavailable', timeout=15000)
    assert frame.evaluate("role === 'solo' && !link")
    frame.page.close()


def fly(host: Frame, guest: Frame) -> None:
    """Require two Ready actions and verify a phone touch reaches the host's simulation."""
    host.wait_for_function("role === 'host' && !!link")
    guest.wait_for_function("role === 'guest' && !!link")
    expect(host.locator('#right')).to_be_disabled()
    expect(guest.locator('#left')).to_be_disabled()
    host.locator('#go').click()
    guest.wait_for_function("ready[0] && !ready[1] && s.phase === 'ready'")
    assert host.evaluate("s.phase === 'ready' && s.t === 0")
    guest.locator('#go').tap()
    guest.wait_for_function("s.phase === 'flying'")
    touch = guest.page.context.new_cdp_session(guest.page)
    box = guest.locator('#right').bounding_box()
    assert box
    point = {'x': box['x'] + box['width'] / 2, 'y': box['y'] + box['height'] / 2}
    host.wait_for_function("s.phase === 'flying' && s.t >= 2.86")
    try:
        host.page.keyboard.down('a')
        touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [point]})
        for player in (host, guest):
            player.wait_for_function('s.left && s.right && s.fuel < 100')
        for player in (host, guest):
            player.wait_for_function("['won', 'lost'].includes(s.phase)")
        assert host.evaluate('s') == guest.evaluate('s'), 'Final flight states differ'
    finally:
        host.page.keyboard.up('a')
        touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        touch.detach()


def main() -> None:
    """Check cancellation, automatic joining, seat ownership and recovery to solo."""
    errors: list[str] = []
    flags = ['--allow-loopback-in-peer-connection',
             '--force-webrtc-ip-handling-policy=default_public_interface_only']
    with services() as (project, stun), sync_playwright() as pw:
        launch = partial(pw.chromium.launch, executable_path=os.getenv('CHROMIUM_PATH'), args=flags)
        with launch() as desktop, launch() as mobile:
            host = open_game(desktop, project, stun, errors, phone=False)
            phone = partial(open_game, mobile, stun=stun, errors=errors, phone=True)
            host.locator('#multi').click()
            cancelled = scan(host, project)
            host.locator('#inviteCancel').click()
            assert_unavailable(phone(cancelled))
            assert host.evaluate("role === 'solo' && !link")

            host.locator('#multi').click()
            previous = scan(host, project)
            host.locator('#inviteRetry').click()
            host.wait_for_function("old => document.querySelector('#inviteLink').value !== old",
                                   arg=previous)
            invitation = scan(host, project)
            assert len({cancelled, previous, invitation}) == 3
            assert_unavailable(phone(previous))
            print("Revoked QR links rejected.")
            guest = phone(invitation)
            guest.wait_for_function("role === 'guest' && !!link")
            assert guest.page.url == project, 'Invitation fragment was left in the address bar'
            assert_unavailable(phone(invitation))
            print('Scanned invitation joined one mobile guest.')
            fly(host, guest)
            print("Both pilots saw the same flight result.")
            guest.page.close()
            host.wait_for_function("role === 'solo' && !link && s.phase === 'ready'")
            expect(host.locator('#right')).to_be_enabled()
            assert not errors, errors
    print('PASS: QR scan, cancellation, single guest, touch flight, matching state and disconnect')


if __name__ == '__main__':
    main()
