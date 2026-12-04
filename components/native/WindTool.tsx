'use client';
import { useEffect, useRef, useState } from 'react';
import type { UiStrings } from '../../lib/ui-strings';
import { FREE_SECONDS, clock, fileFacts, inspectClip, processClip, type ClipInfo, type WindErrorCode } from '../../lib/wind-engine';

type Stage = 'idle' | 'reading' | 'cleaning' | 'packing';
export function WindTool({u}: {u: UiStrings}) {
  const picker = useRef<HTMLInputElement>(null), choose = useRef<HTMLButtonElement>(null), player = useRef<HTMLVideoElement>(null);
  const job = useRef<AbortController | null>(null);
  const [file,setFile] = useState<File|null>(null), [info,setInfo] = useState<ClipInfo|null>(null);
  const [src,setSrc] = useState(''), [out,setOut] = useState(''), [mode,setMode] = useState<'original'|'cleaned'>('cleaned');
  const [stage,setStage] = useState<Stage>('idle'), [progress,setProgress] = useState(0), [eta,setEta] = useState(0);
  const [error,setError] = useState<WindErrorCode|null>(null), [playError,setPlayError] = useState(false);
  const [over,setOver] = useState(false), [more,setMore] = useState(false), [strength,setStrength] = useState(40);
  const [playing,setPlaying] = useState(false), [position,setPosition] = useState(0);
  const resume = useRef<{time:number; play:boolean} | null>(null);
  useEffect(()=>()=>{ job.current?.abort(); },[]);
  useEffect(()=>()=>{ if(src) URL.revokeObjectURL(src); },[src]);
  useEffect(()=>()=>{ if(out) URL.revokeObjectURL(out); },[out]);
  const preview = !!info && info.duration > FREE_SECONDS;
  const duration = info ? Math.min(info.duration, FREE_SECONDS) : 0;
  const busy = stage !== 'idle';
  const ready = !!file && !busy && (!!info || error==='retry' || error==='cancelled');
  const note = error === 'empty' ? u.chooseFirst : error==='unsupported' ? u.unsupported : error==='no-audio' ? u.noAudio : error==='corrupt' ? u.corrupt : error==='cancelled' ? u.cancelledNote : u.retryFailed;
  function newJob(){ job.current?.abort(); const controller = new AbortController(); job.current = controller; return controller; }
  function cancel(){ job.current?.abort(); setStage('idle'); setError('cancelled'); }
  async function take(next: File){
    const c = newJob(); resume.current = null;
    setFile(next); setInfo(null); setSrc(''); setOut(''); setError(null); setStage('reading'); setProgress(0); setPosition(0); setPlaying(false); setPlayError(false); setMore(false); setStrength(40);
    try { const facts=await inspectClip(next,c.signal); if(c.signal.aborted) return; setInfo(facts); setSrc(URL.createObjectURL(next)); }
    catch(e){ if(!c.signal.aborted) setError((e as {code?:WindErrorCode}).code ?? 'corrupt'); }
    finally { if(!c.signal.aborted) setStage('idle'); }
  }
  async function start(){
    if(!file){setError('empty');choose.current?.focus();return;} if(!ready) return;
    if(!info){await take(file);return;}
    const c = newJob(), started=performance.now(); resume.current={time:Math.min(position,duration),play:false};
    setOut(''); setError(null); setPlayError(false); setStage('cleaning'); setPlaying(false); setProgress(0); setEta(0);
    try { const result=await processClip(file,strength/100,ratio=>{
      if(c.signal.aborted) return; setProgress(ratio); if(ratio>=1) setStage('packing');
      const elapsed=(performance.now()-started)/1000; setEta(elapsed>=2 && ratio>.04 && ratio<1 ? Math.ceil(elapsed*(1-ratio)/ratio):0);
    },c.signal,preview ? FREE_SECONDS : undefined);
    if(c.signal.aborted)return;
    setMode('cleaned'); setOut(URL.createObjectURL(new Blob([result.bytes.buffer as ArrayBuffer],{type:'video/mp4'})));
    }catch(e){if(!c.signal.aborted)setError((e as {code?:WindErrorCode}).code ?? 'retry');}
    finally{if(!c.signal.aborted)setStage('idle');}
  }
  function switchMode(next:'original'|'cleaned') { const v=player.current;if(next===mode || !v)return; resume.current={time:Math.min(v.currentTime,duration),play:!v.paused};setPlayError(false);setMode(next); }
  function play(v:HTMLVideoElement){if(v.currentTime>=duration-.04)v.currentTime=0;void v.play().catch(e=>{if(e.name!=='AbortError')setPlayError(true);});}
  const state=busy?'working':error?'error':out?'success':'idle';
  return <div className="tool tool-card capability-actions" id="tool" data-tool="wind-interview-cleanup" data-capability="wind-interview-cleanup" data-operation="clean" data-state={state}>
    <div className={'drop'+(file?' filled':'')+(over?' over':'')} onDragOver={e=>{e.preventDefault();setOver(true);}} onDragLeave={()=>setOver(false)} onDrop={e=>{e.preventDefault();setOver(false);const f=e.dataTransfer.files[0];if(f)void take(f);}}>
      <button type="button" className="choose" ref={choose} onClick={()=>picker.current?.click()}>{file?u.changeVideo:u.chooseVideo}</button>
      <input ref={picker} type="file" data-tool-input="video" tabIndex={-1} accept="video/*,.mov,.mp4" aria-label={u.chooseVideo} onChange={e=>{const next=e.target.files?.[0];e.target.value='';if(next)void take(next);}}/>
      {file?<div><strong className="file-name">{file.name}</strong>{info && <p className="file-meta">{fileFacts(file,info.duration)}</p>}</div>:<p className="formats">{u.formats}</p>}
    </div>
    {error && <p className="error" role="alert" data-error-kind={error} data-tool-output>{note}</p>}
    {info?.clipping && <p className="warn">{u.clippingWarn}</p>}
    {preview && <p className="small">{u.previewHint}</p>}
    <div className="action-row"><button type="button" className={file ? 'primary' : 'primary missing-input'} data-tool-primary data-jtbd-action="clean" aria-disabled={!!file && !ready} onClick={()=>void start()}>{busy?(stage==='reading'?u.reading:u.working):ready?(error?u.retry:preview?u.cleanPreview:u.removeWind):u.chooseFirst}</button>
      {file && !busy && <button className="text-btn" type="button" aria-expanded={more} onClick={()=>setMore(!more)}>{u.moreOptions}</button>}
      {busy && <button type="button" className="text-btn" onClick={cancel}>{u.cancel}</button>}
    </div>
    {more && !busy && <label className="strength"><span>{u.strength} <output>{strength}%</output></span><input type="range" data-tool-input="strength" min="0" max="100" value={strength} onChange={e=>{setStrength(Number(e.target.value));player.current?.pause();setOut('');}}/></label>}
    {busy && <div className="progress-block"><p role="status">{stage==='reading'?u.reading:stage==='packing'?u.packing:u.cleaning}{eta>0?' — '+eta+' '+u.secondsLeft:''}</p><progress aria-label={u.working} max={1} value={stage==='reading'?undefined:progress}/><ol className="steps">{([['reading',u.reading],['cleaning',u.cleaning],['packing',u.packing]] as const).map(([key,text],i)=><li key={key} data-state={stage===key?'now':i<['reading','cleaning','packing'].indexOf(stage)?'done':'wait'}>{text}</li>)}</ol></div>}
    {out && <div className="result" data-tool-output data-state="success"><video ref={player} playsInline src={mode==='cleaned'?out:src} onLoadedMetadata={e=>{const v=e.currentTarget,r=resume.current;resume.current=null;if(r){v.currentTime=Math.min(r.time,duration);if(r.play)play(v);}}} onTimeUpdate={e=>{const v=e.currentTarget;if(preview && v.currentTime>duration){v.pause();v.currentTime=duration;}setPosition(Math.min(duration,v.currentTime));}} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} />
      <div className="listen-panel"><p className="done" role="status">{preview?u.previewReady:u.doneNote}</p>
      <div className="hear" role="group" aria-label={u.compare}>{(['original','cleaned'] as const).map(v=><button type="button" key={v} aria-pressed={mode===v} onClick={()=>switchMode(v)}>{v==='original'?u.original:u.cleaned}</button>)}</div>
      <div className="player-row"><button type="button" className="play" aria-label={playing?u.pause:u.play} onClick={()=>{const v=player.current;if(v)v.paused?play(v):v.pause();}}>{playing?u.pause:u.play}</button><label><span>{u.seek} <output>{clock(position)} / {clock(duration)}</output></span><input type="range" min={0} max={duration} step="0.01" value={position} onChange={e=>{const t=Number(e.target.value);if(player.current)player.current.currentTime=t;setPosition(t);}}/></label></div>
      {playError && <p role="alert">{u.playbackUnsupported}</p>}
      {!preview && <a className="primary download" href={out} download={(file?.name.replace(/\.[^.]+$/,'') || 'video')+'-cleaned.mp4'}>{u.download}</a>}
      <p className="small">{u.windMayRemain}</p></div></div>}
  </div>;
}
