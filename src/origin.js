// Browsers let any website open a WebSocket to your server, with your visitor's cookies.
// So only your own website may connect, plus the ones in the "cors" option.
function isAllowed(rule, origin) {
  if (Array.isArray(rule)) return rule.some((item) => isAllowed(item, origin));
  if (rule instanceof RegExp) return rule.test(origin);
  return rule === true || rule === '*' || rule === origin;
}

function checkOrigin(cors) {
  let warned = false;
  return (request, callback) => {
    const { origin, host, 'x-forwarded-host': proxyHost } = request.headers;
    const done = (allowed) => {
      if (!allowed && !warned) {
        warned = true;
        console.warn(`sait-rtc: refused a connection from ${origin}. If this is your website, add it to the "cors" option.`);
      }
      callback(null, !!allowed);
    };
    if (!origin) return done(true); // not a browser
    // A page on this same server. A website cannot set these headers in a visitor's browser.
    const isHttps = request.socket.encrypted || /^https/.test(request.headers['x-forwarded-proto']);
    const [, scheme, name] = /^(https?):\/\/(.+)$/.exec(origin) || [];
    if (name && (name === host || name === proxyHost) && !(isHttps && scheme === 'http')) return done(true);

    const checkRule = (options) => {
      const rule = options?.origin; // without an origin, no other website is allowed
      if (typeof rule === 'function') rule(origin, (err, answer) => done(!err && isAllowed(answer, origin)));
      else done(isAllowed(rule, origin));
    };
    if (typeof cors === 'function') cors(request, (err, options) => (err ? done(false) : checkRule(options)));
    else checkRule(cors);
  };
}

module.exports = { checkOrigin };
