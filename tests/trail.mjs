import assert from 'node:assert/strict'
import {noteTrail} from '../js/trail.js'
const note=(t,end,f)=>({t,end,m:64+f,s:0,f})
const notes=[note(0,1,3),note(1,1.1,5),note(1.1,1.2,7),note(1.2,3,7),
 {t:3,end:4,m:0},note(4,5,9)]
const at=t=>noteTrail(notes,notes.findIndex(e=>e.end>t),t)
assert.equal(at(.5).length,0)
assert.ok(Math.abs(at(.9)[0].progress-.5)<1e-6)
assert.equal(at(1)[0].progress,1)
assert.ok(Math.abs(at(1.065)[1].progress-.5)<1e-6)
const run=at(1.25)
assert.equal(run.length,3)
assert.ok(run[0].alpha<run[1].alpha&&run[1].alpha<run[2].alpha)
assert.equal(run[2].source.f,run[2].target.f)
assert.equal(at(2.8).length,1)
assert.ok(at(3.5)[0].alpha<.3)
assert.equal(at(4).length,0)
assert.equal(at(6).length,0)
assert.deepEqual(at(1.25),run)
