/* Copy both encoded tracks into a seekable, interleaved MP4. */
importScripts('/runtime/mux-0.12.10/core.js');
self.onmessage=async ({data})=>{try{
 const response=await fetch('/runtime/mux-0.12.10/core.gz');
 if(!response.ok) throw Error('runtime');
 const wasmBinary=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const core=await createFFmpegCore({wasmBinary});
 core.FS.writeFile('input.mp4',new Uint8Array(data));
 core.exec('-i','input.mp4','-map','0','-c','copy','-movflags','+faststart','output.mp4');
 if(core.ret!==0) throw Error('mux');
 const bytes=core.FS.readFile('output.mp4'); self.postMessage(bytes.buffer,[bytes.buffer]);
}catch{self.postMessage(null);}};
