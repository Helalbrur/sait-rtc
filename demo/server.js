require('dotenv').config({ path: `${__dirname}/.env` });

const fs = require('fs');
const http = require('http');
const https = require('https');
const express = require('express');
const { RealtimeServer } = require('sait-rtc/server');

const app = express();
app.use(express.static(`${__dirname}/public`)); // only this folder is public
app.get('/realtime.js', (req, res) => res.sendFile(require.resolve('sait-rtc/browser')));

// HTTPS when cert.key and cert.crt are in this folder (needed for phones), otherwise HTTP
const keyFile = `${__dirname}/cert.key`;
const certFile = `${__dirname}/cert.crt`;
const secure = fs.existsSync(keyFile) && fs.existsSync(certFile);
const server = secure
  ? https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, app)
  : http.createServer(app);

new RealtimeServer(server, {
  features: ['voice', 'video', 'chat'], // keep only what you need
  // DEMO ONLY: trusts any name. In a real app, check a login token here.
  authenticate: ({ name }) => name && { id: name, name },
});

const port = process.env.PORT || 3000;
server.listen(port, secure ? '0.0.0.0' : 'localhost', () => {
  console.log(`Open ${secure ? 'https' : 'http'}://localhost:${port}`);
});
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Stop the other server first.` : err);
  process.exit(1);
});
