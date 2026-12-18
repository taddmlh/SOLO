// Run the first-pass board tracker on a video outside the browser and
// write a check export, optionally with a contact sheet of overlays.
// Needs ffmpeg. Hand tracking and audio stay in the app.
// Usage: node tools/scan.mjs clip.mp4 [--fps 10] [--left] [--out check.json] [--sheet sheet.jpg]
//        [--marks SOLO-check-clip.json]   (score against marks made in the app)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {scanVideo} from '../js/vision.js'
import {overlayPoint} from '../js/board.js'
import {frameIndex} from '../js/frames.js'
import {score,summary,frameStatus,STATUS} from '../js/validate.js'

const args=process.argv.slice(2)
const opt=(name,fallback)=>{const i=args.indexOf('--'+name);return i<0?fallback:args[i+1]}
const video=args[0]
if(!video||video.startsWith('--')){console.error('Usage: node tools/scan.mjs clip.mp4 [--fps 10] [--left] [--out check.json] [--sheet sheet.jpg] [--marks marks.json]');process.exit(1)}
const fps=Number(opt('fps',10)),dir=args.includes('--left')?1:0
const work=fs.mkdtempSync(path.join(os.tmpdir(),'solo-scan-'))
// --raw frames.rgba --rawfps 30 reuses frames already squashed to 600 x 450 RGBA.
const rawIn=opt('raw'),rawFps=Number(opt('rawfps',30)),raw=rawIn||path.join(work,'frames.rgba')
const size=600*450*4
try{
 // Squash to 600 x 450 exactly as the app's analysis canvas does.
 if(!rawIn){
  const decode=spawnSync('ffmpeg',['-v','error','-i',video,'-vf','fps='+fps+',scale=600:450:flags=area','-pix_fmt','rgba','-f','rawvideo',raw],{stdio:'inherit'})
  if(decode.status)throw Error('ffmpeg failed')
 }
 const fd=fs.openSync(raw,'r'),total=Math.floor(fs.fstatSync(fd).size/size),step=rawIn?rawFps/fps:1
 const n=Math.floor(total/step)
 const times=Array.from({length:n},(_,i)=>i/fps)
 const read=i=>{const b=Buffer.alloc(size);fs.readSync(fd,b,0,size,Math.min(total-1,Math.round(i*step))*size);return new Uint8ClampedArray(b.buffer,b.byteOffset,size)}
 const sample=async t=>read(Math.min(n-1,Math.round(t*fps)))
 const started=Date.now()
 let last=''
 const scan=await scanVideo(n/fps,dir,sample,(label,p)=>{const k=label+Math.round(p*100);if(k!==last){last=k;process.stderr.write('\r'+label+' '+Math.round(p*100)+'%   ')}},times)
 for(let i=0;i<n;i++)if(!scan.mixed.has(i))scan.track(i,read(i))
 scan.finish()
 process.stderr.write('\r'+' '.repeat(40)+'\r')
 const rows=times.map((_,i)=>{
  const r=Array(19).fill(null)
  if(scan.mixed.has(i))r[11]='fade'
  if(scan.maps[i])r[17]={...scan.maps[i],flip:dir}
  return r
 })
 const report={app:'SOLO',analysis:'offline board scan',video:{name:path.basename(video),duration:n/fps,frameTimes:false},direction:dir,times,rows,annotations:[]}
 const counts=summary(rows)
 console.log(path.basename(video)+' · '+n+' frames at '+fps+' fps · '+new Set(scan.shots).size+' shots · '+((Date.now()-started)/1000).toFixed(1)+' s')
 console.log(Object.keys(STATUS).filter(k=>counts[k]).map(k=>STATUS[k].label+' '+Math.round(100*counts[k]/n)+'%').join(' · '))
 const out=opt('out')
 if(out){fs.writeFileSync(out,JSON.stringify(report));console.log('Wrote '+out)}
 const marksFile=opt('marks')
 if(marksFile){
  const marks=JSON.parse(fs.readFileSync(marksFile,'utf8')).annotations
  const m=score(report,marks,frameIndex).metrics
  console.log('Scored '+marks.length+' marks (nearest sample at '+fps+' fps): '+JSON.stringify(m))
 }
 const sheet=opt('sheet')
 if(sheet){
  // Twelve evenly spaced frames, grid in its status colour, 4 x 3 tiles.
  const tiles=path.join(work,'tiles.rgba'),fdo=fs.openSync(tiles,'w')
  for(let k=0;k<12;k++){
   const i=Math.min(n-1,Math.round((k+.5)*n/12)),px=new Uint8ClampedArray(read(i)),row=rows[i],b=row[17]
   const colour=STATUS[frameStatus(row)].colour.match(/\w\w/g).map(h=>parseInt(h,16))
   const dot=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||x>598||y<0||y>448)return;for(const o of [0,1,600,601]){const j=4*(y*600+x+o);px[j]=colour[0];px[j+1]=colour[1];px[j+2]=colour[2]}}
   const line=(a,c)=>{const L=Math.max(1,Math.hypot(c[0]-a[0],c[1]-a[1]));for(let s=0;s<=L;s++)dot(a[0]+(c[0]-a[0])*s/L,a[1]+(c[1]-a[1])*s/L)}
   if(b?.wires?.length&&b.width){
    for(const x of b.wires.slice((b.first||1)-1))line(overlayPoint(b,x,0),overlayPoint(b,x,b.width))
    for(const h of [0,b.width])line(overlayPoint(b,b.heel,h),overlayPoint(b,b.nut,h))
   }
   for(let y=6;y<20;y++)for(let x=6;x<20;x++)dot(x,y)
   fs.writeSync(fdo,Buffer.from(px.buffer))
  }
  fs.closeSync(fdo)
  spawnSync('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','600x450','-i',tiles,'-vf','tile=4x3','-frames:v','1',sheet],{stdio:'inherit'})
  console.log('Wrote '+sheet)
 }
}finally{fs.rmSync(work,{recursive:true,force:true})}
