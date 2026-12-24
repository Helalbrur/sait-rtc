// How often one user may send each message, in 10 seconds, over all their connections.
// Normal use stays far below this. Pieces of a file are not counted: the file size limit covers them.
const PERIOD = 10000;
const LIMITS = {
  __proto__: null,
  call: 20, invite: 20, 'create-meeting': 20, 'join-meeting': 20, 'ice-servers': 60,
  message: 100, typing: 60, 'file-start': 300, 'file-chunk': Infinity, signal: 3000,
};
const OTHER = 200;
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

  watch(socket) {
    const { id } = socket.data.user;
    socket.use(([event, ...args], next) => {
      const name = event in LIMITS ? event : 'other';
      const key = `${name} ${id}`;
      const count = (this.counts.get(key) || 0) + 1;
      this.counts.set(key, count);
      if (count <= (LIMITS[name] ?? OTHER)) return next();
      const reply = args[args.length - 1];
      if (typeof reply === 'function') reply({ error: 'too-fast' });
    });
  }

  close() {
    clearInterval(this.timer);
  }
}

module.exports = { Limits };
