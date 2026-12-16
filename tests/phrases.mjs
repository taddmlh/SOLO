import assert from 'node:assert/strict'
import {anchorTrack,triplets,markPhrases} from '../js/phrases.js'
import {chordForms} from '../js/shapes.js'
const notes=times=>times.map((t,i)=>({t,end:times[i+1]??t+.2,extra:[],s:i%3,f:7}))
const straight=notes(Array.from({length:16},(_,i)=>i*.24))
triplets(straight)
assert.ok(straight.every(e=>!e.triplet))
const rhythm=notes([0,.6,1.2,1.8,2.4,2.6,2.8,3,3.6,4.2])
triplets(rhythm)
assert.deepEqual(rhythm.filter(e=>e.triplet).map(e=>e.triplet.slot),[0,1,2])
const three=notes([0,.2,.4,.6])
three.slice(0,3).forEach((e,slot)=>{e.shape='D arpeggio';e.phrase={label:'D',slot,group:three.slice(0,3)}})
markPhrases(three,()=>false)
assert.ok(three.every(e=>e.arp&&!e.triplet))
const rows=Array.from({length:1000},()=>[])
rows[150][11]='seen';rows[150][4]=7
const track=anchorTrack(rows)
assert.equal(track[0].fret,7)
assert.equal(track[360].fret,7)
assert.equal(track[900],null)
const d=chordForms('D').find(c=>c.form==='A')
assert.deepEqual(d.placed.map(p=>p.f),[5,7,7,7,5])
assert.ok(chordForms('F♯m').every(c=>c.form.endsWith('m')))
console.log('Rhythm, arpeggios, chord forms and bidirectional position estimates passed')
import {slideRegister} from '../js/shapes.js'
const pair=[81,78].map(m=>({m,lo:0,anchor:{age:.1,fret:3}}))
const audio=Array.from({length:20},()=>Object.assign([],{14:[[66],[69]]}))
assert.equal(slideRegister({t:.2,end:.3},...pair,audio,'C'),false)
assert.ok(slideRegister({t:.2,end:.3},...pair,audio,'F♯m'))
assert.deepEqual(pair.map(e=>e.m),[69,66])

import {mapGrip} from '../js/shapes.js'
const long=Array.from({length:1300},()=>[])
for(const i of [0,1299]){long[i][11]='seen';long[i][4]=5}
assert.equal(anchorTrack(long)[650].hold,true)
long[1299][4]=14
assert.equal(anchorTrack(long)[650],null)
const phrase=[[2,7],[1,7],[1,5],[3,7]].map(([s,f],i)=>({s,f,t:i*.2,window:5,extra:[]}))
const chord=()=>({start:0,end:2,label:'D'})
const foundation=mapGrip(phrase,2,chord)
assert.equal(foundation.form,'A')
assert.equal(foundation.placed.length,5)
assert.equal(mapGrip([phrase[0]],0,chord),null)
console.log('Held position and chord map checks passed')
import {bridgePitch} from '../js/shapes.js'
const jump={t:0,end:.12,m:76,f:12}
const neighbour={t:.12,end:0,f:7,s:1}
const peaks=Array.from({length:4},()=>Object.assign([],{14:[[64]]}))
assert.equal(bridgePitch(neighbour,jump,neighbour,peaks).f,5)
assert.equal(bridgePitch(neighbour,jump,neighbour,[]),undefined)
assert.equal(bridgePitch(neighbour,{...jump,moving:true},neighbour,peaks),undefined)
