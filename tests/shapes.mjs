import assert from 'node:assert/strict'
import {shapeHints,scoreGrip,chooseGrip,grips,lines,joinStops} from '../js/shapes.js'

const event=(m,t=0)=>({m,t,end:t+.3,lo:0,hi:22})
const rowsFor=notes=>Array.from({length:40},()=>Object.assign([],{
 13:'stem',14:notes.map(m=>[m,70,true])
}))
function infer(seq,rows,protectedNote=()=>false){
 shapeHints(seq,rows,()=>({label:'D'}),protectedNote)
 return seq
}
assert.deepEqual(lines([[440,1],[880,.7],[1320,.4]]).map(p=>p[0]),[69])
assert.equal(grips([78,81],14,17).length,0)
for(const g of grips([78,74,71])){
 assert.equal(new Set(g.placed.map(p=>p.s)).size,3)
 assert.ok(g.placed.every(p=>p.f>=g.lo&&p.f<=g.lo+3))
}
const rows=rowsFor([62,78])
const ms=[62,62,62,62,78,78,62,62,78,62,0]
joinStops(ms,rows,()=>false)
assert.deepEqual(ms,[...Array(10).fill(62),0])
const [e]=infer([event(62)],rows)
assert.equal(e.shape,'Double stop')
chooseGrip(e,scoreGrip(e,3,12,rows))
assert.deepEqual(e.extra,[{m:78,s:0,f:14}])
assert.equal(e.window,12)
assert.equal(infer([event(62)],rows,()=>true)[0].shape,'')
assert.equal(infer([event(62,.3)],rows)[0].shape,'')
assert.equal(infer([event(78)],rowsFor([78,74,71]))[0].shape,'Bm triad')
assert.equal(infer([event(78)],rowsFor([78,73,69,62]))[0].shape,'Dmaj7 chord')
const broken=infer([event(78),event(74,.3),event(71,.6)],rowsFor([]))
assert.ok(broken.every(e=>e.shape==='Bm arpeggio'&&!e.extra.length))
const locked={...event(72,.4),lo:10,hi:13,z:11.5}
const [early]=infer([event(72),locked],rowsFor([]))
assert.equal(early.planned,10)
assert.equal(locked.planned,null)
assert.equal(infer([event(72)],rowsFor([]))[0].planned,null)
console.log('Guitar shape checks passed')

// No pitch or position is tied to a particular filename or timestamp.
import {keyFit} from '../js/shapes.js'
const passage=rowsFor([54,57,62,66])
const label=()=>({label:'D',start:0,end:1.2})
const picked=[54,57,62,66].map((m,i)=>event(m,i*.3))
shapeHints(picked,passage,label,()=>false,[{start:0,end:1.2,fret:5}])
assert.ok(picked.every(e=>e.planned===7))
assert.equal(picked[0].context.near,5)
const close={...event(66),lo:1,hi:4,z:2.5}
shapeHints([close],passage,label,()=>false,[{start:0,end:1.2,fret:10}])
assert.equal(close.planned,null)
const octave=event(78)
infer([octave],passage)
assert.equal(octave.m,66)
assert.equal(infer([event(78)],passage,()=>true)[0].m,78)
const keyRows=Array.from({length:140},(_,i)=>[[62,64,66,67,69,71,73][i%7]])
const harmony=['D','F♯m','G','A','D'].map((label,i)=>({label,start:i,end:i+1}))
assert.equal(keyFit(keyRows,harmony).root,2)
assert.equal(keyFit(keyRows,harmony.slice(0,1)),null)
console.log('Position and key checks passed')

import {thumbBass} from '../js/shapes.js'
{
 const rows=Array.from({length:12},(_,i)=>({6:true,14:i<6?[[49,800,true]]:[],15:i<5?null:{maple:true,index:9,thumb:315,wires:Array.from({length:15},(_,k)=>395-k*10)}}))
 const silence=()=>Array(12).fill(0)
 const ms=silence()
 assert.equal(thumbBass(ms,rows).get(0),9)
 assert.deepEqual(ms.slice(0,7),[49,49,49,49,49,49,0])
 assert.equal(thumbBass(silence(),rows.map(r=>({...r,15:null}))).size,0)
 assert.equal(thumbBass(silence(),rows.map(r=>({...r,14:[[49,800,false]]}))).size,0)
 assert.equal(thumbBass(ms,rows).size,0)
}
