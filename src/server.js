const { Server } = require('socket.io');
const { iceFromEnv } = require('./ice');
const { Calls } = require('./calls');
const { connectChat } = require('./chat');
const { mayContact } = require('./contacts');
const { checkOrigin } = require('./origin');

const FEATURES = ['voice', 'video', 'chat'];

class RealtimeServer {
  constructor(httpServer, {
    authenticate,
    getContacts,
    features = FEATURES,
    cors,
    ringTimeout = 30000,
    maxParticipants = 8,
    maxFileSize = 25 * 1024 * 1024,
  } = {}) {
    if (typeof authenticate !== 'function') {
      throw new Error('RealtimeServer needs an authenticate(auth) function');
    }
    const unknown = features.filter((feature) => !FEATURES.includes(feature));
    if (unknown.length) throw new Error(`Unknown feature: ${unknown.join(', ')}. Use ${FEATURES.join(', ')}`);

    this.getContacts = getContacts;
    // iceFromEnv reads STUN_URL, TURN_URL... from .env
    this.calls = new Calls({ getIceServers: iceFromEnv(), ringTimeout, maxParticipants });
    this.io = new Server(httpServer, { path: '/realtime', cors, allowRequest: checkOrigin(cors) });

    this.spaces = [];
    for (const feature of features) {
      const space = this.io.of(`/${feature}`);
      this.spaces.push(space); // each feature has its own connection and user list

      // Every connection must be a known user
      space.use(async (socket, next) => {
        try {
          // The request gives access to cookies, for websites with a session login
          const user = await authenticate(socket.handshake.auth, socket.request);
          if (!user || user.id == null) return next(new Error('unauthorized'));
          socket.data.user = { id: String(user.id), name: String(user.name ?? user.id) };
          await this._loadContacts(socket);
          next();
        } catch {
          next(new Error('unauthorized'));
        }
      });

      space.on('connection', (socket) => {
        const me = socket.data.user;
        socket.join(`user:${me.id}`);
        socket.emit('me', me);
        this._sendUsers(space);
        if (feature === 'chat') connectChat(space, socket, maxFileSize);
        else this.calls.connect(space, socket);
        socket.on('disconnect', () => this._sendUsers(space));
      });
    }
  }

  // Call this when the result of getContacts changes for a user
  async refreshContacts(userId) {
    for (const space of this.spaces) {
      const sockets = [...space.sockets.values()].filter((s) => s.data.user.id === String(userId));
      await Promise.all(sockets.map((socket) => this._loadContacts(socket)));
      if (sockets.length) this._sendUsers(space);
    }
  }

  // Sends your own realtime data to one user. In the browser: on('notification', (data) => ...)
  notify(userId, data) {
    for (const space of this.spaces) space.to(`user:${userId}`).emit('notification', data);
  }

  // Closes every connection of one user, for example after blocking them. Also ends their call.
  // Make sure authenticate() refuses this user first, or they can connect again.
  disconnect(userId) {
    for (const space of this.spaces) space.in(`user:${userId}`).disconnectSockets(true);
  }

  async _loadContacts(socket) {
    if (!this.getContacts) return;
    const ids = await this.getContacts(socket.data.user);
    socket.data.contacts = new Set(ids.map(String));
  }

  // Everyone sees only the people they may contact
  _sendUsers(space) {
    const users = new Map();
    for (const s of space.sockets.values()) users.set(s.data.user.id, s.data.user);
    const everyone = [...users.values()];
    for (const socket of space.sockets.values()) {
      socket.emit('users', everyone.filter((user) => mayContact(socket, user.id)));
    }
  }

  close() {
    this.calls.close();
    return this.io.close();
  }
}

module.exports = { RealtimeServer };
