import {alignedPitch} from './block.js'
import {noteTrail} from './trail.js'
import {overlayPoint,handOnBoard} from './board.js'
import {wire,scanVideo,gridSource,edgeContact} from './vision.js'
import {reconstruct} from './movement.js'
import {videoTimeline,frameCentre,seekSample,movieIndex,frameTimes,frameTarget,noteTarget,frameIndex,stampNotes,noteSeekTime} from './frames.js'
import {silhouette,nutView,nutPositions,constrainNut,angled,upperLines,recoverRun} from './angled.js'
import {anchorTrack,markPhrases} from './phrases.js'
import {calibrateMotion,followWrist,wideNeck,stableNecks,constrainWide,roughHints} from './wide.js'
import {thumbBass,ringingGrip,bridgePitch,mapGrip,slideRegister,keyFit,joinStops,lines,shapeHints,scoreGrip,chooseGrip} from './shapes.js'
import {chords} from './chords.js'
import {STATUS,HAND,frameStatus,handStatus,nextWeak,wireSegment,segmentError,summary} from './validate.js'

const $=id=>document.getElementById(id),v=$('v'),board=$('board'),wave=$('wave'),ctx=board.getContext('2d'),w=wave.getContext('2d'),strings=[64,59,55,50,45,40],names='C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' '),name=m=>names[m%12]+(Math.floor(m/12)-1),clamp=(x,l,h)=>Math.max(l,Math.min(h,x)),time=t=>Math.floor(Math.round(t*100)/6000)+':'+((Math.round(t*100)%6000)/100).toFixed(2).padStart(5,'0')
let frameTrack=null,rawTrack=null,annotations=[],marking=false,pendingMark=[],markOpen=false
let data=[],events=[],history=[],A=null,B=null,editing=false,busy=false,demo=true,url,idx=-1,dirty=true
let concertMovie,embedded,pcm
function spectrum(s,k){
 const N=2048,r=new Float64Array(N),q=new Float64Array(N)
 for(let i=0;i<960;i++)r[i]=(s[k+i-480]||0)*(.5-.5*Math.cos(i*Math.PI/480))
 for(let i=1,j=0;i<N;i++){let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){let x=r[i];r[i]=r[j];r[j]=x}}
 for(let n=2;n<=N;n*=2){let c=Math.cos(-2*Math.PI/n),d=Math.sin(-2*Math.PI/n)
 for(let i=0;i<N;i+=n){let a=1,b=0;for(let j=i;j<i+n/2;j++){let h=j+n/2,x=a*r[h]-b*q[h],y=b*r[h]+a*q[h];r[h]=r[j]-x;q[h]=q[j]-y;r[j]+=x;q[j]+=y;let t=a*c-b*d;b=b*c+a*d;a=t}}}
 for(let i=0;i<1024;i++)r[i]=Math.hypot(r[i],q[i])
 return r
}
function spectral(s,k,low,side=null){
 let r=spectrum(s,k),N=2048,raw=[]
 if(side){
 let q=spectrum(side,k)
 for(let i=13;i<222;i++)if(r[i]>r[i-1]&&r[i]>=r[i+1]){
 let bin=i+.5*(r[i-1]-r[i+1])/(r[i-1]-2*r[i]+r[i+1])
 raw.push([bin*12000/N,r[i]])
 }
 raw.sort((a,b)=>b[1]-a[1]);raw.length=Math.min(12,raw.length)
 for(let i=0;i<1024;i++)r[i]*=.12+.88/(1+(q[i]/(.03+r[i])/.38)**3)
 }
 let best=0,f=0
 for(let i=Math.round(low*N/12000);i<222;i++)if(r[i]>r[i-1]&&r[i]>=r[i+1]){
 let p=i+.5*(r[i-1]-r[i+1])/(r[i-1]-2*r[i]+r[i+1]),score=r[i]
 for(let j=2;j<=4;j++){let z=Math.round(j*p);score+=Math.min(r[i]*2,Math.max(r[z-1],r[z],r[z+1]))*.85/Math.sqrt(j)}
 if(score>best){best=score;f=p*12000/N}}
 // Test lower fundamentals even when their first partial is missing.
 let alternatives=[]
 for(let div of [2,3,4]){
 let hz=f/div;if(hz<low)continue
 let peaks=[]
 for(let j=1;j<=9;j++){
 let z=Math.round(hz*j*N/12000)
 peaks.push(Math.max(...r.slice(z-2,z+3)))
 }
 let main=peaks[div-1],odd=peaks.filter((x,k)=>(k+1)%div&&x>main*.22).length
 if(odd>=2||peaks[0]>main*.32)alternatives.push([Math.round(hz),odd+Math.min(1,peaks[0]/main)])
 }
 let peaks=[]
 for(let i=12;i<715;i++)if(r[i]>r[i-1]&&r[i]>=r[i+1]&&r[i]>best*.035){
 let bin=i+.5*(r[i-1]-r[i+1])/(r[i-1]-2*r[i]+r[i+1])
 peaks.push([bin*12000/N,r[i]])
 }
 return [Math.round(f),Math.round(best*10),alternatives,peaks,raw]
}
// Sample the six string paths in the coordinate system of the fitted neck.
// Grow warm fingertip regions across adjacent clipped highlights.
function fingerMask(px,flip,F,D,K,Y,S,nut,index){
 const start=Math.max(1,Math.floor(index)-4),end=Math.min(22,start+12),mask=[]
 const skin=new Uint8Array(600*450),queue=[]
 let xl=Math.max(1,Math.floor(wire(F,D,nut,22-end)-25)),xr=Math.min(598,Math.ceil(wire(F,D,nut,23-start)+26))
 for(let x=xl;x<=xr;x++){
 let top=Math.round(Y+S*(x-300))
 for(let y=Math.max(1,top-8);y<Math.min(449,top+5*D+7);y++){
 let k=y*600+x,i=4*(y*600+(flip?599-x:x)),r=px[i],g=px[i+1],b=px[i+2]
 if(r>166&&r-g>17&&r-g<105&&g>b+5&&b>55){skin[k]=1;queue.push(k)}
 else if(r>228&&g>183&&b<=g+3&&r>=g)skin[k]=2
 }
 }
 for(let n=0;n<10&&queue.length;n++){
 let count=queue.length
 for(let a=0;a<count;a++)for(let j of [-1,1,-600,600]){
 let k=queue[a]+j
 if(skin[k]===2){skin[k]=1;queue.push(k)}
 }
 queue.splice(0,count)
 }
 for(let f=start;f<=end;f++)for(let s=0;s<6;s++){
 let covered=0,visible=0,total=0
 for(let a=0;a<11;a++)for(let b=-3;b<=3;b++){
 let x=wire(F,D,nut,22-f+.1+a*.078),r=(.39+(5-s)*.68+b*.095)*D-19
 let xx=Math.round(x+K*r),yy=Math.round(Y+S*(x-300)+19+r)
 if(xx<0||xx>=600||yy<0||yy>=450)continue
 let k=yy*600+xx,i=4*(yy*600+(flip?599-xx:xx))
 if(skin[k]===1)covered++
 else if(px[i]<190&&px[i+2]>=px[i+1]-9)visible++
 total++
 }
 mask.push(total<55?null:Math.round(100*(covered/total-.85*visible/total)))
 }
 return {start,mask}
}
function cell(d,s,f){
 if(!d?.[8]||f<d[4]||f>d[5])return null
 return d[8][(f-d[4])*6+s]??null
}
function paintCells(d,paint){
 if(!d?.[8])return
 for(let f=d[4];f<=d[5];f++)for(let s=0;s<6;s++){
 let value=cell(d,s,f)
 if(value>=28)paint(s,f,'rgba(255,162,84,'+(.16+value*.004)+')')
 }
}

function classicHand(px,flip,board){
 const {F,D,K,Y,S,nut,fit,score}=board
 let xs=[],h=Math.round(D*2.25)
 for(let x=F+Math.round(D*1.6);x<585;x++){
 let y=Math.round(Y+S*(x-300)+19)
 for(let r=-h;r<=h;r++){
 let xx=x+Math.round(K*r)
 if(xx<90||xx>=600||y+r<24||y+r>=420)continue
 const p=4*((y+r)*600+(flip?599-xx:xx)),red=px[p],green=px[p+1],blue=px[p+2]
 if(red>146&&red-green>15&&red-green<91&&green-blue>5&&blue>48&&green>85)xs.push(x)
 }
 }
 let hist=new Uint16Array(600)
 for(let x of xs)hist[x]++
 let mass=0,X=0
 for(let x=F+15;x<578;x++){
 let a=0;for(let j=-18;j<=18;j++)a+=hist[x+j]
 if(a>mass){mass=a;X=x}
 }
 let cluster=xs.filter(x=>Math.abs(x-X)<4*D)
 let fret=x=>{
 let l=0,r=22
 for(let n=0;n<12;n++){let k=(l+r)/2;if(wire(F,D,nut,k)<x)l=k;else r=k}
 return 22.5-(l+r)/2
 }
 // In the normalised neck view the index is the nut-side finger.
 // Trim the outermost skin pixels to ignore isolated glare and the side of the palm.
 if(cluster.length<34)return null
 let edge=cluster[Math.floor(cluster.length*.85)]
 let index=clamp(fret(edge),1,19)
 return {F,D,K,Y,S,index,nut,fit,score,...fingerMask(px,flip,F,D,K,Y,S,nut,index)}
}
// Compare the picking area in neck-relative coordinates. Motion supports
// an attack but no motion alone cannot rule out a hammer-on or pull-off.
function pickingPatch(pixels,flip,g){
 let patch=[]
 for(let s=0;s<6;s++)for(let k=0;k<18;k++){
 let x=g.F-g.D*(5+k*.28),y=g.Y+g.S*(x-300)+g.D*(.35+s*.81)
 let xx=Math.round(x),yy=Math.round(y)
 if(xx<2||xx>597||yy<2||yy>447)return null
 let sum=0
 for(let r=-2;r<=2;r++)for(let c=-2;c<=2;c++){
 let i=((yy+r)*600+(flip?599-xx:xx)+c)*4
 sum+=pixels[i+1]
 }
 patch.push(sum/25)
 }
 return patch
}
function resolveBassConflicts(rows,frames,offset){
 const pitch=f=>69+12*Math.log2(f/440)-offset
 for(let i=2;i<rows.length-2;i++){
 let [m,p,z,f,lo,hi,,geo,mask,motion]=rows[i]
 if(!m||!mask||m<lo+40||m>hi+45)continue
 let bass=cell(rows[i],m<=hi+40?5:4,m-(m<=hi+40?40:45))
 if(bass==null||bass>=32)continue
 // Require an established treble note both before and after a short dropout.
 let L=i-1,R=i+1
 while(L>=0&&i-L<=10&&rows[L][0]<m+17)L--
 while(R<rows.length&&R-i<=10&&Math.abs(rows[R][0]-rows[L]?.[0])>1)R++
 if(L<0||R>=rows.length||R-L>12||Math.abs(rows[L][0]-rows[R][0])>1||rows[L][0]<m+17||rows[R][0]<m+17)continue
 let root=rows[L][0],s=strings.findIndex(o=>root-o>=lo&&root-o<=hi)
 if(s<0||s>2||cell(rows[i],s,root-strings[s])<35)continue
 let hz=440*2**((root+offset-69)/12)
 let local=frames[i][3],peak=local.filter(([q])=>Math.abs(12*Math.log2(q/(2*hz)))<1.6).sort((a,b)=>b[1]-a[1])[0]
 if(!peak)continue
 let mag=(a,h)=>Math.max(0,...a.filter(([q])=>Math.abs(q-h)<Math.max(13,h*.012)).map(v=>v[1]))
 let before=frames.slice(Math.max(0,i-6),i).map(a=>mag(a[3],f))
 let bassLevel=mag(local,f),attack=bassLevel>Math.max(...before)*1.65&&mag(local,2*f)>bassLevel*.45
 let related=mag(local,peak[0]*1.5)+mag(local,peak[0]*2)+mag(local,peak[0]/2)
 if(attack||peak[1]<bassLevel*1.15||related<peak[1]*.11)continue
 if(motion!=null&&motion>30&&bassLevel>peak[1]*.48)continue
 rows[i][0]=root;rows[i][3]=peak[0]/2;rows[i][10]=true
 }
 return rows
}

// Extract a self-contained audio track from ordinary QuickTime / MP4 files.
async function audioTrack(file){
 const {track:select,tracks,top,bytes,v,children,find,u,read64}=await movieIndex(file)
 const audio=select('soun')
 if(!audio)throw Error('No audio track')
 let tab=find(find(find(audio,'mdia'),'minf'),'stbl'),sizes=find(tab,'stsz'),map=find(tab,'stsc'),offsets=find(tab,'stco')||find(tab,'co64')
 if(!sizes||!map||!offsets||!u(offsets.b+4))throw Error('Unsupported track layout')
 let fixed=u(sizes.b+4),count=u(sizes.b+8),chunks=u(offsets.b+4),wide=offsets.tag==='co64'
 if(count>6000000||chunks>200000)throw Error('Too many audio chunks')
 for(let t of tracks)if(t!==audio)bytes.set([102,114,101,101],t.p+4)
 let type=Uint8Array.from([0,0,0,24,102,116,121,112,77,52,65,32,0,0,0,0,77,52,65,32,105,115,111,109])
 let mdat=Uint8Array.from([0,0,0,0,109,100,97,116]),parts=[],total=0,entry=0,index=0
 for(let i=0;i<chunks;i++){
 let p=offsets.b+8+i*(wide?8:4),src=wide?read64(v,p):u(p)
 while(entry+1<u(map.b+4)&&u(map.b+8+(entry+1)*12)<=i+1)entry++
 let n=u(map.b+12+entry*12),length=0
 if(n+index>count)throw Error('Invalid sample table')
 for(let j=0;j<n;j++,index++)length+=fixed||u(sizes.b+12+4*index)
 if(src+length>file.size||total+length>500000000)throw Error('Invalid audio size')
 let dst=type.length+bytes.length+8+total
 if(wide)v.setUint32(p,0)
 v.setUint32(p+(wide?4:0),dst)
 parts.push(file.slice(src,src+length));total+=length
 }
 if(!total||count!==index)throw Error('Incomplete audio track')
 new DataView(mdat.buffer).setUint32(0,total+8)
 const payload=new Blob(parts)
 const track={blob:new Blob([type,bytes,mdat,...parts],{type:'audio/mp4'}),payload,trim:0}
 try{
  const config=normalizeAAC(bytes,find(tab,'stsd'),children)
  if(config){
   track.blob=new Blob([type,bytes,mdat,...parts],{type:'audio/mp4'})
   track.adts=async()=>adtsSource(new Uint8Array(await payload.arrayBuffer()),config,i=>fixed||u(sizes.b+12+4*i),count)
   const edits=find(audio,'edts'),elst=edits&&find(edits,'elst'),mdhd=find(find(audio,'mdia'),'mdhd')
   if(elst&&mdhd&&!bytes[elst.b]&&u(elst.b+4)){
    const scale=u(mdhd.b+(bytes[mdhd.b]?20:12))
    const movie=find(top,'mvhd'),movieScale=u(movie.b+(bytes[movie.b]?20:12))
    const empty=v.getInt32(elst.b+12)===-1&&u(elst.b+4)>1
    const trim=empty?v.getInt32(elst.b+24)/scale-u(elst.b+8)/movieScale:v.getInt32(elst.b+12)/scale
    if(trim>0&&trim<1)track.trim=trim
   }
  }
 }catch{} // Keep the extracted track for other codecs.
 return track
}
async function fingerprint(payload){
 let b=new Uint8Array(await payload.arrayBuffer()),h=2166136261,g=5381
 for(let x of b){h=Math.imul(h^x,16777619);g=Math.imul(g,33)^x}
 return [b.length,h>>>0,g>>>0].join('-')
}
const sourceAudio='797566-2315378529-3723846589'
function originalSamples(){
 const b=atob(pcm),s=new Float32Array(b.length/2)
 for(let i=0;i<s.length;i++)s[i]=((b.charCodeAt(2*i)|b.charCodeAt(2*i+1)<<8)<<16>>16)/32768
 return s
}
let dataWasConcert=false
async function readSamples(file,calibrate=false){
 if(demo&&!second)return originalSamples()
 $('status').textContent='Reading audio track…'
 let track
 try{
 track=await audioTrack(file)
 if(pcm&&track.payload.size===797566&&await fingerprint(track.payload)===sourceAudio){
 if(calibrate)$('tune').value=40
 $('status').textContent='Using verified recording audio…'
 return originalSamples()
 }
 }catch(e){if(e.message==='No audio track')throw Error('No audio track found. Choose a recording with sound.')}
 return decodeTrack(file,track,!demo&&$('band').selectedIndex===0)
}
// QuickTime v1 stores AAC configuration under wave/esds. Rebuild the
// sample description as ISO mp4a v0 without shifting other table offsets.
function normalizeAAC(bytes,stsd,children){
 if(!stsd)return null
 const v=new DataView(bytes.buffer),p=stsd.b+8
 if(v.getUint32(stsd.b+4)!==1||p+36>stsd.end||v.getUint32(p+4)!==0x6d703461)return null
 const version=v.getUint16(p+16)
 if(version>1)return null
 const boxes=children({b:p+(version?52:36),end:p+v.getUint32(p)})
 const wave=boxes.find(x=>x.tag==='wave')
 const esds=(wave?children(wave):boxes).find(x=>x.tag==='esds')
 if(!esds||esds.end>stsd.end)return null
 let config
 for(let i=esds.b+4;i+3<esds.end;i++){
  if(bytes[i]!==5)continue
  let j=i+1,n=0
  while(j<esds.end&&j<=i+4){let b=bytes[j++];n=n*128+(b&127);if(!(b&128))break}
  if(n<2||j+n>esds.end)continue
  let word=v.getUint16(j),profile=word>>11,rateIndex=(word>>7)&15,channels=(word>>3)&15
  if(profile===2&&rateIndex<13&&[1,2].includes(channels)){
   config={rateIndex,channels};break
  }
 }
 if(!config)return null
 if(version||wave){
  const descriptor=bytes.slice(esds.p,esds.end),end=p+36+descriptor.length
  if(stsd.end-end>=8){
   v.setUint32(p,end-p);v.setUint16(p+16,0);v.setUint32(p+28,0)
   bytes.set(descriptor,p+36);bytes.fill(0,end,stsd.end)
   v.setUint32(stsd.p,end-stsd.p);v.setUint32(end,stsd.end-end);v.setUint32(end+4,0x66726565)
  }
 }
 return config
}

// Provide a second AAC container for decoders that reject the movie index.
function adtsSource(payload,config,sizes,count){
 const {rateIndex:r,channels:c}=config
 if(count>50000)throw Error('AAC track too long for fallback')
 const out=new Uint8Array(payload.length+7*count)
 let pos=0
 for(let i=0;i<count;i++){
  const len=sizes(i)+7,at=pos+i*7
  if(len>8191||len<8||pos+len-7>payload.length)throw Error('Invalid AAC frame')
  out.set([255,241,64|(r<<2),(c<<6)|(len>>11),(len>>3)&255,((len&7)<<5)|31,252],at)
  out.set(payload.subarray(pos,pos+len-7),at+7);pos+=len-7
 }
 return out.buffer
}

async function decodeSound(file,track){
 const errors=[]
 const sources=[]
 if(track)sources.push(['M4A',()=>track.blob.arrayBuffer()])
 if(track?.adts)sources.push(['AAC',track.adts])
 if(!track||file.size<=96000000)sources.push(['File',()=>file.arrayBuffer()])
 for(const [label,read] of sources){
  try{
   const bytes=await read()
   const C=window.OfflineAudioContext||window.webkitOfflineAudioContext
   const ctx=new C(2,1,44100)
   const buffer=await deadline(new Promise((ok,fail)=>{
    const promise=ctx.decodeAudioData(bytes,ok,fail)
    promise?.then(ok,fail)
   }),12000,'Decoder timeout')
   if(!buffer?.length)throw Error('Empty soundtrack')
   return label==='AAC'?trimAAC(buffer,track.trim):buffer
  }catch(e){errors.push(label+' '+(e?.name==='Error'?e.message:e?.name||'failed'))}
 }
 throw Error('Audio could not be read ('+errors.join(', ')+'). Try importing the original study from Studies or export as H.264 MP4 with AAC.')
}
function trimAAC(buffer,seconds){
 const skip=Math.round(seconds*buffer.sampleRate)
 if(!skip||skip>=buffer.length)return buffer
 return {length:buffer.length-skip,sampleRate:buffer.sampleRate,numberOfChannels:buffer.numberOfChannels,
  getChannelData:i=>buffer.getChannelData(i).subarray(skip)}
}

