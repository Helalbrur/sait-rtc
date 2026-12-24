import { Base } from './base.js';
import { mountChatUI } from './chat-ui.js';

const CHUNK_SIZE = 256 * 1024;
// Only these are shown as pictures. Everything else is offered as a download.
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'];

const ERRORS = {
  offline: 'This person is offline',
  empty: 'Nothing to send',
  'too-long': 'This message is too long',
  'too-large': 'This file is too large',
  'too-many': 'Too many files are being sent at once',
  'too-fast': 'You are sending too fast. Wait a moment',
};

function chatError(code, max) {
  const limit = max ? `. The limit is ${Math.floor(max / 1024 / 1024)} MB` : '';
  const err = new Error((ERRORS[code] || 'Could not send. Check your connection') + limit);
  err.code = code || 'failed';
  return err;
}

export class Chat extends Base {
  constructor(options = {}) {
    super('chat', options);
    this.incoming = new Map(); // files being received
    this.urls = [];

    this.socket.on('message', (message) => this._show(this._own(message)));
    this.socket.on('typing', (userId) => this._emit('typing', userId));
    this.socket.on('file-start', (message) => {
      const transfer = { message: this._own(message), chunks: [], loaded: 0 };
      this.incoming.set(message.id, transfer);
      this._progress(transfer.message, 0);
    });
    this.socket.on('file-chunk', (id, chunk, done) => {
      done();
      this._receive(id, chunk);
    });
    this.socket.on('file-cancel', (id) => this._failIncoming(id));
    this.socket.on('disconnect', () => [...this.incoming.keys()].forEach((id) => this._failIncoming(id)));

    if (options.container) this.removeUI = mountChatUI(this, options.container);
  }

  // Events: users, message, fileProgress, typing, error, offline

  async sendMessage(userId, text) {
    const { message } = await this._ask('message', String(userId), text);
    this._emit('message', this._own(message));
    return message;
  }

  // Sends an image or any other file. "file" is a File, for example from <input type="file">
  async sendFile(userId, file) {
    const info = { to: String(userId), name: file.name || 'file', type: file.type, size: file.size };
    const message = this._own((await this._ask('file-start', info)).message);
    try {
      for (let start = 0; start < file.size; start += CHUNK_SIZE) {
        this._progress(message, start);
        const chunk = await file.slice(start, start + CHUNK_SIZE).arrayBuffer();
        await this._ask('file-chunk', message.id, chunk); // waits until the other person has it
      }
    } catch (err) {
      this.socket.emit('file-cancel', message.id);
      this._emit('fileProgress', { message, progress: 0, failed: true });
      throw err;
    }
    this._finishFile(message, file);
    return message;
  }

  typing(userId) {
    this.socket.volatile.emit('typing', String(userId));
  }

  destroy() {
    super.destroy();
    this.incoming.clear();
    this.urls.forEach((url) => URL.revokeObjectURL(url));
  }

  // ---- internal ----

  async _ask(event, ...args) {
    if (!this.socket.connected) throw chatError();
    let reply;
    try {
      reply = await this.socket.timeout(20000).emitWithAck(event, ...args);
    } catch {
      throw chatError();
    }
    if (reply.error) throw chatError(reply.error, reply.max);
    return reply;
  }

  // Adds "mine" and "peerId" (the other person in the conversation)
  _own(message) {
    const mine = message.from.id === this.me?.id;
    return { ...message, mine, peerId: mine ? message.to : message.from.id };
  }

  _progress(message, loaded) {
    this._emit('fileProgress', { message, progress: loaded / message.file.size, failed: false });
  }

  _receive(id, chunk) {
    const transfer = this.incoming.get(id);
    if (!transfer) return;
    transfer.chunks.push(chunk);
    transfer.loaded += chunk.byteLength;
    if (transfer.loaded < transfer.message.file.size) {
      this._progress(transfer.message, transfer.loaded);
    } else {
      this.incoming.delete(id);
      this._finishFile(transfer.message, new Blob(transfer.chunks));
    }
  }

  _failIncoming(id) {
    const transfer = this.incoming.get(id);
    if (!transfer) return;
    this.incoming.delete(id);
    this._emit('fileProgress', { message: transfer.message, progress: 0, failed: true });
  }

  _finishFile(message, blob) {
    const isImage = IMAGE_TYPES.includes(message.file.type);
    // A neutral type stops a received web page from running as part of your site
    const url = URL.createObjectURL(new Blob([blob], { type: isImage ? message.file.type : 'application/octet-stream' }));
    this.urls.push(url);
    message.file = { ...message.file, url, isImage };
    this._show(message);
  }

  _show(message) {
    if (!message.mine) this.sounds.play('message');
    this._emit('message', message);
  }
}
