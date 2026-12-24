import { Base } from './base.js';
import { mountCallUI } from './call-ui.js';
import { Recorder } from './recorder.js';

// Camera or microphone is missing, or another app is using it
const DEVICE_ERRORS = ['NotReadableError', 'NotFoundError', 'AbortError', 'OverconstrainedError'];

// Everything voice and video calls have in common.
// Each person has one direct connection to every other person.
class Call extends Base {
  constructor(kind, media, options = {}) {
    super(kind, options);
    this.kind = kind; // 'voice' or 'video'
    this.media = media;
    this.iceServers = options.iceServers; // normally empty: the server sends them
    this.current = null; // { id, state, type, code }
    this.peers = new Map(); // id -> { id, user, status, stream, media, pc }
    this.ringing = [];

    this.socket.on('disconnect', () => this._finish('disconnected'));
    this.socket.on('incoming', ({ callId, from, type, others }) => {
      if (this.current) return;
      this.current = { id: callId, state: 'ringing', type };
      this._updateSound();
      this._emit('incoming', { ...from, type, others });
    });
    this.socket.on('state', (state) => this._isCurrent(state.callId) && this._setState(state));
    this.socket.on('signal', ({ callId, from, data }) => this._isCurrent(callId) && this._onSignal(from, data));
    this.socket.on('left', ({ callId, user, reason }) => this._isCurrent(callId) && this._emit('left', { user, reason }));
    this.socket.on('ended', ({ callId, reason }) => this._isCurrent(callId) && this._finish(reason));

    if (options.container) this.removeUI = mountCallUI(this, options);
  }

  // Events: users, starting, incoming, joined, localStream, participants, connected, left,
  // recording, warning, ended, notification, error, offline

  // One user id, or a list of ids for a group call
  call(userIds) {
    const ids = [userIds].flat().map(String);
    if (!this.current) this._emit('starting', { type: 'call', userIds: ids });
    return this._enter('call', ids);
  }

  createMeeting() {
    if (!this.current) this._emit('starting', { type: 'meeting' });
    return this._enter('create-meeting');
  }

  joinMeeting(code) {
    if (!this.current) this._emit('starting', { type: 'meeting' });
    return this._enter('join-meeting', code);
  }

  async accept() {
    const call = this.current;
    if (call?.state !== 'ringing') return;
    call.state = 'joining';
    this._updateSound();
    await this._join(call, 'accept', call.id);
  }

  reject() {
    this.hangup();
  }

  hangup() {
    if (!this.current) return;
    if (this.current.id) this.socket.emit('leave', this.current.id);
    this._finish('hangup');
  }

  // Rings more people and adds them to this call or meeting
  addPeople(userIds) {
    if (!this.current?.id) return;
    this.socket.emit('invite', this.current.id, [userIds].flat().map(String), ({ failed = [] }) => {
      failed.forEach((person) => this._emit('left', person));
    });
  }

  // The other people: [{ id, user, status, stream, media }]
  // status: 'ringing', 'connecting', 'connected' or 'failed'
  get participants() {
    return [
      ...[...this.peers.values()].map(({ id, user, status, stream, media }) => ({ id, user, status, stream, media })),
      ...this.ringing.map((user) => ({ id: `ringing:${user.id}`, user, status: 'ringing', stream: null, media: {} })),
    ];
  }

  // What you are sending right now
  get mediaState() {
    const on = (kind) => !!this.stream?.getTracks().some((t) => t.kind === kind && t.enabled);
    return { audio: on('audio'), video: !!this.screen || on('video'), screen: !!this.screen, recording: !!this.recorder };
  }

  setAudio(on) {
    this._setEnabled('audio', on);
  }

  setVideo(on) {
    this._setEnabled('video', on);
  }

  setSounds(on) {
    super.setSounds(on);
    this._updateSound();
  }

  destroy() {
    this.hangup();
    super.destroy();
  }

  // ---- internal ----

  async _enter(event, ...args) {
    if (this.current) return;
    this.current = { id: null, state: 'joining' };
    await this._join(this.current, event, ...args);
  }

  async _join(call, event, ...args) {
    if (!(await this._openMedia(call))) return;
    this.socket.emit(event, ...args, ({ error, state, failed = [] }) => {
      if (this.current !== call) {
        if (state) this.socket.emit('leave', state.callId); // cancelled while connecting
        return;
      }
      if (error) return this._finish(error);
      Object.assign(call, { id: state.callId, state: 'joined', type: state.type, code: state.code });
      this._setState(state);
      this._emit('joined', { type: call.type, code: call.code });
      failed.forEach((person) => this._emit('left', person));
      // The person who joins connects to everyone who is already there
      this.peers.forEach((peer) => this._offer(peer));
    });
  }