// Windowed sinc resampler. Avoid a second OfflineAudioContext and a full
// render on iPad. Precompute fractional phases for 44.1 and 48 kHz audio.
function analyseSamples(buffer,band){
 const ratio=buffer.sampleRate/12000,n=Math.ceil(buffer.length/ratio)
 const l=buffer.getChannelData(0),r=buffer.numberOfChannels>1?buffer.getChannelData(1):null
 const mono=new Float32Array(n),side=band&&r?new Float32Array(n):null
 const cutoff=Math.min(1,.9/ratio),kernels=[]
 for(let i=0;i<n;i++){
  const t=i*ratio,base=Math.floor(t),phase=Math.round((t-base)*1024)
  let k=kernels[phase]
  if(!k){
   k=kernels[phase]=new Float32Array(32)
   let sum=0
   for(let j=0;j<32;j++){
    let x=j-15-phase/1024
    sum+=k[j]=(x?Math.sin(Math.PI*cutoff*x)/(Math.PI*x):cutoff)*(.5+.5*Math.cos(Math.PI*x/16))
   }
   for(let j=0;j<32;j++)k[j]/=sum
  }
  let a=0,b=0
  for(let j=Math.max(0,15-base),end=Math.min(32,l.length+15-base);j<end;j++){
   a+=l[base-15+j]*k[j]
   if(r)b+=r[base-15+j]*k[j]
  }
  mono[i]=r?(a+b)*.5:a
  if(side)side[i]=(a-b)*.5
 }
 if(side)mono.side=side
 return mono
}
async function decodeTrack(file,track,band=false){
 $('status').textContent='Decoding audio…'
 const sound=await decodeSound(file,track)
 $('status').textContent='Preparing analysis samples…'
 return analyseSamples(sound,band)
}
// A lock needs repeated, consistent observations from a single shot.
// Only the position is propagated. Screen geometry and finger contacts stay local.
let views=[],audioMode='',shotAt=[]
function classify(hands,shots,mode,mixed,samples){
 let ranges=[]
 for(let i=0,j;i<shots.length;i=j){
 j=i+1;while(j<shots.length&&shots[j]===shots[i])j++
 let h=hands.slice(i,j).filter(x=>x&&x.score>=5&&x.fit>=145&&x.D>=5&&Number.isFinite(x.index))
 let locks=mode.slice(i,j).filter(x=>x==='seen').length
 let median=h.map(x=>x.D).sort((x,y)=>x-y)[h.length>>1]
 let angle=h.filter(x=>Math.abs(x.S)>.48).length
 let label=mixed.has(i)?'Cross-fade':locks>=2?'Close-up':h.length<Math.max(2,(j-i)*.12)?'Obscured':angle>h.length*.6?'Side angle':median<8?'Long shot':'Partial neck'
 ranges.push([i?samples[i]:0,label])
 }
 return ranges
}
function indexShots(rows){
 if(!views?.length)views=[[0,rows.some(r=>r[11]==='seen')?'Close-up':'Unclassified']]
 let k=0
 shotAt=rows.map((r,i)=>{
 while(k+1<views.length&&views[k+1][0]<=i*.03+1e-6)k++
 if(!r[18]&&views[k][1]==='Cross-fade'&&r[4]!=null){
 let lo=i?rows[i-1][4]??r[4]:r[4]
 r[2]=lo+1.5;r[4]=lo;r[5]=lo+3;r[7]=r[8]=r[9]=r[12]=null;r[11]='fade'
 }
 return k
 })
 const totals=views.map(()=>[0,0])
 let shot=0
 ;(frameTrack?.rows??rows).forEach((r,i)=>{
  const time=frameTrack?.times[i]??i*.03
  while(shot+1<views.length&&views[shot+1][0]<=time)shot++
  totals[shot][0]++;if(gridSource(r)!=='Unmapped')totals[shot][1]++
 })
 $('shots').innerHTML=views.map(([t,label],i)=>'<option value="'+i+'">'+(i+1)+' · '+stamp(t)+' · '+label+' · grid '+Math.round(100*totals[i][1]/Math.max(1,totals[i][0]))+'%</option>').join('')
 $('shots').disabled=views.length<2
}
$('shots').onchange=()=>{if(!busy&&views[$('shots').selectedIndex]){v.pause();v.currentTime=views[$('shots').selectedIndex][0]+.002}}
function shotStatus(d,t){
 let i=frameTrack?Math.max(0,views.findLastIndex(view=>view[0]<=t)):shotAt[Math.floor(t/.03+1e-7)]??0
 if(!views[i])return
 
 $('refCamera').textContent=(i+1)+' / '+views.length+' · '+(d?.[15]?.outline||d?.[17]?.outline?'Neck silhouette':d?.[17]||d?.[15]?.maple?'Mapped fretboard':d?.[15]?.head?'Nut close-up':d?.[15]?.angled?'Angled neck':d?.[15]?'Wide neck':views[i][1])
 let m=d?.[11]
 const grid=gridSource(d)
 $('refBoard').textContent=(frameTrack?(frameTrack.estimated?'Estimated timing · ':'Frame · '):'Sampled · ')+grid+(grid==='Tracked'?' · '+time(d[17].reference):'')
 const movement=d?.[18]
 $('refMovement').textContent=movement?[movement.raw==null?'—':Number(movement.raw).toFixed(1),'→',movement.position??'—',movement.cue].join(' '):'—'
 $('refConfidence').textContent=movement?(movement.position==null?'No lock':movement.observed?(m==='seen'?'Close-up':'Visual estimate'):'Inferred · motion'):d?.[17]?.profileFit?'Guitar match · '+d[17].profileFit+' samples':d?.[17]?.fromHeel?(m==='review'?'Neck joint · reviewed range':'Board only'):d?.[17]?.hand!=null?'Thumb + hand shadow':d?.[17]?.inlays&&m==='review'?'Inlays · reviewed range':d?.[17]?'Board only':d?.[15]?.support?('Estimated · '+d[15].support+' grid samples'):m==='position'?'Held between observations':m==='nut'?'Nut + wires · estimate':d?.[15]?.outline?'Hand · approximate':d?.[15]?.angled?'Fret wires · approximate':d?.[15]?.zoom?'Wrist · zoom estimate':d?.[15]?.age?'Wrist · motion':d?.[15]?.arm?'Wrist · approximate':d?.[15]?'Wide · approximate':events[idx]?.window!=null?(events[idx].shape?'Inferred · shape':'Inferred · phrase'):m==='seen'||m==='review'?'High · close-up':m==='wide'?'Moderate · estimate':m==='audio'||!d?'No lock':'Low · inferred'
 $('refAudio').textContent=audioMode
}
// Detect gradual transitions by comparing both ends of a sliding window.
// A dissolve changes many pixels progressively along a common trajectory.
function leadPath(frames,low){
 let levels=frames.map(x=>x[1]).sort((a,b)=>a-b)
 let gate=Math.max(1,levels[Math.floor(levels.length*.94)]*.18),history=[],prev=[[0,0]]
 let floors=new Float64Array(128)
 const midi=f=>69+12*Math.log2(f/440)
 for(let i=0;i<frames.length;i++){
 if(i%24===0){
 floors.fill(0)
 let l=Math.max(0,i-65),r=Math.min(frames.length,i+65)
 for(let k=l;k<r;k++)for(let [f,a] of frames[k][3])floors[Math.round(midi(f))]+=a/(r-l)
 }
 let peaks=frames[i][3],opts=[[0,0,0]]
 for(let [f,a] of peaks){
 if(f<low||f>1300)continue
 let m=midi(f),value=a-.42*floors[Math.round(m)]
 for(let n=2;n<=5;n++){
 let h=0
 for(let [g,b] of peaks)if(Math.abs(g-n*f)<Math.max(12,g*.013))h=Math.max(h,b)
 value+=Math.min(.24*a,h)*2/Math.sqrt(n-1)
 }
 let score=value*10/gate*(f<245?.42:f<335?.78:1)
 if(score>.12)opts.push([m,Math.log(score),f])
 }
 opts=[opts[0],...opts.slice(1).sort((a,b)=>b[1]-a[1]).slice(0,6)]
 let back=[]
 prev=opts.map(([m,v])=>{
 let best=-Infinity,at=0
 prev.forEach(([o,s],k)=>{
 let c=s-(o===m?0:!m?1.4:!o?2:Math.min(2.6,Math.abs(o-m)*.65))
 if(c>best){best=c;at=k}
 })
 back.push(at);return [m,v+best]
 })
 history.push([opts,back])
 }
 let z=prev.reduce((best,x,i)=>x[1]>prev[best][1]?i:best,0)
 for(let i=frames.length-1;i>=0;i--){
 let [opts,back]=history[i];frames[i][0]=opts[z][2];z=back[z]
 }
 followSustain(frames,gate)
}
// The strict path alone can start a note. Look in the original mix only
// while a confirmed pitch has a plausible, continuous successor.
function followSustain(frames,gate){
 const delta=(a,b)=>12*Math.log2(a/b)
 for(let i=5;i<frames.length;){
 if(frames[i][0]||!frames[i-1][0]){i++;continue}
 let end=i+1
 while(end<frames.length&&!frames[end][0])end++
 let anchor=frames[i-1][0],seed=frames.slice(i-4,i)
 if(seed.some(f=>!f[0]||Math.abs(delta(f[0],anchor))>.8)){i=end;continue}
 let last=anchor,slope=0,path=[],quiet=0,basePower=0
 for(let f of seed){
 let a=(f[4]?.length?f[4]:f[3]).find(([hz])=>Math.abs(delta(hz,f[0]))<.32)
 basePower=Math.max(basePower,a?.[1]*10||0)
 }
 let floor=Math.max(gate*.105,basePower*.042)
 for(let j=i;j<end&&j<i+150;j++){
 let f=frames[j],raw=f[4]?.length?f[4]:f[3],pick=null,best=-Infinity
 for(let [hz,a] of raw){
 let step=delta(hz,last),power=a*10
 if(Math.abs(step)>.92||Math.abs(delta(hz,anchor))>3.2||power<floor*.48)continue
 let harmonics=raw.some(([g,q])=>q>a*.065&&[2,3,4].some(n=>Math.abs(g-n*hz)<Math.max(10,g*.01)))
 let score=Math.log(power/floor)-1.3*Math.abs(step-slope)+.28*harmonics
 if(score>best){pick={hz,power,harmonics};best=score}
 }
 if(!pick||pick.power<floor){
 if(++quiet>=3)break
 path.push(null);continue
 }
 if(quiet&&Math.abs(delta(pick.hz,last))>.52)break
 if(path.length>=3&&pick.power>basePower*.85&&path.at(-1)&&pick.power>path.at(-1).power*3.6)break
 quiet=0;slope=.4*slope+.6*delta(pick.hz,last);last=pick.hz;path.push(pick)
 }
 while(path.length&&!path.at(-1))path.pop()
 let valid=path.filter(Boolean)
 if(valid.length>=3&&valid.length>=path.length*.78){
 let offsets=valid.map(x=>delta(x.hz,anchor)),span=Math.max(...offsets)-Math.min(...offsets)
 let ramp=false
 for(let n=4;n<Math.min(30,offsets.length);n++){
 let a=offsets.slice(n-4,n+1)
 if(a[4]-a[0]>.31&&a[4]>.26&&a.slice(1).every((x,z)=>x>=a[z]-.045)&&a.slice(1).filter((x,z)=>x>a[z]+.04).length>=3){ramp=true;break}
 }
 let priorPitch=frames.slice(Math.max(0,i-16),i).map(x=>x[0])
 let swings=0
 for(let n=1;n+1<priorPitch.length;n++)if(priorPitch[n]>priorPitch[n-1]&&priorPitch[n]>=priorPitch[n+1])swings++
 let vibrating=swings>=2&&Math.min(...priorPitch)>anchor*.955&&Math.max(...priorPitch)/Math.min(...priorPitch)>1.018
 let expressive=ramp||vibrating&&span>.25
 let supported=valid.filter(x=>x.harmonics||x.power>gate*.42).length
 let limit=expressive&&supported>=3?Math.min(path.length,ramp?105:42):Math.min(path.length,supported>=3?6:2)
 // A rolling loss of energy or stereo support ends the hold even when
 // another instrument continues at almost the same frequency.
 for(let n=5;n<limit;n++){
 let nearby=path.slice(n-5,n+1)
 let energy=nearby.map(x=>x?.power||0).sort((a,b)=>a-b)[2]
 let centered=nearby.filter((x,j)=>x&&frames[i+n-5+j][3].some(([hz,a])=>Math.abs(hz/x.hz-1)<.016&&a*10>x.power*.52)).length
 if(energy<gate*.385||centered<2&&n>(ramp?18:7)){limit=n-3;break}
 }
 if(!ramp&&limit>9){
 for(let n=9;n<limit;n++){
 let win=path.slice(n-9,n+1).filter(Boolean).map(x=>x.hz)
 if(Math.max(...win)/Math.min(...win)<1.011){limit=n-4;break}
 }
 }
 if(limit<3){i=end;continue}
 let prior=anchor
 for(let k=0;k<limit;k++){
 let x=path[k],row=frames[i+k]
 if(!x){
 let next=k+1;while(next<limit&&!path[next])next++
 if(next===limit)break
 prior+=(path[next].hz-prior)/(next-k+1)
 }else prior=x.hz
 row[0]=prior;row.sustain=x?'follow':'bridge'
 }
 }
 i=end
 }
}
function planPositions(hands,shots){
 const sizes=hands.filter(h=>h?.D&&h.score>=6).map(h=>h.D).sort((a,b)=>a-b)
 const minimum=Math.max(7.5,(sizes[Math.floor(sizes.length*.85)]||0)*.76)
 const clear=hands.map(h=>!!(h&&h.mask&&Number.isFinite(h.index)&&h.D>=minimum&&h.fit>=220&&h.score>=6))
 const stable=hands.map((h,i)=>{
 if(!clear[i])return null
 let votes=[]
 for(let j=Math.max(0,i-2);j<=Math.min(i+2,hands.length-1);j++){
 if(!clear[j]||shots[i]!==shots[j]||Math.abs(hands[j].D/h.D-1)>.18)continue
 if(Math.abs(hands[j].index-h.index)<=1.35)votes.push(hands[j].index)
 }
 if(votes.length<3)return null
 votes.sort((a,b)=>a-b)
 return votes[votes.length>>1]
 })
 let track=[],mode=[],first=stable.findIndex(x=>x!=null),last=null
 if(first<0)return {track:hands.map(()=>null),mode:hands.map(()=>'audio')}
 for(let i=first;i<hands.length;i++){
 let x=stable[i]
 if(x!=null){
 if(last==null||shots[i]!==shots[i-1]||mode[i-1]!=='seen'||Math.abs(x-last)>.81)last=clamp(Math.round(x),1,19)
 mode[i]='seen'
 }else mode[i]='held'
 track[i]=last
 }
 for(let i=first-1;i>=0;i--){track[i]=track[first];mode[i]='early'}
 return {track,mode}
}

// Infer the best-fitting five-note pattern from runs, limiting the weight of long sustains.
let pattern=null,pins=[]
function fitPattern(rows){
 let w=Array(12).fill(0),total=0
 for(let i=0,j;i<rows.length;i=j){
 let m=rows[i][0];j=i+1
 while(j<rows.length&&rows[j][0]===m)j++
 if(!m||j-i<3)continue
 let a=Math.min(12,j-i);w[m%12]+=a;total+=a
 }
 if(total<60)return null
 let ranked=w.map((_,root)=>{
 let pcs=[0,3,5,7,10].map(n=>(root+n)%12)
 return {root,pcs,fit:pcs.reduce((s,k)=>s+w[k],0)/total}
 }).sort((a,b)=>b.fit-a.fit)
 let p=ranked[0]
 return p.fit>=.68&&p.fit-ranked[1].fit>.035&&p.pcs.every(k=>w[k]>=.025*total)?p:null
}
function displayPattern(value){
 pattern=value
 $('scaleName').textContent=pattern?names[pattern.root]+' '+(pattern.quality||'minor pentatonic')+' · '+Math.round(pattern.fit*100)+'% fit':'Scale uncertain'
 $('scaleDots').disabled=!pattern
}
async function analyse(blob,calibrate=false,stem=null){
 let prevPixels,prevRaw,hands=[],rough=[]
 let dir=$('direction').selectedIndex,can=document.createElement('canvas');can.width=600;can.height=450;let g=can.getContext('2d',{willReadFrequently:true})
 const timeline=dir===2?[]:videoTimeline(timestamps,v.duration)
 async function sample(t){
 const centre=frameCentre(timeline,frameIndex(timeline,t),v.duration)
 await seekSample(v,centre,timestamps)
 g.drawImage(v,0,0,600,450)
 return g.getImageData(0,0,600,450).data
 }
 const {samples,shots,mixed,classic,other,grids,maps,track:trackBoard,finish:finishBoards}=await scanVideo(v.duration,dir,sample,
  (label,n)=>$('status').textContent=label+' · '+Math.round(n*100)+'%',timeline,v.videoHeight>v.videoWidth)
 // Raw detector output for validation. Kept in memory only, never saved.
 rawTrack=samples.map((_,i)=>({classic:classic[i],grid:grids[i],glints:other[i].glints,short:other[i].short,inlays:other[i].inlays,angle:other[i].angle,nut:other[i].nut,outline:other[i].outline}))
 // Re-read pixels only after the entire instrument track has been resolved.
 // Keep geometry and small hand estimates, never the decoded movie in RAM.
 for(let i=0;i<samples.length;i++){
  if(mixed.has(i)){
   hands.push(null);rough.push(null);prevRaw=prevPixels=null
   continue
  }
  // Octave grids already have a direct hand observation from the same pixels.
  if(maps[i]?.block){
   hands.push(null);rough.push(null);prevRaw=prevPixels=null
   continue
  }
  const pixels=await sample(samples[i])
  trackBoard(i,pixels)
  // A grid rejected by the wire check must not place the hand either.
  const grid=maps[i]?.motion||!maps[i]?null:grids[i]
  const contact=edgeContact(maps[i],pixels,dir)
  if(contact!=null)maps[i]={...maps[i],contact}
  const continuous=i>0&&shots[i]===shots[i-1]&&!mixed.has(i-1)
  const prior=continuous?hands.at(-1):null
  const fit=!grid&&!maps[i]?.motion&&classic[i]?classicHand(pixels,dir,classic[i]):null
 if(fit){
 fit.patch=pickingPatch(pixels,dir,fit)
 if(fit.patch&&prior?.patch)fit.motion=Math.round(fit.patch.slice(0,36).reduce((a,b,j)=>a+Math.abs(b-prior.patch[j]),0)/36)
 }
 hands.push(fit)
 const candidate=other[i]
 const raw=grid?handOnBoard(pixels,dir,grid):fit?.fit>=145?null:
  nutView(pixels,dir,candidate.nut)??angled(pixels,dir,candidate.angle)??
  silhouette(pixels,dir,candidate.outline)??wideNeck(pixels,dir,candidate.bands)
 // A single false wrist must never seed a long motion track.
 const priorWide=rough.at(-1)
 const confirmed=continuous&&raw?.arm&&prevRaw?.arm&&Math.abs(raw.hand-prevRaw.hand)<30&&Math.abs(raw.m-prevRaw.m)<.15
 const nextWide=!grid&&!raw?.outline&&!raw?.head&&!raw?.angled&&continuous&&priorWide?.confirmed&&!(fit?.fit>=145)?followWrist(prevPixels,pixels,priorWide,raw,dir):raw
 if(nextWide?.arm)nextWide.confirmed=!!(confirmed||nextWide.age)
 rough.push(nextWide)
 prevRaw=raw
 prevPixels=pixels
 $('status').textContent='Tracking boards and hands '+Math.round((i+1)/samples.length*100)+'%'
 }
 v.onseeked=null
 finishBoards()
 // Smooth visual observations independently of pitch. Only bridge short gaps.
 // Reject a temporary pickup lock when wire spacing collapses then recovers.
 for(let i=1;i<hands.length;i++){
 let a=hands[i-1],b=hands[i]
 if(!a||!b||b.D>=.86*a.D)continue
 for(let j=i+1;j<Math.min(i+9,hands.length);j++){
 let c=hands[j]
 if(shots[j]!==shots[i-1])break
 if(!c||Math.abs(c.D-a.D)>.12*a.D||Math.abs(c.index-a.index)>1.7)continue
 for(let k=i;k<j;k++)hands[k]={...a,mask:null,F:a.F+(c.F-a.F)*(k-i+1)/(j-i+1),Y:a.Y+(c.Y-a.Y)*(k-i+1)/(j-i+1),index:a.index+(c.index-a.index)*(k-i+1)/(j-i+1)}
 i=j;break
 }
 }
 // A dissolve is classified after sampling. Discard any flow that
 // started on its far side, including the contributing first frame.
 rough=rough.map((w,i)=>w?.age&&shots[i-w.age]!==shots[i]?null:w)
 rough=calibrateMotion(rough,shots,mixed)
 const wide=stableNecks(rough,shots,mixed),hints=roughHints(rough,wide,shots,mixed)
 const nearNut=nutPositions(wide,shots,mixed)
 const {track,mode}=planPositions(hands,shots)
 views=classify(hands,shots,mode,mixed,samples)
 $('status').textContent='Preparing soundtrack'

 let s=stem||await deadline(readSamples(blob,calibrate),45000,'Timed out reading the soundtrack. Try a shorter video.'),frames=[],low=+$('cut').value
 if(!stem)await analyseMix(s)
 let full=!demo&&!stem&&$('band').selectedIndex===0
 audioMode=full?(s.side?'Band · stereo':'Band · mono'):'Solo'
 $('status').textContent='Audio evidence · '+audioMode
 for(let k=0;k<s.length;k+=360){frames.push(spectral(s,k,low,full?s.side:null));if(frames.length%150===0)await new Promise(r=>setTimeout(r,0))}
 let offset=+$('tune').value/100,threshold=frames.reduce((v,x)=>Math.max(v,x[1]),0)*.045
 // An attack can briefly emphasise the second harmonic. Require a lower
 // partial series, a contiguous octave neighbour and a stable hand window.
 let pitchOf=f=>f?Math.round(69+12*Math.log2(f/440)-offset):0
 if(full){
 leadPath(frames,low);threshold=0
 for(let n=2;n+2<frames.length;n++){
 let root=frames[n-2][0],after=frames[n+1][0]
 if(!root||!after||Math.abs(root/after-1)>.015)continue
 let pair=frames.slice(n-1,n+1)
 if(pair.every(x=>x[0]&&x[0]/root<.984&&x[0]/root>.95)){
 frames[n-1][0]=(2*root+after)/3;frames[n][0]=(root+2*after)/3
 }
 }
 }
 $('status').textContent='Reconstructing movement'
 let octaveFix=new Map()
 for(let i=0;i<frames.length;){
 let high=pitchOf(frames[i][0]),j=i+1
 while(j<frames.length&&pitchOf(frames[j][0])===high)j++
 if(high>=52&&j-i<=4){
 let lowNote=high-12
 let matches=k=>frames[k]&&frames[k][1]>threshold&&pitchOf(frames[k][0])===lowNote
 let left=matches(i-1)&&matches(i-2),right=matches(j)&&matches(j+1)
 let around=left?frames.slice(i-2,i):right?frames.slice(j,j+2):[]
 let burst=frames.slice(i,j),support=burst.map(([f,p,alts])=>alts.find(([hz])=>pitchOf(hz)===lowNote))
 let anchor=track[frameIndex(samples,(i+j-1)*.015)]
 if(around.length&&anchor!=null&&strings.some(o=>lowNote-o>=anchor&&lowNote-o<=anchor+3)
 &&support.every(x=>x&&x[1]>=1.8)&&Math.max(...burst.map(x=>x[1]))<Math.max(...around.map(x=>x[1]))*1.08){
 for(let k=i;k<j;k++)octaveFix.set(k,support[k-i][0])
 }
 }
 i=j
 }
 // Keep a visual timeline through any silent video tail.
 while(frames.length<Math.ceil(v.duration/.03))frames.push([0,0,[],[],[]])
 // Store visual evidence in presentation order, including rests and
 // unmapped frames. Audio bins reference the frame containing their onset.
 const visual=samples.map((t,k)=>{
  const r=Array(19).fill(null),grid=maps[k]
  if(mixed.has(k)){
   r[11]='fade'
   if(grid?.blend)r[17]={...grid,flip:dir}
   return r
  }
  const h=hands[k],w=wide[k]
  r[11]=mode[k]||'audio'
  if(mode[k]==='seen'){
   r[4]=track[k]
   r[7]=['F','D','K','Y','S','nut'].map(key=>+(h[key]||0).toFixed(3)).concat(dir)
   if(h.mask)r[8]=Array.from({length:24},(_,n)=>h.mask[(r[4]-h.start)*6+n]??null)
   r[9]=h.motion??null
  }else{
   if(w)r[15]={...w,flip:dir}
   if(grid&&!w?.maple&&(!w||grid.wires?.length))r[17]={...grid,flip:dir}
   if(nearNut[k]){
    r[11]=w?.outline?'outline':w?'nut':'position'
    r[12]=nearNut[k]
   }else{
    const supported=h?.fit>=145&&h.D>=5&&h.score>=5&&Number.isFinite(h.index)&&
     [k-1,k+1].some(n=>shots[n]===shots[k]&&Math.abs(hands[n]?.index-h.index)<1.5)
    r[12]=supported?h.index:hints[k]??null
   }
  }
  return r
 })
 reconstruct(visual,frames,threshold,samples,shots)
 frameTrack=visual.length?{times:samples,rows:visual,estimated:!timestamps,annotations}:null
 if(full&&visual.some(r=>r[17]?.block))alignedPitch(frames,frames.map((_,i)=>visual[frameIndex(samples,i*.03)]),strings,offset,low)
 let rows=frames.map(([f,p],i)=>{
 const r=visual[frameIndex(samples,i*.03)]?.slice()??Array(19).fill(null)
 if(!visual.length){r[6]=true;r[11]='audio'}
 const lo=r[4],hi=r[5],zone=r[2],source=r[11],coverage=r[8]
 let evidence=note=>{
 let values=strings.map((o,s)=>coverage?.[(note-o-lo)*6+s]).filter(q=>q!=null)
 return values.length?Math.max(...values):null
 }
 let raw=pitchOf(f),high=evidence(raw),low=evidence(raw-12)
 let octave=frames[i][2].find(([hz,strength])=>pitchOf(hz)===raw-12&&strength>=1.4)
 let exposed=high!=null&&high< -18&&low>=38
 let corroborated=exposed&&octave&&frames.slice(Math.max(0,i-4),i+5).filter(x=>pitchOf(x[0])===raw-12&&x[1]>threshold).length>=2
 if(corroborated)f=octave[0]
 else if(f&&octaveFix.has(i)&&strings.some(o=>pitchOf(f)-12-o>=lo&&pitchOf(f)-12-o<=hi))f=octaveFix.get(i)
 let m=p>threshold&&f?Math.round(69+12*Math.log2(f/440)-offset):0
 if(m&&!frames[i].sustain&&source==='seen'&&zone!=null&&!strings.some(o=>m-o>=lo&&m-o<=hi)){
 let best=0
 for(let [hz,strength] of frames[i][2]){
 let candidate=Math.round(69+12*Math.log2(hz/440)-offset)
 if(!strings.some(o=>candidate-o>=lo&&candidate-o<=hi))continue
 let distance=Math.min(...strings.map(o=>Math.abs(candidate-o-zone)))
 let neighbours=frames.slice(Math.max(i-5,0),i+6).filter(x=>x[0]&&Math.abs(12*Math.log2(x[0]/hz))<2.6).length
 let score=strength+neighbours*.65-distance*.45
 if(distance<=4&&score>Math.max(1.7,best)){best=score;m=candidate;f=hz}
 }
 }
 r[0]=m;r[1]=p;r[3]=f;r[10]=false
 return r
 })
 if(full)frames.forEach((f,i)=>{if(f.sustain)rows[i][13]=f.sustain})
 for(let i=0;i<rows.length;i++){
  rows[i][14]=lines(frames[i][3],offset)
  if(rows[i][15]?.angled)rows[i][16]=upperLines(frames[i][4]?.length?frames[i][4]:frames[i][3],offset)
  if(stem)rows[i][13]='stem'
 }
 return resolveBassConflicts(rows,frames,offset)
}

