// One desktop or phone session: two WebSockets (the browser and the host's agent) and everything one says is passed to the other.
// It hibernates between messages, so an idle session costs nothing. The relay itself only ever sends the host {"relay":"peer"}.
import { DurableObject } from 'cloudflare:workers';

export class Relay extends DurableObject {
  control() { return this.env.CONTROL.get(this.env.CONTROL.idFromName('main')); }

  async fetch(request) {
    const url = new URL(request.url);
    const session = url.searchParams.get('s');
    const side = url.searchParams.get('side');
    if (side !== 'client' && side !== 'host') return new Response('bad side', { status: 400 });
    if (!await this.control().redeem(session, side, url.searchParams.get('t') || '')) return new Response('no', { status: 403 });
    if (this.ctx.getWebSockets(side).length) return new Response('taken', { status: 409 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [side]);
    server.serializeAttachment({ side, session });
    const host = this.ctx.getWebSockets('host')[0];
    if (host && this.ctx.getWebSockets('client').length) {
      host.send('{"relay":"peer"}');
      await this.control().sessionLive(session);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    const { side } = ws.deserializeAttachment();
    const other = this.ctx.getWebSockets(side === 'client' ? 'host' : 'client')[0];
    if (other) try { other.send(message); } catch { /* it is closing */ }
  }

  async webSocketClose(ws) { await this.end(ws); }
  async webSocketError(ws) { await this.end(ws); }

  async end(ws) {
    const { session } = ws.deserializeAttachment();
    for (const s of this.ctx.getWebSockets()) try { s.close(1000, 'the other side left'); } catch { /* already closed */ }
    await this.control().sessionDone(session);
  }
}
