import fs from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
const source='node_modules/@ffmpeg/core/dist/umd/', out='dist/runtime/mux-0.12.10/';
await fs.mkdir(out,{recursive:true});
await fs.copyFile(source+'ffmpeg-core.js',out+'core.js');
await fs.writeFile(out+'core.gz',gzipSync(await fs.readFile(source+'ffmpeg-core.wasm')));