let curve=[],bends=[]
let vib=[],slides=[],vibratos=[]
function expression(ms,p){
 vib=p.map(()=>0);vibratos=[];slides=[]
 // Two neighbouring crests with a return to the same pitch floor.
 const peaks=[]
 for(let i=1;i<p.length-1;i++)if(p[i]>p[i-1]&&p[i]>=p[i+1])peaks.push(i)
 for(let a of peaks)for(let b of peaks){
 if(b-a<4)continue
 if(b-a>10)break
 if(Math.abs(p[b]-p[a])>.52)continue
 const trough=(l,r)=>{let k=l;for(let j=l+1;j<=r;j++)if(p[j]<p[k])k=j;return k}
 let l=trough(Math.max(0,a-4),a-1),m=trough(a+1,b-1),r=trough(b+1,Math.min(p.length-1,b+4))
 let lows=[p[l],p[m],p[r]].sort((x,y)=>x-y),root=Math.round(lows[1]+.08)
 if(root<40||lows[2]-lows[0]>.54||Math.min(p[a],p[b])-lows[2]<.24||Math.max(p[a],p[b])-lows[0]>1.55)continue
 if(p.slice(l,r+1).some((v,k)=>Math.abs(v-root)>1.48||(k&&Math.abs(v-p[l+k-1])>1.05)))continue
 let z=data.slice(l,r+1).map(x=>x[2]).filter(x=>x!=null)
 if(z.length&&Math.max(...z)-Math.min(...z)>2.4)continue
 for(let j=l;j<=r;j++){vib[j]=root;ms[j]=root}
 }
 for(let i=0;i<p.length;i++)if(vib[i]){
 let j=i,root=vib[i];while(vib[j+1]===root)j++
 while(i>0&&Math.abs(p[i-1]-root-.32)<.77&&!vib[i-1])vib[--i]=root
 while(j+1<p.length&&Math.abs(p[j+1]-root-.32)<.77&&!vib[j+1])vib[++j]=root
 for(let k=i;k<=j;k++){ms[k]=root;curve[k]=Math.max(0,p[k]-root)}
 vibratos.push([i*.03,(j+1)*.03,root]);i=j
 }
}
function findSlides(ms,p){
 for(let i=1;i<p.length-4;i++){
 if((curve[i]&&!vib[i])||!ms[i]||Math.abs(p[i]-Math.round(p[i]))>.43)continue
 let dir=Math.sign(p[i+1]-p[i]),j=i
 while(j<i+10&&j+1<p.length&&(p[j+1]-p[j])*dir>.16&&Math.abs(p[j+1]-p[j])<3.6&&(!curve[j+1]||vib[j+1]))j++
 if(j-i<2||j+1>=p.length||Math.abs(p[j+1]-p[j])>.62)continue
 let from=Math.round(p[i]),to=ms[j],span=Math.abs(to-from)
 if(span<2||span>12||Math.abs(p[j]-to)>.48)continue
 let travel=(data[j][2]-data[i][2])*dir
 if(vib[i]&&vib[i]!==from)continue
 if(j-i<3&&(travel<1.2||!data[j][2]||!data[i][2]))continue
 if(Math.abs(p[i+1]-p[i])>.65*span||Math.abs(p[j]-p[j-1])>.65*span)continue
 if(!strings.some(o=>Math.min(from,to)>o&&Math.max(from,to)<=o+22))continue
 for(let k=i;k<j;k++){ms[k]=from;vib[k]=0;curve[k]=0}
 slides.push({t:i*.03,end:j*.03,from,to,path:p.slice(i,j+1)});i=j
 }
}
function motion(t,e){
 if(!e||e.fixed)return null
 return slides.find(s=>s.active&&t>=s.t&&t<s.end&&e.m===s.from)
}
// Retain a fretted note through a slow scoop or bend crossing a rounding boundary.
function slowBends(ms,p){
 for(let i=6;i<p.length-4;i++){
 let root=ms[i-1]
 if(!root||ms[i]!==root+1||vib[i]||curve[i]||Math.abs(p[i]-p[i-1])>.34)continue
 let a=i-1
 while(a>0&&i-a<15&&ms[a-1]===root&&!curve[a-1]&&!vib[a-1]&&Math.abs(p[a]-p[a-1])<.4)a--
 let repeated=i-a<=3&&bends.some(x=>Math.abs(x[1]-a*.03)<.13&&ms[Math.round(x[1]/.03)]===root)
 if(!repeated&&(i-a<4||p[a]>root+.24))continue
 let b=i
 while(b+1<p.length&&b-i<34&&!vib[b+1]&&!curve[b+1]&&Math.abs(p[b+1]-p[b])<(repeated?.84:.55)&&p[b+1]>=root+.14&&p[b+1]<root+2.4)b++
 if(b-i<3||Math.max(...p.slice(i,b+1))<root+.75)continue
 if(data[a][2]&&data[b][2]&&Math.abs(data[a][2]-data[b][2])>2)continue
 for(let k=a;k<=b;k++){ms[k]=root;curve[k]=Math.max(0,p[k]-root)}
 bends.push([a*.03,b*.03,Math.max(...curve.slice(a,b+1))]);i=b
 }
}
// A continuous rise followed by oscillation can be one sustained bend.
// Use the unrounded pitch before the vibrato detector changed the note.
function heldBends(ms,p){
 for(let i=5;i<p.length-12;i++){
 let base=Math.round(p[i-1])
 if(base<41||p[i]-base<.44||p[i-1]-base>=.44)continue
 let a=i-1
 while(a>i-5&&p[a]>base+.1)a--
 if(a<2||Math.abs(p[a]-base)>.28||Math.abs(p[a-1]-base)>.35||Math.abs(p[a-2]-base)>.4)continue
 let lo=data[a][4],hi=data[a][5]
 if(lo!=null&&!strings.some(o=>base-o>=lo&&base-o<=hi))continue
 let j=a+1
 while(j<p.length&&p[j]>base-.1&&p[j]<base+3.15&&data[j][4]===lo&&Math.abs(p[j]-p[j-1])<.73){
 if(j>i&&p[j]<base+.3)break
 j++
 }
 let rise=i
 while(rise<j&&p[rise]<base+1.48&&p[rise]-p[rise-1]>-.19)rise++
 if(rise>=j-9||rise-a<4||rise-i>25||p[rise]<base+1.48)continue
 let crests=[]
 for(let k=rise+1;k<j-1;k++)if(p[k]>=p[k-1]&&p[k]>p[k+1]&&p[k]>base+1.55){
 let h=crests.at(-1)
 if(h!=null&&k-h>=4&&k-h<=10&&Math.abs(p[k]-p[h])<.5&&Math.min(p[k],p[h])-Math.min(...p.slice(h,k))>.22){
 let peak=0
 for(let n=a;n<j;n++){
 ms[n]=base;curve[n]=Math.max(0,p[n]-base);peak=Math.max(peak,curve[n]);vib[n]=n>=h?base:0
 }
 bends=bends.filter(b=>b[1]<a*.03||b[0]>=j*.03)
 vibratos=vibratos.filter(b=>b[1]<=a*.03||b[0]>=j*.03)
 bends.push([a*.03,(j-1)*.03,peak,true])
 vibratos.push([h*.03,j*.03,base]);i=j-1;break
 }
 crests.push(k)
 }
 }
}
// Use relative movement across strings at one fret only when both
// masks belong to the same camera shot and the hand position is stable.
function fingerRise(i,j,m){
 let a=data[i],b=data[j]
 if(!a?.[8]||!b?.[8]||a[4]!==b[4]||shotAt[i]!==shotAt[j])return false
 return strings.some((o,s)=>{
 let f=m-o
 if(f<a[4]||f>a[5]||cell(a,s,f)<12)return false
 let centroid=d=>{
 let w=0,y=0
 for(let n=0;n<6;n++){let v=Math.max(0,cell(d,n,f)||0);w+=v;y+=n*v}
 return w>=40?y/w:null
 }
 let x=centroid(a),y=centroid(b)
 return x!=null&&y!=null&&Math.abs(x-y)>.3&&Math.abs(x-y)<1.6
 })
}
function fineBends(ms,p){
 for(let i=3;i<p.length-5;i++){
 let root=ms[i]
 if(!root||vib[i]||curve[i]||Math.abs(p[i]-root)>.21||ms[i-1]!==root||ms[i-2]!==root||Math.abs(p[i]-p[i-2])>.14)continue
 let j=i,steps=0
 while(j<i+15&&j+1<p.length&&p[j+1]>root-.24&&p[j+1]<root+.95&&!vib[j+1]&&!curve[j+1]&&p[j+1]-p[j]>=-.055&&p[j+1]-p[j]<.29&&data[j+1][4]===data[i][4]){
 if(p[j+1]-p[j]>.035)steps++
 j++
 }
 if(steps<3||j-i<4||p[j]-p[i]<.30||p[j]-root<.29||p[j]-root>.87)continue
 if(p[j+1]>root+.86||p[j+1]<root+.16||Math.abs(p[j]-p[j+1])>.24||vib[j+1]||curve[j+1])continue
 let visual=fingerRise(i,j,root)
 if(!visual&&(p[j]-p[i]<.41||steps<4))continue
 let end=j
 while(end+1<p.length&&end-i<45&&!vib[end+1]&&!curve[end+1]&&data[end+1][4]===data[i][4]&&Math.abs(p[end+1]-p[end])<.3&&p[end+1]>=root-.1&&p[end+1]<root+.9){
 end++;if(p[end]<root+.11)break
 }
 if(p[end+1]>root+.89&&p[end+1]<root+1.26)continue
 let peak=0
 for(let n=i;n<=end;n++){ms[n]=root;curve[n]=Math.max(0,p[n]-root);peak=Math.max(peak,curve[n])}
 bends.push([i*.03,end*.03,peak,false,visual?'motion':'fine']);i=end
 }
}

