// Fret numbering of wire runs found without numbers.
import assert from 'node:assert/strict'
import {fitFrets,labelRun,numberFromInlays,extendRun,withNumbers,propagateNumbers,fretOf} from '../js/numbering.js'
import {numberedBoard} from '../js/board.js'

const q=2**(-1/12)
// A neck seen in perspective: x = (a g + b)/(c g + 1), g = q^n, nut at the right.
const project=n=>{const g=q**n;return (-620*g+590+40)/(.35*g+1)+180}
const fretX=n=>600-project(n)+150
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,a+' vs '+b)

// Fitting a few wires predicts the others exactly.
{
 const fit=fitFrets([5,6,7,8,9].map(n=>[n,fretX(n)]))
 for(const n of [0,1,12,18])near(fit.at(n),fretX(n),1e-6)
 assert.ok(fit.rms<1e-9)
}

// A flat board between y 205 and 245, nut on the right, wires bright.
function scene({from=1,to=21,dots=[3,5,7,9,12,15,17,19,21],dot=255,board=70,wire=200}={}){
 const lum=new Float32Array(600*450).fill(30)
 for(let y=205;y<245;y++)for(let x=0;x<600;x++)lum[y*600+x]=board
 for(let n=from;n<=to;n++){const x=Math.round(fretX(n));for(let y=205;y<245;y++)lum[y*600+x]=wire}
 for(const n of dots){
  const cx=(fretX(n-1)+fretX(n))/2
  for(const cy of n===12?[215,235]:[225])for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)lum[(cy+y)*600+Math.round(cx)+x]=dot
 }
 return lum
}
const run=(a,b)=>({m:0,c:225,width:40,lean:0,partial:true,glints:true,
 wires:Array.from({length:b-a+1},(_,k)=>fretX(a+k)),nut:fretX(a),heel:fretX(b)})
const full={m:0,c:225,width:40,lean:0,wires:Array.from({length:21},(_,k)=>fretX(k+1)),nut:fretX(0),heel:fretX(21)}

// A run takes its numbers from a numbered map of the same neck...
{
 const r=run(5,14)
 assert.equal(numberedBoard(r),false)
 const labelled=labelRun(r,full)
 assert.ok(numberedBoard(labelled))
 assert.equal(fretOf(labelled,0),5)
 assert.equal(fretOf(labelled,9),14)
}
// ...but not when it sits a whole fret away from it.
{
 const r=run(5,14),shifted={...r,wires:r.wires.map((x,k)=>(x+fretX(4+k))/2)}
 assert.equal(labelRun(shifted,full),null)
}

// Inlay dots number a run on their own, bright or dark.
{
 const found=numberFromInlays(run(10,20),scene())
 assert.equal(found?.first,10)
 assert.equal(found.polarity,'bright')
 const dark=numberFromInlays(run(2,13),scene({dot:0,board:150,wire:200}))
 assert.equal(dark?.first,2)
 assert.equal(dark.polarity,'dark')
 // No dots, no numbers.
 assert.equal(numberFromInlays(run(10,20),scene({dots:[]})),null)
}

// A numbered run grows toward the nut over wires that are really there.
{
 const lum=scene(),grown=extendRun(withNumbers(run(8,18),8,{test:true}),lum)
 assert.equal(fretOf(grown,0),1)
 assert.equal(fretOf(grown,grown.wires.length-1),18)
 for(let k=0;k<grown.wires.length;k++)near(grown.wires[k],fretX(fretOf(grown,k)),1.01)
 // Where the board shows no wires, nothing is added.
 const bare=scene({from:9,to:21})
 const kept=extendRun(withNumbers(run(9,18),9,{test:true}),bare)
 assert.equal(fretOf(kept,0),9)
}

// Numbers carry along a shot, never across a cut or a transition.
{
 const maps=[full,run(5,14),run(5,14),run(5,14),run(5,14)]
 const shots=[0,0,0,1,1],times=[0,.1,.2,.3,.4]
 const {maps:out,carried}=propagateNumbers(maps,shots,new Set([2]),times)
 assert.equal(carried,1)
 assert.ok(numberedBoard(out[1]))
 assert.ok(!numberedBoard(out[2])&&!numberedBoard(out[3]))
}
console.log('numbering tests passed')
