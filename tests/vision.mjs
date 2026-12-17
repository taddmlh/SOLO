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
assert.equal(scan.samples.length,6)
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
const rows=Array.from({length:30},(_,i)=>({4:i>=10&&i<15?14:5,11:'seen'}))
reconstruct(rows,rows.map(()=>tone(0)),0,scan.samples)
assert.equal(rows[12][18].raw,14)
assert.ok(rows.every(r=>r[4]===5))
assert.equal(rows[12][18].observed,false)
console.log('Full scan, cut, mirror, partial grid, registration, motion, rests and slides passed')
