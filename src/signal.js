// Checks the WebRTC data that one browser sends to another. Returns a clean copy, or null when it is not valid.
const MAX_SDP = 100000; // a normal one is below 20000
const MAX_CANDIDATE = 2000;

const isText = (value, max) => typeof value === 'string' && value.length <= max;

function cleanSignal(data) {
  const { description, candidate, media } = data || {};
  if (description) {
    const { type, sdp } = description;
    return ['offer', 'answer'].includes(type) && isText(sdp, MAX_SDP) ? { description: { type, sdp } } : null;
  }
  if (candidate) {
    const { candidate: text, sdpMid = null, sdpMLineIndex = null, usernameFragment = null } = candidate;
    const valid = isText(text, MAX_CANDIDATE) && (sdpMid === null || isText(sdpMid, 100))
      && (sdpMLineIndex === null || Number.isInteger(sdpMLineIndex)) && (usernameFragment === null || isText(usernameFragment, 300));
    return valid ? { candidate: { candidate: text, sdpMid, sdpMLineIndex, usernameFragment } } : null;
  }
  if (media && typeof media === 'object') {
    const { audio, video, screen, recording } = media;
    return { media: { audio: !!audio, video: !!video, screen: !!screen, recording: !!recording } };
  }
  return null;
}

module.exports = { cleanSignal };
