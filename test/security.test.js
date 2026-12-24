// npm test: what a hostile user or website must not be able to do
const { test, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { io } = require('socket.io-client');
const { RealtimeServer } = require('../src/server');

console.warn = console.error = () => {}; // refused connections and broken data are expected here
const open = [];
after(() => open.forEach((close) => close()));

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const byName = ({ name }) => (name ? { id: name, name } : null);

async function start(options) {
  const server = http.createServer();
  const realtime = new RealtimeServer(server, { authenticate: byName, ...options });
  await new Promise((resolve) => { server.listen(0, resolve); });
  const { port } = server.address();
  open.push(() => realtime.close());
  // Gives a connected socket, or null when refused
  const connect = (space, name, extra) => new Promise((resolve) => {
    const socket = io(`http://localhost:${port}/${space}`, {
      path: '/realtime', auth: name ? { name } : {}, reconnection: false, forceNew: true, ...extra,
    });
    open.push(() => socket.close());
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', () => resolve(null));
  });
  return { realtime, port, connect };
}

const ask = (socket, ...args) => socket.timeout(2000).emitWithAck(...args);

test('refuses users without a login', async () => {
  const { connect } = await start();
  assert.equal(await connect('chat'), null);
});

test('only allows your own website and the ones in cors', async () => {
  const evil = 'https://evil.example';
  const mine = 'https://my.site';
  const cases = [
    [undefined, evil, false], [undefined, 'null', false], [{}, evil, false],
    [{ origin: mine }, mine, true], [{ origin: mine }, `${mine}.evil.example`, false],
    [{ origin: [mine, /\.my\.site$/] }, 'https://a.my.site', true],
    [{ origin: (origin, done) => done(null, origin === mine) }, evil, false],
  ];
  for (const [cors, Origin, allowed] of cases) {
    const { connect } = await start({ cors });
    const socket = await connect('chat', 'ann', { transports: ['websocket'], extraHeaders: { Origin } });
    assert.equal(!!socket, allowed, `${JSON.stringify(cors)} ${Origin}`);
  }
  const { connect, port } = await start();
  const from = (headers) => connect('chat', 'ann', { transports: ['websocket'], extraHeaders: headers });
  assert.ok(await from({ Origin: `http://localhost:${port}` }));
  assert.equal(await from({ Origin: `http://localhost:${port}`, 'X-Forwarded-Proto': 'https' }), null);
});

test('getContacts limits calls and messages', async () => {
  const { connect } = await start({ getContacts: ({ id }) => (id === 'ann' ? ['bob'] : []) });
  const [annChat, bobChat, ann, bob] = await Promise.all([
    connect('chat', 'ann'), connect('chat', 'bob'), connect('video', 'ann'), connect('video', 'bob'),
  ]);
  assert.ok((await ask(annChat, 'message', 'bob', 'hi')).message);
  assert.equal((await ask(bobChat, 'message', 'ann', 'hi')).error, 'offline');
  assert.equal((await ask(bob, 'call', ['ann'])).error, 'unavailable');
  assert.ok((await ask(ann, 'call', ['bob'])).state);
});

test('strangers cannot touch a call or a file transfer', async () => {
  const { connect } = await start();
  const [ann, bob, eve] = await Promise.all(['ann', 'bob', 'eve'].map((name) => connect('video', name)));
  const { state } = await ask(ann, 'call', ['bob']);
  assert.ok((await ask(eve, 'accept', state.callId)).error);
  assert.ok((await ask(eve, 'invite', state.callId, ['eve'])).error);
  assert.ok((await ask(bob, 'accept', state.callId)).state);
  const signals = [];
  ann.on('signal', ({ data }) => signals.push(data));
  eve.emit('signal', { callId: state.callId, to: ann.id, data: { media: {} } });
  bob.emit('signal', { callId: state.callId, to: ann.id, data: { media: { audio: true }, extra: 1 } });
  await wait(200);
  assert.deepEqual(signals, [{ media: { audio: true } }]);

  const [annChat, eveChat] = await Promise.all([connect('chat', 'ann'), connect('chat', 'eve'), connect('chat', 'bob')]);
  const { message } = await ask(annChat, 'file-start', { to: 'bob', name: '../a\u202Egpj.exe', type: '', size: 4 });
  assert.equal(message.file.name, '.._agpj.exe');
  assert.ok((await ask(eveChat, 'file-chunk', message.id, Buffer.from('1234'))).error);
  assert.ok((await ask(annChat, 'file-chunk', message.id, Buffer.alloc(9))).error);
});

test('broken data does not stop the server', async () => {
  const { connect } = await start({ rateLimit: false });
  const junk = [null, undefined, 1, 'x', {}, [], { toString: 1 }, [{ toString: 1 }], Buffer.from('x')];
  const events = {
    video: ['ice-servers', 'call', 'invite', 'accept', 'create-meeting', 'join-meeting', 'signal', 'leave'],
    chat: ['message', 'typing', 'file-start', 'file-chunk', 'file-cancel'],
  };
  for (const [space, names] of Object.entries(events)) {
    const socket = await connect(space, 'eve');
    for (const name of names) {
      for (const a of junk) {
        for (const b of junk) {
          socket.emit(name, a, b);
          socket.emit(name, a, b, () => {});
        }
      }
    }
  }
  await wait(500);
  assert.ok(await connect('chat', 'ann')); // an error above would have ended this process
});

test('limits floods, connections and empty meetings', async () => {
  const { connect, realtime } = await start();
  const [ann, eve] = await Promise.all([connect('chat', 'ann'), connect('chat', 'eve')]);
  let received = 0;
  ann.on('message', () => { received += 1; });
  const replies = await Promise.all(Array.from({ length: 1000 }, () => ask(eve, 'message', 'ann', 'spam')));
  assert.equal(replies[999].error, 'too-fast');
  assert.ok(received <= 200, `${received} messages arrived`);
  assert.ok((await ask(ann, 'message', 'eve', 'stop')).message, 'other users are not limited');

  await Promise.all(Array.from({ length: 40 }, () => connect('chat', 'eve')));
  await wait(200);
  assert.ok(realtime.io.of('/chat').adapter.rooms.get('user:eve').size <= 20);

  const video = await connect('video', 'eve');
  for (let i = 0; i < 15; i += 1) {
    const { state } = await ask(video, 'create-meeting');
    video.emit('leave', state.callId);
  }
  await wait(100);
  assert.ok(realtime.calls.rooms.size <= 5, `${realtime.calls.rooms.size} meetings kept`);
});

test('recheckLogin disconnects a user whose login has ended', async () => {
  const blocked = new Set();
  const { connect } = await start({ recheckLogin: 100, authenticate: ({ name }) => (blocked.has(name) ? null : byName({ name })) });
  const [ann, eve] = await Promise.all([connect('chat', 'ann'), connect('chat', 'eve')]);
  let told = false;
  eve.on('login-expired', () => { told = true; });
  blocked.add('eve');
  await wait(400);
  assert.equal(eve.connected, false);
  assert.equal(told, true);
  assert.equal(ann.connected, true);
});

test('relayOnly needs a TURN server', () => {
  delete process.env.TURN_URL;
  assert.throws(() => new RealtimeServer(http.createServer(), { authenticate: byName, relayOnly: true }), /TURN/);
});