// A separated stem contains fresh attacks. Only interpolated or followed
// frames are restricted to continuing the preceding pitch.
function continuation(row){return row?.[13]==='bridge'||row?.[13]==='follow'}
function detect(ms){
 const pitch=data.map(([m,p,z,f])=>m&&f?69+12*Math.log2(f/440)-Number($('tune').value)/100:0)
 curve=Array(ms.length).fill(0);bends=[];expression(ms,pitch)
 for(let i=1;i<pitch.length-4;i++){
 let base=ms[i],start=pitch[i],peak=i
 if(vib[i]||!base||Math.abs(start-base)>.39||Math.abs(start-pitch[i-1])>.33)continue
 for(let j=i+1;j<=i+10&&j<pitch.length;j++){
 let delta=pitch[j]-pitch[j-1]
 if(delta>1.09||delta<-.26||pitch[j]-base>3.15)break
 if(pitch[j]>pitch[peak])peak=j
 }
 if(peak-i<3||pitch[peak]-start<.82||pitch[peak]-base<.95)continue
 let end=peak
 while(end+1<pitch.length&&end-i<56){
 let j=end+1
 if(Math.abs(pitch[j]-pitch[end])>1.12||pitch[j]<base-.35||pitch[j]>base+3.15)break
 end=j
 if(pitch[j]<base+.28)break
 }
 let zs=data.slice(i,peak+1).map(r=>r[2]).filter(x=>x!=null)
 if(zs.length&&Math.max(...zs)-Math.min(...zs)>1.9)continue
 if(vib.slice(i,end+1).some(Boolean))continue
 if(end===peak&&peak-i<5)continue
 if(end-i<=6&&pitch[peak]-base<1.25&&pitch[end]<base+.5)continue
 for(let j=i;j<=end;j++){curve[j]=Math.max(0,pitch[j]-base);ms[j]=base}
 // Measure the full rise after extending the event beyond the onset window.
 let maximum=0
 for(let k=i;k<=end;k++)maximum=Math.max(maximum,curve[k])
 bends.push([i*.03,end*.03,maximum]);i=end
 }
 // Preserve the changing pitch of a recovered, sustained lead.
 for(let i=0;i<data.length;i++){
 if(!data[i][10]||!ms[i])continue
 let j=i,root=ms[i]
 while(j+1<data.length&&data[j+1][10]&&ms[j+1]===root)j++
 let peak=Math.max(...pitch.slice(i,j+1))-root
 if(j-i>=3&&peak>.65&&peak<2.5&&!bends.some(b=>b[0]<=j*.03&&b[1]>=i*.03)){
 for(let k=i;k<=j;k++)curve[k]=Math.max(0,pitch[k]-root)
 bends.push([i*.03,j*.03,peak])
 }
 i=j
 }
 slowBends(ms,pitch)
 // Fast rises can cross the last fret of a locked box between analysis frames.
 // Only accept a bend when its takeoff is present and the destination is out of reach.
 if(data.some(r=>r[11]==='review'))for(let i=3;i+3<ms.length;i++){
 let r=data[i],m=ms[i],root=ms[i-1]
 if(!m||!root||m-root>2||m<=root||curve[i]||strings.some(o=>m-o>=r[4]&&m-o<=r[5]))continue
 if(!strings.some(o=>root-o>=r[4]&&root-o<=r[5])||ms[i-2]!==root||ms[i-3]!==root||pitch[i-1]-pitch[i-2]<.1)continue
 let j=i
 while(j<ms.length&&j-i<56&&data[j][4]===r[4]&&pitch[j]>root+.35&&pitch[j]<root+2.65&&(!curve[j]||vib[j]))j++
 if(j-i<4)continue
 let peak=0
 for(let k=i-1;k<j;k++){ms[k]=root;curve[k]=Math.max(0,pitch[k]-root);peak=Math.max(peak,curve[k])}
 bends.push([(i-1)*.03,(j-1)*.03,peak]);i=j-1
 }
 heldBends(ms,pitch)
 fineBends(ms,pitch)
 // A continuation cannot introduce a new attack or an unrelated note.
 for(let i=1;i<ms.length;i++)if(continuation(data[i])){
 if(!ms[i-1]){ms[i]=0;continue}
 if(ms[i]!==ms[i-1]){
 let rise=pitch[i]-ms[i-1]
 ms[i]=rise>=-.55&&rise<=.86?ms[i-1]:0
 }
 }
 findSlides(ms,pitch)
}
function amount(t){
 let k=t/.03,i=Math.floor(k);return (curve[i]||0)*(1-k+i)+(curve[i+1]||0)*(k-i)
}
function group(){
 let ms=data.map((d,i)=>{let a=data.slice(Math.max(0,i-1),i+2).map(x=>x[0]).sort((a,b)=>a-b);return a[1]??d[0]})
 for(let i=1;i<ms.length-1;i++)if(ms[i]!=ms[i-1]&&ms[i]!=ms[i+1])ms[i]=ms[i-1]
 // Interpolate brief pitch dropouts inside a sustained contour.
 for(let i=3;i<data.length-5;i++){
 let f=data[i-1][3],z=data[i-1][2]
 if(!f||!z||Math.abs(data[i-2][0]-data[i-1][0])>1||Math.abs(data[i][0]-data[i-1][0])<5)continue
 for(let j=i+1;j<=i+3;j++){
 let g=data[j][3]
 if(!g||Math.abs(12*Math.log2(g/f))>.7||Math.abs(data[j][2]-z)>1||data.slice(i,j).some(x=>x[1]>data[i-1][1]*1.14))continue
 for(let k=i;k<j;k++){ms[k]=ms[i-1];data[k]=[ms[k],data[k][1],data[k][2],f+(g-f)*(k-i+1)/(j-i+1),...data[k].slice(4)]}
 break
 }
 }
 constrainNut(ms,data,strings)
 if($('shapes').checked)constrainWide(ms,data,strings)
 detect(ms);events=[]
 if($('shapes').checked)joinStops(ms,data,i=>bends.some(b=>i*.03>=b[0]&&i*.03<b[1])||slides.some(s=>i*.03>=s.t&&i*.03<s.end))
 const bass=$('shapes').checked?thumbBass(ms,data):new Map()
 const recovered=$('shapes').checked?recoverRun(ms,data):new Set()
 // Preserve separate attacks when the strict detector reacquires the
 // same note after a sustained drop in level and a fresh rise.
 function reattack(j){
 if(!continuation(data[j-1])||continuation(data[j])||!data[j]?.[0]||j<7||!continuation(data[j-6]))return false
 let valley=Math.min(...data.slice(j-6,j).map(r=>r[1]))
 return data[j+1]?.[0]&&Math.max(data[j][1],data[j+1][1])>valley*1.5&&Math.max(...data.slice(Math.max(0,j-14),j-6).map(r=>r[1]))>valley*1.55
 }
 for(let i=0;i<ms.length;){let j=i+1,m=ms[i];while(ms[j]===m&&(!m||!reattack(j)))j++
 let zones=data.slice(i,j).map(d=>d[2]).filter(x=>x!=null).sort((a,b)=>a-b)
 let z=zones[Math.floor(zones.length/2)]??null
 let start=i
 // Intersect successive frame ranges for each held note. Split only when necessary.
 while(start<j){
 let lo=0,hi=22,k=start
 for(;k<j;k++){
 let d=data[k],l=d[6]?0:(d[4]??23),r=d[6]?22:(d[5]??-1)
 let L=Math.max(lo,l),H=Math.min(hi,r)
 if(k>start&&strings.some(o=>m-o>=lo&&m-o<=hi)!==strings.some(o=>m-o>=L&&m-o<=H))break
 if(k>start&&!strings.some(o=>m-o>=lo&&m-o<=hi)&&strings.some(o=>m-o>=l&&m-o<=r))break
 lo=L;hi=H
 }
 if(bass.has(start)){lo=bass.get(start);hi=lo+3;z=lo+1.5}
 let ok=m>=40&&m<=86&&strings.some(o=>m-o>=lo&&m-o<=hi)
 // Suppress consistently bare positions. Missing or weak observations are inconclusive.
 if(ok&&lo>0&&k-start>=2){
 let plausible=strings.some((o,s)=>{
 let f=m-o
 if(f<lo||f>hi)return false
 return data.slice(start,k).some(d=>cell(d,s,f)==null||cell(d,s,f)>-55||Math.max(...d[8])<55)
 })
 if(!plausible)ok=false
 }
 events.push({t:start*.03,end:k*.03,m:ok?m:0,s:-1,f:-1,z,lo,hi,thumbBass:ok&&bass.has(start),recovered:ok&&recovered.has(start),rejected:!ok&&!!m});start=k
 }
 i=j}
 infer()
}
function infer(){
 for(const e of events)if(e.originalMidi!=null){
  if(!e.fixed)e.m=e.originalMidi
  delete e.originalMidi
 }

 let seq=events.filter(e=>e.m)
 const enabled=$('shapes').checked
 const anchors=enabled?anchorTrack(data):[]
 for(const e of seq){
  if(e.baseRange)[e.lo,e.hi,e.z]=e.baseRange
  e.anchor=anchors[Math.round(e.t/.03)]??null
  e.priorFret=null;e.context=null;e.wideIndex=null
  if(!enabled||dataWasConcert||e.fixed||!e.lo)continue
  const span=data.slice(Math.round(e.t/.03),Math.round(e.end/.03))
  if(span.length&&!span.some(d=>d[18])&&span.every(d=>['held','wide','inferred','early'].includes(d[11]))){
   e.baseRange=[e.lo,e.hi,e.z];e.priorFret=e.lo
   e.lo=0;e.hi=22;e.z=null
  }
 }
 for(const s of slides){
  s.active=false
  s.rawFrom??=s.from;s.rawTo??=s.to;s.from=s.rawFrom;s.to=s.rawTo
  const k=seq.findIndex(e=>e.t===s.end&&e.m===s.to)
  const a=seq[k-1],b=seq[k]
  if(k<=0||a.end!==s.end||a.t>s.t||a.m!==s.from||b.fixed||a.fixed)continue
  if(enabled&&!dataWasConcert&&slideRegister(s,a,b,data,chordAt(s.t)?.label)){
   s.from=a.m;s.to=b.m
  }
  s.active=true
 }
 if(!dataWasConcert)displayPattern((enabled&&keyFit(data,harmony))||fitPattern(data))
 const expressive=e=>bends.some(b=>b[0]<e.end&&b[1]>e.t)||slides.some(s=>s.t<e.end&&s.end>e.t)
 if(enabled)shapeHints(seq,data,chordAt,expressive,pins,pattern)
 else for(const e of seq){e.shape='';e.extra=[];e.grips=[];e.phrase=null;e.window=null;e.planned=null}
 let move=(a,b,e,h)=>{
 if(enabled&&a.grip&&b.grip&&e.t-h.end<1.4){
  if(e.phrase&&e.phrase.group===h.phrase?.group){
   const same=a.grip.placed.every(x=>b.grip.placed.some(y=>y.m===x.m&&y.s===x.s))
   return same?0:12
  }
  const shift=Math.abs(a.grip.lo-b.grip.lo)
  return (1.55*shift+.12*Math.abs(a.s-b.s))/(1+Math.max(0,e.t-h.end)*2)
 }
 if(slides.some(s=>s.active&&s.end===e.t))return a.s===b.s&&a.f&&b.f?0:50
 let shift=e.z!=null&&h.z!=null?Math.abs(e.z-h.z):0
 let dist=Math.abs(a.f-b.f),jump=Math.abs(a.s-b.s)
 if(enabled&&e.z==null&&h.z==null&&a.f&&b.f&&dist>3&&e.t-h.end<.45){
  const same=e.context?.label&&e.context.label===h.context?.label
  return ((same?2.6:1.75)*(dist-3)+.22*dist+.35*jump)/(1+Math.max(0,e.t-h.end)*2)
 }
 return (.24*dist+.43*jump+.34*Math.max(0,dist-4)+.45*Math.max(0,jump-1))/(1+shift*.35+Math.abs(e.t-h.end)*2)
 }
 seq.forEach((e,i)=>{
 let near=seq.slice(Math.max(0,i-2),i+3).filter(h=>Math.abs(h.t-e.t)<.65&&h.z!=null).map(h=>h.z).sort((a,b)=>a-b)
 let center=near[Math.floor(near.length/2)]??e.z
 let zone=e.z==null?center:center*.38+e.z*.62
 const rolling=enabled?ringingGrip(seq,i):null
 e.c=[]
 strings.forEach((o,s)=>{
 let f=e.m-o
 if(!e.fixed&&(f<e.lo||f>e.hi))return
 if(f<0||f>22||e.fixed&&(e.s!==s||e.f!==f))return
 let cost=zone==null?.045*Math.abs(f-7):(.58*Math.abs(f-zone)+.45*Math.max(0,Math.abs(f-zone)-2))*(e.z==null?.4:1)
 let view=data.slice(Math.round(e.t/.03),Math.round(e.end/.03)).map(d=>cell(d,s,f)).filter(v=>v!=null)
 if(!e.fixed&&view.length)cost-=view.reduce((a,b)=>a+b,0)/view.length*.024
 const fit=scoreGrip(e,s,f,data)
 cost+=fit.cost
 if(rolling?.placed[0].s===s)cost-=4.2
 if(e.context?.best?.placed.some(p=>p.s===s&&p.f===f))cost-=1.2
 if(e.wideIndex!=null&&f)cost+=5*Math.max(0,e.wideIndex-f,f-e.wideIndex-3)
 if(e.planned!=null&&f)cost+=1.3*Math.max(0,Math.abs(f-e.planned-1.5)-1.5)
 const hint=e.wideIndex??data[Math.round(e.t/.03)]?.[12]
 if(enabled&&zone==null&&hint!=null)cost+=.5*Math.max(0,Math.abs(f-hint-1.5)-1.5)
 let c={s,f,cost,right:0,grip:fit.grip},h=seq[i-1]
 c.left=cost
 if(h) {let best=Infinity;for(let p of h.c){let v=p.left+move(p,c,e,h);if(v<best){best=v;c.prev=p}}c.left+=best}
 e.c.push(c)
 })
 })
 let chosen
 for(let i=seq.length-1;i>=0;i--){
 let e=seq[i],h=seq[i+1]
 if(h)for(let p of e.c)p.right=Math.min(...h.c.map(c=>c.right+c.cost+move(p,c,h,e)))
 let score=p=>p.left+p.right
 e.c.sort((a,b)=>score(a)-score(b))
 let p=chosen?.prev??e.c[0];chosen=p;e.s=p.s;e.f=p.f;chooseGrip(e,p)
 let alt=e.c.find(c=>c!==p)
 e.alt=alt&&score(alt)-score(p)<2.4?'Also possible · string '+(alt.s+1)+' / fret '+alt.f:''
 }
 for(let i=0;i<seq.length;i++){
 let item=seq[i]
 if(item.phrase&&item.phrase.group.some(h=>!h.shape||h.s<0)||item.phrase&&new Set(item.phrase.group.map(h=>h.s)).size<3){
  item.shape='';item.window=null
 }
 let e=seq[i]
 const lower=enabled&&bridgePitch(seq[i-1],e,seq[i+1],data)
 if(lower){
  e.originalMidi=e.m;e.m-=12;e.s=lower.s;e.f=lower.f;e.alt=''
  e.window=Math.min(19,e.f,seq[i-1].f,seq[i+1].f)
 }
 let near=seq.slice(Math.max(0,i-4),i+5).filter(h=>h.f&&Math.abs(h.t-e.t)<.85&&Math.abs(h.f-e.f)<=3)
 let start=clamp(Math.round((e.z??e.f+1.5)-1.5),1,19),best=Infinity
 for(let k=Math.max(1,e.f-3);k<=e.f;k++){
 let loss=.8*Math.abs(k-start)+near.reduce((v,h)=>v+Math.max(0,k-h.f,h.f-k-3),0)
 if(loss<best){best=loss;e.finger=['Index','Middle','Ring','Little'][e.f-k]}}
 let anchor=e.window??data[Math.round(e.t/.03)]?.[4]
 if(anchor!=null&&e.f>=anchor&&e.f<=anchor+3)e.finger=['Index','Middle','Ring','Little'][e.f-anchor]
 if(!e.f)e.finger='Open string'
 let slide=slides.find(s=>s.active&&s.end===e.t)
 if(slide){if(seq[i-1].s!==e.s||slide.path.some((v,j)=>{
 let f=seq[i-1].f+(e.f-seq[i-1].f)*(v-slide.path[0])/(slide.path.at(-1)-slide.path[0])
 let d=data[Math.round(slide.t/.03)+j]
 return !d[6]&&(f<d[4]-.45||f>d[5]+.45)
 }))slide.active=false;else e.finger=seq[i-1].finger}
 delete e.c
 }
 markPhrases(seq,expressive)
 seq.forEach((e,i)=>{e.map=enabled?mapGrip(seq,i,chordAt):null})
 layoutTab();dirty=true
}
function studyBytes(src){
 let bytes=atob(src),out=new Uint8Array(bytes.length)
 for(let j=0;j<bytes.length;j++)out[j]=bytes.charCodeAt(j)
 return out
}
let second=false
let blob,opening=null,lastFile=null
function deadline(p,ms,message){
 let timer
 return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer))
}
function prepareMedia(src,prime){
 return new Promise((resolve,reject)=>{
 let done=false,timer,poll
 const end=err=>{
 if(done)return
 done=true;clearTimeout(timer);clearInterval(poll)
 v.onloadedmetadata=v.ondurationchange=v.onloadeddata=v.oncanplay=v.onerror=null
 opening=null;v.pause();v.muted=false
 err?reject(Error(err)):resolve()
 }
 const check=()=>{if(v.readyState>=1&&Number.isFinite(v.duration)&&v.duration>0)end()}
 opening=()=>end('Replaced')
 poll=setInterval(check,180)
 timer=setTimeout(()=>end('The player could not read the video duration. Tap Retry or open SOLO in a browser.'),12000)
 v.onloadedmetadata=v.ondurationchange=v.onloadeddata=v.oncanplay=check
 v.onerror=()=>end('The player could not open this file. Try an H.264 MP4 with AAC audio.')
 v.preload='auto';v.playsInline=true;v.src=src;v.load()
 if(prime&&!done){v.muted=true;v.play()?.catch(()=>{})}
 check()
 })
}
let generation=0
function reportError(msg){
 $('notice').hidden=false;$('problem').textContent=msg;$('status').textContent='Could not finish loading'
}
async function load(file,re=false,prime=true,saved=null){
 if(!file&&!re&&!embedded){$('file').click();return}
 if(activeWorker||separating)return
 if(busy&&!opening)return
 if(re&&!blob)return
 let stem=null
 cancelNavigation();discardFrame()

 if(!re){$('stem').value='';dataWasConcert=false;annotations=saved?.frameTrack?.annotations??[];markState=''}
 rawTrack=null;pendingMark=[]
 const selected=$('stem').files?.[0]
 if(selected&&re){
 busy=true;v.pause()
 try{
 stem=await deadline(decodeTrack(selected,null),45000,'Stem decoding timed out.')
 if(Math.abs(stem.length/12000-v.duration)>.35)throw Error('The guitar track must match the full video duration.')
 }catch(e){$('notice').hidden=false;$('status').textContent='Check guitar stem';$('problem').textContent=e.message;return}
 finally{busy=false}
 }
 const prior=re&&data.length?captureResult():null
 const resumeTime=re?v.currentTime:0
 const loop=[A,B,$('range').textContent]
 let token=++generation;views=[];shotAt=[];audioMode="Solo"
 if(opening)opening()
 busy=true;$('notice').hidden=true;$('status').textContent='Opening video…'
 v.pause();$('clear').click();history=[];events=[];curve=[];bends=[];vib=[];slides=[];vibratos=[];data=[];frameTrack=null;editing=false;dirty=true;tabEnd=0;harmony=[];chordError=false
 try{
 if(!re){
 pins=saved?.pins||[];showPins()
 studyTitle=saved?.name||null
 studyKey=saved?.key||crypto.randomUUID()
 clearOutput()
 lastFile=file;demo=!file
 blob=file||new Blob([studyBytes(second?concertMovie:embedded)],{type:'video/mp4'})
 if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob)
 $('tune').value=demo&&!second?40:0;$('direction').selectedIndex=0;$('cut').value=demo?185:140
 }
 if(!re)await loadFrameTimes(blob)
 if(generation!==token)return
 await prepareMedia(url,prime)
 if(generation!==token)return
 $('file').disabled=true;$('run').disabled=true;$('second').disabled=$('reset').disabled=true
 $('status').textContent=saved?'Restoring study…':'Scanning full video…'
 if(saved){
 $('shapes').checked=saved.shapes??true;data=saved.data;frameTrack=saved.frameTrack??null;views=saved.views;audioMode=saved.audioMode
 $('tune').value=saved.tune;$('direction').selectedIndex=saved.dir;$('cut').value=saved.cut;$('band').selectedIndex=saved.band
 }else data=await analyse(blob,!re,stem)
 if(saved?.harmony?.length)harmony=saved.harmony
 if(!harmony.length){
  try{
   const mix=demo&&!second&&pcm?originalSamples():await deadline(decodeTrack(blob,await audioTrack(blob).catch(()=>null)),45000,'Mix unavailable')
   await analyseMix(mix)
  }catch{chordError=true}
 }
 $('chordExport').disabled=!harmony.length
 dataWasConcert=data.some(r=>r[11]==='review')
 indexShots(saved?data.map(d=>d.slice()):data)
 displayPattern(saved?saved.pattern:fitPattern(data))
 audioMode=saved?saved.audioMode:stem?'Guitar stem':demo&&!re?'Solo · prepared':audioMode
 freshStudy=re||!!saved?.fresh
 trackDirection=$('direction').selectedIndex
 trackingVersion=saved?(saved.trackingVersion||'unknown'):currentModel
 hasMap=(frameTrack?.rows??data).some(d=>d[7]||d[15]||d[17])
 $('showmap').checked=trackDirection!==2
 if(frameTrack)frameTrack.annotations=annotations
 refreshValidation()
 analysisOffset=Number($('tune').value)/100
 if(saved?.rendered){
  ;({events,curve,bends,slides,vib,vibratos}=saved.rendered)
  layoutTab()
 }else{
 group()
 let serial=0
 events.forEach((e,i)=>{e.id=e.m?'#'+String(++serial).padStart(3,'0'):'M'+String(i+1).padStart(3,'0')})
 if(saved){
 for(let fix of saved.fixes) {let e=events.find(e=>e.t===fix.t);if(e)Object.assign(e,fix)}
 infer()
 }
 }
 stampNotes(events,timestamps)
 if(saved?.stem)present(saved.stem,saved.region)
 $('refStudy').textContent=studyTitle|| (demo?(second?'Study 02':'Study 01'):(blob.name||'Video'))
 v.currentTime=saved?.position||resumeTime;v.playbackRate=parseFloat($('speed').value)
 $('status').textContent=studyTitle||(stem?'Guitar stem · original playback':demo?(second?'Study 2 · Lead filter':'Study 1 · Solo'):blob.name)
 if(saved){A=saved.a;B=saved.b;$('range').textContent=A!=null&&B!=null?time(A)+' → '+time(B):'Mark the start and end during playback.'}
 baseline=null
 if(prior){
  // Keep the current study key. The prior result exists only for rollback.
  ;[A,B,$('range').textContent]=loop
  $('revert').disabled=true
 }
 modelVersion=saved?.rendered?(saved.version||'legacy'):currentModel
 syncStudy()
 if(prior)await saveStudy(false,true)
 }catch(e){if(generation===token){
  if(prior){restoreResult(prior);syncStudy();v.currentTime=resumeTime;[A,B,$('range').textContent]=loop}
  reportError(e.message||'Could not open video.')
 }}
 finally{if(generation===token){v.onseeked=null;busy=false;dirty=true;$('file').disabled=false;$('run').disabled=$('second').disabled=$('reset').disabled=false}}
}
const overlay=$('overlay');let oc=overlay.getContext('2d')
// Keep a paused frame and its map together during asynchronous seeks.
// WebKit can leave the previous video surface painted after currentTime changes.
const still=$('pausedFrame'),stillPen=still.getContext('2d')
let presented=null,frameEpoch=0,settling=false
function discardFrame(){
 frameEpoch++;still.hidden=true;presented=null;settling=false
}
function frameMatches(t){
 if(presented==null)return true
 if(frameTrack&&timestamps)return visualIndex(presented+.00001)===visualIndex(t)
 if(!navigation||Math.abs(navigation.time-t)>.003)return Math.abs(presented-t)<=.12
 if(!timestamps)return Math.abs(presented-t)<.05
 const start=frameTarget(timestamps,t,0,v.duration)
 return Math.abs(presented-start)<.006
}
function captureFrame(){
 if(busy||!v.paused||v.seeking||!v.videoWidth||v.readyState<2)return
 const epoch=++frameEpoch
 settling=true
 const paint=()=>{
  if(epoch!==frameEpoch||busy||v.seeking||!v.paused)return
  // A paused seek can finish while the compositor still shows the old shot.
  if(!frameMatches(v.currentTime)){
   still.hidden=true;settling=false;return
  }
  const ratio=Math.min(1,1440/v.videoWidth,1080/v.videoHeight)
  still.width=Math.round(v.videoWidth*ratio);still.height=Math.round(v.videoHeight*ratio)
  try{stillPen.drawImage(v,0,0,still.width,still.height);still.hidden=false}
  catch{still.hidden=true}
  settling=false;dirty=true
 }
 requestAnimationFrame(()=>requestAnimationFrame(paint))
 // Refresh once for delayed decoder presentation on paused mobile players.
 setTimeout(paint,140)
}
v.addEventListener('seeking',()=>{discardFrame();oc.clearRect(0,0,600,450)})
v.addEventListener('seeked',captureFrame)
v.addEventListener('pause',captureFrame)
v.addEventListener('loadeddata',captureFrame)
v.addEventListener('play',discardFrame)
v.addEventListener('emptied',discardFrame)
if(v.requestVideoFrameCallback){
 const frame=(now,meta)=>{
  if(!busy&&!v.seeking){
   presented=meta.mediaTime
   if(v.paused)captureFrame()
  }
  v.requestVideoFrameCallback(frame)
 }
 v.requestVideoFrameCallback(frame)
}
let hasMap=false,freshStudy=false,trackDirection=0
// Shade only the region spanned by the displayed wires. The hand
// highlight is a separate layer and can disappear without losing the neck.
function shadeBoard(point,a,b,top,bottom,alpha=.18,rgb="79,231,190"){
 oc.save()
 oc.fillStyle='rgba('+rgb+','+alpha+')'
 oc.beginPath()
 for(const [x,h] of [[a,top],[b,top],[b,bottom],[a,bottom]])oc.lineTo(...point(x,h))
 oc.closePath();oc.fill();oc.restore()
}
function visualIndex(t){
 return frameTrack?frameIndex(frameTrack.times,t):Math.floor(t/.03+1e-7)
}
function visualRow(t){
 return (frameTrack?.rows??data)[visualIndex(t)]
}
// Draw in 600 x 450 analysis units on a backing store sized to the
// displayed video, so lines stay sharp on large and high density screens.
function fitOverlay(){
 if(!v.videoWidth||!v.clientWidth)return
 const scale=Math.min(v.clientWidth/v.videoWidth,v.clientHeight/v.videoHeight)
 const w=scale*v.videoWidth,h=scale*v.videoHeight,ratio=devicePixelRatio||1
 Object.assign(overlay.style,{width:w+'px',height:h+'px',left:(v.clientWidth-w)/2+'px',top:(v.clientHeight-h)/2+'px'})
 const W=Math.max(600,Math.round(w*ratio)),H=Math.max(450,Math.round(h*ratio))
 if(overlay.width!==W||overlay.height!==H){overlay.width=W;overlay.height=H}
 oc.setTransform(W/600,0,0,H/450,0,0)
}
// Every candidate from the first pass, before fusion, in its own colour.
const rawColours={classic:'#ff6b6b',grid:'#66f2c3',glints:'#ff5cf0',short:'#ff9ff3',inlays:'#5ce1ff',angle:'#ffa94d',nut:'#ffd43b',outline:'#f8f9fa'}
function drawRaw(t){
 const raw=rawTrack?.[visualIndex(t)]
 if(!raw)return
 oc.save();oc.lineWidth=1.3;oc.setLineDash([4,2])
 const line=(a,b)=>{oc.beginPath();oc.moveTo(...a);oc.lineTo(...b);oc.stroke()}
 for(const [key,b] of Object.entries(raw)){
  if(!b)continue
  oc.strokeStyle=rawColours[key]
  if(key==='classic'){
   const {F,D,K,Y,S,nut}=b,flip=trackDirection===1
   const at=(f,r)=>{const x=wire(F,D,nut,22-f),u=x+K*r;return [flip?600-u:u,Y+S*(x-300)+19+r]}
   for(let f=nut?0:10;f<=22;f++)line(at(f,-19),at(f,4.35*D-19))
   continue
  }
  const board={...b,flip:trackDirection===1}
  if(!board.width||!Number.isFinite(board.m))continue
  const ends=[board.heel,board.nut??board.tip].filter(Number.isFinite)
  if(ends.length===2)for(const h of [0,board.width])line(overlayPoint(board,ends[0],h),overlayPoint(board,ends[1],h))
  for(const x of board.wires||[])line(overlayPoint(board,x,0),overlayPoint(board,x,board.width))
 }
 oc.restore()
}
function drawOverlay(t){
 const hint=$('mapNote'),row=visualRow(t)
 const explanation=!data.length?'':!hasMap?(trackDirection===2?'Choose a nut direction and Reanalyse for video tracking.':dataWasConcert?'Reviewed frets '+row?.[4]+'–'+row?.[5]+' · No camera overlay':'No video lock in this analysis.') :
  row?.[17]?.numberedBy?.inlays?'Wires · Numbers from inlay dots':row?.[17]?.numberedFrom&&!row[17].motion?'Wires · Numbers from nearby frames':row?.[17]?.shadow!=null?'Inlays · Hand shadow':row?.[17]?.blend?'Visible inlays · Transition':row?.[17]?.motion?'Tracked · '+row[17].motion.count+' landmarks':row?.[17]?.heldGrid?'Inferred grid':row?.[17]?.glints?(row[17].heldGrid?'Held grid':row[17].anchor!=null?'12th fret · Inlays':row[17].edge?'Visible wires · Perspective':'Visible wires · Partial neck'):row?.[17]?.profileFit?'Guitar match · Fret grid':row?.[17]?.fromHeel?(row[11]==='review'?'Neck joint · Reviewed range':'Neck joint · Fret grid'):row?.[17]?.hand!=null?'Inlays · Hand estimate':row?.[17]?.inlays?(row[11]==='review'?'Inlays · Reviewed hand range':'Inlays · Hand unclear'):row?.[17]?'Neck mapped · Hand unclear':row?.[7]?'Close-up grid · Hand seen':!row?.[15]?'No visual lock in this frame':''
 const check=markExplanation(t)
 const text=check?(explanation?explanation+' · ':'')+check:explanation
 hint.hidden=!($('showmap').checked||marking)||!text
 if(!hint.hidden&&hint.textContent!==text)hint.textContent=text
 fitOverlay()
 oc.clearRect(0,0,600,450)
 if(!($('showmap').checked||marking)||v.seeking||settling||v.readyState<2)return
 if(v.paused&&!frameMatches(t)){$('mapNote').hidden=false;$('mapNote').textContent='Waiting for matching frame';return}
 paintOverlay(t)
}
// Draws into oc in 600 x 450 analysis units. The mark view reuses it.
function paintOverlay(t){
 if($('showmap').checked)drawMap(t)
 // Raw candidates and marks sit on top of the fused result.
 if($('showRaw').checked)drawRaw(t)
 drawMarks(t)
}
function drawMap(t){
 let d=visualRow(t),geo=d?.[7]
 const boardMap=d?.[15]?.maple?d[15]:d?.[17]
 if(boardMap&&!geo){
  const {heel,nut,m,c,width,lean,wires,flip,thumb,hand,index}=boardMap
  const point=(x,h)=>overlayPoint(boardMap,x,h)
  const line=(a,b)=>{oc.beginPath();oc.moveTo(...a);oc.lineTo(...b);oc.stroke()}
  oc.save()
  if(boardMap.clipTop){oc.beginPath();oc.rect(0,boardMap.clipTop,600,450-boardMap.clipTop);oc.clip()}
  if(boardMap.heldGrid||boardMap.outline)oc.setLineDash([4,3])
  const rgb=boardMap.motion?'88,191,255':boardMap.heldGrid?'255,190,86':'102,242,195'
  oc.lineWidth=1;oc.strokeStyle='rgba('+rgb+',.82)'
  if(boardMap.outline){
   oc.strokeStyle='#8df6ce';oc.lineWidth=2
   line([flip?599-heel:heel,m*heel+c],[flip?599-nut:nut,m*nut+c])
   oc.restore();return
  }
  // Legacy unanchored fits extrapolated 22 wires from only 13 samples.
  const legacyFit=boardMap.partial&&!boardMap.angled&&!boardMap.head&&!boardMap.glints&&wires.length===22
  const visible=legacyFit?wires.slice(-13):wires.slice((boardMap.first||1)-1)
  shadeBoard(point,heel,legacyFit?visible[0]:nut,0,width,boardMap.heldGrid ? .12 : .2,rgb)
  for(const h of [0,width])line(point(heel,h),point(legacyFit?visible[0]:nut,h))
  for(const [j,x] of visible.entries()){
   if(boardMap.glints&&!boardMap.heldGrid)oc.setLineDash(boardMap.inferred?.includes(j)?[3,3]:[])
   line(point(x,0),point(x,width))
  }
  oc.setLineDash([])
  oc.font='bold 9px monospace';oc.textAlign='center'
  if(boardMap.anchor!=null){
   for(const f of [3,5,7,9,12,15,17,19,21]){
    const j=boardMap.anchor+f-12
    if(j<0||j+1>=wires.length)continue
    const [x,y]=point((wires[j]+wires[j+1])/2,-11)
    oc.fillStyle='#101820dc';oc.fillRect(x-7,y-7,14,12)
    oc.fillStyle=f===12?'#8df6ce':'white';oc.fillText(f,x,y+2)
   }
  }
  for(const f of boardMap.partial?[]:[3,5,7,9,12,15,17]){
   if(f<=(boardMap.first||0))continue
   if(!wires[f-1])break
   const [x,y]=point((wires[f-2]+wires[f-1])/2,boardMap.block?-7:-13)
   if(boardMap.block){
    const scale=.75*v.videoWidth/v.videoHeight
    oc.save();oc.translate(x,y);oc.scale(1,scale);oc.font='bold 12px monospace'
    oc.fillStyle='#101820dc';oc.fillRect(-9,-9,18,16)
    oc.fillStyle=f===12?'#8df6ce':'white';oc.fillText(f,0,3)
    oc.restore();continue
   }
   oc.fillStyle='#101820dc';oc.fillRect(x-7,y-7,14,12)
   oc.fillStyle='white';oc.fillText(f,x,y+2)
  }
  oc.strokeStyle='#ffbf77';oc.lineWidth=2
  if(boardMap.inlays&&hand==null&&d[11]==='review'&&d[4]>boardMap.first){
   const a=wires[d[4]-2],b=wires[d[5]-1]
   oc.fillStyle='#8df6ce38';oc.beginPath()
   for(const [x,h] of [[a,0],[a,width],[b,width],[b,0]])oc.lineTo(...point(x,h))
   oc.closePath();oc.fill();oc.strokeStyle='#8df6ce';line(point(a,0),point(a,width));line(point(b,0),point(b,width))
  }
  if(!boardMap.inlays&&(!boardMap.partial||boardMap.head))line(point(nut,0),point(nut,width))
  oc.setLineDash([])
  if(hand!=null){
   const a=index===1?nut:wires[index-2],b=wires[index+2]
   if(a!=null&&b!=null){
    oc.fillStyle='rgba(141,246,206,.16)'
    oc.beginPath()
    for(const [x,h] of [[a,0],[a,width],[b,width],[b,0]])oc.lineTo(...point(x,h))
    oc.closePath();oc.fill()
   }
   oc.strokeStyle='#8df6ce';oc.beginPath()
   if(boardMap.block){
    oc.save();oc.translate(flip?599-hand:hand,m*hand+c)
    oc.scale(1,.75*v.videoWidth/v.videoHeight)
    oc.arc(0,0,width*1.05,0,Math.PI*2);oc.restore()
   }else oc.arc(flip?599-hand:hand,m*hand+c,width*.57,0,Math.PI*2)
   oc.stroke()
   if(thumb!=null){
    oc.fillStyle='#ffbf77';oc.beginPath();// Saved inlay thumbs include a half-width offset from the original renderer.
    oc.arc(...point(boardMap.inlays?thumb-width*lean/2:thumb,-5),4,0,Math.PI*2);oc.fill()
   }
  }
  oc.restore();return
 }
 if(d?.[15]&&!geo){
  const {heel,nut,hand,tip,m,c,flip,width}=d[15]
  const X=x=>flip?599-x:x
  oc.save();oc.lineWidth=2;oc.strokeStyle='#8df6ce'
  oc.beginPath();oc.moveTo(X(heel),heel*m+c);oc.lineTo(X(tip),tip*m+c);oc.stroke()
  if(d[15].angled||d[15].head){
   shadeBoard((x,h)=>overlayPoint(d[15],x,h),heel,nut,0,width)
   oc.save();oc.strokeStyle='rgba(141,246,206,.75)';oc.lineWidth=1
   for(const x of d[15].wires.concat(d[15].head?[nut]:[])){
    if(x===nut)oc.strokeStyle='#ffbf77'
    const u=x+d[15].lean*width
    oc.beginPath();oc.moveTo(X(x),m*x+c-width/2);oc.lineTo(X(u),m*u+c+width/2);oc.stroke()
   }
   oc.restore()
  }
  const arm=d[15].arm
  const cy=hand*m+c+(arm?width*.7:0)
  if(arm){
   const wrist=hand+arm.slope*width*3
   oc.setLineDash([4,3]);oc.beginPath();oc.moveTo(X(hand),cy)
   oc.lineTo(X(wrist),wrist*m+c+4*width);oc.stroke();oc.setLineDash([])
  }
  oc.beginPath();oc.arc(X(hand),cy,width*((d[15].head||d[15].outline) ? .72 : 1.45),0,Math.PI*2);oc.stroke()
  if(!d[15].head&&!d[15].angled&&!d[15].age&&!d[15].zoom){oc.fillStyle='#ffbf77';oc.fillRect(X(nut)-1,nut*m+c-width,3,2*width)}
  oc.restore();return
 }
 if(!geo||d[4]==null)return
 let [F,D,K,Y,S,nut,flip]=geo
 let xAt=f=>wire(F,D,nut,22-f)
 let point=(f,r)=>{
 let x=xAt(f),y=Y+S*(x-300)+19+r
 x+=K*r
 return [flip?600-x:x,y]
 }
 let edge=(f,colour,width)=>{
 let top=point(f,-19),bottom=point(f,4.35*D-19)
 oc.beginPath();oc.moveTo(...top);oc.lineTo(...bottom);oc.strokeStyle=colour;oc.lineWidth=width;oc.stroke()
 }
 const firstWire=nut?1:Math.max(1,d[4]-2)
 shadeBoard(point,nut?0:firstWire,22,-19,4.35*D-19)
 shadeBoard(point,d[4]-1,d[5],-19,4.35*D-19,.14)
 paintCells(d,(s,f,colour)=>{
 let r=(.39+(5-s)*.68)*D-19
 oc.beginPath()
 for(let [df,dy] of [[0,-.34],[-1,-.34],[-1,.34],[0,.34]])oc.lineTo(...point(f+df,r+dy*D))
 oc.closePath();oc.fillStyle=colour;oc.fill()
 })
 // With no nut anchor the pickup fit extrapolates poorly towards the
 // headstock, especially on foreshortened necks. Bound the visible grid.
 for(let f=firstWire;f<=22;f++)edge(f,'rgba(70,203,255,.65)',.8)
 if(nut)edge(0,'#ffbd62',2)
 for(let f of [3,5,7,9,12,15,17,19,21]){
 if(f<firstWire)continue
 let [x,y]=point(f-.5,-25)
 oc.fillStyle='#0a1725df';oc.fillRect(x-8,y-7,16,12)
 oc.fillStyle='white';oc.textAlign='center';oc.font='bold 9px monospace';oc.fillText(f,x,y+2)
 }
 for(let f=d[4]-1;f<=d[5];f++)edge(f,f===d[4]-1?'#ffcd65':'#21f3bd',2)
}
const tab=$('tablature'),pen=tab.getContext('2d')
let harmony=[],chordError=false,hitChords=[]
const chordName=c=>c?.label?c.label+(c.uncertain?'?':''):'—'
function chordAt(t){return harmony.find(c=>c.start<=t&&t<c.end)}
async function analyseMix(samples){
 const report=n=>$('status').textContent='Original mix · estimating chords '+n+'%'
 report(0)
 harmony=await chords(samples,Number($('tune').value)/100,report)
}
function drawChords(t,offset,cursor,W,ratio){
 const canvas=$('harmony'),g=canvas.getContext('2d')
 if(canvas.width!==Math.round(W*ratio)||canvas.height!==Math.round(40*ratio)){
  canvas.width=Math.round(W*ratio);canvas.height=Math.round(40*ratio)
 }
 g.setTransform(ratio,0,0,ratio,0,0)
 g.fillStyle='#11161e';g.fillRect(0,0,W,40)
 const current=chordAt(t)
 const label=chordError?'Audio unavailable':chordName(current)
 if($('nowChord').textContent!==label)$('nowChord').textContent=label
 hitChords=[]
 if(!events.length||!harmony.length)return
 function xAt(s){
  let lo=0,hi=events.length
  while(lo<hi){let mid=(lo+hi)>>1;if(events[mid].end<=s)lo=mid+1;else hi=mid}
  let e=events[lo]
  return offset+(e?e.tx+e.span*clamp((s-e.t)/Math.max(.001,e.end-e.t),0,1):tabEnd)
 }
 g.font='bold 16px system-ui';g.textBaseline='middle'
 for(const c of harmony){
  const left=Math.max(0,xAt(c.start)),right=Math.min(W,xAt(c.end))
  if(right<=left)continue
  const on=c===current
  g.fillStyle=on?'#3b3554':'#242a37';g.fillRect(left,1,right-left-1,38)
  g.fillStyle=on?'#e4d6ff':'#acb7ca'
  if(right-left>26)g.fillText(chordName(c),left+8,20,right-left-14)
  hitChords.push({left,right,t:c.start})
 }
 g.fillStyle='#8df6ce';g.fillRect(cursor,0,2,40)
}
$('harmony').onclick=e=>{
 const hit=hitChords.find(h=>e.offsetX>=h.left&&e.offsetX<h.right)
 if(!hit||busy||separating)return
 v.pause();if(B!=null&&(hit.t<A||hit.t>=B))$('clear').click();v.currentTime=hit.t+.001
}
$('chordExport').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['start,end,chord,uncertain\n'+harmony.map(c=>[c.start.toFixed(3),c.end.toFixed(3),c.label,c.uncertain].join(',')).join('\n')],{type:'text/csv'}))
 a.download='SOLO-chords.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}

