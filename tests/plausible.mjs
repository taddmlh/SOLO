// Grid checks: a grid must sit on real wires and have possible fret numbers.
import assert from 'node:assert/strict'
import {supported,wireSupport,possibleFrets} from '../js/plausible.js'

// A flat board between y 205 and 245 with bright wires every 20 px.
const px=new Uint8ClampedArray(600*450*4).fill(40)
const wireAt=[]
for(let k=0;k<18;k++)wireAt.push(560-k*20)
for(let y=205;y<245;y++)for(const x of wireAt){const i=4*(600*y+x);px[i]=px[i+1]=px[i+2]=220}
const grid=wires=>({m:0,c:225,width:40,lean:0,wires,nut:wires[0]+20,heel:wires.at(-1)})

const good=grid(wireAt)
assert.ok(wireSupport(good,px).wins>.9)
assert.ok(supported(good,px))
// Half a fret away from every wire: no support, rejected.
const shifted=grid(wireAt.map(x=>x-10))
assert.ok(wireSupport(shifted,px).wins<.2)
assert.equal(supported(shifted,px),false)
// Mirrored frames read the same board from the other side.
const flipped=new Uint8ClampedArray(px.length)
for(let y=0;y<450;y++)for(let x=0;x<600;x++)for(let c=0;c<4;c++)flipped[4*(600*y+599-x)+c]=px[4*(600*y+x)+c]
assert.ok(supported(good,flipped,1))
// Fret numbers above 24 cannot exist.
assert.equal(possibleFrets({...good,partial:true,glints:true,anchor:-5}),false)
assert.equal(possibleFrets({...good,partial:true,glints:true,anchor:6}),true)
assert.equal(supported({...good,partial:true,glints:true,anchor:-5},px),false)
console.log('plausible tests passed')
