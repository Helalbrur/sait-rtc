const { createHmac } = require('crypto');

const list = (value) => (value || '').split(',').map((item) => item.trim()).filter(Boolean);

// Reads STUN/TURN settings from environment variables.
// Returns a function that gives the iceServers for one user.
function iceFromEnv(env = process.env) {
  const stun = list(env.STUN_URL);
  const turn = list(env.TURN_URL);
  const { TURN_USERNAME: username, TURN_CREDENTIAL: credential, TURN_SECRET: secret } = env;

  if (turn.length && !secret && !(username && credential)) {
    throw new Error('TURN_URL is set: also set TURN_SECRET, or TURN_USERNAME and TURN_CREDENTIAL');
  }

  return (user) => {
    const servers = [{ urls: stun.length ? stun : ['stun:stun.l.google.com:19302'] }];
    if (turn.length && secret) {
      // Temporary login, valid for 24 hours (coturn "use-auth-secret")
      const tempName = `${Math.floor(Date.now() / 1000) + 86400}:${user.id}`;
      const tempPassword = createHmac('sha1', secret).update(tempName).digest('base64');
      servers.push({ urls: turn, username: tempName, credential: tempPassword });
    } else if (turn.length) {
      servers.push({ urls: turn, username, credential });
    }
    return servers;
  };
}

module.exports = { iceFromEnv };
