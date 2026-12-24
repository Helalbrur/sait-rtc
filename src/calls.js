const { randomInt, randomUUID } = require('crypto');
const { mayContact } = require('./contacts');
const { listen } = require('./listen');

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const KEEP_EMPTY_MEETING = 10 * 60 * 1000; // so people can come back after a page reload
const MAX_EMPTY_MEETINGS = 5; // of one user

function meetingCode() {
  const letters = (n) => Array.from({ length: n }, () => LETTERS[randomInt(26)]).join('');
  return `${letters(3)}-${letters(4)}-${letters(3)}`;
}

// Who is in which call or meeting. Voice and video share one Calls object,
// so a person in a voice call is also busy for video calls.
class Calls {
  constructor({ getIce, ringTimeout, maxParticipants }) {
    Object.assign(this, { getIce, ringTimeout, maxParticipants });
    // id -> { id, space, type: 'call' | 'meeting', code, members: Map(socketId -> user), ringing: Map(userId -> { user, timer }) }
    this.rooms = new Map();
  }

  connect(space, socket) {
    const me = socket.data.user;
    // Finds a room of this feature that I am in
    const myRoom = (id) => {
      const room = this.rooms.get(id);
      return room?.space === space && room.members.has(socket.id) ? room : null;
    };
    const on = (event, handler) => listen(socket, event, (...args) => {
      const reply = args.pop();
      if (typeof reply === 'function') reply(handler(...args) || {});
    });

    on('ice-servers', () => this.getIce(me));

    // Starts a call with one or more people
    on('call', (userIds) => {
      if (this._isBusy(me.id)) return { error: 'already-in-call' };
      const room = this._create(space, 'call');
      room.members.set(socket.id, me);
      const failed = this._ring(room, socket, userIds);
      if (!room.ringing.size) {
        this.rooms.delete(room.id);
        return { error: failed[0]?.reason || 'unavailable' };
      }
      return this._joined(room, failed);
    });

    // Adds people to the current call or meeting
    on('invite', (callId, userIds) => {
      const room = myRoom(callId);
      if (!room) return { error: 'failed' };
      const failed = this._ring(room, socket, userIds);
      this._sendState(room);
      return { failed };
    });

    on('accept', (callId) => {
      const room = this.rooms.get(callId);
      if (room?.space !== space || !room.ringing.has(me.id)) return { error: 'hangup' };
      this._stopRinging(room, me.id);
      // Stop ringing in the user's other tabs
      socket.to(`user:${me.id}`).emit('ended', { callId, reason: 'answered-elsewhere' });
      room.members.set(socket.id, me);
      return this._joined(room);
    });

    on('create-meeting', () => {
      if (this._isBusy(me.id)) return { error: 'already-in-call' };
      this._removeOldMeetings(me.id);
      const room = this._create(space, 'meeting');
      room.owner = me.id;
      room.members.set(socket.id, me);
      return this._joined(room);
    });

    on('join-meeting', (code) => {
      const room = [...this.rooms.values()].find((r) => r.space === space && r.code && r.code === code);
      if (!room) return { error: 'no-meeting' };
      if (this._isBusy(me.id)) return { error: 'already-in-call' };
      if (this._isFull(room)) return { error: 'full' };
      clearTimeout(room.emptyTimer);
      room.members.set(socket.id, me);
      return this._joined(room);
    });

    // Pass WebRTC data to one other person in the same call
    listen(socket, 'signal', (message) => {
      const { callId, to, data } = message || {};
      const room = myRoom(callId);
      if (!room?.members.has(to) || !data || typeof data !== 'object') return;
      const { description, candidate, media } = data; // pass on nothing else
      space.to(to).emit('signal', { callId, from: socket.id, data: { description, candidate, media } });
    });

    // Hang up, or refuse an incoming call
    listen(socket, 'leave', (callId, why) => {
      const room = this.rooms.get(callId);
      if (room?.space !== space) return;
      if (room.members.has(socket.id)) this._leave(room, socket.id, why === 'failed' ? 'failed' : 'hangup');
      else if (room.ringing.has(me.id)) this._notAnswered(room, me.id, why === 'failed' ? 'failed' : 'rejected');
    });

    socket.on('disconnect', () => {
      const stillOnline = space.adapter.rooms.has(`user:${me.id}`);
      for (const room of [...this.rooms.values()]) {
        if (room.space !== space) continue;
        if (room.members.has(socket.id)) this._leave(room, socket.id, 'disconnected');
        else if (!stillOnline && room.ringing.has(me.id)) this._notAnswered(room, me.id, 'disconnected');
      }
    });
  }

