import {
  ICONS, OFFLINE_TEXT, avatar, button, createNotice, createRoot, el, errorMessage, iconButton, setAvatar,
} from './dom.js';

const CODE = /[a-z]{3}-[a-z]{4}-[a-z]{3}/;

function video(className) {
  const node = el('video', className);
  node.autoplay = node.playsInline = true;
  return node;
}

// Why a call ended, or why one person is not in it
function reasonText(reason, name, wasIncoming, error) {
  return {
    hangup: 'Call ended',
    rejected: `${name} declined the call`,
    busy: `${name} is on another call`,
    full: 'This call is full',
    unavailable: `${name} is not online`,
    'no-meeting': 'This meeting does not exist or has ended',
    'already-in-call': 'You are already in another call',
    'too-fast': 'Too many calls. Wait a moment and try again',
    'no-answer': wasIncoming ? `Missed call from ${name}` : `${name} did not answer`,
    disconnected: 'The connection was lost',
    'answered-elsewhere': 'You answered in another window',
    failed: error || 'The call could not be connected',
  }[reason] || 'Call ended';
}

function save(blob) {
  const link = el('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  link.href = URL.createObjectURL(blob);
  link.download = `call-${stamp}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// showPeople: false hides the list, meetings and "add people".
// Calls are then started from your own page with call.call(userId).
export function mountCallUI(call, { container, showPeople = true }) {
  const isVideo = call.kind === 'video';
  const canCapture = isVideo && !!navigator.mediaDevices?.getDisplayMedia;
  let users = [];
  let title = '';
  let wasIncoming = false;
  let lastError = '';
  let offline = false;
  let timer;
  let toastTimer;
  const selected = new Set();
  const tiles = new Map(); // participant id -> tile

  // ---- People online ----
  const notice = createNotice();
  const count = el('span', 'vc-count', '0');
  const list = el('ul', 'vc-users');
  const empty = el('p', 'vc-empty', 'No one else is online yet. People appear here when they join.');
  const groupButton = button('vc-button vc-group', '', () => {
    const chosen = users.filter((user) => selected.has(user.id));
    selected.clear();
    startCalling(chosen);
  }, ICONS.phone);
  const groupText = el('span', '');
  groupButton.append(groupText);

  const codeInput = el('input', 'vc-code');
  codeInput.placeholder = 'abc-defg-hij';
  codeInput.setAttribute('aria-label', 'Meeting code or link');
  codeInput.autocomplete = 'off';
  const joinButton = button('vc-button vc-plain vc-join', 'Join', null);
  joinButton.type = 'submit';
  const joinForm = el('form', 'vc-join-form', codeInput, joinButton);
  joinForm.onsubmit = (event) => {
    event.preventDefault();
    const code = codeInput.value.toLowerCase().match(CODE)?.[0];
    if (!code) return notice.set('Enter a meeting code like abc-defg-hij, or paste the meeting link.', true);
    call.joinMeeting(code);
  };
  const meeting = el('section', 'vc-meeting',
    el('div', 'vc-meeting-text', el('h2', '', 'Meeting'), el('p', '', 'Start one and share the link, or join with a code.')),
    button('vc-button vc-new-meeting', 'New meeting', () => call.createMeeting(), ICONS.cameraOn), joinForm);
  meeting.hidden = !isVideo;
  const people = el('section', 'vc-people', meeting,
    el('div', 'vc-title', el('h2', '', 'People online'), count, groupButton), list, empty);

  // ---- Incoming call ----
  const callerAvatar = avatar();
  const callerName = el('p', 'vc-caller');
  const callerHint = el('p', 'vc-hint');
  const accept = button('vc-button vc-accept', 'Accept', () => { enterCall(title, 'Connecting...'); call.accept(); }, ICONS.phone);
  const reject = button('vc-button vc-plain vc-reject', 'Decline', () => call.reject());
  const incoming = el('section', 'vc-incoming', callerAvatar, callerName, callerHint,
    el('div', 'vc-actions', reject, accept));
  incoming.setAttribute('role', 'alert');

  // ---- Call in progress ----
  const heading = el('strong', 'vc-peer');
  const callStatus = el('span', 'vc-status');
  const recordingBadge = el('span', 'vc-recording', 'Recording');
  const toast = el('p', 'vc-toast');
  toast.setAttribute('role', 'status');
  const warning = el('p', 'vc-warning');

  const local = video('vc-local');
  local.muted = true; // do not hear yourself
  const selfLabel = el('span', 'vc-label', 'You');
  const self = el('div', 'vc-tile vc-self', local, selfLabel);
  const grid = el('div', 'vc-grid', self);

  const control = (className, label, icon, onClick) => iconButton(`vc-control ${className}`, label, icon, onClick);
  const mic = control('vc-mic', '', '', () => { call.setAudio(!call.mediaState.audio); updateControls(); });
  const camera = control('vc-camera', '', '', () => { call.setVideo(!cameraOn()); updateControls(); });
  const share = control('vc-share', '', '', async () => {
    if (call.mediaState.screen) await call.stopScreen();
    else await call.shareScreen();
    updateControls();
  });
  const record = control('vc-record', '', '', () => {
    if (call.mediaState.recording) call.stopRecording();
    else call.startRecording();
  });
  const add = control('vc-add', 'Add people', ICONS.addPerson, () => togglePanel(panel.hidden));
  const full = control('vc-full', 'Full screen', ICONS.full, () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else stage.requestFullscreen().catch(() => {});
  });
  const hangup = control('vc-hangup', 'Hang up', ICONS.phone, () => call.hangup());
  camera.hidden = !isVideo;
  share.hidden = record.hidden = !canCapture;
  add.hidden = !showPeople;
  full.hidden = !isVideo || !document.fullscreenEnabled;

  // Add people, and the meeting link
  const linkInput = el('input', 'vc-link');
  linkInput.readOnly = true;
  linkInput.setAttribute('aria-label', 'Meeting link');
  const copy = button('vc-button vc-copy', 'Copy link', async () => {
    try {
      await navigator.clipboard.writeText(linkInput.value);
      copy.textContent = 'Copied';
      setTimeout(() => { copy.textContent = 'Copy link'; }, 2000);
    } catch {
      linkInput.select();
    }
  });
  const linkRow = el('div', 'vc-link-row', linkInput, copy);
  const addList = el('ul', 'vc-add-list');
  const addEmpty = el('p', '', 'Everyone online is already here.');
  const panel = el('div', 'vc-panel',
    el('div', 'vc-panel-top', el('strong', '', 'Add people'),
      iconButton('vc-tool', 'Close', ICONS.close, () => togglePanel(false))),
    linkRow, addList, addEmpty);

  const stage = el('section', `vc-stage vc-stage-${call.kind}`,
    el('div', 'vc-top', heading, callStatus, recordingBadge),
    grid, warning, toast, panel,
    el('div', 'vc-controls', mic, camera, share, record, add, full, hangup));

  const root = createRoot(container, 'vc', notice.node, people, incoming, stage);

  // ---- Helpers ----
  function show(view) {
    people.hidden = view !== people || !showPeople;
    incoming.hidden = view !== incoming;
    stage.hidden = view !== stage;
  }

  function setText(node, text) {
    node.textContent = text;
    node.hidden = !text;
  }

  function showToast(text) {
    setText(toast, text);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setText(toast, ''), 5000);
  }

  function togglePanel(open) {
    panel.hidden = !open;
    add.setAttribute('aria-expanded', String(open));
    if (open) renderPanel();
  }

  const cameraOn = () => !!call.stream?.getVideoTracks()[0]?.enabled;

  function updateControls() {
    const state = call.mediaState;
    const has = (kind) => !!call.stream?.getTracks().some((track) => track.kind === kind);
    const update = (node, { icon, label, off = false, active = false, enabled = true }) => {
      node.innerHTML = icon;
      node.disabled = !enabled;
      node.classList.toggle('vc-is-off', off);
      node.classList.toggle('vc-is-active', active);
      node.title = label;
      node.setAttribute('aria-label', label);
    };
    update(mic, {
      icon: state.audio ? ICONS.micOn : ICONS.micOff, label: state.audio ? 'Mute' : 'Unmute', off: !state.audio, enabled: has('audio'),
    });
    update(camera, {
      icon: cameraOn() ? ICONS.cameraOn : ICONS.cameraOff,
      label: cameraOn() ? 'Turn camera off' : 'Turn camera on',
      off: !cameraOn(),
      enabled: has('video'),
    });
    update(share, { icon: ICONS.screen, label: state.screen ? 'Stop sharing' : 'Share screen', active: state.screen, enabled: !!call.stream });
    update(record, { icon: ICONS.record, label: state.recording ? 'Stop recording' : 'Record', active: state.recording, enabled: !!call.stream });
    local.classList.toggle('vc-off', !state.video);
    self.classList.toggle('vc-screen', state.screen);
    selfLabel.textContent = state.screen ? 'You are sharing' : (isVideo && call.stream && !state.video) ? 'You, camera off' : 'You';
    updateRecordingBadge();
  }

  function updateRecordingBadge() {
    const by = call.participants.find(({ media }) => media.recording);
    setText(recordingBadge, call.mediaState.recording ? 'Recording' : by ? `${by.user.name} is recording` : '');
  }

  function createTile(user) {
    const remote = video('vc-remote');
    const picture = avatar(user.name);
    const label = el('span', 'vc-label');
    return { node: el('div', 'vc-tile vc-person', remote, picture, label), remote, picture, label };
  }

  function renderParticipants(participants) {
    for (const [id, tile] of tiles) {
      if (participants.some((p) => p.id === id)) continue;
      tile.node.remove();
      tiles.delete(id);
    }
    for (const { id, user, status, stream, media } of participants) {
      let tile = tiles.get(id);
      if (!tile) {
        tile = createTile(user);
        tiles.set(id, tile);
        self.before(tile.node);
      }
      if (stream && tile.remote.srcObject !== stream) tile.remote.srcObject = stream;
      const seen = status === 'connected' && media.video;
      tile.remote.classList.toggle('vc-off', !seen);
      tile.picture.hidden = seen;
      tile.node.classList.toggle('vc-screen', seen && media.screen);
      const note = { ringing: 'calling...', connecting: 'connecting...', failed: 'connection lost' }[status]
        || (media.screen ? 'sharing screen' : !media.audio ? 'muted' : '');
      tile.label.textContent = note ? `${user.name}, ${note}` : user.name;
    }

    const total = participants.length;
    grid.classList.toggle('vc-solo', total <= 1);
    grid.classList.toggle('vc-spot', total > 1 && participants.some((p) => p.media.screen));
    grid.style.setProperty('--vc-columns', total <= 1 ? 1 : Math.ceil(Math.sqrt(isVideo ? total + 1 : total)));
    if (call.current?.type === 'meeting') heading.textContent = 'Meeting';
    else if (total === 1) heading.textContent = participants[0].user.name;
    else if (total > 1) heading.textContent = `Group call, ${total + 1} people`;
    if (call.current?.type === 'meeting' && !timer) callStatus.textContent = total ? 'Connecting...' : 'Waiting for others to join';
    updateRecordingBadge();
    if (!panel.hidden) renderPanel();
  }

  function renderPanel() {
    const code = call.current?.code;
    linkRow.hidden = !code;
    if (code) {
      const url = new URL(location.href);
      url.search = '';
      url.hash = '';
      url.searchParams.set('meeting', code);
      linkInput.value = url.href;
    }
    const here = new Set(call.participants.map(({ user }) => user.id));
    const others = users.filter((user) => !here.has(user.id));
    addList.replaceChildren(...others.map((user) => {
      const addButton = button('vc-button vc-add-user', 'Add', () => call.addPeople(user.id));
      addButton.setAttribute('aria-label', `Add ${user.name}`);
      return el('li', 'vc-user', avatar(user.name), el('span', 'vc-name', user.name), addButton);
    }));
    addEmpty.hidden = others.length > 0;
  }

  function renderPeople() {
    for (const id of selected) if (!users.some((user) => user.id === id)) selected.delete(id);
    list.replaceChildren(...users.map((user) => {
      const check = el('input', 'vc-select');
      check.type = 'checkbox';
      check.checked = selected.has(user.id);
      check.setAttribute('aria-label', `Select ${user.name} for a group call`);
      check.onchange = () => {
        if (check.checked) selected.add(user.id);
        else selected.delete(user.id);
        updateGroupButton();
      };
      check.hidden = users.length < 2;
      const callButton = button('vc-button vc-call', 'Call', () => startCalling([user]), ICONS.phone);
      callButton.setAttribute('aria-label', `Call ${user.name}`);
      return el('li', 'vc-user', check, avatar(user.name), el('span', 'vc-name', user.name), callButton);
    }));
    count.textContent = users.length;
    empty.hidden = users.length > 0;
    updateGroupButton();
  }

  function updateGroupButton() {
    groupButton.hidden = selected.size < 2;
    groupText.textContent = `Call ${selected.size} people`;
  }

  function startCalling(chosen) {
    call.call(chosen.map((user) => user.id));
    renderPeople();
  }

  function enterCall(text, status) {
    title = text;
    clearInterval(timer);
    timer = null;
    notice.set('');
    setText(warning, '');
    setText(toast, '');
    togglePanel(false);
    heading.textContent = text;
    callStatus.textContent = status;
    renderParticipants([]);
    updateControls();
    show(stage);
    hangup.focus({ preventScroll: true });
  }

  function startTimer() {
    const start = Date.now();
    const pad = (n) => String(n).padStart(2, '0');
    const tick = () => {
      const seconds = Math.floor((Date.now() - start) / 1000);
      const hours = Math.floor(seconds / 3600);
      callStatus.textContent = `${hours ? `${hours}:` : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
    };
    clearInterval(timer);
    timer = setInterval(tick, 1000);
    tick();
  }

  // ---- Events ----
  call
    .on('users', (online) => {
      if (offline) notice.set('');
      offline = false;
      users = online;
      renderPeople();
      if (!panel.hidden) renderPanel();
    })
    .on('starting', ({ type, userIds = [] }) => {
      wasIncoming = false;
      const nameOf = (id) => users.find((user) => user.id === id)?.name || 'This person';
      enterCall(type === 'meeting' ? 'Meeting' : userIds.map(nameOf).join(', '), type === 'meeting' ? 'Starting...' : 'Calling...');
    })
    .on('incoming', ({ name, type, others }) => {
      title = name;
      wasIncoming = true;
      notice.set('');
      callerName.textContent = name;
      setAvatar(callerAvatar, name);
      callerHint.textContent = type === 'meeting' ? 'Invites you to a meeting'
        : `Incoming ${others > 0 ? 'group ' : ''}${call.kind} call`;
      show(incoming);
      accept.focus({ preventScroll: true });
    })
    .on('joined', ({ type }) => { if (type === 'meeting' && !call.participants.length) togglePanel(true); })
    .on('localStream', (stream) => { local.srcObject = stream; updateControls(); })
    .on('participants', renderParticipants)
    .on('connected', startTimer)
    .on('left', ({ user, reason }) => showToast(['hangup', 'disconnected'].includes(reason)
      ? `${user.name} left` : reason === 'failed' ? `${user.name} could not connect` : reasonText(reason, user.name)))
    .on('recording', ({ blob }) => {
      if (blob) {
        save(blob);
        showToast('Recording saved to your downloads');
      }
      updateControls();
    })
    .on('warning', (text) => setText(warning, text))
    .on('offline', () => { offline = true; notice.set(OFFLINE_TEXT, true); })
    .on('error', (err) => {
      lastError = errorMessage(err);
      notice.set(lastError, true);
    })
    .on('ended', (reason) => {
      clearInterval(timer);
      timer = null;
      if (document.fullscreenElement === stage) document.exitFullscreen();
      renderParticipants([]);
      local.srcObject = null;
      notice.set(reasonText(reason, title, wasIncoming, lastError), ['failed', 'no-meeting', 'full'].includes(reason));
      lastError = '';
      show(people);
    });

  // Opened from a meeting link
  const invited = isVideo && showPeople && new URLSearchParams(location.search).get('meeting')?.match(CODE)?.[0];
  if (invited) {
    codeInput.value = invited;
    notice.set('You are invited to a meeting. Press Join to enter.');
  }
  renderPeople();
  show(people);

  return () => {
    clearInterval(timer);
    clearTimeout(toastTimer);
    root.remove();
  };
}
