// How often one user may send each message, in 10 seconds, over all their connections.
// Normal use stays far below this. Pieces of a file are not counted here: see chat.js.
const PERIOD = 10000;
const LIMITS = {
  __proto__: null,
  call: 20, invite: 20, 'create-meeting': 20, 'join-meeting': 20, 'ice-servers': 60,
  message: 100, typing: 60, 'file-start': 300, 'file-chunk': Infinity, signal: 1000, connect: 60,
};
const OTHER = 200;
const FLOOD = 10; // this many times over a limit closes the connection
const MAX_CONNECTIONS = 20; // of one user, for each feature

class Limits {
  constructor() {
    this.counts = new Map();
    this.timer = setInterval(() => this.counts.clear(), PERIOD);
    this.timer.unref();
  }

  // True when this user already has too many connections
  tooMany(space, userId) {
    return (space.adapter.rooms.get(`user:${userId}`)?.size || 0) >= MAX_CONNECTIONS;
  }

  // Counts one message. Returns how many times the limit is used: above 1 is too much.
  use(userId, event) {
    const name = event in LIMITS ? event : 'other';
    const key = `${name} ${userId}`;
    const count = (this.counts.get(key) || 0) + 1;
    this.counts.set(key, count);
    return count / (LIMITS[name] ?? OTHER);
  }

  watch(socket) {
    socket.use(([event, ...args], next) => {
      const used = this.use(socket.data.user.id, event);
      if (used <= 1) return next();
      if (used > FLOOD) return socket.disconnect(true);
      const reply = args[args.length - 1];
      if (typeof reply === 'function') reply({ error: 'too-fast' });
    });
  }

  close() {
    clearInterval(this.timer);
  }
}

module.exports = { Limits };
