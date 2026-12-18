import assert from 'node:assert/strict'
import {frameStatus,handStatus,wireSegment,allSegments,segmentError,nextWeak,score,numbered} from '../js/validate.js'
import {overlayPoint} from '../js/board.js'
import {wire} from '../js/vision.js'
import {frameIndex} from '../js/frames.js'

// A full grid: wires[k] is fret wire k+1.
const wires=Array.from({length:22},(_,k)=>500-k*18)
const grid={heel:wires[21],nut:520,m:.1,c:150,width:40,lean:0,wires,flip:0}
const row=b=>{const r=Array(19).fill(null);r[17]=b;return r}
assert.equal(frameStatus(row(grid)),'direct')
assert.equal(frameStatus(row({...grid,motion:{a:1,b:0,tx:3,ty:-2,count:9}})),'tracked')
assert.equal(frameStatus(row({...grid,heldGrid:true})),'held')
assert.equal(frameStatus(row({...grid,partial:true,glints:true})),'partial')
assert.equal(frameStatus(row({...grid,partial:true,glints:true,anchor:4})),'direct')
assert.equal(frameStatus(row({outline:true,m:0,c:0,heel:1,nut:2})),'neck')
assert.equal(frameStatus(Object.assign(Array(19).fill(null),{11:'fade'})),'fade')
assert.equal(frameStatus(Array(19).fill(null)),'none')
assert.equal(handStatus(Object.assign(Array(19).fill(null),{18:{position:5,observed:true}})),'observed')
assert.equal(handStatus(Object.assign(Array(19).fill(null),{18:{position:5,observed:false}})),'inferred')
assert.equal(handStatus(Array(19).fill(null)),'audio')

// Numbering conventions match the overlay labels.
const at=(b,x)=>[overlayPoint(b,x,0),overlayPoint(b,x,b.width)]
assert.deepEqual(wireSegment(row(grid),12),at(grid,wires[11]))
const anchored={...grid,partial:true,glints:true,anchor:3}
assert.deepEqual(wireSegment(row(anchored),12),at(anchored,wires[4]))
assert.equal(wireSegment(row({...grid,partial:true,glints:true}),12),null)
assert.equal(numbered({...grid,inlays:true,partial:true}),true)
assert.equal(allSegments(row({...grid,first:5})).length,18)
// Classic grids store F, D, K, Y, S, nut and direction.
const classic=Array(19).fill(null);classic[7]=[200,9,.1,180,.05,540,0]
const [top]=wireSegment(classic,7),x=wire(200,9,540,15)
assert.ok(Math.abs(top[0]-(x-1.9))<1e-9&&Math.abs(top[1]-(180+.05*(x-300)))<1e-9)

// Errors are perpendicular distances from the predicted wire.
const seg=[[100,100],[100,200]]
assert.equal(segmentError([[103,120],[97,180]],seg),3)

// Weak runs.
const rows=[row(grid),row(grid),Array(19).fill(null),Array(19).fill(null),row(grid),row({...grid,heldGrid:true})]
assert.equal(nextWeak(rows,0,1),2)
assert.equal(nextWeak(rows,2,1),5)
assert.equal(nextWeak(rows,5,1),null)
assert.equal(nextWeak(rows,4,-1),2)
assert.equal(nextWeak(rows,1,-1),null)

// Scoring against marks.
const times=rows.map((_,i)=>i/30)
const twelve=wireSegment(rows[0],12),five=wireSegment(rows[0],5)
const shift=s=>s.map(([u,v])=>[u+2,v])
const marks=[
 {t:0,visible:true,wires:[{fret:12,a:twelve[0],b:twelve[1]},{fret:5,a:shift(five)[0],b:shift(five)[1]}]},
 {t:2/30,visible:false},
 {t:4/30,visible:false}
]
const result=score({times,rows},marks,frameIndex)
assert.equal(result.visible,1);assert.equal(result.hidden,2);assert.equal(result.falseLocks,1)
assert.equal(result.metrics.coverage,1);assert.equal(result.metrics.falseLockRate,.5)
assert.equal(result.wireErrors[0],0)
const perpendicular=2 // wires are vertical with no lean
assert.ok(Math.abs(result.wireErrors[1]-perpendicular)<1e-9)
assert.ok(result.metrics.medianFretError>0&&result.metrics.medianFretError<.2)
console.log('Validation status, wire numbering, weak frames and scoring passed')
