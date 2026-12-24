import { io } from 'socket.io-client';
import { Sounds } from './sounds.js';

// Shared by VoiceCall, VideoCall and Chat: login, online users and events
export class Base {
  constructor(feature, { url = '', auth, sounds } = {}) {
    this.handlers = {};
    this.sounds = new Sounds(sounds);
    this.socket = io(`${url.replace(/\/+$/, '')}/${feature}`, { path: '/realtime', auth });

    this.socket.on('connect_error', (err) => {
      // The socket keeps retrying unless the server refused the login
      if (this.socket.active) this._emit('offline');
      else this._emit('error', err);
    });
    this.socket.on('login-expired', () => {
      // With an auth function there may be a newer token. Otherwise the user must log in again.
      if (typeof auth === 'function') this.socket.once('disconnect', () => this.socket.connect());
      else this._emit('error', new Error('unauthorized'));
    });
    this.socket.on('me', (me) => { this.me = me; });
    this.socket.on('notification', (data) => this._emit('notification', data));
    this.socket.on('users', (users) => this._emit('users', users.filter((u) => u.id !== this.me?.id)));
  }

  on(event, handler) {
    (this.handlers[event] ||= []).push(handler);
    return this;
  }

  // Turn ringtones and message tones on or off
  setSounds(on) {
    this.sounds.enabled = on;
    if (!on) this.sounds.loop(null);
  }

  destroy() {
    this.sounds.loop(null);
    this.socket.disconnect();
    this.removeUI?.();
    this.handlers = {};
  }

  _emit(event, value) {
    (this.handlers[event] || []).forEach((handler) => handler(value));
  }
}
