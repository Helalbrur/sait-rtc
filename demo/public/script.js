const { VoiceCall, VideoCall, Chat } = Realtime;

const form = document.querySelector('#join');
const nameInput = document.querySelector('#name');
const account = document.querySelector('#account');
const app = document.querySelector('#app');
const tabs = [...document.querySelectorAll('[data-tab]')];
let features = [];

function openTab(name) {
  for (const tab of tabs) {
    const selected = tab.dataset.tab === name;
    if (selected) {
      tab.setAttribute('aria-current', 'page');
      tab.classList.remove('has-new');
    } else {
      tab.removeAttribute('aria-current');
    }
    document.querySelector(`#${tab.dataset.tab}`).hidden = !selected;
  }
}

tabs.forEach((tab) => tab.addEventListener('click', () => openTab(tab.dataset.tab)));

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  if (!name) return;
  const auth = { name };

  // Each one works alone. Delete the ones you do not need.
  const voice = new VoiceCall({ container: '#voice', auth });
  const video = new VideoCall({ container: '#video', auth });
  const chat = new Chat({ container: '#chat', auth });
  features = [voice, video, chat];

  // Show the right tab when someone calls, and mark the Chat tab for new messages
  voice.on('incoming', () => openTab('voice'));
  video.on('incoming', () => openTab('video'));
  chat.on('message', (message) => {
    const tab = document.querySelector('[data-tab="chat"]');
    if (!message.mine && !tab.hasAttribute('aria-current')) tab.classList.add('has-new');
  });

  document.querySelector('#my-name').textContent = name;
  form.hidden = true;
  account.hidden = app.hidden = false;
  openTab('video');
});

document.querySelector('#leave').addEventListener('click', () => {
  features.forEach((feature) => feature.destroy());
  account.hidden = app.hidden = true;
  form.hidden = false;
  nameInput.focus();
});
