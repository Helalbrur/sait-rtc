const { build } = require('esbuild');

const common = { entryPoints: ['src/client/index.js'], bundle: true, target: 'es2020' };

Promise.all([
  // For import (React, Vue, Vite, webpack...)
  build({ ...common, format: 'esm', outfile: 'dist/index.mjs', external: ['socket.io-client'] }),
  // For a plain <script> tag
  build({ ...common, format: 'iife', globalName: 'Realtime', outfile: 'dist/realtime.js', minify: true }),
]).catch(() => process.exit(1));
