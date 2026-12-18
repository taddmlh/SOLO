// Score a SOLO check export against the frames marked in it.
// Usage: node tools/score.mjs SOLO-check-clip.json [--frames]
// With a second export, the marks from the first are applied to the
// second analysis:  node tools/score.mjs marks.json analysis.json
import fs from 'node:fs'
import {score,summary,STATUS} from '../js/validate.js'
import {frameIndex} from '../js/frames.js'

const args=process.argv.slice(2),files=args.filter(a=>!a.startsWith('--'))
if(!files.length){console.error('Usage: node tools/score.mjs marks.json [analysis.json] [--frames]');process.exit(1)}
const marks=JSON.parse(fs.readFileSync(files[0],'utf8'))
const track=files[1]?JSON.parse(fs.readFileSync(files[1],'utf8')):marks
const result=score(track,marks.annotations,frameIndex)
const pct=x=>x==null?'—':(100*x).toFixed(0)+'%',num=(x,d=1)=>x==null?'—':x.toFixed(d)
const counts=summary(track.rows)
console.log((track.video?.name||files.at(-1))+' · analysis '+(track.analysis||'?')+' · '+track.rows.length+' frames')
console.log('Frame sources: '+Object.keys(STATUS).filter(k=>counts[k]).map(k=>k+' '+pct(counts[k]/track.rows.length)).join(', '))
console.log('Marked frames: '+result.frames+' ('+result.visible+' visible, '+result.hidden+' hidden)')
const m=result.metrics
console.log('Grid on visible frames:      '+pct(m.coverage))
console.log('Fret-numbered grid:          '+pct(m.numberedCoverage))
console.log('False locks on hidden frames:'+' '+pct(m.falseLockRate))
console.log('Median wire error:           '+num(m.medianWireError)+' px (600 x 450), '+num(m.medianFretError,2)+' frets')
console.log('Wires within 1/4 fret:       '+pct(m.wiresWithinQuarterFret))
console.log('Median nearest-wire error:   '+num(m.medianNearestWireError)+' px')
console.log('Median hand error:           '+num(m.medianHandError,2)+' frets, within 1 fret '+pct(m.handWithinOneFret))
if(args.includes('--frames'))for(const f of result.perFrame)console.log(JSON.stringify(f))