let tabEnd=0,tabHits=[]
function layoutTab(){
 stampNotes(events,timestamps)
 let x=0
 for(let e of events){
 let label=e.m?String(e.f):'',marks=''
 if(e.m&&!e.fixed){
 let bend=bends.filter(b=>b[0]<e.end&&b[1]>e.t).sort((a,b)=>b[2]-a[2])[0]
 let slide=slides.find(s=>s.active&&s.end===e.end)
 if(bend){
 let target=e.f+Math.max(1,Math.round(bend[2]))
 label+=bend[4]?'b'+(bend[2]/2).toFixed(2)+'t':'b'+target
 if(amount(bend[1])<.42||amount(e.end-.03)<.35&&e.end>bend[1]+.025)label+='r'+e.f
 }
 if(vibratos.some(b=>b[0]<e.end&&b[1]>e.t))marks='~'
 if(slide)label+=slide.to>slide.from?'/':'\\'
 }
 e.tx=x;e.label=label;e.marks=marks;e.span=Math.max(34,label.length*10+14,(e.end-e.t)*154)
 x+=e.span
 }
 x=0
 for(let j=0;j<events.length;j++){
 let e=events[j],next=events[j+1]
 e.nextWidth=Math.max(16,(next?.label.length||0)*5+7);e.tx=x;e.span=Math.max(e.span,(e.label.length+(next?.label.length||0))*5+14)
 x+=e.span
 }
 tabEnd=x
}
const arpInk='#64d7ff',tripletInk='#ff95c5'
const noteInk=e=>e?.arp?arpInk:e?.triplet?tripletInk:'#8df6ce'
function drawTab(t,i){
 const W=tab.clientWidth||900,H=tab.clientHeight||152,ratio=Math.min(3,window.devicePixelRatio||1)
 if(tab.width!==Math.round(W*ratio)||tab.height!==Math.round(H*ratio)){tab.width=Math.round(W*ratio);tab.height=Math.round(H*ratio)}
 pen.setTransform(ratio,0,0,ratio,0,0)
 pen.fillStyle='#11161e';pen.fillRect(0,0,W,H)
 let active=events[i],cursor=Math.max(93,W*.29),pos=active?active.tx+active.span*clamp((t-active.t)/(active.end-active.t),0,1):tabEnd
 let offset=cursor-pos
 drawChords(t,offset,cursor,W,ratio)
 pen.textAlign='center';pen.textBaseline='middle';pen.font='bold 14px monospace'
 const top=H<135?24:32,spacing=(H-top-11)/5
 for(let j=0;j<6;j++){
 let y=top+j*spacing
 pen.fillStyle='#a5b3be';pen.fillText('eBGDAE'[j],15,y)
 pen.fillStyle='#536272';pen.fillRect(32,y,W-32,1)
 }
 pen.fillStyle='#8898a8';pen.fillRect(31,top,2,5*spacing+1)
 pen.save();pen.beginPath();pen.rect(34,0,W-34,H);pen.clip()
 pen.fillStyle='#8df6ce22';pen.fillRect(cursor-5,0,10,H)
 pen.fillStyle='#8df6ce';pen.fillRect(cursor,0,1.5,H)
 tabHits=[]
 for(let e of events){
 let x=offset+e.tx
 if(e.triplet?.slot===0){
  const last=offset+e.triplet.group[2].tx,mid=(x+last)/2
  if(last>32&&x<W){
   pen.save();pen.strokeStyle=tripletInk;pen.fillStyle=tripletInk;pen.font='bold 13px system-ui'
   pen.beginPath();pen.moveTo(x,15);pen.lineTo(x,8);pen.lineTo(mid-8,8)
   pen.moveTo(mid+8,8);pen.lineTo(last,8);pen.lineTo(last,15);pen.stroke();pen.fillText('3',mid,9);pen.restore()
  }
 }
 if(x+e.span<32||x>W+50)continue
 if(!e.m){if(e.rejected){pen.fillStyle='#ffbf77';pen.fillText('?',x,11)}continue}
 let y=top+spacing*e.s,w=e.label.length*9.65+6,on=e===active
 pen.fillStyle=on?noteInk(e):'#11161e';pen.fillRect(x-w/2,y-spacing/2,w,spacing)
 pen.font='bold '+Math.min(16,Math.floor(spacing-1))+'px monospace';pen.fillStyle=on?'#10241e':e.arp||e.triplet?noteInk(e):e.end<t?'#97a5b8':'#f3f0e9'
 pen.fillText(e.label,x,y+1)
 for(const p of e.extra||[]){
  const yy=top+spacing*p.s
  pen.fillStyle=on?'#dfd2ff':'#11161e';pen.fillRect(x-12,yy-spacing/2,24,spacing)
  pen.fillStyle=on?'#17132a':'#cbb7ff';pen.fillText(String(p.f),x,yy+1)
  tabHits.push({x,y:yy,t:e.t})
 }
 if(e.span>55&&e.span>w/2+e.nextWidth+14){
 pen.fillStyle=on?'#8df6ce':'#889ead'
 let l=x+w/2+3,r=x+e.span-(e.nextWidth||18)
 if(e.marks){pen.beginPath();for(let z=l;z<r;z++)pen.lineTo(z,y+2.5*Math.sin((z-l)*.57));pen.strokeStyle='#bb9bff';pen.lineWidth=1.7;pen.stroke()}
 else pen.fillRect(l,y-1,Math.max(0,r-l),2)
 }else if(e.marks){pen.fillStyle='#bb9bff';pen.fillText('~',x,10)}
 tabHits.push({x,y,t:e.t})
 }
 pen.restore()
}
tab.onclick=e=>{
 if(busy||!tabHits.length)return
 let dist=h=>Math.hypot(h.x-e.offsetX,h.y-e.offsetY);let hit=tabHits.reduce((a,b)=>dist(a)<dist(b)?a:b)
 v.pause();if(B!=null&&(hit.t<A||hit.t>=B))$('clear').click();seekPaused(noteSeekTime(timestamps,hit.t,v.duration))
}

