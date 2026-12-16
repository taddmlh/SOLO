import {chords} from '../js/chords.js'
import assert from 'node:assert/strict'
const progression=[[48,52,55],[45,48,52],[41,45,48],[43,47,50,53],[],[60]]
const audio=new Float32Array(progression.length*24000)
for(let i=0;i<audio.length;i++){
 const notes=progression[Math.floor(i/24000)]
 for(const midi of notes){
  const a=2*Math.PI*440*2**((midi-69+.25)/12)*i/12000
  audio[i]+=.12*(Math.sin(a)+.2*Math.sin(2*a)+.08*Math.sin(3*a))
 }
}
const segments=await chords(audio,.25)
console.log(segments)
assert.deepEqual(progression.map((_,i)=>segments.find(c=>c.start<=2*i+1&&c.end>2*i+1)?.label),['C','Am','F','G7','',''])
