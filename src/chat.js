const { randomUUID } = require('crypto');
const { mayContact } = require('./contacts');
const { listen } = require('./listen');

const MAX_TEXT = 5000;
// Characters that are invisible or turn text around, for example to make "exe" look like "jpg"
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
const safeName = (name) => name.replace(HIDDEN, '').replace(/[\\/]/g, '_').slice(0, 255) || 'file';

const MAX_REFUSED = 100; // wrong pieces of files before the connection is closed
const MAX_TRANSFERS = 5; // files one connection can send at the same time

// Passes messages and files on. Nothing is saved on the server.
function connectChat(space, socket, maxFileSize) {
  const me = socket.data.user;
  const transfers = new Map(); // id -> { to, size, received, busy }
  let refused = 0;

  const isOnline = (userId) => typeof userId === 'string' && mayContact(socket, userId) && space.adapter.rooms.has(`user:${userId}`);
  // The other person, plus my own other tabs
  const both = (userId) => space.to(`user:${userId}`).to(`user:${me.id}`).except(socket.id);
  const newMessage = (to, content) => ({ id: randomUUID(), from: me, to, ...content, time: Date.now() });

  const cancel = (id) => {
    const transfer = transfers.get(id);
    if (!transfer) return;
    transfers.delete(id);
    both(transfer.to).emit('file-cancel', id);
  };

  listen(socket, 'message', (to, text, reply) => {
    if (typeof reply !== 'function') return;
    if (typeof text !== 'string' || !text.trim()) return reply({ error: 'empty' });
    if (text.length > MAX_TEXT) return reply({ error: 'too-long' });
    if (to === me.id || !isOnline(to)) return reply({ error: 'offline' });
    const message = newMessage(to, { text });
    both(to).emit('message', message);
    reply({ message });
  });

  listen(socket, 'typing', (to) => isOnline(to) && space.to(`user:${to}`).emit('typing', me.id));

  listen(socket, 'file-start', (info, reply) => {
    if (typeof reply !== 'function') return;
    const { to, name, type, size } = info || {};
    if (!Number.isSafeInteger(size) || size <= 0) return reply({ error: 'empty' });
    if (size > maxFileSize) return reply({ error: 'too-large', max: maxFileSize });
    if (transfers.size >= MAX_TRANSFERS) return reply({ error: 'too-many' });
    if (to === me.id || !isOnline(to)) return reply({ error: 'offline' });
    if (typeof name !== 'string' || typeof type !== 'string') return reply({ error: 'failed' });
    const file = { name: safeName(name), type: type.slice(0, 100), size };
    const message = newMessage(to, { file });
    transfers.set(message.id, { to, size, received: 0 });
    both(to).emit('file-start', message);
    reply({ message });
  });

  listen(socket, 'file-chunk', async (id, chunk, reply) => {
    const transfer = transfers.get(id);
    // One piece at a time: the sender must wait for the answer
    const canReply = typeof reply === 'function';
    if (!canReply || !transfer || transfer.busy || !Buffer.isBuffer(chunk) || !chunk.length) {
      refused += 1;
      if (refused > MAX_REFUSED) return socket.disconnect(true);
      return canReply && reply({ error: 'failed' });
    }
    transfer.received += chunk.length;
    if (transfer.received > transfer.size || !isOnline(transfer.to)) {
      cancel(id);
      return reply({ error: 'failed' });
    }
    transfer.busy = true;
    try {
      // Wait for the receiver before accepting more, so memory use stays small
      await both(transfer.to).timeout(15000).emitWithAck('file-chunk', id, chunk);
    } catch (err) {
      if (!err.responses?.length) {
        cancel(id);
        return reply({ error: 'failed' });
      }
    }
    transfer.busy = false;
    if (transfer.received === transfer.size) transfers.delete(id);
    reply({ ok: true });
  });

  listen(socket, 'file-cancel', cancel);
  socket.on('disconnect', () => [...transfers.keys()].forEach(cancel));
}

module.exports = { connectChat };