function drawNoteLink(i,t,dx,dy){
 const active=events[i]
 const links=noteTrail(events,i,t)
 if(!links.length)return
 ctx.save()
 ctx.lineCap='round'
 for(const {source,target,progress,alpha} of links){
  const x=82+66*source.f+(source===active?dx:0)
  const y=56+40*source.s+(source===active?dy:0)
  const u=82+66*target.f+(target===active?dx:0)
  const v=56+40*target.s+(target===active?dy:0)
  const repeat=source.f===target.f&&source.s===target.s
  const tipX=x+(u-x)*progress,tipY=y+(v-y)*progress
  ctx.globalAlpha=alpha
  for(const [ink,width] of [['#141721',10],['#ff765e',5]]){
   ctx.strokeStyle=ink;ctx.fillStyle=ink;ctx.lineWidth=width
   ctx.beginPath()
   if(repeat){
    ctx.arc(tipX,tipY,26,-Math.PI/2,2*Math.PI*progress-Math.PI/2)
   }else{
    ctx.moveTo(x,y);ctx.lineTo(tipX,tipY)
   }
   ctx.stroke()
   if(!repeat){
    ctx.beginPath();ctx.arc(x,y,width===10?10:7,0,2*Math.PI);ctx.fill()
    if(progress<1){
     ctx.beginPath();ctx.arc(tipX,tipY,width===10?9:6,0,2*Math.PI);ctx.fill()
    }
   }
  }
 }
 ctx.restore()
}
function draw(e,n,amt=0,t=0){
 let slide=motion(t,e),vibrating=!e?.fixed&&e?.f&&vib[Math.floor(t/.03)]
 let dx=0
 if(slide){
 let q=(t-slide.t)/.03,k=Math.floor(q),a=slide.path
 let frac=clamp(((a[k]??a.at(-1))+(q-k)*((a[k+1]??a.at(-1))-(a[k]??a.at(-1)))-a[0])/(a.at(-1)-a[0]),0,1)
 dx=66*(slide.to-slide.from)*frac
 }
 if(!e?.m||e.fixed||!e.f)amt=0
 let combined=vibrating&&bends.some(b=>b[3]&&t>=b[0]&&t<b[1]+.03)
 let dy=Math.min(amt*(vibrating&&!combined?6:14),32)
 $('bend').textContent=slide?'Slide  '+e.f+' → '+n.f+'  ·  '+name(n.m):combined?'↗ Bend + vibrato · '+name(e.m+Math.round(amt)):vibrating?'∿  Vibrato':amt>.08?'↗ Bend  +'+amt.toFixed(2)+' st  ·  '+name(e.m+Math.round(amt)):''

 ctx.clearRect(0,0,1600,300);ctx.fillStyle='#302b29';ctx.fillRect(80,39,1500,235)
 let d=visualRow(t),lo=d?.[4],hi=d?.[5]
 const preview=!e?.m&&n&&n.t>=t&&n.t-t<=1.25&&$('shapes').checked?n:null
 const foundation=e?.map??preview?.map??(n?.map&&n.t-t<=.8&&
  n.map.label===chordAt(t)?.label?n.map:null)
 const guessed=e?.window!=null&&(lo==null||e.priorFret!=null)
 const between=lo==null&&!guessed&&d?.[15]
 if(between){lo=between.index;hi=lo+3}
 if(guessed){lo=e.window;hi=lo+3}
 const bassEstimate=e?.thumbBass&&!e.fixed&&e.s===5
 if(bassEstimate){lo=e.lo;hi=e.hi}
 const ahead=lo==null&&preview?.window!=null
 if(ahead){lo=preview.window;hi=lo+3}
 if(lo!=null){
 ctx.fillStyle=['seen','review'].includes(d?.[11])?'rgba(87,220,201,.19)':'rgba(155,153,237,.24)';ctx.fillRect(50+66*lo,39,(hi-lo+1)*66,235)
 ctx.fillStyle='rgba(87,220,201,.16)';ctx.fillRect(50+66*lo,39,66,235);ctx.fillStyle='#69cdbc';ctx.fillRect(50+66*lo,274,(hi-lo+1)*66,4)
 }
 paintCells(d,(s,f,colour)=>{ctx.fillStyle=colour;ctx.fillRect(52+66*f,38+s*40,60,36)})
 $('scope').textContent=lo!=null?(bassEstimate?'Thumb estimate':ahead?'Up next':d?.[18]?.position!=null&&!d[18].observed?'Inferred motion':d?.[11]==='position'?'Held estimate':d?.[11]==='outline'?'Outline estimate':d?.[15]?.support?'Mapped position':d?.[11]==='nut'?'Nut estimate':between?.angled?'Angled estimate':between?'Wide estimate':guessed?(d?.[15]?.angled?'Angled estimate':e.wideIndex!=null?'Wide estimate':e.shape?'Shape estimate':'Phrase estimate'):d[11]==='fade'?'Fade hold':d[11]==='early'?'First lock':d[11]==='held'?'Held':d[11]==='wide'?'Wide':d[11]==='inferred'?'Inferred':d[11]==='review'?'Reviewed':'Tracked')+' · '+lo+'–'+hi:d?.[6]?'Audio only':'Tracking lost'
 if(n&&lo!=null&&(n.f<lo||n.f>hi)&&!slide)n=null
 ctx.textAlign='center';ctx.font='21px system-ui'
 for(let f=0;f<=22;f++){let x=82+f*66;ctx.fillStyle='#b3bbc5';ctx.fillText(f,x,26);ctx.fillStyle=f?'#807773':'#eee1c7';ctx.fillRect(x+31,39,f?3:7,235)
 if([3,5,7,9,12,15,17,19,21].includes(f))for(let y of f===12?[96,216]:[156]){ctx.beginPath();ctx.arc(x,y,7,0,7);ctx.fillStyle='#746b61';ctx.fill()}}
 strings.forEach((m,i)=>{ctx.fillStyle='#c9c7bf';ctx.fillText(names[m%12],26,64+i*40);let y=56+i*40,x=82+(e?.f||0)*66
 if(amt&&i===e.s){
 ctx.strokeStyle='#8df6ce';ctx.lineWidth=3+i*.65;ctx.beginPath();ctx.moveTo(56,y);ctx.lineTo(x,y+dy);ctx.lineTo(1580,y);ctx.stroke()
 }else ctx.fillRect(56,y,1524,1.5+i*.73)})
 if(pattern&&lo!=null&&$('scaleDots').checked)strings.forEach((o,s)=>{
 for(let f=lo;f<=hi;f++)if(pattern.pcs.includes((o+f)%12)){
 ctx.beginPath();ctx.arc(82+66*f,56+s*40,6,0,7);ctx.fillStyle='#cbb7ff';ctx.fill()
 }
 })
 const mapped=foundation&&foundation.placed.every(p=>lo!=null&&p.f>=lo&&p.f<=hi)
 if(mapped){
  ctx.save();ctx.strokeStyle='rgba(255,220,149,.82)';ctx.lineWidth=2.5
  for(const p of foundation.placed){
   ctx.beginPath();ctx.arc(82+66*p.f,56+40*p.s,13,0,Math.PI*2);ctx.stroke()
  }
  ctx.restore()
 }
 $('gripMap').textContent=mapped?'○ '+foundation.label+(foundation.form?' · '+foundation.form+' shape':' grip')+(preview?' ahead':''):''
 if(e?.arp){
  ctx.strokeStyle=arpInk;ctx.lineWidth=2
  for(const p of e.arp.notes.slice(0,3)){
   if(p===e)continue
   ctx.beginPath();ctx.arc(82+p.f*66,56+p.s*40,14,0,Math.PI*2);ctx.stroke()
  }
 }
 drawNoteLink(idx,t,dx,dy)
 for(const p of e?.extra||[]){
  const x=82+p.f*66,y=56+p.s*40
  ctx.beginPath();ctx.arc(x,y,19,0,7);ctx.fillStyle='#dfd2ff';ctx.fill()
  ctx.fillStyle='#17132a';ctx.fillText(String(p.f),x,y+7)
 }
 for(let p of [n,e])if(p&&p.s>=0){let x=82+p.f*66+(p===e?dx:0),y=56+p.s*40+(p===e?dy:0);ctx.beginPath();ctx.arc(x,y,p===e?21:16,0,7);ctx.strokeStyle='#ffbf77';ctx.lineWidth=3;if(p===e){ctx.fillStyle=noteInk(e);ctx.fill();ctx.fillStyle='#10241e';ctx.font='bold 22px system-ui';ctx.fillText(slide?(dx>0?'→':'←'):p.f,x,y+8)}else ctx.stroke()}
 $('note').textContent=e?.m?name(e.m):'—';$('pos').textContent=e?.m?'String '+(e.s+1)+' · Fret '+e.f:e?.rejected?'Unconfirmed':''
 $('info').textContent=e?.fixed?'Manual correction':d?.[18]?.position!=null&&!d[18].observed?'Reconstructed from visual anchors':d?.[11]==='position'?'Held between visual estimates':d?.[11]==='outline'?'Estimated from neck and hand':d?.[15]?.support?(d[15].heldGrid?'Grid held between frames':d[15].thumb!=null?'Amber dot · Estimated thumb':'Estimated from fingers'):d?.[11]==='nut'?'Position from nut and fret wires':d?.[11]==='fade'?'Holding through transition':d?.[11]==='wide'?'Wide view + phrase estimate':d?.[11]==='inferred'?'Estimated from phrase':d?.[11]==='review'?'From reviewed close-up':d?.[10]?'Lead harmonic tracked':e?.rejected?'No supported position':d?.[11]==='early'?'Using first close-up':d?.[11]==='held'?'Using last tracked position':lo!=null?(cell(d,e?.s,e?.f)>=28?'Finger coverage detected':cell(d,e?.s,e?.f)<-18?'Looks exposed · check note':'Finger coverage unclear'):'Audio estimate'
 $('up').textContent=n?'Next  ○  '+name(n.m)+' · '+(n.s+1)+' / '+n.f:''
 $('guess').textContent=bassEstimate?'Possible thumb fretting':e?.m?(e.f?((!e.fixed&&lo!=null&&!slide?['Index','Middle','Ring','Little'][e.f-lo]:null)||e.finger)+' finger suggested':'Open string'):''
 const description=[bassEstimate?'Low E string':'',e?.recovered?'Treble recovery':'',e?.arp?e.arp.label+' arpeggio':e?.shape,e?.triplet?'Triplet '+(e.triplet.slot+1)+'/3':''].filter(Boolean).join(' · ')
 $('alternative').style.color=e?.triplet?tripletInk:e?.arp?arpInk:'#ffbf77'
 $('alternative').textContent=description?description+' · estimate':e?.alt||''
 if(between&&!e?.m)$('info').textContent='Hand visible · no confirmed attack'
 if(guessed){
 const grip=e.context?.best
 const fits=grip&&lo<=grip.lo&&hi>=grip.hi
 $('info').textContent=fits?e.context.label+(grip.form?' · '+grip.form:'')+' shape'+(e.context.near!=null?' · near fret '+Math.round(e.context.near):' · inferred'):e.anchor?.hold&&Math.abs(lo-e.anchor.fret)<=1?'Held across gap · inferred':e.context?.near!=null&&Math.abs(lo-e.context.near)<=2?'Near fret '+Math.round(e.context.near)+' · estimated':'Position inferred from fingering'
 }
 $('edit').classList.toggle('on',editing);$('hint').textContent=editing?'Select the correct string and fret on the diagram.':'Space to play or pause · Arrow keys step through notes · Drag the playhead to scrub'
}
function stamp(t){
 let ms=Math.round(t*1000),pad=n=>String(n).padStart(2,'0')
 return pad(Math.floor(ms/60000))+':'+pad(Math.floor(ms/1000)%60)+'.'+String(ms%1000).padStart(3,'0')
}
$('debug').onclick=()=>{
 let open=$('diagnosis').hidden
 $('diagnosis').hidden=!open
 $('debug').setAttribute('aria-expanded',String(open))
 $('debug').classList.toggle('on',open)
 dirty=true
}
function reference(e,t){
 $('refId').textContent=e?.m?e.id:'#—'
 if($('diagnosis').hidden)return
 let d=data[Math.floor(t/.03+1e-7)]
 $('refStart').textContent=e?.m?stamp(e.t):'—'
 $('noteFrame').textContent=e?.m&&e.frameNumber?(e.frameEstimated?'≈ ':'')+e.frameNumber+' · '+stamp(e.frameStart):'—'
 $('refHz').textContent=d?.[0]&&d[3]?Math.round(d[3])+' Hz · '+name(d[0]):'—'
 $('refTrace').textContent=d?.[13]==='harmonic'?'Harmonics · mapped range':d?.[13]==='stem'?'Guitar stem':d?.[13]==='bridge'?'Brief gap · estimated':d?.[13]==='follow'?'Sustain · original mix':d?.[0]?'Lead detection':'—'
 shotStatus(visualRow(t),t)
 const lower=e?.originalMidi||d?.[15]&&e?.m===d[0]-12
 if(e?.thumbBass&&!e.fixed)$('refTrace').textContent='Bass peak + thumb · inferred'
 else if(e?.recovered)$('refTrace').textContent='Treble over bass · inferred'
 else if(['outline','position','nut'].includes(d?.[11])&&e?.m&&[12,19,24].includes(d[0]-e.m))$('refTrace').textContent='Lower partial · inferred'
 else if(lower)$('refTrace').textContent='Lower octave · inferred'
 $('refHand').textContent=$('scope').textContent
 $('refScale').textContent=pattern&&e?.m?names[pattern.root]+' '+(pattern.quality||'minor pent.')+' · '+(pattern.pcs.includes(e.m%12)?'Yes':'No'):'—'
 let agree=0,total=0,partials=0
 if(e?.m){
 for(let k=Math.round(e.t/.03);k<Math.round(e.end/.03);k++){
 let r=data[k];total++
 if(e.recovered?r?.[16]?.some(p=>p[0]===e.m&&p[2]>0):(lower||e.thumbBass)&&r?.[14]?.some(p=>p[0]===e.m))partials++
 if(!r?.[0]||!r[3])continue
 let pitch=69+12*Math.log2(r[3]/440)-analysisOffset
 if(Math.abs(pitch-e.m-(e.fixed?0:curve[k]||0))<=.75)agree++
 }
 }
 $('refSupport').textContent=(lower||e?.recovered||e?.thumbBass)&&total?'Direct '+agree+'/'+total+' · peak '+partials+'/'+total:total?Math.round(100*agree/total)+'% · '+agree+'/'+total:'—'
}
let analysisOffset=0
const quick=$('quickSeek')
let sliding=null,continuePlay=false
quick.onpointerdown=e=>{
 if(quick.disabled||sliding!==null||e.button!==0)return
 sliding=e.pointerId;continuePlay=!v.paused;v.pause()
 quick.setPointerCapture(sliding)
}
quick.oninput=()=>{
 if(busy||!Number.isFinite(v.duration))return
 const t=quick.valueAsNumber
 if(B!=null&&(t<A||t>=B))$('clear').click()
 v.currentTime=t
}
quick.onpointerup=quick.onpointercancel=quick.onlostpointercapture=e=>{
 if(sliding!==e.pointerId)return
 sliding=null
 if(continuePlay&&!busy&&!v.ended)v.play().catch(()=>{})
}
let lastRange='',lastBend=0,lastTech=null;function tick(){
 let t=v.currentTime,d=v.duration||1;if(!v.paused&&B!=null&&t>=B)v.currentTime=A
 if(!v.paused&&presented!=null&&Math.abs(presented-t)<.15)t=presented
 quick.disabled=busy||!Number.isFinite(v.duration)||!v.duration
 if(!quick.disabled){
  if(+quick.max!==d)quick.max=d
  if(sliding===null)quick.value=t
  $('quickTime').textContent=time(t)
  if(!$('diagnosis').hidden){
   const label=(timestamps?'':'≈ ')+((frameTrack?visualIndex(t):frameIndex(timestamps,t))+1)+(frameTrack?' / '+frameTrack.rows.length:'')
   if($('videoFrame').textContent!==label)$('videoFrame').textContent=label
  }
  quick.setAttribute('aria-valuetext',time(t)+' of '+time(d))
 }
 if(!busy){if(views.length&&document.activeElement!==$('shots')&&$('shots').selectedIndex!==shotAt[Math.floor(t/.03)])$('shots').selectedIndex=shotAt[Math.floor(t/.03)]??views.length-1;$('refTime').textContent=stamp(t);let i=events.findIndex(e=>e.end>t);let amt=amount(t);let tech=motion(t,events[i])||vib[Math.floor(t/.03)];let range=data[Math.floor(t/.03+1e-7)]?.slice(4,6).join('-')+'|'+Math.floor(t/.03)+'|'+visualIndex(t);if(range!==lastRange||i!==idx||dirty||amt!==lastBend||tech!==lastTech||tech?.active){lastRange=range;lastTech=tech;idx=i;dirty=false;lastBend=amt;draw(events[i],events.slice(i+1).find(x=>x.m),amt,t);reference(events[i],t)}
 drawOverlay(t);drawStrip(t);syncMarkFields(t);if(markOpen)renderMarkView(t);drawTab(t,i);$('clock').textContent=time(t)+' / '+time(d)
 w.clearRect(0,0,1600,86);if(A!=null){w.fillStyle='#554733';w.fillRect(A/d*1600,0,((B??d)-A)/d*1600,86)}
 for(let i=0;i<400;i++){let h=Math.min(80,Math.sqrt(data[Math.floor(i*data.length/400)]?.[1]||0)*2);w.fillStyle=i/400<t?'#8df6ce':'#596371';w.fillRect(i*4,43-h/2,3,h)}
 w.fillStyle='#ffbf77';for(let [l,r] of bends)w.fillRect(l/d*1600,81,Math.max(4,(r-l)/d*1600),5)
 w.fillStyle='#bb9bff';for(let [l,r] of vibratos)w.fillRect(l/d*1600,81,Math.max(4,(r-l)/d*1600),5)
 w.fillStyle='#67cbff';for(let s of slides)if(s.active)w.fillRect(s.t/d*1600,81,Math.max(5,(s.end-s.t)/d*1600),5)
 let x=t/d*1596;w.fillStyle='white';w.fillRect(x,0,4,86);w.beginPath();w.arc(clamp(x+2,10,1590),11,10,0,7);w.fill()}
 requestAnimationFrame(tick)}
$('play').onclick=()=>{if(busy)return;if(!blob){$('file').click();return}editing=false;dirty=true;if(v.paused){if(B!=null&&(v.currentTime<A||v.currentTime>=B))v.currentTime=A;v.play()?.catch(()=>reportError('Playback was blocked. Try opening the file in a browser.'))}else v.pause()}
v.onclick=()=>$('play').click();v.onplay=()=>$('play').textContent='Ⅱ Pause';v.onpause=()=>$('play').textContent='▶ Play'
$('speed').onchange=()=>v.playbackRate=parseFloat($('speed').value)
let drag=null,resume=false
function scrub(e){
 if(e.pointerId!==drag)return
 let r=wave.getBoundingClientRect()
 v.currentTime=clamp((e.clientX-r.left)/r.width,0,1)*v.duration
}
wave.onpointerdown=e=>{
 if(busy||drag!==null||!Number.isFinite(v.duration)||e.button!==0)return
 e.preventDefault();drag=e.pointerId;wave.setPointerCapture(drag);resume=!v.paused;v.pause();scrub(e)
}
wave.onpointermove=scrub
wave.onpointerup=wave.onpointercancel=wave.onlostpointercapture=e=>{
 if(e.pointerId!==drag)return
 if(e.type==='pointerup')scrub(e)
 drag=null
 if(B!=null&&(v.currentTime<A||v.currentTime>=B))$('clear').click()
 if(resume&&!v.ended)v.play()
}
let timestamps=null
const frameButtons=[$('prevFrame'),$('nextFrame')]
async function loadFrameTimes(file){
 cancelNavigation()
 timestamps=null
 for(const button of frameButtons)button.disabled=true
 const times=await movieIndex(file).then(frameTimes).catch(()=>null)
 if(file!==blob)return
 timestamps=times
 for(const button of frameButtons){
  button.disabled=false
  button.title=button.getAttribute('aria-label')+' · Hold to step slowly'+(times?'':' (estimated 1/30 second)')
 }
}
// Keep rapid taps independent of the display refresh and decoder latency.
let navigation=null,hold=null
function stopHold(){
 if(hold)clearTimeout(hold.timer)
 hold=null
}
function cancelNavigation(){
 stopHold()
 navigation=null
}
for(const event of ['play','emptied','loadstart'])v.addEventListener(event,cancelNavigation)
window.addEventListener('blur',stopHold)
document.addEventListener('visibilitychange',stopHold)
function navigationTime(){
 return v.seeking&&navigation?navigation.time:v.currentTime
}
function seekPaused(time){
 v.pause()
 discardFrame()
 oc.clearRect(0,0,600,450)
 dirty=true
 const request=navigation={time}
 v.currentTime=time
 // If the compositor delivered an old frame after seeked, ask once for
 // the target again. Never interrupt a later jump, playback or analysis.
 setTimeout(()=>{
  if(navigation!==request||busy||!v.paused||v.seeking||Math.abs(v.currentTime-time)>.003)return
  if(presented!=null&&!frameMatches(time)){
   discardFrame()
   v.currentTime=time
  }else if(still.hidden)captureFrame()
 },200)
}
function stepFrame(direction){
 if(busy||frameButtons[0].disabled||!Number.isFinite(v.duration))return
 const t=navigationTime(),target=frameTarget(timestamps,t,direction,v.duration)
 if(Math.abs(t-target)<.00001){v.pause();stopHold();return}
 seekPaused(target)
}
frameButtons.forEach((button,i)=>{
 const direction=i?1:-1
 let repeated=false
 button.oncontextmenu=e=>e.preventDefault()
 button.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||busy)return
  stopHold()
  repeated=false
  button.setPointerCapture(e.pointerId)
  const press=hold={id:e.pointerId}
  function repeat(){
   if(hold!==press||busy||button.disabled)return
   repeated=true
   if(!v.seeking&&!settling)stepFrame(direction)
   if(hold===press)press.timer=setTimeout(repeat,120)
  }
  press.timer=setTimeout(repeat,350)
 }
 button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>{
  if(hold?.id===e.pointerId)stopHold()
 }
 button.onclick=e=>{
  if(!repeated||e.detail===0)stepFrame(direction)
  repeated=false
 }
})
function step(k){
 if(busy||!Number.isFinite(v.duration))return
 stopHold()
 const target=noteTarget(events,navigationTime(),k)
 if(target!=null)seekPaused(noteSeekTime(timestamps,target,v.duration))
 else v.pause()
}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1)
document.onkeydown=e=>{if(/INPUT|SELECT/.test(e.target.tagName))return;if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&(e.key===','||e.key==='.')){
 e.preventDefault();stepFrame(e.key===','?-1:1);return
 }
 if(e.code==='Space'){e.preventDefault();$('play').click()}if(e.key==='ArrowRight')step(1);if(e.key==='ArrowLeft')step(-1)}
