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
