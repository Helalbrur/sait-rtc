// Like socket.on, but an error in one message never stops the server.
// Messages come from the browser, so a hostile user can send anything.
function listen(socket, event, handler) {
  socket.on(event, async (...args) => {
    try {
      await handler(...args);
    } catch (err) {
      console.error(`sait-rtc: message "${event}" failed: ${err.message}`);
      const reply = args[args.length - 1];
      if (typeof reply === 'function') reply({ error: 'failed' });
    }
  });
}

module.exports = { listen };
