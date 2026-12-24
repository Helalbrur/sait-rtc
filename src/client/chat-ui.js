import { ICONS, OFFLINE_TEXT, avatar, button, createNotice, createRoot, el, errorMessage, iconButton } from './dom.js';

function fileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function mountChatUI(chat, container) {
  const conversations = new Map(); // userId -> { user, online, unread, log, bubbles }
  let active = null;
  let offline = false;
  let lastTyping = 0;
  let typingTimer;

  const notice = createNotice();
  const list = el('ul', 'vc-users');
  const empty = el('p', 'vc-empty', 'No one else is online yet. People appear here when they join.');
  const people = el('section', 'vc-chat-people', el('h2', 'vc-title', 'Chats'), list, empty);

  const title = el('strong', 'vc-chat-name');
  const presence = el('span', 'vc-presence');
  const logs = el('div', 'vc-logs');
  const input = el('textarea', 'vc-input');
  input.rows = 1;
  input.placeholder = 'Write a message';
  input.setAttribute('aria-label', 'Message');

  const picker = (accept, className) => {
    const node = el('input', className);
    node.type = 'file';
    node.multiple = true;
    node.accept = accept;
    node.hidden = true;
    node.onchange = () => {
      const files = [...node.files];
      node.value = '';
      sendFiles(files);
    };
    return node;
  };
  const imageInput = picker('image/*', 'vc-image-input');
  const fileInput = picker('', 'vc-file-input');
  const imageButton = iconButton('vc-tool', 'Send an image', ICONS.image, () => imageInput.click());
  const fileButton = iconButton('vc-tool', 'Send a file', ICONS.file, () => fileInput.click());
  const sendButton = iconButton('vc-tool vc-send', 'Send', ICONS.send, null);
  sendButton.type = 'submit';
  const form = el('form', 'vc-composer', imageInput, fileInput, imageButton, fileButton, input, sendButton);

  const back = iconButton('vc-tool vc-back', 'Back to chats', ICONS.back, () => open(null));
  const conversation = el('section', 'vc-conversation',
    el('header', 'vc-chat-top', back, title, presence), logs, form);
  const choose = el('p', 'vc-choose', 'Choose a person to start chatting.');
  const dropText = el('p', '');
  const dropArea = el('div', 'vc-drop', dropText);
  dropArea.hidden = true;
  const layout = el('div', 'vc-chat-layout', people, choose, conversation, dropArea);
  const root = createRoot(container, 'vc vc-chat', notice.node, layout);

  function getConversation(user) {
    let item = conversations.get(user.id);
    if (!item) {
      const log = el('div', 'vc-log');
      log.setAttribute('role', 'log');
      log.hidden = true;
      logs.append(log);
      item = { user, online: false, unread: 0, log, bubbles: new Map() };
      conversations.set(user.id, item);
    }
    return item;
  }

  function renderPeople() {
    const visible = [...conversations.values()].filter((c) => c.online || c.bubbles.size);
    list.replaceChildren(...visible.map((item) => {
      const row = button('vc-chat-user', '', () => open(item));
      row.append(avatar(item.user.name),
        el('span', 'vc-name', item.user.name, el('small', '', item.online ? 'Online' : 'Offline')));
      if (item.unread) {
        const badge = el('span', 'vc-unread', String(item.unread));
        badge.setAttribute('aria-label', `${item.unread} unread`);
        row.append(badge);
      }
      if (item === active) row.setAttribute('aria-current', 'true');
      return el('li', '', row);
    }));
    empty.hidden = visible.length > 0;
  }

  function renderActive() {
    choose.hidden = !!active;
    conversation.hidden = !active;
    layout.classList.toggle('vc-has-active', !!active);
    if (!active) return;
    title.textContent = active.user.name;
    presence.textContent = active.online ? 'Online' : 'Offline';
    for (const node of [input, imageButton, fileButton, sendButton]) node.disabled = !active.online;
  }

  function open(item) {
    if (active) {
      active.log.hidden = true;
      active.draft = input.value;
    }
    active = item;
    renderActive();
    if (item) {
      item.unread = 0;
      item.log.hidden = false;
      input.value = item.draft || '';
      item.log.scrollTop = item.log.scrollHeight;
      input.focus({ preventScroll: true });
    }
    renderPeople();
  }

  // Creates the message bubble, or replaces the content of one that is still loading
  function showBubble(message, ...content) {
    const item = getConversation(message.mine ? { id: message.peerId, name: message.peerId } : message.from);
    const { log, bubbles } = item;
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    let bubble = bubbles.get(message.id);
    const isNew = !bubble;
    if (isNew) {
      bubble = el('div', `vc-msg${message.mine ? ' vc-mine' : ''}`);
      bubbles.set(message.id, bubble);
      log.append(bubble);
    }
    const time = new Date(message.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    bubble.replaceChildren(...content, el('time', '', time));
    const scroll = () => { log.scrollTop = log.scrollHeight; };
    if (atEnd || (isNew && message.mine)) {
      scroll();
      bubble.querySelector('img')?.addEventListener('load', scroll);
    }
    if (isNew) {
      if (!message.mine && item !== active) item.unread += 1;
      renderPeople();
    }
  }

  function fileContent({ name, size, url, isImage }) {
    const link = el('a', isImage ? 'vc-image' : 'vc-file');
    link.href = url;
    link.download = name;
    if (isImage) {
      const image = el('img');
      image.src = url;
      image.alt = name;
      link.title = `Download ${name}`;
      link.append(image);
    } else {
      link.append(el('span', 'vc-file-name', name), el('small', '', `${fileSize(size)}, download`));
    }
    return link;
  }

  async function attempt(action) {
    notice.set('');
    try {
      await action();
      return true;
    } catch (err) {
      notice.set(err.message, true);
      return false;
    }
  }

  async function sendFiles(files) {
    const target = active;
    if (!target?.online) return;
    notice.set('');
    const problems = [];
    for (const file of files) {
      try {
        await chat.sendFile(target.user.id, file);
      } catch (err) {
        problems.push(`${file.name}: ${err.message}`);
        notice.set(problems.join('. '), true);
        if (['offline', 'failed'].includes(err.code)) break; // the rest would fail too
      }
    }
  }

  form.onsubmit = async (event) => {
    event.preventDefault();
    const target = active;
    const text = input.value;
    if (!text.trim() || !target.online) return;
    input.value = '';
    lastTyping = 0;
    if (!(await attempt(() => chat.sendMessage(target.user.id, text)))) {
      // Give the text back so nothing is lost
      if (active === target && !input.value) input.value = text;
      else target.draft = text;
    }
  };

  input.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  };

  input.oninput = () => {
    if (Date.now() - lastTyping < 1500 || !input.value) return;
    lastTyping = Date.now();
    chat.typing(active.user.id);
  };

  input.onpaste = (event) => {
    const files = [...event.clipboardData.files];
    if (!files.length) return;
    event.preventDefault();
    sendFiles(files);
  };

  // Drag and drop, anywhere on the chat
  const hasFiles = (event) => event.dataTransfer.types.includes('Files');
  layout.ondragover = (event) => {
    if (!hasFiles(event)) return; // for example dragged text
    event.preventDefault(); // otherwise the browser opens the file
    event.dataTransfer.dropEffect = active?.online ? 'copy' : 'none';
    dropText.textContent = !active ? 'Open a chat first, then drop your files'
      : active.online ? `Drop images or files to send to ${active.user.name}`
        : `${active.user.name} is offline`;
    dropArea.classList.toggle('vc-drop-ready', !!active?.online);
    dropArea.hidden = false;
  };
  layout.ondragleave = (event) => {
    if (!layout.contains(event.relatedTarget)) dropArea.hidden = true;
  };
  layout.ondrop = (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dropArea.hidden = true;
    const items = [...event.dataTransfer.items].filter((item) => item.kind === 'file');
    const files = items.filter((item) => !item.webkitGetAsEntry()?.isDirectory).map((item) => item.getAsFile());
    if (files.length) sendFiles(files);
    else notice.set('Folders cannot be sent. Drop the files instead.', true);
  };

  chat
    .on('users', (users) => {
      if (offline) notice.set('');
      offline = false;
      for (const item of conversations.values()) item.online = false;
      for (const user of users) {
        const item = getConversation(user);
        item.user = user;
        item.online = true;
      }
      renderPeople();
      renderActive();
    })
    .on('message', (message) => {
      if (message.peerId === active?.user.id && !message.mine) {
        clearTimeout(typingTimer);
        renderActive();
      }
      showBubble(message, message.file ? fileContent(message.file) : el('p', '', message.text));
    })
    .on('fileProgress', ({ message, progress, failed }) => {
      const { name, size } = message.file;
      const percent = Math.round(progress * 100);
      const bar = el('progress');
      bar.value = progress;
      bar.setAttribute('aria-label', name);
      const label = message.mine ? 'Sending' : 'Receiving';
      showBubble(message, el('span', 'vc-file-name', name),
        el('small', '', failed ? 'Transfer failed' : `${label} ${percent}% of ${fileSize(size)}`), ...(failed ? [] : [bar]));
    })
    .on('typing', (userId) => {
      if (userId !== active?.user.id) return;
      presence.textContent = 'Typing...';
      clearTimeout(typingTimer);
      typingTimer = setTimeout(renderActive, 2500);
    })
    .on('offline', () => { offline = true; notice.set(OFFLINE_TEXT, true); })
    .on('error', (err) => notice.set(errorMessage(err), true));

  renderActive();
  renderPeople();

  return () => {
    clearTimeout(typingTimer);
    root.remove();
  };
}
