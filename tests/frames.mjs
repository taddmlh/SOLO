import assert from 'node:assert/strict'
import {frameTimes,frameTarget} from '../js/frames.js'

// Variable sample durations and out-of-order video with a signed MOV
// composition offset even though the table declares version zero.
const bytes=new Uint8Array(128),v=new DataView(bytes.buffer)
function box(tag,b,words){
 words.forEach((value,i)=>v.setInt32(b+4*i,value))
 return {tag,b,end:b+4*words.length}
}
const boxes={
 mdhd:box('mdhd',0,[0,0,0,1000]),
 stsz:box('stsz',16,[0,0,4]),
 stts:box('stts',32,[0,2,1,20,3,40]),
 ctts:box('ctts',56,[0,4,1,0,1,80,1,0,1,-80])
}
const times=frameTimes({track:()=>({}),bytes,v,find:(_,key)=>boxes[key],u:p=>v.getUint32(p)})
assert.deepEqual([...times],[0,.02,.06,.1])
const step=(t,d)=>frameTarget(times,t,d,.14)
assert.ok(Math.abs(step(.031,1)-.061)<1e-8)
assert.equal(step(.031,-1),.001)
assert.equal(step(0,-1),.001)
assert.equal(step(.13,1),.101)
assert.equal(step(step(.021,1),-1),.021)
assert.equal(frameTarget(null,0,-1,1),0)
assert.equal(frameTarget(null,.99,1,1),1)
console.log('Frame order, variable timing and seek boundaries passed')

import {noteTarget} from '../js/frames.js'
const notes=[{t:.1,end:.3,m:60},{t:.3,end:.4},{t:.5,end:.65,m:62},{t:.65,end:.8,m:64}]
assert.equal(noteTarget(notes,0,1),.1)
assert.equal(noteTarget(notes,.15,-1),undefined)
assert.equal(noteTarget(notes,.36,1),.5)
assert.equal(noteTarget(notes,.36,-1),.1)
assert.equal(noteTarget(notes,.652,-1),.5)
assert.equal(noteTarget(notes,.502,1),.65)
assert.equal(noteTarget(notes,.9,-1),.65)
assert.equal(noteTarget(notes,.9,1),undefined)

import {stampNotes,frameIndex,noteSeekTime} from '../js/frames.js'
const saved=[{t:.019,m:64,extra:[{m:67}]},{t:.02,m:70},{t:.059,m:71},{t:.1,m:72}]
stampNotes(saved,times)
assert.deepEqual(saved.map(e=>e.frameNumber),[1,2,2,4])
assert.equal(saved[0].extra[0].frameNumber,1)
for(const e of saved){
 assert.equal(e.frameStart,times[e.frameNumber-1])
 assert.equal(frameIndex(times,noteSeekTime(times,e.t,.14))+1,e.frameNumber)
}
stampNotes(saved,null)
assert.equal(saved.at(-1).frameEstimated,true)
assert.equal(saved.at(-1).frameNumber,4)

import {seekSample} from '../js/frames.js'
class Decoder extends EventTarget{
 duration=2
 readyState=2
 attempts=0
 get currentTime(){return this.time}
 set currentTime(t){this.time=t;this.seeking=++this.attempts===1}
}
const decoder=new Decoder()
await seekSample(decoder,.019,times,5)
assert.equal(decoder.attempts,2)
assert.equal(frameIndex(times,decoder.currentTime),0)
const stalled=new Decoder()
stalled.readyState=0
await assert.rejects(seekSample(stalled,.04,times,5),/timed out/)

import {videoTimeline,frameCentre} from '../js/frames.js'
const vfr=videoTimeline(new Float64Array([0,.01,.026,.052,.09,.101,.14]),.14)
assert.deepEqual(vfr,[0,.01,.026,.052,.09,.101])
for(let i=0;i<vfr.length;i++)assert.equal(frameIndex(vfr,frameCentre(vfr,i,.14)),i)
assert.equal(videoTimeline(null,1).length,30)
