# sait-rtc demo

A website that uses the `sait-rtc` package from the folder above.

    cd demo
    npm run setup     # first time only
    npm start

Open http://localhost:3000 in two browsers and join with different names.

- `server.js`: web server and `RealtimeServer`
- `public/`: the page, with `VoiceCall`, `VideoCall` and `Chat`
- `.env`: optional settings, copy from `.env.example`

After changing the package, run `npm run build` in the main folder and restart.

For HTTPS (needed for phones), put `cert.key` and `cert.crt` in this folder.
The server then also accepts connections from your network.
