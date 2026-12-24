# sait-rtc

Add realtime **voice calls**, **video calls** and **chat** to any website. Use one, or all three.

| Class | What people can do |
|---|---|
| `VoiceCall` | One-to-one and group voice calls, add people, mute |
| `VideoCall` | The same with video, plus meetings with a link, screen sharing and recording |
| `Chat` | Messages, images and files, with drag and drop, paste, typing and online status |

The screens, ringtones and login check are included. You add a few lines on the server and a few lines on the page.

**Contents:** [Install](#install) · [Quick start](#quick-start) · [Your own login](#your-own-login) · [React, Vue and others](#react-vue-and-others) · [Server options](#server-options) · [Browser options](#browser-options) · [Methods and events](#methods-and-events) · [Your own screen](#your-own-screen) · [Going live](#going-live) · [Problems and answers](#problems-and-answers) · [Limits](#limits)

## Install

    npm install sait-rtc

You need Node.js 18 or newer on the server, and a current version of Chrome, Edge, Firefox or Safari.

The package has two parts, and you need both:

- **Server** (`sait-rtc/server`): knows who is online and connects people.
- **Browser** (`sait-rtc`): the call and chat screens.

## Quick start

A complete working example in two files.

    mkdir my-calls && cd my-calls
    npm init -y
    npm install express sait-rtc
    mkdir public

```js
// server.js
const http = require('http');
const express = require('express');
const { RealtimeServer } = require('sait-rtc/server');

const app = express();
app.use(express.static('public'));
app.get('/realtime.js', (req, res) => res.sendFile(require.resolve('sait-rtc/browser')));

const server = http.createServer(app);

new RealtimeServer(server, {
  // For testing only: this accepts any name. See "Your own login".
  authenticate: ({ name }) => name && { id: name, name },
});

server.listen(3000, () => console.log('Open http://localhost:3000'));
```

```html
<!DOCTYPE html>
<!-- public/index.html -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My calls</title>
</head>
<body>
  <div id="video"></div>
  <div id="chat"></div>

  <script src="/realtime.js"></script>
  <script>
    const auth = { name: prompt('Your name') };
    new Realtime.VideoCall({ container: '#video', auth });
    new Realtime.Chat({ container: '#chat', auth });
  </script>
</body>
</html>
```

    node server.js

Open http://localhost:3000 in two different browsers and enter two different names. Each person now sees the other
and can call or send a message.

## Your own login

`authenticate` decides who may connect. Return `{ id, name }` for a logged-in user, or `null` to refuse.
Never trust an id or name that the browser sends: look it up from a token or a session cookie.

**With a token (JWT).** Works for every website, also when it is on another domain:

```js
const jwt = require('jsonwebtoken');

new RealtimeServer(server, {
  authenticate: ({ token }) => {
    const user = jwt.verify(token, process.env.JWT_SECRET); // an error here also refuses the user
    return { id: user.id, name: user.name };
  },
});
```

```js
new VideoCall({ container: '#video', auth: { token } });

// If your tokens expire, give a function. It runs again for every new connection.
new VideoCall({ container: '#video', auth: (send) => send({ token: getToken() }) });
```

**With a session cookie.** Works when the page and this server have the same address. The browser needs no `auth`:

```js
new RealtimeServer(server, {
  authenticate: async (auth, request) => findUserByCookie(request.headers.cookie), // your function
});
```

### Who may contact whom

By default everyone online can see, call and message everyone. To limit this, return the ids for each user:

```js
const realtime = new RealtimeServer(server, {
  authenticate,
  getContacts: async (user) => ['12', '15'],
});
```

**Two-way (normal).** Two people can contact each other only when each is in the other's list. To block someone, remove
them from one list and call `refreshContacts(userId)` for the user whose list you changed.

**One-way.** Only the list of the person who calls or writes counts. For example, a doctor can call a patient, but the
patient cannot call the doctor:

```js
const realtime = new RealtimeServer(server, {
  authenticate,
  getContacts: async (user) => (user.id === 'doctor-1' ? ['patient-7'] : []),
  oneWayContacts: true,
});
```

With one-way, the patient can still answer the call, but cannot reply to a chat message. A meeting code works for everyone
who can log in. In both modes, a running call goes on when the lists change.

## React, Vue and others

Call `destroy()` when the component goes away.

**React.** In Next.js, also put `'use client'` on the first line.

```jsx
import { useEffect, useRef } from 'react';
import { VideoCall } from 'sait-rtc';

export function Video({ token }) {
  const box = useRef(null);

  useEffect(() => {
    const call = new VideoCall({ container: box.current, url: 'http://localhost:3000', auth: { token } });
    return () => call.destroy();
  }, [token]);

  return <div ref={box} />;
}
```

**Vue**

```vue
<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { VideoCall } from 'sait-rtc';

const props = defineProps({ token: String });
const box = ref(null);
let call;

onMounted(() => {
  call = new VideoCall({ container: box.value, url: 'http://localhost:3000', auth: { token: props.token } });
});
onBeforeUnmount(() => call.destroy());
</script>

<template><div ref="box"></div></template>
```

**Page and server on different addresses**, for example Vite on port 5173 and your server on port 3000:
set `url` in the browser, as above, and allow the page on the server:

```js
new RealtimeServer(server, { authenticate, cors: { origin: 'http://localhost:5173' } });
```

**PHP, Laravel, Django and others.** Run the server part as a small separate Node.js program. Let your website make a JWT
for the logged-in user and check it in `authenticate`, with the same secret on both sides. On your pages, load
`realtime.js` from the Node.js server and set `url` to its address.

**TypeScript.** There are no type definitions yet. Add a file `sait-rtc.d.ts` with
`declare module 'sait-rtc';`

## Server options

`new RealtimeServer(httpServer, options)`

| Option | Default | Meaning |
|---|---|---|
| `authenticate(auth, request)` | required | Returns `{ id, name }`, or `null` to refuse |
| `features` | `['voice', 'video', 'chat']` | Which features are on |
| `getContacts(user)` | everyone | Returns the ids this user may see, call and message |
| `oneWayContacts` | `false` | `false`: both people must have each other in their list. `true`: only the list of the sender counts |
| `maxParticipants` | `8` | Most people in one call or meeting |
| `ringTimeout` | `30000` | How long to ring, in milliseconds |
| `maxFileSize` | `26214400` | Largest file in chat, in bytes (25 MB) |
| `rateLimit` | `true` | Limits how often one user can call, send and connect. `false` turns it off |
| `recheckLogin` | off | Runs `authenticate` again every so many milliseconds, and disconnects who is refused |
| `relayOnly` | `false` | Sends all calls through your TURN server, so people cannot see each other's IP address |
| `cors` | off | Needed when the page is on another address. Other websites are refused |

| Method | What it does |
|---|---|
| `refreshContacts(userId)` | Runs `getContacts` again for a user, after their contacts changed |
| `notify(userId, data)` | Sends your own data to a user. In the browser: `call.on('notification', (data) => ...)` |
| `disconnect(userId)` | Ends all connections and calls of a user. First make `authenticate` refuse them |
| `close()` | Stops everything |

## Browser options

`new VoiceCall(options)`, `new VideoCall(options)`, `new Chat(options)`

| Option | Default | Meaning |
|---|---|---|
| `container` | none | Where to show the screen: a selector or an element. Leave it out to build your own |
| `url` | this website | Address of your server |
| `auth` | none | Data for your `authenticate` function |
| `sounds` | `true` | `false` for no sound, or your own files (below) |
| `showPeople` | `true` | Calls only. `false` hides the people list and meetings, so you start calls with `call(userId)` |
| `media` | camera and microphone | Calls only. The `getUserMedia` settings, for example `{ audio: true, video: { width: 1280 } }` |
| `iceServers` | from the server | Calls only. Replaces the STUN and TURN servers |

**Sounds.** A ringtone, a waiting tone and a message tone are built in. To use your own:

```js
new VideoCall({ container: '#video', auth, sounds: { ringtone: '/ring.mp3', ringback: '/waiting.mp3' } });
new Chat({ container: '#chat', auth, sounds: { message: '/message.mp3' } });
```

**Colours.** Set these in your own CSS:

```css
.vc { --vc-accent: #7a3e9d; --vc-danger: #c9302c; --vc-radius: 12px; }
```

## Methods and events

All three classes have `on(event, handler)`, `setSounds(on)` and `destroy()`.

### VoiceCall and VideoCall

| Method | What it does |
|---|---|
| `call(id)` or `call([id1, id2])` | Call one person or a group |
| `accept()`, `reject()`, `hangup()` | Answer, refuse or leave |
| `addPeople(ids)` | Ring more people into this call |
| `createMeeting()`, `joinMeeting(code)` | Start or join a meeting |
| `setAudio(on)` | Microphone on or off |
| `setVideo(on)` | VideoCall only. Camera on or off |
| `shareScreen()`, `stopScreen()` | VideoCall only |
| `startRecording()`, `stopRecording()` | VideoCall only |

| Event | Value |
|---|---|
| `users` | The other people online: `[{ id, name }]` |
| `incoming` | Who is calling: `{ id, name, type, others }`. `type` is `'call'` or `'meeting'` |
| `starting` | You start a call or meeting: `{ type, userIds }` |
| `joined` | You are in: `{ type, code }`. `code` is the meeting code |
| `localStream` | Your own camera or shared screen, a `MediaStream` |
| `participants` | The others in the call: `[{ id, user, status, stream, media }]` |
| `connected` | The first person is connected |
| `left` | Someone left or could not be reached: `{ user, reason }` |
| `ended` | The call is over. The value is the reason (below) |
| `recording` | `{ active: true }`, later `{ active: false, blob }` with the video file |
| `warning` | A text to show, for example when the camera is in use by another app |

Reasons for `ended` and `left`: `hangup`, `rejected`, `no-answer`, `busy`, `unavailable`, `full`, `failed`,
`disconnected`, `answered-elsewhere`, `already-in-call`, `no-meeting`, `too-fast`.

### Chat

| Method | What it does |
|---|---|
| `sendMessage(userId, text)` | Up to 5000 characters |
| `sendFile(userId, file)` | A `File`, for example from `<input type="file">` |
| `typing(userId)` | Shows "Typing..." to the other person |

`sendMessage` and `sendFile` return a promise. If sending fails, the error has a `message` to show and a `code`:
`offline`, `empty`, `too-long`, `too-large`, `too-many`, `too-fast` or `failed`.

| Event | Value |
|---|---|
| `users` | The other people online: `[{ id, name }]` |
| `message` | Sent and received: `{ id, from, to, mine, peerId, time, text }`, or `file` in place of `text` |
| `fileProgress` | `{ message, progress, failed }`. `progress` goes from 0 to 1 |
| `typing` | The id of the person who is typing |

`file` is `{ name, type, size, url, isImage }`. Use `url` for a picture or a download link.

### In every class

| Event | Value |
|---|---|
| `notification` | Data from `notify()` on the server |
| `error` | An `Error`. The message is `unauthorized` when the login was refused |
| `offline` | The server cannot be reached. It keeps trying. `users` arrives when it is back |

## Your own screen

Leave out `container` and use the methods and events:

```js
import { VideoCall } from 'sait-rtc';

const $ = (id) => document.getElementById(id);
const call = new VideoCall({ auth: { token } });

$('call').onclick = () => call.call($('user-id').value);
$('accept').onclick = () => call.accept();
$('hangup').onclick = () => call.hangup();

call
  .on('incoming', ({ name }) => { $('status').textContent = `${name} is calling`; })
  .on('localStream', (stream) => { $('my-video').srcObject = stream; }) // this video needs "muted"
  .on('participants', (people) => {
    $('videos').replaceChildren(...people.filter((person) => person.stream).map(({ stream }) => {
      const video = document.createElement('video');
      video.autoplay = video.playsInline = true;
      video.srcObject = stream;
      return video;
    }));
  })
  .on('warning', (text) => { $('status').textContent = text; })
  .on('error', (err) => { $('status').textContent = err.message; })
  .on('ended', (reason) => { $('status').textContent = `Call ended: ${reason}`; $('videos').replaceChildren(); });
```

## Going live

1. **Check a real login** in `authenticate`.
2. **Use HTTPS.** Browsers block the camera and microphone on HTTP pages. Only `localhost` is allowed without it.
3. **Add a TURN server.** Without one, calls between some networks do not connect, often on mobile internet or in offices.
   Run your own with [coturn](https://github.com/coturn/coturn) or rent one.
4. **Use hosting that runs Node.js all the time**, as one process. Serverless hosting does not work.

5. **End old logins.** `authenticate` runs when someone connects, and an open connection stays open. When someone logs out
   or is blocked, call `disconnect(userId)`. Or set `recheckLogin: 60000` to check everyone each minute. When a token
   expires, this also ends a running call.
6. **Protect IP addresses if you need to.** People in a call connect directly and can see each other's IP address.
   With `relayOnly: true` they cannot, but your TURN server then carries all calls.

**TURN settings** go in the `.env` file of your server project. The package reads them itself:

    TURN_URL=turn:turn.your-server.com:3478
    TURN_USERNAME=your-username
    TURN_CREDENTIAL=your-password

| Setting | Meaning |
|---|---|
| `TURN_URL` | Address of your TURN server. Separate several with commas |
| `TURN_USERNAME`, `TURN_CREDENTIAL` | A fixed login. Every logged-in user can see it |
| `TURN_SECRET` | Safer, use it in place of the two above: the coturn `static-auth-secret`. Each user gets a temporary login |
| `STUN_URL` | Default: `stun:stun.l.google.com:19302` |

Load the file before you create `RealtimeServer`: start with `node --env-file=.env server.js` (Node.js 20.6 or newer),
or put `require('dotenv').config()` on the first line. Never commit `.env`.

**Behind nginx**, pass on the `/realtime/` path with WebSocket support:

```nginx
location /realtime/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

## Problems and answers

| Problem | What to do |
|---|---|
| "You could not be signed in" | `authenticate` returned `null` or had an error. Check that `auth` is sent |
| "This feature is turned off on the server" | Add it to `features` |
| "Cannot reach the server" | Check `url` and `cors`, and the nginx settings, also the `Host` line. The server prints a message when it refuses a website |
| Camera or microphone is blocked | Allow it in the browser, and use HTTPS |
| Camera is not available | Another app or browser is using it. The call continues without your video |
| It rings, but the call does not connect | The networks need a TURN server |
| No ringtone | Browsers block sound until the user has clicked or typed on the page once |
| You do not see the other person | Both need a different `id`, and with `getContacts` each must be in the other's list (see [who may contact whom](#who-may-contact-whom)) |
| `document is not defined` | Create the class in the browser only, for example inside `useEffect` |

## Limits

- Everyone in a call connects to everyone else, so upload speed limits the group size.
- Chat is one-to-one. Messages and files are not saved, and both people must be online.
- Anyone who can log in and has a meeting code can join that meeting. There is no waiting room.
- "Is recording" is information, not protection: anyone can record their own screen with another program.
- Screen sharing and recording are not available in phone browsers.
- One Node.js process. Online users and calls are kept in memory.

## Demo and source code

The [demo folder](https://github.com/Helalbrur/sait-rtc/tree/main/demo) is a small website with voice, video and chat:

    git clone https://github.com/Helalbrur/sait-rtc.git
    cd sait-rtc/demo
    npm run setup
    npm start

How a new version is made and published: [PUBLISHING.md](https://github.com/Helalbrur/sait-rtc/blob/main/docs/PUBLISHING.md).

## License

ISC
