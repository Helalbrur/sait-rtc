import { CSS } from './styles.js';

const svg = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const SLASH = '<path d="M4 4l16 16"/>';
const MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>';
const CAMERA = '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10.5l6-3.5v10l-6-3.5"/>';
export const ICONS = {
  micOn: svg(MIC),
  micOff: svg(MIC + SLASH),
  cameraOn: svg(CAMERA),
  cameraOff: svg(CAMERA + SLASH),
  full: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  phone: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/>'),
  image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M4 18l5-5 3 3 4-5 5 6"/>'),
  file: svg('<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7-7L13 4.5a3.3 3.3 0 0 1 4.7 4.7l-8.2 8.2a1.6 1.6 0 0 1-2.3-2.3l7.5-7.5"/>'),
  send: svg('<path d="M4 12l16-8-5 16-3.5-6.5z"/>'),
  screen: svg('<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 14V8M9 10.5L12 7.5l3 3M8 21h8"/>'),
  record: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>'),
  addPerson: svg('<circle cx="9" cy="8" r="4"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 7v6M16 10h6"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
};

export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children); // strings become text, so names and messages are safe
  return node;
}

export function button(className, text, onClick, icon) {
  const node = el('button', className);
  node.type = 'button';
  node.onclick = onClick;
  if (icon) node.innerHTML = icon;
  node.append(text);
  return node;
}

// Button with only an icon
export function iconButton(className, label, icon, onClick) {
  const node = button(className, '', onClick, icon);
  node.title = label;
  node.setAttribute('aria-label', label);
  return node;
}

export function setAvatar(node, name) {
  node.textContent = ([...name.trim()][0] || '?').toUpperCase();
}

export function avatar(name = '') {
  const node = el('span', 'vc-avatar');
  node.setAttribute('aria-hidden', 'true');
  setAvatar(node, name);
  return node;
}

export function createRoot(container, className, ...children) {
  const parent = typeof container === 'string' ? document.querySelector(container) : container;
  if (!parent) throw new Error(`Container not found: ${container}`);
  const root = el('div', className, el('style', '', CSS), ...children);
  parent.append(root);
  return root;
}

// Message line above the content
export function createNotice() {
  const node = el('p', 'vc-notice');
  node.setAttribute('role', 'status');
  node.hidden = true;
  return {
    node,
    set(text, isError = false) {
      node.textContent = text;
      node.hidden = !text;
      node.classList.toggle('vc-error', isError);
    },
  };
}

export const OFFLINE_TEXT = 'Cannot reach the server. Trying again...';

export function errorMessage(err) {
  if (err.name === 'NotAllowedError') {
    return 'Camera or microphone is blocked. Allow it in your browser, then try again.';
  }
  if (err.message === 'unauthorized') return 'You could not be signed in.';
  if (err.message === 'too-fast') return 'Too many connections. Wait a moment and reload the page.';
  if (err.message === 'Invalid namespace') return 'This feature is turned off on the server.';
  return err.message;
}
