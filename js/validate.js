// Validation helpers: per-frame tracking status, fret wire geometry for
// scoring, and comparison against hand-marked ground truth.
// Coordinates are the 600 x 450 overlay space, as drawn on screen
// (already mirrored when the nut is on the left).
import {overlayPoint,numberedBoard} from './board.js'
import {wire} from './vision.js'

export const STATUS={
 direct:{label:'Direct grid',colour:'#66f2c3',weak:false},
 tracked:{label:'Tracked from reference',colour:'#58bfff',weak:false},
 inferred:{label:'Fret numbers inferred',colour:'#b9e66b',weak:true},
 held:{label:'Inferred grid',colour:'#ffbe56',weak:true},
 partial:{label:'Wires without fret numbers',colour:'#d9d36a',weak:true},
 neck:{label:'Neck only',colour:'#c58cff',weak:true},
 fade:{label:'Transition',colour:'#6b7280',weak:true},
 none:{label:'No visual lock',colour:'#2a3038',weak:true}
}
export const HAND={
 observed:{label:'Hand seen',colour:'#66f2c3'},
 inferred:{label:'Hand inferred',colour:'#ffbe56'},
 audio:{label:'Audio only',colour:'#3a4250'}
}

// The same board choice the overlay renderer uses.
export function boardOf(row){
 if(!row||row[7])return null
 return row[15]?.maple?row[15]:row[17]??null
}

// Fret numbers are known for full grids, inlay or heel fits and for
// glint grids anchored on the 12th fret double dots.
export const numbered=numberedBoard

export function frameStatus(row){
 if(!row)return 'none'
 if(row[11]==='fade'&&!row[17]?.blend)return 'fade'
 if(row[7])return 'direct'
 const b=boardOf(row)
 if(b?.wires?.length&&!b.outline){
  if(b.blend)return 'fade'
  if(b.motion)return 'tracked'
  if(b.heldGrid)return 'held'
  if(!numbered(b))return 'partial'
  // Numbers carried from nearby frames or read from inlay dots are less
  // certain than a grid that measured them directly.
  return b.numberedBy||b.numberedFrom?'inferred':'direct'
 }
 if(b||row[15])return 'neck'
 return 'none'
}

export function handStatus(row){
 const m=row?.[18]
 if(row?.[11]==='seen')return 'observed'
 if(!m||m.position==null)return 'audio'
 return m.observed?'observed':'inferred'
}

export function handFret(row){
 const p=row?.[18]?.position
 if(Number.isFinite(p))return p
 return Number.isFinite(row?.[4])?row[4]:null
}

// Screen segment of the given fret wire (bass edge, treble edge), or null.
// wires[k] holds wire k+1 on full and inlay grids. An anchored glint grid
// holds wire 11 at wires[anchor].
export function wireSegment(row,fret){
 if(!row)return null
 if(row[7]){
  const [F,D,K,Y,S,nut,flip]=row[7]
  const x=wire(F,D,nut,22-fret)
  if(!Number.isFinite(x))return null
  const at=r=>{const u=x+K*r;return [flip?600-u:u,Y+S*(x-300)+19+r]}
  return [at(-19),at(4.35*D-19)]
 }
 const b=boardOf(row)
 if(!numbered(b))return null
 const k=b.anchor!=null?b.anchor+fret-11:fret-1
 const x=b.wires[k]
 if(!Number.isFinite(x))return null
 return [overlayPoint(b,x,0),overlayPoint(b,x,b.width)]
}

// Every displayed wire, numbered or not, for nearest-wire checks.
export function allSegments(row){
 if(!row)return []
 if(row[7])return Array.from({length:23},(_,f)=>wireSegment(row,f)).filter(Boolean)
 const b=boardOf(row)
 if(!b?.wires?.length||b.outline||!b.width)return []
 return b.wires.slice((b.first||1)-1).map(x=>[overlayPoint(b,x,0),overlayPoint(b,x,b.width)])
}