  _setState({ members, ringing }) {
    const others = members.filter(({ id }) => id !== this.socket.id);
    for (const peer of [...this.peers.values()]) {
      if (others.some(({ id }) => id === peer.id)) continue;
      peer.pc?.close();
      this.peers.delete(peer.id);
    }
    for (const { id, user } of others) {
      if (this.peers.has(id)) continue;
      const media = { audio: true, video: false, screen: false, recording: false };
      this.peers.set(id, { id, user, status: 'connecting', stream: new MediaStream(), media, pc: null });
    }
    this.ringing = ringing;
    this._changed();
  }

  _changed() {
    this._updateSound();
    this._updateRecordingAudio();
    this._emit('participants', this.participants);
  }

  // Ringtone for an incoming call; ringing tone while nobody has answered your call yet
  _updateSound() {
    const { state, type, connected } = this.current || {};
    const waiting = state === 'joined' && type === 'call' && !connected && !this.peers.size && this.ringing.length;
    this.sounds.loop(state === 'ringing' ? 'ringtone' : waiting ? 'ringback' : null);
  }

  _setEnabled(kind, on) {
    this.stream?.getTracks().forEach((track) => {
      if (track.kind === kind) track.enabled = on;
    });
    this._sendMedia();
  }

  _sendMedia() {
    this.peers.forEach((peer) => this._signal(peer, { media: this.mediaState }));
  }

  _isCurrent(callId) {
    return !!callId && this.current?.id === callId;
  }

  // Turns on the camera and microphone
  async _openMedia(call) {
    let stream;
    try {
      const { iceServers, relayOnly, error } = await this.socket.timeout(5000).emitWithAck('ice-servers');
      if (error) {
        if (this.current === call) this._finish(error);
        return false;
      }
      this.ice = { iceServers: this.iceServers || iceServers, iceTransportPolicy: relayOnly ? 'relay' : 'all' };
      if (this.current !== call) return false;
      stream = await this._getMedia(call);
    } catch (err) {
      if (this.current === call) this._abort(err);
      return false;
    }
    if (this.current !== call) { // call ended while waiting for permission
      stream.getTracks().forEach((track) => track.stop());
      return false;
    }
    this.stream = stream;
    this._emit('localStream', stream);
    return true;
  }

  // Uses camera + microphone; if a device is busy or missing, continues with what works
  async _getMedia(call) {
    const { video, audio } = this.media;
    const attempts = [this.media];
    if (video && audio) attempts.push({ audio }, { video });

    let firstError;
    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (firstError && this.current === call) {
          const missing = constraints.video ? 'Microphone' : 'Camera';
          this._emit('warning', `${missing} is not available. Is another app or browser using it?`);
        }
        return stream;
      } catch (err) {
        firstError ||= err;
        if (!DEVICE_ERRORS.includes(err.name) || this.current !== call) throw err;
      }
    }
    if (this.current === call) {
      this._emit('warning', this.kind === 'video'
        ? 'Camera and microphone are not available. You can only watch and listen.'
        : 'Microphone is not available. You can only listen.');
    }
    return new MediaStream();
  }

  // The track to send: the shared screen replaces the camera
  _track(kind) {
    if (kind === 'video' && this.screen) return this.screen.getVideoTracks()[0];
    return this.stream.getTracks().find((track) => track.kind === kind) || null;
  }

  _signal(peer, data) {
    if (this.current?.id) this.socket.emit('signal', { callId: this.current.id, to: peer.id, data });
  }

  _connect(peer) {
    const pc = (peer.pc = new RTCPeerConnection(this.ice));
    pc.onicecandidate = ({ candidate }) => candidate && this._signal(peer, { candidate });
    pc.ontrack = ({ track }) => {
      peer.stream.addTrack(track);
      this._changed();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this._peerFailed(peer, new Error('Connection failed'));
      if (pc.connectionState === 'connected' && peer.status !== 'connected') {
        peer.status = 'connected';
        this._signal(peer, { media: this.mediaState });
        if (!this.current.connected) {
          this.current.connected = true;
          this._emit('connected');
        }
        this._changed();
      }
    };
    return pc;
  }

  async _offer(peer) {
    const pc = this._connect(peer);
    try {
      // Always reserve audio and video, so a screen can be shared later without a camera
      for (const kind of ['audio', 'video']) {
        if (this.media[kind]) pc.addTransceiver(this._track(kind) || kind, { direction: 'sendrecv' });
      }
      await pc.setLocalDescription();
      this._signal(peer, { description: pc.localDescription });
    } catch (err) {
      this._peerFailed(peer, err, pc);
    }
  }

  async _onSignal(from, { description, candidate, media }) {
    const peer = this.peers.get(from);
    if (!peer) return;
    if (media) {
      peer.media = media;
      return this._changed();
    }
    const pc = peer.pc || this._connect(peer);
    try {
      if (candidate) return await pc.addIceCandidate(candidate);
      await pc.setRemoteDescription(description);
      if (description.type === 'offer') {
        for (const transceiver of pc.getTransceivers()) {
          transceiver.direction = 'sendrecv';
          await transceiver.sender.replaceTrack(this._track(transceiver.receiver.track.kind));
        }
        await pc.setLocalDescription();
        this._signal(peer, { description: pc.localDescription });
      }
    } catch (err) {
      this._peerFailed(peer, err, pc);
    }
  }

  _peerFailed(peer, err, pc = peer.pc) {
    if (this.peers.get(peer.id) !== peer || pc.signalingState === 'closed') return; // already gone
    // In a call with only this person there is nothing left; otherwise keep the others
    if (this.current.type === 'call' && this.participants.length === 1) return this._abort(err);
    peer.status = 'failed';
    this._changed();
  }

  // Ends the call because of an error, and tells the others
  _abort(err) {
    if (this.current?.id) this.socket.emit('leave', this.current.id, 'failed');
    this._emit('error', err);
    this._finish('failed');
  }

  _updateRecordingAudio() {
    if (!this.recorder) return;
    const streams = [this.stream, ...[...this.peers.values()].map((peer) => peer.stream)];
    this.recorder.setAudioTracks(streams.flatMap((stream) => stream.getAudioTracks()));
  }

  _finish(reason) {
    if (!this.current) return;
    this.recorder?.stop(); // the recording is still saved
    this.current = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.screen?.getTracks().forEach((track) => track.stop());
    this.peers.forEach((peer) => peer.pc?.close());
    this.peers.clear();
    this.ringing = [];
    this.stream = this.screen = null;
    this._updateSound();
    this._emit('ended', reason);
  }
}

