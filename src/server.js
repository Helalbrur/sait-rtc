const { Server } = require('socket.io');
const { iceFromEnv } = require('./ice');
const { Calls } = require('./calls');
const { connectChat } = require('./chat');
const { mayContact } = require('./contacts');
const { Limits } = require('./limits');
const { checkOrigin } = require('./origin');

const MAX_MESSAGE = 512 * 1024; // the browser sends files in pieces of 256 KB
const FEATURES = ['voice', 'video', 'chat'];

class RealtimeServer {
  constructor(httpServer, {
    authenticate,
    getContacts,
    oneWayContacts = false,
    features = FEATURES,
    cors,
    ringTimeout = 30000,
    maxParticipants = 8,
    maxFileSize = 25 * 1024 * 1024,
    rateLimit = true,
    recheckLogin = 0,
    relayOnly = false,
  } = {}) {
    if (typeof authenticate !== 'function') {
      throw new Error('RealtimeServer needs an authenticate(auth) function');
    }
    const unknown = features.filter((feature) => !FEATURES.includes(feature));
    if (unknown.length) throw new Error(`Unknown feature: ${unknown.join(', ')}. Use ${FEATURES.join(', ')}`);

    if (relayOnly && !process.env.TURN_URL) throw new Error('relayOnly needs a TURN server: set TURN_URL');

    this.getContacts = getContacts;
    this.oneWayContacts = oneWayContacts;
    this.limits = rateLimit ? new Limits() : null;
    // iceFromEnv reads STUN_URL, TURN_URL... from .env
    const iceServers = iceFromEnv();
    const getIce = (user) => ({ iceServers: iceServers(user), relayOnly });
    this.calls = new Calls({ getIce, ringTimeout, maxParticipants });
    this.io = new Server(httpServer, { path: '/realtime', cors, allowRequest: checkOrigin(cors), maxHttpBufferSize: MAX_MESSAGE });

    const login = async ({ handshake, request }) => {
      const user = await authenticate(handshake.auth, request);
      return user && user.id != null ? { id: String(user.id), name: String(user.name ?? user.id) } : null;
    };

    this.spaces = [];
    for (const feature of features) {
      const space = this.io.of(`/${feature}`);
      this.spaces.push(space); // each feature has its own connection and user list

      // Every connection must be a known user
      space.use(async (socket, next) => {
        try {
          // The request gives access to cookies, for websites with a session login
          const user = await login(socket);
          if (!user) return next(new Error('unauthorized'));
          if (this.limits && this.limits.use(user.id, 'connect') > 1) return next(new Error('too-fast'));
          socket.data.user = user;
          await this._loadContacts(socket);
          next();
        } catch {
          next(new Error('unauthorized'));
        }
      });

      space.on('connection', (socket) => {
        const me = socket.data.user;
        if (this.limits?.tooMany(space, me.id)) return socket.disconnect(true);
        this.limits?.watch(socket);
        socket.join(`user:${me.id}`);
        socket.emit('me', me);
        this._sendUsers(space);
        if (feature === 'chat') connectChat(space, socket, maxFileSize);
        else this.calls.connect(space, socket);
        socket.on('disconnect', () => this._sendUsers(space));
      });
    }

    if (recheckLogin) {
      const plan = () => {
        if (this.closed) return;
        this.recheckTimer = setTimeout(() => this._recheck(login).then(plan), recheckLogin); // never two at once
        this.recheckTimer.unref();
      };
      plan();
    }
  }

  // Asks authenticate() again for everyone who is connected, and disconnects who is refused
  async _recheck(login) {
    for (const space of this.spaces) {
      await Promise.all([...space.sockets.values()].map(async (socket) => {
        const user = await login(socket).catch(() => null);
        if (user?.id === socket.data.user.id) return;
        socket.emit('login-expired');
        socket.disconnect(true);
      }));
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
    socket.data.oneWay = this.oneWayContacts;
  }

  // Tells everyone who is online. Many changes at the same time are sent together.
  _sendUsers(space) {
    if (space.usersTimer || this.closed) return;
    space.usersTimer = setTimeout(() => {
      space.usersTimer = null;
      this._sendUsersNow(space);
    }, 100);
  }

  // Everyone sees only the people they may contact
  _sendUsersNow(space) {
    const users = new Map();
    for (const s of space.sockets.values()) users.set(s.data.user.id, s.data.user);
    const everyone = [...users.values()];
    for (const socket of space.sockets.values()) {
      socket.emit('users', everyone.filter((user) => mayContact(socket, user.id)));
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.recheckTimer);
    for (const space of this.spaces) clearTimeout(space.usersTimer);
    this.limits?.close();
    this.calls.close();
    return this.io.close();
  }
}

module.exports = { RealtimeServer };
