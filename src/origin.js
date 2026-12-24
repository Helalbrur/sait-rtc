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
    // Not a browser, or a page on this same server (a website cannot fake these headers)
    if (!origin || [host, proxyHost].some((name) => name && origin.replace(/^https?:\/\//, '') === name)) return done(true);

    const checkRule = (options) => {
      const rule = options && ('origin' in options ? options.origin : '*');
      if (typeof rule === 'function') rule(origin, (err, answer) => done(!err && isAllowed(answer, origin)));
      else done(isAllowed(rule, origin));
    };
    if (typeof cors === 'function') cors(request, (err, options) => (err ? done(false) : checkRule(options)));
    else checkRule(cors);
  };
}

module.exports = { checkOrigin };