function pointToLine([x,y],[[ax,ay],[bx,by]]){
 const dx=bx-ax,dy=by-ay,l=Math.hypot(dx,dy)
 if(!l)return Math.hypot(x-ax,y-ay)
 return Math.abs(dy*(x-ax)-dx*(y-ay))/l
}
// Mean distance of both marked ends from the predicted wire line.
export function segmentError(marked,predicted){
 return (pointToLine(marked[0],predicted)+pointToLine(marked[1],predicted))/2
}

// Start of the next (direction 1) or previous (-1) run of weak frames.
export function nextWeak(rows,i,direction=1){
 const weak=k=>STATUS[frameStatus(rows[k])].weak
 let k=i
 if(direction>0){
  while(k<rows.length&&weak(k))k++
  while(k<rows.length&&!weak(k))k++
  return k<rows.length?k:null
 }
 k=i-1
 while(k>=0&&!weak(k))k--
 while(k>0&&weak(k-1))k--
 return k>=0&&weak(k)?k:null
}

export function summary(rows){
 const counts={}
 for(const r of rows){const s=frameStatus(r);counts[s]=(counts[s]||0)+1}
 return counts
}

// Compare a frame track with annotations. An annotation is
// {t, visible:false} or {t, visible:true, wires:[{fret,a:[x,y],b:[x,y]}], hand}.
export function score(track,annotations,frameIndex){
 const out={frames:0,visible:0,covered:0,numbered:0,falseLocks:0,hidden:0,
  wireErrors:[],nearestErrors:[],relativeErrors:[],handErrors:[],perFrame:[]}
 for(const note of annotations||[]){
  const i=frameIndex(track.times,note.t+1e-6),row=track.rows[i]
  if(!row)continue
  out.frames++
  const status=frameStatus(row),grid=status==='direct'||status==='tracked'||status==='held'||status==='inferred'||status==='partial'
  const record={t:note.t,frame:i+1,status}
  if(!note.visible){
   out.hidden++
   if(grid){out.falseLocks++;record.falseLock=true}
   out.perFrame.push(record);continue
  }
  out.visible++
  if(grid)out.covered++
  const wires=note.wires||[]
  // Pixels per fret from the marked wires gives a scale-free error.
  let pitch=null
  if(wires.length>=2){
   const [p,q]=wires,mid=w=>[(w.a[0]+w.b[0])/2,(w.a[1]+w.b[1])/2]
   const [m,n]=[mid(p),mid(q)]
   if(p.fret!==q.fret)pitch=Math.hypot(m[0]-n[0],m[1]-n[1])/Math.abs(p.fret-q.fret)
  }
  const segments=allSegments(row)
  let numberedHit=false
  record.wires=wires.map(w=>{
   const marked=[w.a,w.b],predicted=wireSegment(row,w.fret)
   const result={fret:w.fret}
   if(predicted){
    numberedHit=true
    result.error=segmentError(marked,predicted)
    out.wireErrors.push(result.error)
    if(pitch){result.frets=result.error/pitch;out.relativeErrors.push(result.frets)}
   }
   if(segments.length){
    result.nearest=Math.min(...segments.map(s=>segmentError(marked,s)))
    out.nearestErrors.push(result.nearest)
   }
   return result
  })
  if(numberedHit)out.numbered++
  const hand=handFret(row)
  if(Number.isFinite(note.hand)&&hand!=null){
   record.handError=Math.abs(hand-note.hand)
   out.handErrors.push(record.handError)
  }
  out.perFrame.push(record)
 }
 const median=a=>a.length?a.slice().sort((x,y)=>x-y)[a.length>>1]:null
 const within=(a,limit)=>a.length?a.filter(x=>x<=limit).length/a.length:null
 out.metrics={
  coverage:out.visible?out.covered/out.visible:null,
  numberedCoverage:out.visible?out.numbered/out.visible:null,
  falseLockRate:out.hidden?out.falseLocks/out.hidden:null,
  medianWireError:median(out.wireErrors),
  medianFretError:median(out.relativeErrors),
  wiresWithinQuarterFret:within(out.relativeErrors,.25),
  medianNearestWireError:median(out.nearestErrors),
  medianHandError:median(out.handErrors),
  handWithinOneFret:within(out.handErrors,1)
 }
 return out
}