$('a').onclick=()=>{A=v.currentTime;B=null;$('range').textContent='A  '+time(A)+' · Set B to loop'}
$('b').onclick=()=>{A??=0;if(v.currentTime>A+.05){B=v.currentTime;$('range').textContent=time(A)+' → '+time(B)+' · Looping';v.currentTime=A}}
$('clear').onclick=()=>{A=B=null;$('range').textContent='Mark the start and end during playback.'}
$('edit').onclick=()=>{v.pause();editing=!editing;dirty=true}
board.onclick=e=>{if(!editing||!events[idx])return;let s=clamp(Math.round((e.offsetY*300/board.clientHeight-56)/40),0,5),f=clamp(Math.round((e.offsetX*1600/board.clientWidth-82)/66),0,22);history.push([idx,events[idx]]);events[idx]={...events[idx],s,f,m:strings[s]+f,fixed:true};editing=false;infer()}
$('undo').onclick=()=>{let h=history.pop();if(h){events[h[0]]=h[1];infer()}}
$('save').onclick=()=>{stampNotes(events,timestamps);let a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['start,end,note,string,fret,finger_suggestion,corrected,note_id,analysis_version,mix_chord,guitar_shape,triplet_position,frame_number,frame_start_seconds,frame_estimated\n'+events.filter(e=>e.m).flatMap(e=>[e,...(e.extra||[])].map(p=>[e.t.toFixed(3),e.end.toFixed(3),name(p.m),p.s+1,p.f,p.finger||'',!!e.fixed,e.id,modelVersion,chordName(chordAt(e.t)),e.arp?e.arp.label+' arpeggio':e.shape||'',e.triplet?e.triplet.slot+1:'',e.frameNumber,e.frameStart.toFixed(6),e.frameEstimated].join(','))).join('\n')],{type:'text/csv'}));a.download='SOLO.csv';a.click()}
$('file').onchange=e=>{if(e.target.files.length)load(e.target.files[0]);e.target.value=''}
$('clearStem').onclick=()=>{$('stem').value=''}
$('shapes').onchange=()=>{if(!busy&&!separating&&data.length){if(events.some(e=>e.fixed))infer();else refreshRows()}}
function showPins(){
 const list=$('pinList')
 list.replaceChildren()
 for(const pin of pins){
  const btn=document.createElement('button')
  btn.textContent=time(pin.start)+'–'+time(pin.end)+' · ~'+pin.fret+' ×'
  btn.onclick=()=>{
   if(busy||separating)return
   pins=pins.filter(p=>p!==pin);showPins();infer()
  }
  list.append(btn)
 }
}
for(let i=1;i<=22;i++)$('nearFret').add(new Option('Near fret '+i,i))
$('nearFret').value='5'
$('addPin').onclick=()=>{
 if(busy||separating||!data.length)return
 const loop=A!=null&&B!=null
 const start=loop?A:Math.max(0,v.currentTime-3),end=loop?B:Math.min(v.duration,v.currentTime+3)
 pins.unshift({start,end,fret:+$('nearFret').value})
 $('shapes').checked=true;showPins();infer()
}
$('scaleDots').onchange=()=>dirty=true
$('run').onclick=()=>load(null,true);$('reset').onclick=()=>{second=false;load()}
$('second').onclick=()=>{second=true;load()}
$('retry').onclick=()=>load(lastFile)
let activeWorker,separating=false,studyTitle,studyKey,outputUrl,isolated,region,baseline,workerCancel
let noticeTimeout
const message=t=>{
 const box=$('message')
 clearTimeout(noticeTimeout)
 box.classList.remove('notice');box.hidden=!t;box.textContent=t
 if(t&&/^SOLO .* is current/.test(t)){
  box.classList.add('notice')
  noticeTimeout=setTimeout(()=>{box.hidden=true},2500)
 }
}
const guard=fn=>async(...args)=>{try{await fn(...args)}catch(e){message(e.message||String(e))}}
for(const [id,pane] of [['library','shelf'],['panel','lab']])$(id).onclick=()=>{
 $(pane).hidden=!$(pane).hidden;$(id).setAttribute('aria-expanded',String(!$(pane).hidden))
}
const currentModel='28.3'
let modelVersion=currentModel,trackingVersion=currentModel
function captureResult(){
 return {data,frameTrack,events,curve,bends,slides,vib,vibratos,harmony,views,pattern,history,analysisOffset,
  modelVersion,trackingVersion,freshStudy,hasMap,trackDirection,studyTitle,studyKey,dataWasConcert,baseline,audioMode,chordError,
  shapes:$('shapes').checked,status:$('status').textContent}
}
function restoreResult(r){
 rawTrack=null;annotations=r.frameTrack?.annotations??[];pendingMark=[]
 ;({data,frameTrack,events,curve,bends,slides,vib,vibratos,harmony,views,history,analysisOffset,
   modelVersion,trackingVersion,freshStudy,hasMap,trackDirection,studyTitle,studyKey,dataWasConcert,baseline,audioMode,chordError}=r)
 $('refStudy').textContent=studyTitle||blob.name||r.status
 $('shapes').checked=r.shapes;$('status').textContent=r.status
 $('chordExport').disabled=!harmony.length
 indexShots(data.map(d=>d.slice()))
 displayPattern(r.pattern);layoutTab();editing=false;dirty=true;idx=-1
 refreshValidation()
}
function trackingControls(){
 $('storeTrack').disabled=!data.length
}
$('direction').onchange=trackingControls
function syncStudy(){
 const counts={}
 const collection=frameTrack?.rows??data
 for(const r of collection){const k=gridSource(r);counts[k]=(counts[k]||0)+1}
 $('refCoverage').textContent=['Direct','Numbers inferred','Tracked','Inferred','Unmapped'].map(k=>(k==='Numbers inferred'?'N':k[0])+' '+Math.round(100*(counts[k]||0)/Math.max(1,collection.length))+'%').join(' · ')
 trackingControls()
 $('analysisLabel').textContent=modelVersion==='legacy'?'Legacy analysis':'Analysis v'+modelVersion
 $('revert').disabled=!baseline
}
const db=new Promise((yes,no)=>{
 // Version 2 adds a small store for marks, so saving a mark never
 // rewrites the study record that holds the video file.
 const r=indexedDB.open('solo-private-v1',2)
 r.onupgradeneeded=()=>{for(let k of ['studies','index','pack','marks'])if(!r.result.objectStoreNames.contains(k))r.result.createObjectStore(k)}
 r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)
})
async function transaction(stores,write,work){
 const d=await db
 return new Promise((yes,no)=>{
 const t=d.transaction(stores,write?'readwrite':'readonly'),req=work(name=>t.objectStore(name))
 t.oncomplete=()=>yes(req?.result);t.onabort=t.onerror=()=>no(t.error||Error('Local storage unavailable'))
 })
}
const get=(name,key)=>transaction([name],false,s=>s(name).get(key))
async function restorePack(file){
 if(!file)return
 const bytes=await file.arrayBuffer()
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
 if(hash!=='bf4656c3c89de2686e9f86ffd8ea221a6ef0e02eeb41d296d5ab49eacd8caa33')throw Error('Choose the original SOLO.html v23 file.')
 const text=new TextDecoder().decode(bytes)
 function extract(name){
 let row=text.split('const '+name+"='")[1].split('\n')[0],end=row.indexOf("'")
 return row.slice(0,end)
 }
 embedded=extract('embedded');concertMovie=extract('concertMovie')
 pcm=text.split("const b=atob('")[1].split("'")[0]
 $('reset').hidden=$('second').hidden=false
}
$('pack').onchange=guard(async e=>{
 let file=e.target.files[0];if(!file)return
 e.target.value='';await restorePack(file)
 await transaction(['pack'],true,s=>s('pack').put(file,'studies'))
 message('Study 1 and Study 2 are ready.')
})
async function saveStudy(copy=false,automatic=false){
 if(!blob||!data.length||(busy&&!automatic)||separating)throw Error('Load a study and finish analysis first.')
 let name=studyTitle||(demo?'Study '+(second?'2':'1'):blob.name||'Video')
 stampNotes(events,timestamps)
 const fixes=events.filter(e=>e.fixed).map(({t,s,f,m})=>({t,s,f,m,fixed:true}))
 const key=copy?crypto.randomUUID():studyKey
 const meta={name,key,frameCount:frameTrack?.rows.length||0,updated:Date.now(),fresh:freshStudy,version:modelVersion,trackingVersion,tracking:true,hasMap}
 const state={...meta,rendered:{events,curve,bends,slides,vib,vibratos},file:demo?new File([blob],name+'.mp4',{type:blob.type}):blob,frameTrack,position:v.currentTime,pins,shapes:$('shapes').checked,data,harmony,views,pattern,fixes,tune:analysisOffset*100,dir:trackDirection,band:$('band').selectedIndex,cut:$('cut').value,audioMode,stem:isolated,region,a:A,b:B,baseline}
 await transaction(['studies','index','marks'],true,s=>{s('studies').put(state,key);s('index').put(meta,key);s('marks').put(JSON.parse(JSON.stringify(frameTrack?.annotations||[])),key)})
 navigator.storage?.persist?.().catch(()=>{})
 trackingControls()
 // The write has committed. A list refresh failure must not roll it back.
 await listStudies().catch(()=>{})
 if(automatic){$('status').textContent=name+' · Saved · v'+modelVersion;return}
 message((copy?'Study copy saved with tracking · ':hasMap?'Saved with tracking · ':'Saved · No visual lock · ')+name)
}
$('store').onclick=guard(()=>saveStudy())
$('storeTrack').onclick=guard(()=>saveStudy(true))
async function listStudies(){
 let all=await transaction(['index'],false,s=>s('index').getAll())
 $('recent').replaceChildren()
 for(let item of all.sort((a,b)=>b.updated-a.updated)){
  let row=document.createElement('div'),open=document.createElement('button'),del=document.createElement('button')
  row.className='row';open.textContent=item.name+(item.version?' · v'+item.version+(item.tracking?(item.hasMap===false?' · No visual lock':item.frameCount?' · '+item.frameCount+' frames':' · Sampled · Reanalyse for frames'):item.fresh?' reanalysed':''):' · Legacy')+' · '+new Date(item.updated).toLocaleString();del.textContent='Remove'
  open.onclick=guard(async()=>{
   if(busy||separating)return
   const state=await get('studies',item.key);if(!state)return
   state.name=item.name
   // Marks saved since the study itself was saved live in their own store.
   const marks=await get('marks',item.key).catch(()=>null)
   if(Array.isArray(marks)&&state.frameTrack)state.frameTrack.annotations=marks
   await load(state.file,false,false,state)
   baseline=state.baseline;$('revert').disabled=!baseline
   message('');$('library').click()
  })
  del.onclick=guard(async()=>{
   if(!confirm('Remove the saved copy of '+item.name+' from this device?'))return
   await transaction(['index','studies'],true,s=>{s('index').delete(item.key);s('studies').delete(item.key)})
   await transaction(['marks'],true,s=>s('marks').delete(item.key)).catch(()=>{})
   await listStudies()
  })
  const rename=document.createElement('button')
  rename.textContent='Rename'
  rename.onclick=guard(async()=>{
   if(busy||separating)return
   const name=prompt('Study name',item.name)?.trim()
   if(!name||name===item.name)return
   // The library index owns titles, so editing one never rewrites the video.
   await transaction(['index'],true,s=>{
    const store=s('index'),read=store.get(item.key)
    read.onsuccess=()=>{if(read.result)store.put({...read.result,name},item.key)}
   })
   if(studyKey===item.key)studyTitle=$('refStudy').textContent=$('status').textContent=name
   await listStudies()
  })
  row.append(open,rename,del);$('recent').append(row)
 }
}
function clearOutput(){
 $('listen').pause();$('listen').removeAttribute('src')
 if(outputUrl)URL.revokeObjectURL(outputUrl)
 isolated=null;region=null;baseline=null;$('output').hidden=true;$('revert').disabled=true
 $('job').textContent='Set A and B for a phrase or leave both clear for the whole video. First use downloads 285 MB. Audio stays on this device.'
}
function present(wav,range){
 if(outputUrl)URL.revokeObjectURL(outputUrl)
 isolated=wav;region=range;outputUrl=URL.createObjectURL(wav)
 $('wav').href=$('listen').src=outputUrl;$('output').hidden=false
 $('job').textContent='Guitar ready · '+stamp(range[0])+' – '+stamp(range[1])+' · Video playback keeps the original mix.'
}
function waveFile(l,r,start,end){
 const length=end-start,buf=new ArrayBuffer(44+length*4),d=new DataView(buf)
 function word(i,t){for(let c of t)d.setUint8(i++,c.charCodeAt(0))}
 const put=(i,n)=>d.setUint32(i,n,true)
 word(0,'RIFF');put(4,buf.byteLength-8);word(8,'WAVEfmt ');put(16,16);put(20,131073);put(24,44100);put(28,176400);put(32,1048580);word(36,'data');put(40,length*4)
 for(let i=0;i<length;i++){
  d.setInt16(44+4*i,Math.round(clamp(l[start+i],-1,1)*32767),true)
  d.setInt16(46+4*i,Math.round(clamp(r[start+i],-1,1)*32767),true)
 }
 return new Blob([buf],{type:'audio/wav'})
}
$('stopJob').onclick=()=>workerCancel?.()
$('forget').onclick=guard(async()=>{if(!separating){await caches.delete('solo-model-0c850a0');$('weights').value='';message('Model cache cleared.')}})
$('isolate').onclick=guard(async()=>{
 if(busy||separating)return
 if(!data.length)throw Error('Open a video or study first.')
 if((A==null)!==(B==null))throw Error('Set both A and B or clear the loop.')
 const start=A??0,stop=B??v.duration
 if(stop-start<.1)throw Error('Choose a longer phrase.')
 v.pause();$('listen').pause();separating=true
 let cancelled=false
 workerCancel=()=>{cancelled=true}
 $('isolate').disabled=true;$('stopJob').hidden=false;message('')
 const progress=t=>$('job').textContent=t
 const before=performance.now()
 try{
  progress('Reading stereo audio…')
  const track=await audioTrack(blob).catch(()=>null)
  let buffer=await decodeSound(blob,track)
  if(cancelled)throw Error('Cancelled')
  const lo=Math.max(0,Math.round((start-1.5)*44100)),hi=Math.min(buffer.length,Math.ceil((stop+1.5)*44100))
  if(hi<=lo)throw Error('No sound at this position.')
  const left=buffer.getChannelData(0).slice(lo,hi),right=buffer.getChannelData(buffer.numberOfChannels>1?1:0).slice(lo,hi)
  buffer=null
  progress('Opening guitar model…')
  const {L,R}=await new Promise((yes,no)=>{
   const w=activeWorker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
   workerCancel=()=>no(Error('Cancelled'))
   w.onerror=e=>no(Error(e.message||'Worker failed. Try CPU with a shorter loop.'))
   w.onmessage=({data:d})=>d.status?progress(d.status):d.error?no(Error(d.error)):yes(d)
   w.postMessage({left,right,file:$('weights').files[0],backend:$('processor').value},[left.buffer,right.buffer])
  })
  let first=Math.round(start*44100)-lo,last=Math.min(L.length,Math.round(stop*44100)-lo)
  if(last<=first)throw Error('Audio is shorter than this selection.')
  present(waveFile(L,R,first,last),[start,stop])
  $('job').textContent+=' '+((performance.now()-before)/1000).toFixed(1)+' s elapsed.'
 }catch(e){progress('Separation stopped. Original analysis retained.');throw e}
 finally{activeWorker?.terminate();activeWorker=null;workerCancel=null;separating=false;$('stopJob').hidden=true;$('isolate').disabled=false}
})
function refreshRows(){
 let fixes=events.filter(e=>e.fixed)
 group();let serial=0
 events.forEach((e,i)=>{e.id=e.m?'#'+String(++serial).padStart(3,'0'):'M'+String(i+1).padStart(3,'0')})
 for(let f of fixes){
  let e=events.find(x=>x.t===f.t&&x.end===f.end)
  if(e)Object.assign(e,{fixed:true,s:f.s,f:f.f,m:f.m})
 }
 infer();history=[];dirty=true
}
// Guitar Lab always writes stereo 16-bit PCM at 44.1 kHz. Read bounded
// blocks directly, avoiding another platform audio decoder on iPad.
async function guitarSamples(wav,progress){
 const head=new DataView(await wav.slice(0,44).arrayBuffer())
 if(head.getUint32(0)!==0x52494646||head.getUint32(24,true)!==44100||head.getUint16(22,true)!==2||head.getUint16(34,true)!==16||head.getUint32(36)!==0x64617461)throw Error('Unexpected guitar WAV. Separate the phrase again.')
 const count=Math.floor((wav.size-44)/4),result=new Float32Array(Math.ceil(count*12000/44100))
 if(!count)throw Error('Empty guitar track.')
 for(let i=0;i<count;i+=44100){
  const start=Math.max(0,i-147),end=Math.min(i+44100+147,count)
  const pcm=new Int16Array(await wav.slice(44+4*start,44+4*end).arrayBuffer())
  const mono=new Float32Array(end-start)
  for(let j=0;j<mono.length;j++)mono[j]=(pcm[2*j]+pcm[2*j+1])/65536
  const part=analyseSamples({sampleRate:44100,length:mono.length,numberOfChannels:1,getChannelData:()=>mono},false)
  const skip=i?40:0
  result.set(part.subarray(skip,skip+Math.min(12000,result.length-i/44100*12000)),i/44100*12000)
  if(i%176400===0){progress('Reading guitar · '+Math.floor(i/count*100)+'%');await new Promise(r=>setTimeout(r,0))}
 }
 return result
}
$('apply').onclick=guard(async()=>{
 if(!isolated||busy||separating)return
 const [a,b]=region
 if(events.some(e=>e.fixed&&e.t<b&&e.end>a))throw Error('This section contains corrections. Save a copy and choose an unedited region.')
 v.pause();separating=true
 const progress=text=>{$('status').textContent=text;$('job').textContent=text}
 const controls=['apply','isolate','revert','store','storeTrack','edit','undo','run']
 const disabled=controls.map(id=>$(id).disabled)
 for(const id of controls)$(id).disabled=true
 message('')
 const original=data,oldMode=audioMode,prior=baseline
 try{
 progress('Reading guitar…')
 const s=await guitarSamples(isolated,progress),frames=[]
 let gate=0
 for(let k=0;k<s.length;k+=360){
  const frame=spectral(s,k,+$('cut').value)
  gate=Math.max(gate,frame[1]);frames.push([frame[0],frame[1],lines(frame[3],analysisOffset),data[Math.round((a+k/12000)/.03)]?.[15]?.angled?upperLines(frame[3],analysisOffset):null])
  if(frames.length%60===0){progress('Analysing guitar · '+Math.round(k/s.length*100)+'%');await new Promise(r=>setTimeout(r,0))}
 }
 if(!gate)throw Error('No guitar audio detected. Check the isolated track.')
 gate*=.045
 const updated=data.map(r=>r.slice())
 let voiced=0
 for(let i=Math.ceil(a/.03);i<updated.length&&i*.03<b;i++){
  const [f,level,evidence,upper]=frames[Math.min(frames.length-1,Math.round((i*.03-a)/.03))]||[0,0]
  const d=updated[i],m=level>gate&&f?Math.round(69+12*Math.log2(f/440)-analysisOffset):0
  if(m)voiced++
  d[0]=m;d[3]=m?f:0;d[13]='stem';d[14]=evidence;d[16]=upper
 }
 if(!voiced)throw Error('No lead detected in this phrase. Try a wider selection.')
 progress('Updating tablature…')
 await new Promise(r=>setTimeout(r,0))
 baseline??={data:original,audioMode}
 data=updated;audioMode='Guitar · '+stamp(a);refreshRows()
 const n=events.filter(e=>e.m&&e.t<b&&e.end>a).length
 if(!n)throw Error('No playable notes in this range. Try a wider selection.')
 const count=n+(n===1?' note':' notes')
 $('status').textContent='Guitar tab updated · '+count
 $('job').textContent='Tab updated · '+stamp(a)+' – '+stamp(b)+' · '+count+'. Playback and chord estimates use the original mix.'
 }catch(e){
  if(data!==original){data=original;audioMode=oldMode;baseline=prior;refreshRows()}
  $('status').textContent='Tab unchanged'
  $('job').textContent='Tab unchanged · '+e.message
 }finally{
  separating=false;controls.forEach((id,i)=>$(id).disabled=disabled[i]);$('revert').disabled=!baseline
 }
})
$('revert').onclick=()=>{if(baseline&&!separating&&!busy){data=baseline.data;audioMode=baseline.audioMode;baseline=null;refreshRows();$('revert').disabled=true;$('status').textContent='Mix tab restored';$('job').textContent='Mix tab restored. The isolated guitar is still available.'}}
const registration='serviceWorker' in navigator?navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>null):Promise.resolve(null)
$('update').onclick=guard(async()=>{
 if(busy||separating)return
 const reg=await registration;if(!reg)throw Error('Updates need HTTPS or localhost.')
 const live=await fetch('./build.json',{cache:'no-store'}).then(x=>x.json())
 if(live.version==='28.3')return message('SOLO 28.3 is current.')
 if(blob&&data.length)await saveStudy()
 await reg.update()
 const sw=reg.installing||reg.waiting
 if(!sw)return message('Update not ready. Try again later.')
 navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true})
 sw.postMessage('activate')
 message('Updating SOLO…')
})
// ---- Validation: tracking strip, weak frame navigation and hand-marked checks ----
const strip=$('trackStrip'),stripPen=strip.getContext('2d')
let stripCache=null,stripKey=''
function trackRows(){return frameTrack?.rows??[]}
function frameTime(i){
 const times=frameTrack.times
 return frameTarget(times,times[i],0,v.duration)
}
// Go through the player's paused seek so a late decoder frame is
// requested again and the verified still is captured.
function goToFrame(i){
 if(busy||i==null||!frameTrack)return
 stopHold()
 if(B!=null&&(frameTrack.times[i]<A||frameTrack.times[i]>=B))$('clear').click()
 seekPaused(frameTime(i))
}
// Top band: board source. Bottom band: hand confidence. White ticks: marked frames.
function renderStrip(){
 const rows=trackRows(),ratio=devicePixelRatio||1
 const W=Math.max(1,Math.round(strip.clientWidth*ratio)),H=Math.round(24*ratio)
 const key=W+'/'+rows.length+'/'+(frameTrack?.times?.length||0)+'/'+annotations.length+'/'+v.duration
 if(stripCache&&key===stripKey)return stripCache
 stripKey=key
 stripCache=document.createElement('canvas');stripCache.width=W;stripCache.height=H
 const g=stripCache.getContext('2d'),d=v.duration||1
 g.fillStyle='#14181e';g.fillRect(0,0,W,H)
 if(!rows.length)return stripCache
 const times=frameTrack.times
 for(let i=0;i<rows.length;i++){
  const x=Math.floor(times[i]/d*W),x2=Math.max(x+1,Math.floor((times[i+1]??d)/d*W))
  g.fillStyle=STATUS[frameStatus(rows[i])].colour;g.fillRect(x,0,x2-x,H*.62)
  g.fillStyle=HAND[handStatus(rows[i])].colour;g.fillRect(x,H*.68,x2-x,H*.32)
 }
 g.fillStyle='#fff'
 for(const a of annotations){const x=Math.floor(a.t/d*W);g.fillRect(x,0,Math.max(1,ratio),H*.3)}
 return stripCache
}
function drawStrip(t){
 if(strip.hidden||$('validation').hidden)return
 const cache=renderStrip()
 if(strip.width!==cache.width||strip.height!==cache.height){strip.width=cache.width;strip.height=cache.height}
 stripPen.drawImage(cache,0,0)
 const x=Math.round(t/(v.duration||1)*strip.width)
 stripPen.fillStyle='#ffbf77';stripPen.fillRect(x-1,0,Math.max(2,devicePixelRatio||1),strip.height)
}
function stripChanged(){stripKey=''}
function refreshValidation(){
 const rows=trackRows()
 $('validation').hidden=!rows.length
 stripChanged()
 if(!rows.length)return
 const counts=summary(rows),total=rows.length
 $('trackLegend').textContent=Object.keys(STATUS).filter(k=>counts[k]).map(k=>STATUS[k].label+' '+Math.round(100*counts[k]/total)+'%').join(' · ')
 $('showRaw').disabled=!rawTrack
 $('showRaw').parentElement.title=rawTrack?'First-pass candidates before fusion':'Raw candidates exist only right after Reanalyse'
 $('markCount').textContent=annotations.length?annotations.length+' marked'+(markState?' · '+markState:''):''
 for(const id of ['prevMark','nextMark','mvPrevMark','mvNextMark'])$(id).disabled=!annotations.length
}
strip.onclick=e=>{
 if(!frameTrack)return
 const r=strip.getBoundingClientRect(),t=(e.clientX-r.left)/r.width*(v.duration||0)
 goToFrame(frameIndex(frameTrack.times,t))
}
// Step through frames that already carry a mark, in time order.
function goToMark(direction){
 if(!frameTrack||!annotations.length)return
 const here=visualIndex(navigationTime())
 const frames=annotations.map(a=>frameIndex(frameTrack.times,a.t+1e-6))
 const target=direction>0?frames.find(i=>i>here):frames.findLast(i=>i<here)
 if(target!=null)goToFrame(target)
}
$('prevMark').onclick=$('mvPrevMark').onclick=()=>goToMark(-1)
$('nextMark').onclick=$('mvNextMark').onclick=()=>goToMark(1)
$('prevWeak').onclick=()=>{if(frameTrack)goToFrame(nextWeak(frameTrack.rows,visualIndex(v.currentTime),-1))}
$('nextWeak').onclick=()=>{if(frameTrack)goToFrame(nextWeak(frameTrack.rows,visualIndex(v.currentTime),1))}

