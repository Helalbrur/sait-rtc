const { randomUUID } = require('crypto');
const { mayContact } = require('./contacts');

const MAX_TEXT = 5000;
const MAX_TRANSFERS = 5; // files one connection can send at the same time

// Passes messages and files on. Nothing is saved on the server.
function connectChat(space, socket, maxFileSize) {
  const me = socket.data.user;
  const transfers = new Map(); // id -> { to, size, received }

  const isOnline = (userId) => mayContact(socket, userId) && space.adapter.rooms.has(`user:${userId}`);
  // The other person, plus my own other tabs
  const both = (userId) => space.to(`user:${userId}`).to(`user:${me.id}`).except(socket.id);
  const newMessage = (to, content) => ({ id: randomUUID(), from: me, to, ...content, time: Date.now() });

  const cancel = (id) => {
    const transfer = transfers.get(id);
    if (!transfer) return;
    transfers.delete(id);
    both(transfer.to).emit('file-cancel', id);
  };

  socket.on('message', (to, text, reply) => {
    if (typeof reply !== 'function') return;
    if (typeof text !== 'string' || !text.trim()) return reply({ error: 'empty' });
    if (text.length > MAX_TEXT) return reply({ error: 'too-long' });
    if (to === me.id || !isOnline(to)) return reply({ error: 'offline' });
    const message = newMessage(to, { text });
    both(to).emit('message', message);
    reply({ message });
  });

  socket.on('typing', (to) => isOnline(to) && space.to(`user:${to}`).emit('typing', me.id));

  socket.on('file-start', (info, reply) => {
    if (typeof reply !== 'function') return;
    const { to, name, type, size } = info || {};
    if (!Number.isSafeInteger(size) || size <= 0) return reply({ error: 'empty' });
    if (size > maxFileSize) return reply({ error: 'too-large', max: maxFileSize });
    if (transfers.size >= MAX_TRANSFERS) return reply({ error: 'too-many' });
    if (to === me.id || !isOnline(to)) return reply({ error: 'offline' });
    const file = { name: String(name).slice(0, 255), type: String(type).slice(0, 100), size };
    const message = newMessage(to, { file });
    transfers.set(message.id, { to, size, received: 0 });
    both(to).emit('file-start', message);
    reply({ message });
  });

  socket.on('file-chunk', async (id, chunk, reply) => {
    if (typeof reply !== 'function') return;
    const transfer = transfers.get(id);
    if (!transfer || !Buffer.isBuffer(chunk) || !chunk.length) return reply({ error: 'failed' });
    transfer.received += chunk.length;
    if (transfer.received > transfer.size || !isOnline(transfer.to)) {
      cancel(id);
      return reply({ error: 'failed' });
    }
    try {
      // Wait for the receiver before accepting more, so memory use stays small
      await both(transfer.to).timeout(15000).emitWithAck('file-chunk', id, chunk);
    } catch (err) {
      if (!err.responses?.length) {
        cancel(id);
        return reply({ error: 'failed' });
      }
    }
    if (transfer.received === transfer.size) transfers.delete(id);
    reply({ ok: true });
  });

  socket.on('file-cancel', cancel);
  socket.on('disconnect', () => [...transfers.keys()].forEach(cancel));
}

module.exports = { connectChat };
