const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const { computeCharts } = require('./charts');

const prisma = new PrismaClient();

let io = null;

function roomChannel(code) {
  return `room:${code}`;
}

async function hasRoomAccess(roomCode, userId) {
  const access = await prisma.roomAccess.findUnique({
    where: { roomCode_userId: { roomCode, userId } },
  });
  return !!access;
}

/**
 * Attach a Socket.IO server to the given HTTP server.
 * Clients authenticate with a JWT in `handshake.auth.token`, then join a
 * room channel with `socket.emit('join', { code })`. Once joined they receive
 * `charts:update` events whenever that room's expense/settlement/member data
 * changes.
 */
function initSocket(server) {
  io = new Server(server, {
    cors: { origin: '*' },
  });

  // Authenticate every connection from the handshake token.
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      next(new Error('Unauthorized: No token provided'));
      return;
    }
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback-secret');
      socket.userId = decoded.userId;
      socket.userEmail = decoded.email;
      next();
    } catch {
      next(new Error('Unauthorized: Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('join', async ({ code } = {}, ack) => {
      try {
        if (!code || !(await hasRoomAccess(code, socket.userId))) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Access denied' });
          return;
        }
        socket.join(roomChannel(code));
        if (typeof ack === 'function') ack({ ok: true });

        // Push a fresh snapshot immediately so the client is in sync on join.
        const charts = await computeCharts(code);
        socket.emit('charts:update', { code, charts });
      } catch (err) {
        console.error('Socket join error:', err);
        if (typeof ack === 'function') ack({ ok: false, error: 'Join failed' });
      }
    });

    socket.on('leave', ({ code } = {}) => {
      if (code) socket.leave(roomChannel(code));
    });
  });

  return io;
}

/**
 * Recompute charts for a room and broadcast them to every joined client.
 * Safe to call before the socket server is initialised (no-op) and never
 * throws into the caller — chart broadcasting must not break a write path.
 */
async function emitCharts(roomCode) {
  if (!io || !roomCode) return;
  try {
    const charts = await computeCharts(roomCode);
    io.to(roomChannel(roomCode)).emit('charts:update', { code: roomCode, charts });
  } catch (err) {
    console.error('emitCharts error:', err);
  }
}

module.exports = { initSocket, emitCharts };
