import crypto from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { verifyAccessToken } from './tokenService.js';

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

interface WsClient {
  socket: Duplex;
  userId: string;
  businessIds: string[];
}

const clientsByUser = new Map<string, Set<WsClient>>();
const clientsByBusiness = new Map<string, Set<WsClient>>();

function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function sendJson(socket: Duplex, data: unknown) {
  if (socket.destroyed || !socket.writable) return;
  try {
    const payload = Buffer.from(JSON.stringify(data), 'utf8');
    socket.write(encodeWsFrame(0x1, payload));
  } catch {
    // ignore broken pipe
  }
}

function removeClient(client: WsClient) {
  const uSet = clientsByUser.get(client.userId);
  if (uSet) {
    uSet.delete(client);
    if (!uSet.size) clientsByUser.delete(client.userId);
  }
  for (const bid of client.businessIds) {
    const bSet = clientsByBusiness.get(bid);
    if (bSet) {
      bSet.delete(client);
      if (!bSet.size) clientsByBusiness.delete(bid);
    }
  }
}

function parseClientFrames(buf: Buffer, onText: (text: string) => void, onPong: () => void, onClose: () => void): Buffer {
  let offset = 0;
  while (offset + 2 <= buf.length) {
    const b0 = buf[offset];
    const b1 = buf[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buf.length) break;
      payloadLen = buf.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buf.length) break;
      payloadLen = Number(buf.readBigUInt64BE(cursor));
      cursor += 8;
    }

    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + payloadLen > buf.length) break;

    const mask = masked ? buf.subarray(cursor, cursor + 4) : null;
    cursor += maskLen;
    const raw = Buffer.from(buf.subarray(cursor, cursor + payloadLen));
    if (mask) {
      for (let i = 0; i < raw.length; i++) raw[i] ^= mask[i % 4];
    }

    offset = cursor + payloadLen;

    if (opcode === 0x8) {
      onClose();
      return Buffer.alloc(0);
    } else if (opcode === 0x9) {
      onPong();
    } else if (opcode === 0x1) {
      onText(raw.toString('utf8'));
    }
  }
  return buf.subarray(offset);
}

export class RealtimeChatHub {
  static attach(server: Server) {
    server.on('upgrade', async (req: IncomingMessage, socket: Duplex) => {
      try {
        const url = new URL(req.url || '/', 'http://localhost');
        if (url.pathname !== '/ws/chat') {
          socket.destroy();
          return;
        }
        const token = url.searchParams.get('token') || '';
        const wsKey = req.headers['sec-websocket-key'];
        if (!token || typeof wsKey !== 'string') {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }

        const user = verifyAccessToken(token);
        const memberships = await sequelize
          .query<{ business_id: string }>(`SELECT business_id FROM business_members WHERE user_id = $1`, {
            bind: [user.id],
            type: QueryTypes.SELECT,
          })
          .catch(() => []);
        const businessIds = memberships.map((m) => m.business_id);

        const acceptKey = crypto.createHash('sha1').update(wsKey + WS_MAGIC).digest('base64');
        socket.write(
          [
            'HTTP/1.1 101 Switching Protocols',
            'Upgrade: websocket',
            'Connection: Upgrade',
            `Sec-WebSocket-Accept: ${acceptKey}`,
            '\r\n',
          ].join('\r\n')
        );

        const client: WsClient = { socket, userId: user.id, businessIds };
        if (!clientsByUser.has(user.id)) clientsByUser.set(user.id, new Set());
        clientsByUser.get(user.id)!.add(client);
        for (const bid of businessIds) {
          if (!clientsByBusiness.has(bid)) clientsByBusiness.set(bid, new Set());
          clientsByBusiness.get(bid)!.add(client);
        }

        sendJson(socket, { type: 'connected', userId: user.id, businessIds });

        let carry: Buffer = Buffer.alloc(0);
        const pingInterval = setInterval(() => {
          if (socket.destroyed) return;
          try {
            socket.write(encodeWsFrame(0x9, Buffer.from('ping')));
          } catch {}
        }, 30_000);
        pingInterval.unref();

        socket.on('data', (chunk: Buffer) => {
          carry = Buffer.concat([carry, chunk]);
          carry = parseClientFrames(
            carry,
            (text) => {
              try {
                const msg = JSON.parse(text);
                if (msg?.type === 'ping') sendJson(socket, { type: 'pong', ts: Date.now() });
                if (msg?.type === 'typing' && msg?.conversationId) {
                  RealtimeChatHub.broadcastToConversation(
                    msg.customerId,
                    msg.businessId,
                    { type: 'typing', conversationId: msg.conversationId, senderId: user.id, senderName: user.fullName },
                    user.id
                  );
                }
              } catch {}
            },
            () => {
              if (!socket.destroyed) socket.write(encodeWsFrame(0xa, Buffer.alloc(0)));
            },
            () => {
              clearInterval(pingInterval);
              removeClient(client);
              socket.end();
            }
          );
        });

        const cleanup = () => {
          clearInterval(pingInterval);
          removeClient(client);
        };
        socket.on('close', cleanup);
        socket.on('error', cleanup);
      } catch {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
      }
    });
  }

  static broadcastToConversation(customerId: string | undefined, businessId: string | undefined, payload: unknown, excludeUserId?: string) {
    const targets = new Set<WsClient>();
    if (customerId) {
      for (const c of clientsByUser.get(customerId) || []) targets.add(c);
    }
    if (businessId) {
      for (const c of clientsByBusiness.get(businessId) || []) targets.add(c);
    }
    for (const c of targets) {
      if (excludeUserId && c.userId === excludeUserId) continue;
      sendJson(c.socket, payload);
    }
  }
}
