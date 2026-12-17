import assert from 'node:assert/strict'
import {landmarks,register,gridSource,scanVideo,shortWires} from '../js/vision.js'
import {overlayPoint} from '../js/board.js'
import {trajectory,cues,reconstruct} from '../js/movement.js'

const board={wires:[400,370,340,310,280,250,220,190],width:36,lean:0,m:0,c:200}
const px=new Uint8Array(600*450*4),gray=new Uint8Array(600*450)
let seed=4
for(let i=0;i<gray.length;i++){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0
 const v=seed>>>24
 px.fill(v,4*i,4*i+3)
 gray[i+6-600*3]=v
}
const marks=landmarks(board,px,false)
const motion=register(marks,gray,true)
assert.ok(motion?.count>=7)
assert.deepEqual(overlayPoint({...board,motion},200,18),[206,197])
assert.deepEqual(overlayPoint({...board,motion,flip:true},200,18),[393,197])
assert.equal(register(marks,gray.fill(0)),null)
assert.equal(shortWires(gray),null)
for(let x=220;x<320;x+=9)for(let y=170;y<200;y++)gray[600*y+x]=140
assert.ok(shortWires(gray)?.wires.length>=8)
assert.equal(gridSource({17:{...board,motion}}),'Tracked')
assert.equal(gridSource({17:{...board,heldGrid:true}}),'Inferred')
assert.equal(gridSource({17:{outline:true}}),'Unmapped')
const black=px.fill(0),white=new Uint8Array(px.length).fill(255)
const scan=await scanVideo(.89,0,async t=>t<.45?black:white)
assert.equal(scan.samples.length,27)
assert.notEqual(scan.shots[0],scan.shots.at(-1))
assert.ok(scan.maps.every(m=>!m))
assert.equal((await scanVideo(1,2,()=>assert.fail())).samples.length,0)

const obs=[5,5,5,...Array(10).fill(null),12,12,12].map(fret=>fret?{fret,weight:10}:null)
const plain=trajectory(obs,obs.map(()=>({steady:true})))
const gap=trajectory(obs,obs.map((_,i)=>({rest:i>8&&i<13,steady:true})))
assert.ok(gap[8]<plain[8]-1&&gap[12]>11)
assert.ok(plain.every((x,i)=>!i||x>=plain[i-1]-.05&&x-plain[i-1]<1.5))
const slide=trajectory(obs,obs.map((_,i)=>({sweep:i>8&&i<13?1:0,steady:true})))
assert.ok(slide[8]<plain[8]-1)
const hold=trajectory(obs.map(o=>o?{fret:5,weight:10}:null),obs.map(()=>({rest:true})))
assert.ok(hold.every(x=>Math.abs(x-5)<1e-6))
const tone=n=>[440*2**(n/12),1]
assert.equal(cues([0,1,2,3].map(tone),0)[2].sweep,1)
assert.equal(cues([0,1,2,3,2,1,0].map(tone),0)[2].sweep,undefined)
assert.ok(cues(Array(6).fill([0,0]),0)[3].rest)
const rows=Array.from({length:27},(_,i)=>({4:i===12?14:5,11:'seen'}))
reconstruct(rows,rows.map(()=>tone(0)),0,scan.samples)
assert.equal(rows[12][18].raw,14)
assert.ok(rows.every(r=>r[4]===5))
assert.equal(rows[12][18].observed,false)
console.log('Full scan, cut, mirror, partial grid, registration, motion, rests and slides passed')

// Older studies put a fingertip coordinate in the perspective field.
// Both edges, label positions and thumb must still project identically.
for(const flip of [0,1]){
 const neck={...board,flip,lean:.16,m:-.2,c:289,heel:217,maple:true}
 for(const h of [-13,-5,0,neck.width])for(const x of neck.wires){
  assert.deepEqual(overlayPoint({...neck,edge:388},x,h),overlayPoint(neck,x,h))
 }
 const projected=overlayPoint({...neck,edge:{height:40,slope:-.1}},300,36)
 assert.ok(projected.every(Number.isFinite))
 assert.notDeepEqual(projected,overlayPoint(neck,300,36))
}

const variable=[0,.009,.018,.027,.061,.113]
const decoded=[]
const dense=await scanVideo(.14,0,async t=>{decoded.push(t);return black},undefined,variable)
assert.deepEqual(decoded,variable)
const visual=variable.map(()=>({11:'seen',4:7}))
reconstruct(visual,Array(5).fill(tone(0)),0,dense.samples,dense.shots)
assert.ok(visual.every(d=>d[18].position===7))
assert.equal(new Set(visual.map(d=>d[18])).size,variable.length)