export class VoiceCall extends Call {
  constructor(options = {}) {
    super('voice', { audio: options.media?.audio ?? true }, options); // never uses the camera
  }
}

export class VideoCall extends Call {
  constructor(options = {}) {
    super('video', options.media ?? { video: true, audio: true }, options);
  }

  // The browser asks which screen, window or tab. Returns false if the user cancels.
  async shareScreen() {
    const call = this.current;
    if (!call || this.screen) return false;
    const screen = await this._pickScreen({ video: true });
    if (!screen) return false;
    const [track] = screen.getVideoTracks();
    if (this.current !== call || this.screen) {
      track.stop();
      return false;
    }
    this.screen = screen;
    track.onended = () => this.stopScreen(); // stopped from the browser's own bar
    await this._sendVideoTrack();
    return true;
  }

  async stopScreen() {
    if (!this.screen) return;
    this.screen.getTracks().forEach((track) => track.stop());
    this.screen = null;
    await this._sendVideoTrack();
  }

  // Records the screen the user picks, with everyone's voice. The others are told.
  // The "recording" event gives { active: true }, then { active: false, blob } at the end.
  async startRecording() {
    const call = this.current;
    if (!call || this.recorder) return false;
    const screen = await this._pickScreen({ video: true, preferCurrentTab: true, selfBrowserSurface: 'include' });
    if (!screen) return false;
    if (this.current !== call || this.recorder) {
      screen.getTracks().forEach((track) => track.stop());
      return false;
    }
    this.recorder = new Recorder(screen, (blob) => {
      this.recorder = null;
      this._sendMedia();
      this._emit('recording', { active: false, blob });
    });
    this._updateRecordingAudio();
    this._sendMedia();
    this._emit('recording', { active: true });
    return true;
  }

  stopRecording() {
    this.recorder?.stop();
  }

  async _pickScreen(options) {
    try {
      return await navigator.mediaDevices.getDisplayMedia(options);
    } catch (err) {
      if (err.name !== 'NotAllowedError') this._emit('warning', 'The screen could not be captured.');
      return null;
    }
  }

  async _sendVideoTrack() {
    const track = this._track('video');
    this._sendMedia();
    this._emit('localStream', this.screen || this.stream);
    await Promise.all([...this.peers.values()].map((peer) => peer.pc?.getTransceivers()
      .find((t) => t.receiver.track.kind === 'video')?.sender.replaceTrack(track)));
  }
}