// A mark records what is really on screen: guitar hidden, or one or two
// fret wires traced across the neck, plus the fret under the index finger.
function markAt(t){
 if(!frameTrack)return null
 const i=visualIndex(t)
 return annotations.find(a=>frameIndex(frameTrack.times,a.t+1e-6)===i)
}
function storeMark(update){
 if(!frameTrack||!v.paused)return message('Pause on a frame to mark it.')
 const i=visualIndex(v.currentTime),t=frameTrack.times[i]
 let mark=markAt(v.currentTime)
 if(!mark){mark={t,visible:true,wires:[]};annotations.push(mark);annotations.sort((a,b)=>a.t-b.t)}
 update(mark)
 mark.wires=mark.wires.filter(Boolean)
 if(!mark.visible){mark.wires=[];delete mark.hand}
 if(mark.visible&&!mark.wires.length&&!Number.isFinite(mark.hand))annotations.splice(annotations.indexOf(mark),1)
 frameTrack.annotations=annotations
 refreshValidation();dirty=true;mv.version++
 syncMarkFields(v.currentTime,true)
 persistMarks()
}
function setMarking(on){
 marking=on;pendingMark=[]
 $('annotate').setAttribute('aria-pressed',String(on))
 $('annotator').hidden=!on
 overlay.style.pointerEvents=on?'auto':'none';overlay.style.cursor=on?'crosshair':''
 if(on){v.pause();syncedFrame=null}
 dirty=true
}
$('annotate').onclick=()=>setMarking(!marking)
overlay.onclick=e=>{
 if(!marking||!frameTrack)return
 if(!v.paused)return v.pause()
 const r=overlay.getBoundingClientRect()
 addMarkPoint((e.clientX-r.left)/r.width*600,(e.clientY-r.top)/r.height*450)
}
// Two points trace one wire: the first wire uses the Wire A number,
// the second Wire B. A frame keeps at most two wires.
// wires[0] is wire A and wires[1] wire B. Tracing B before A fills A.
function addMarkPoint(x,y){
 pendingMark.push([+x.toFixed(1),+y.toFixed(1)])
 if(pendingMark.length===2){
  const [a,b]=pendingMark;pendingMark=[]
  storeMark(m=>{
   m.visible=true
   const slot=traceSlot===1&&m.wires.length?1:0
   m.wires[slot]={fret:Number($(slot?'fretB':'fretA').value),a,b}
  })
  if(traceSlot===0&&(markAt(v.currentTime)?.wires.length||0)<2)setTrace(1)
 }
 dirty=true
}
// Which wire the next two taps trace.
let traceSlot=0,syncedFrame=null
function setTrace(slot){
 traceSlot=slot;pendingMark=[]
 $('traceA').setAttribute('aria-pressed',String(!slot));$('traceB').setAttribute('aria-pressed',String(!!slot))
 dirty=true;mv.version++
}
$('traceA').onclick=()=>setTrace(0)
$('traceB').onclick=()=>setTrace(1)
// Show a marked frame's saved values so they can be corrected. Unmarked
// frames keep the last wire numbers and start with no hand fret.
function syncMarkFields(t,force=false){
 if(!marking||!frameTrack)return
 const i=visualIndex(t)
 if(i===syncedFrame&&!force)return
 syncedFrame=i
 const mark=markAt(t),focus=document.activeElement
 const set=(id,value)=>{if(focus!==$(id))$(id).value=value}
 const [A,B]=mark?.wires||[]
 if(A)set('fretA',A.fret)
 if(B)set('fretB',B.fret)
 set('handFret',Number.isFinite(mark?.hand)?mark.hand:'')
 $('labelA').classList.toggle('stored',!!A);$('labelB').classList.toggle('stored',!!B)
 $('labelHand').classList.toggle('stored',Number.isFinite(mark?.hand))
 if(!force)setTrace(A&&!B?1:0)
}
function renumber(slot){
 const value=Number($(slot?'fretB':'fretA').value),mark=markAt(v.currentTime)
 if(!mark?.wires[slot]||!Number.isFinite(value))return
 storeMark(m=>{m.wires[slot].fret=value})
}
$('fretA').onchange=()=>renumber(0)
$('fretB').onchange=()=>renumber(1)
$('handFret').onchange=()=>{
 const value=$('handFret').value===''?NaN:Number($('handFret').value)
 storeMark(m=>{m.visible=true;if(Number.isFinite(value))m.hand=value;else delete m.hand})
}
$('hiddenGuitar').onclick=()=>storeMark(m=>{m.visible=false})
$('clearMark').onclick=()=>{pendingMark=[];storeMark(m=>{m.visible=true;m.wires=[];delete m.hand})}
// Write marks into the saved copy of this study as they change, without
// saving anything else. A study that was never saved keeps them in memory.
let markState='',markTimer=null
function persistMarks(delay=1200){
 clearTimeout(markTimer)
 markState='saving…';refreshValidation()
 markTimer=setTimeout(async()=>{
  markTimer=null
  const key=studyKey,marks=JSON.parse(JSON.stringify(annotations))
  try{
   // Only the small index entry is read and only the marks are written.
   // Rewriting the study record would also rewrite the video file it holds,
   // which on iPad can stop the playing video from showing new frames.
   const saved=key&&await get('index',key)
   if(!saved){markState='Save study to keep marks';return}
   await transaction(['marks'],true,s=>s('marks').put(marks,key))
   markState='saved'
  }catch{markState='not saved · use Save study'}
  finally{refreshValidation()}
 },delay)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&markTimer)persistMarks(0)})
// Bring marks back from an Export check file. Marks already on a frame win.
$('importMarks').onchange=guard(async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file||!frameTrack)return
 const report=JSON.parse(await file.text())
 if(!Array.isArray(report?.annotations))throw Error('No marks in this file.')
 if(Number.isFinite(report.video?.duration)&&Math.abs(report.video.duration-v.duration)>1)
  throw Error('These marks are from a different video ('+(report.video.name||'unknown')+').')
 const taken=new Set(annotations.map(a=>frameIndex(frameTrack.times,a.t+1e-6)))
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
 let added=0,skipped=0
 for(const a of report.annotations){
  if(!Number.isFinite(a?.t))continue
  const i=frameIndex(frameTrack.times,a.t+1e-6)
  if(taken.has(i)){skipped++;continue}
  const mark={t:frameTrack.times[i],visible:a.visible!==false,wires:[]}
  if(mark.visible){
   mark.wires=(a.wires||[]).filter(w=>Number.isFinite(w?.fret)&&point(w.a)&&point(w.b)).slice(0,2).map(w=>({fret:w.fret,a:w.a,b:w.b}))
   if(Number.isFinite(a.hand))mark.hand=a.hand
   if(!mark.wires.length&&mark.hand==null)continue
  }
  annotations.push(mark);taken.add(i);added++
 }
 annotations.sort((a,b)=>a.t-b.t)
 frameTrack.annotations=annotations
 refreshValidation();syncMarkFields(v.currentTime,true);dirty=true;mv.version++
 persistMarks(0)
 message('Imported '+added+(added===1?' mark':' marks')+(skipped?' · '+skipped+' already marked':''))
})
$('exportCheck').onclick=()=>{
 if(!frameTrack)return
 const report={app:'SOLO',analysis:trackingVersion,video:{name:studyTitle||blob?.name||'Video',duration:v.duration,frameTimes:!frameTrack.estimated},
  direction:trackDirection,times:Array.from(frameTrack.times),rows:frameTrack.rows,annotations}
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}))
 a.download='SOLO-check-'+(report.video.name.replace(/[^\w.-]+/g,'_'))+'.json';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function drawMarks(t){
 const mark=markAt(t)
 oc.save();oc.lineWidth=1.6;oc.font='bold 10px monospace';oc.textAlign='center'
 for(const w of mark?.wires||[]){
  oc.strokeStyle='#ffffff';oc.setLineDash([])
  oc.beginPath();oc.moveTo(...w.a);oc.lineTo(...w.b);oc.stroke()
  const [x,y]=w.a
  oc.fillStyle='#000c';oc.fillRect(x-9,y-17,18,12);oc.fillStyle='#fff';oc.fillText(w.fret,x,y-8)
 }
 oc.fillStyle='#ffffff'
 for(const p of marking?pendingMark:[]){oc.beginPath();oc.arc(p[0],p[1],3/markScale,0,Math.PI*2);oc.fill()}
 if(mark&&!mark.visible){oc.fillStyle='#000a';oc.fillRect(8,420,140,20);oc.fillStyle='#fff';oc.textAlign='left';oc.fillText('Marked: guitar hidden',14,434)}
 oc.restore()
}
// Compare the marked wires with the analysis at this frame.
function markExplanation(t){
 const mark=markAt(t)
 if(marking&&!mark)return pendingMark.length?'Click the other end of the wire':'Click both ends of fret wire '+$(traceSlot?'fretB':'fretA').value+' across the neck'
 if(!mark)return ''
 const row=visualRow(t),status=frameStatus(row)
 if(!mark.visible)return STATUS[status].weak?'Marked hidden · OK':'Marked hidden · False lock'
 const parts=mark.wires.map(w=>{
  const p=wireSegment(row,w.fret)
  return p?'Fret '+w.fret+' off '+segmentError([w.a,w.b],p).toFixed(1)+' px':'Fret '+w.fret+' unnumbered'
 })
 if(Number.isFinite(mark.hand)){
  const m=row?.[18]?.position??row?.[4]
  parts.push('Hand '+mark.hand+(Number.isFinite(m)?' vs '+(+m).toFixed(1):' vs none'))
 }
 if(marking&&mark.wires.length===1)parts.push('Optional: trace fret '+$('fretB').value)
 if(marking&&pendingMark.length)parts.push('Click the other end')
 return parts.join(' · ')
}
// ---- Large mark view: the paused frame at full video resolution with zoom and pan ----
const markView=$('markView'),markCanvas=$('markCanvas'),mvPen=markCanvas.getContext('2d')
const mv={z:1,cx:300,cy:225,pointers:new Map(),gesture:null,drag:null,version:0,key:''}
let markScale=1
function mvGeometry(){
 const cw=markCanvas.clientWidth,ch=markCanvas.clientHeight
 const aspect=v.videoWidth&&v.videoHeight?v.videoWidth/v.videoHeight:4/3
 const fitW=Math.min(cw,ch*aspect),fitH=fitW/aspect
 const sx=fitW*mv.z/600,sy=fitH*mv.z/450
 return {cw,ch,sx,sy,
  screen:(x,y)=>[cw/2+(x-mv.cx)*sx,ch/2+(y-mv.cy)*sy],
  analysis:(X,Y)=>[mv.cx+(X-cw/2)/sx,mv.cy+(Y-ch/2)/sy]}
}
function mvClamp(){
 mv.z=Math.max(1,Math.min(8,mv.z))
 const hx=300/mv.z,hy=225/mv.z
 mv.cx=Math.max(hx,Math.min(600-hx,mv.cx));mv.cy=Math.max(hy,Math.min(450-hy,mv.cy))
 mv.version++
}
// Zoom by a factor while keeping the analysis point under (X, Y) fixed.
function mvZoom(factor,X,Y){
 const g=mvGeometry(),[ax,ay]=g.analysis(X,Y)
 mv.z*=factor
 const h=mvGeometry()
 mv.cx=ax-(X-h.cw/2)/h.sx;mv.cy=ay-(Y-h.ch/2)/h.sy
 mvClamp()
}
// Lines keep their on-screen thickness at any zoom.
function thinPen(ctx,k){
 return new Proxy(ctx,{
  get(t,p){
   if(p==='setLineDash')return a=>t.setLineDash(a.map(x=>x/k))
   // Fret labels and their backing boxes stay label sized.
   if(p==='fillRect')return (x,y,w,h)=>w<=20&&h<=20?t.fillRect(x+w*(1-1/k)/2,y+h*(1-1/k)/2,w/k,h/k):t.fillRect(x,y,w,h)
   const value=t[p];return typeof value==='function'?value.bind(t):value
  },
  set(t,p,value){
   if(p==='lineWidth')value/=k
   if(p==='font')value=value.replace(/([\d.]+)px/,(_,n)=>n/k+'px')
   t[p]=value;return true
  }
 })
}
function renderMarkView(t){
 if(!markOpen)return
 const ratio=devicePixelRatio||1,cw=markCanvas.clientWidth,ch=markCanvas.clientHeight
 const W=Math.round(cw*ratio),H=Math.round(ch*ratio)
 // While paused, draw only the still the player has checked against the
 // requested frame. The video element can keep showing the previous one.
 const verified=!v.paused||!still.hidden&&!settling&&frameMatches(t)
 // If the check never completes, fall back to the video after a moment.
 if(verified||v.seeking)mv.waiting=null
 else mv.waiting??=performance.now()
 const fallback=!verified&&!v.seeking&&mv.waiting!=null&&performance.now()-mv.waiting>900
 if(v.seeking||v.readyState<2||!verified&&!fallback){$('mvNote').textContent='Loading frame…';mv.key='';return}
 const key=[W,H,v.paused?t+'/'+frameEpoch+'/'+verified:Math.random(),mv.version,annotations.length,pendingMark.length,$('showmap').checked,$('showRaw').checked].join('/')
 if(key===mv.key)return
 mv.key=key
 if(markCanvas.width!==W||markCanvas.height!==H){markCanvas.width=W;markCanvas.height=H}
 const g=mvGeometry(),[x0,y0]=g.screen(0,0)
 mvPen.setTransform(ratio,0,0,ratio,0,0)
 mvPen.fillStyle='#07080a';mvPen.fillRect(0,0,cw,ch)
 mvPen.imageSmoothingQuality='high'
 mvPen.drawImage(v.paused&&verified?still:v,x0,y0,600*g.sx,450*g.sy)
 mvPen.save()
 mvPen.setTransform(ratio*g.sx,0,0,ratio*g.sy,ratio*x0,ratio*y0)
 const page=oc
 oc=thinPen(mvPen,mv.z);markScale=mv.z
 try{paintOverlay(t)}finally{oc=page;markScale=1}
 mvPen.restore()
 // Handles on the ends of marked wires can be dragged to refine them.
 mvPen.setTransform(ratio,0,0,ratio,0,0)
 for(const w of markAt(t)?.wires||[])for(const p of [w.a,w.b]){
  const [X,Y]=g.screen(...p)
  mvPen.beginPath();mvPen.arc(X,Y,9,0,Math.PI*2)
  mvPen.lineWidth=2;mvPen.strokeStyle='#ffffff';mvPen.stroke()
  mvPen.fillStyle='#ffffff40';mvPen.fill()
 }
 const row=visualRow(t),i=visualIndex(t)
 $('mvTime').textContent='Frame '+(i+1)+(frameTrack?' / '+frameTrack.rows.length:'')+' · '+time(t)+' · '+(mv.z>1.01?mv.z.toFixed(1)+'×':'Fit')
 $('mvNote').textContent=(verified?'':'Frame not confirmed · ')+STATUS[frameStatus(row)].label+(markExplanation(t)?' · '+markExplanation(t):'')
}
function openMarkView(){
 if(!frameTrack)return
 v.pause()
 if(!marking)setMarking(true)
 markOpen=true;markView.hidden=false
 $('mvTools').append($('annotator'))
 document.body.style.overflow='hidden'
 mv.z=1;mv.cx=300;mv.cy=225;mvClamp()
}
function closeMarkView(){
 markOpen=false;markView.hidden=true
 $('validation').append($('annotator'))
 document.body.style.overflow=''
 mv.pointers.clear();mv.gesture=mv.drag=null;dirty=true
}
$('openMarkView').onclick=openMarkView
$('mvClose').onclick=closeMarkView
$('mvFit').onclick=()=>{mv.z=1;mvClamp()}
$('mvIn').onclick=()=>mvZoom(1.5,markCanvas.clientWidth/2,markCanvas.clientHeight/2)
$('mvOut').onclick=()=>mvZoom(1/1.5,markCanvas.clientWidth/2,markCanvas.clientHeight/2)
$('mvPrev').onclick=()=>stepFrame(-1)
$('mvNext').onclick=()=>stepFrame(1)
$('mvPrevWeak').onclick=()=>$('prevWeak').click()
$('mvNextWeak').onclick=()=>$('nextWeak').click()
markCanvas.addEventListener('wheel',e=>{
 e.preventDefault()
 const r=markCanvas.getBoundingClientRect()
 mvZoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)
},{passive:false})
function mvPoint(e){const r=markCanvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
markCanvas.onpointerdown=e=>{
 markCanvas.setPointerCapture(e.pointerId)
 const p=mvPoint(e)
 mv.pointers.set(e.pointerId,p)
 if(mv.pointers.size===2){
  // A second finger turns any tap or drag into a pinch.
  const [a,b]=[...mv.pointers.values()]
  mv.gesture={pinch:true,distance:Math.hypot(a[0]-b[0],a[1]-b[1]),mid:[(a[0]+b[0])/2,(a[1]+b[1])/2]}
  mv.drag=null;return
 }
 if(mv.pointers.size>2)return
 const g=mvGeometry(),mark=markAt(v.currentTime)
 for(const w of mark?.wires||[])for(const end of ['a','b']){
  const [X,Y]=g.screen(...w[end])
  if(Math.hypot(X-p[0],Y-p[1])<18){mv.drag={w,end};mv.gesture=null;return}
 }
 mv.gesture={start:p,last:p,moved:false}
}
markCanvas.onpointermove=e=>{
 if(!mv.pointers.has(e.pointerId))return
 const p=mvPoint(e)
 mv.pointers.set(e.pointerId,p)
 const g=mvGeometry()
 if(mv.drag){
  const [x,y]=g.analysis(...p)
  mv.drag.w[mv.drag.end]=[+x.toFixed(1),+y.toFixed(1)];mv.version++;return
 }
 if(mv.gesture?.pinch&&mv.pointers.size===2){
  const [a,b]=[...mv.pointers.values()]
  const distance=Math.hypot(a[0]-b[0],a[1]-b[1]),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2]
  mvZoom(distance/Math.max(1,mv.gesture.distance),mid[0],mid[1])
  const h=mvGeometry()
  mv.cx-=(mid[0]-mv.gesture.mid[0])/h.sx;mv.cy-=(mid[1]-mv.gesture.mid[1])/h.sy;mvClamp()
  mv.gesture.distance=distance;mv.gesture.mid=mid;return
 }
 const gesture=mv.gesture
 if(!gesture||gesture.pinch)return
 if(Math.hypot(p[0]-gesture.start[0],p[1]-gesture.start[1])>7)gesture.moved=true
 if(gesture.moved){
  mv.cx-=(p[0]-gesture.last[0])/g.sx;mv.cy-=(p[1]-gesture.last[1])/g.sy;mvClamp()
 }
 gesture.last=p
}
markCanvas.onpointerup=markCanvas.onpointercancel=e=>{
 if(!mv.pointers.has(e.pointerId))return
 mv.pointers.delete(e.pointerId)
 if(mv.drag){if(e.type==='pointerup')storeMark(()=>{});mv.drag=null;mv.version++;return}
 const gesture=mv.gesture
 if(gesture?.pinch){if(!mv.pointers.size)mv.gesture=null;return}
 mv.gesture=null
 if(e.type!=='pointerup'||!gesture||gesture.moved||!frameTrack)return
 if(!v.paused)return v.pause()
 const [x,y]=mvGeometry().analysis(...mvPoint(e))
 if(x<0||x>600||y<0||y>450)return
 addMarkPoint(x,y);mv.version++
}
document.addEventListener('keydown',e=>{
 if(!markOpen||/INPUT|SELECT/.test(e.target.tagName))return
 if(e.key==='Escape'){closeMarkView();e.stopImmediatePropagation()}
 else if(e.key==='+'||e.key==='='){$('mvIn').click()}
 else if(e.key==='-'){$('mvOut').click()}
 else if(e.key==='0'){$('mvFit').click()}
 else if(e.key==='['){goToMark(-1)}
 else if(e.key===']'){goToMark(1)}
},true)
$('boot').hidden=true
$('status').textContent='Open a video or import studies';$('run').disabled=true
get('pack','studies').then(restorePack).catch(e=>message(e.message))
listStudies().catch(()=>message('Local storage is unavailable.'))
tick()