  close() {
    for (const room of this.rooms.values()) {
      clearTimeout(room.emptyTimer);
      for (const { timer } of room.ringing.values()) clearTimeout(timer);
    }
    this.rooms.clear();
  }

  // ---- internal ----

  _create(space, type) {
    const room = { id: randomUUID(), space, type, members: new Map(), ringing: new Map() };
    if (type === 'meeting') room.code = meetingCode();
    this.rooms.set(room.id, room);
    return room;
  }

  _removeOldMeetings(userId) {
    const empty = [...this.rooms.values()].filter((room) => room.owner === userId && !room.members.size);
    for (const room of empty.slice(0, Math.max(0, empty.length - MAX_EMPTY_MEETINGS + 1))) {
      clearTimeout(room.emptyTimer);
      this.rooms.delete(room.id);
    }
  }

  _isBusy(userId) {
    return [...this.rooms.values()].some((room) => room.ringing.has(userId)
      || [...room.members.values()].some((user) => user.id === userId));
  }

  _isFull(room) {
    return room.members.size + room.ringing.size >= this.maxParticipants;
  }

  // Rings people and returns those who could not be reached
  _ring(room, socket, userIds) {
    const from = socket.data.user;
    const failed = [];
    const ids = Array.isArray(userIds) ? userIds.slice(0, 100).filter((id) => typeof id === 'string') : [];
    for (const userId of new Set(ids)) {
      const [socketId] = room.space.adapter.rooms.get(`user:${userId}`) || [];
      const user = mayContact(socket, userId) ? room.space.sockets.get(socketId)?.data.user : null;
      const reason = (!user || user.id === from.id) ? 'unavailable'
        : this._isBusy(user.id) ? 'busy'
          : this._isFull(room) ? 'full' : null;
      if (reason) {
        failed.push({ user: user || { id: String(userId), name: String(userId) }, reason });
        continue;
      }
      const timer = setTimeout(() => this._notAnswered(room, user.id, 'no-answer'), this.ringTimeout);
      room.ringing.set(user.id, { user, timer });
      room.space.to(`user:${user.id}`).emit('incoming', { callId: room.id, from, type: room.type, others: room.members.size - 1 });
    }
    return failed;
  }

  _stopRinging(room, userId) {
    clearTimeout(room.ringing.get(userId)?.timer);
    room.ringing.delete(userId);
  }

  _notAnswered(room, userId, reason) {
    const { user } = room.ringing.get(userId);
    this._stopRinging(room, userId);
    room.space.to(`user:${userId}`).emit('ended', { callId: room.id, reason });
    this._afterLeaving(room, reason, user);
  }

  _leave(room, socketId, reason) {
    const user = room.members.get(socketId);
    room.members.delete(socketId);
    this._afterLeaving(room, reason, user);
  }

  _afterLeaving(room, reason, user) {
    const people = room.members.size + room.ringing.size;
    if (room.type === 'call' && (room.members.size === 0 || people < 2)) return this._end(room, reason);
    if (room.members.size === 0) {
      this._cancelRinging(room);
      clearTimeout(room.emptyTimer);
      room.emptyTimer = setTimeout(() => this.rooms.delete(room.id), KEEP_EMPTY_MEETING);
      room.emptyTimer.unref();
      return;
    }
    this._sendToMembers(room, 'left', { callId: room.id, user, reason });
    this._sendState(room);
  }

  _cancelRinging(room) {
    for (const userId of [...room.ringing.keys()]) {
      this._stopRinging(room, userId);
      room.space.to(`user:${userId}`).emit('ended', { callId: room.id, reason: 'hangup' });
    }
  }

  _end(room, reason) {
    this._sendToMembers(room, 'ended', { callId: room.id, reason });
    this._cancelRinging(room);
    this.rooms.delete(room.id);
  }

  _state(room) {
    return {
      callId: room.id,
      type: room.type,
      code: room.code,
      members: [...room.members].map(([id, user]) => ({ id, user })),
      ringing: [...room.ringing.values()].map(({ user }) => user),
    };
  }

  // The new member gets the state in the reply; everyone gets it as an event
  _joined(room, failed = []) {
    this._sendState(room);
    return { state: this._state(room), failed };
  }

  _sendState(room) {
    this._sendToMembers(room, 'state', this._state(room));
  }

  _sendToMembers(room, event, data) {
    for (const socketId of room.members.keys()) room.space.to(socketId).emit(event, data);
  }
}

module.exports = { Calls };
