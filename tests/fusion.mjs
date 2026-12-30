import assert from 'node:assert/strict'
import {compareGuitar} from '../js/fusion.js'
const strings=[64,59,55,50,45,40]
const row=Object.assign([64,20,null,330,5,8,false],{19:[69]})
const hand=Object.assign(row.slice(),{18:{observed:true}})
const stem=[440,100,[[69,300,true]],null]
const verify=(rows,frames)=>compareGuitar(rows,frames,0,1,0,strings)
const original=[row,hand,row,row]
const result=verify(original,[stem,stem,stem,[500,1,[],null]])
assert.equal(result[0][20],'Guitar + mix')
assert.equal(result[1][20],'Guitar + mix + hand')
assert.deepEqual(result.map(r=>r[0]),[69,69,69,64])
assert.equal(row[0],64)
assert.deepEqual(verify(result,[stem,stem,stem,[500,1,[],null]]),result)
const conflict=[523,60,[],null]
assert.throws(()=>verify([row,row,row],[conflict,conflict,conflict]),/No stable/)
const octave=[880,100,stem[2],null]
assert.equal(verify([hand,hand,hand],[octave,octave,octave])[0][0],69)
const distant=Object.assign(row.slice(),{19:[81]})
const high=[880,100,[],null]
assert.equal(verify([distant,distant,distant],[high,high,high])[0][6],true)
assert.equal(distant[6],false)
