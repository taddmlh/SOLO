import assert from 'node:assert/strict'
import {angled,upperLines,recoverRun} from '../js/angled.js'
function maple(flip,wires){
 const px=new Uint8Array(600*450*4)
 for(let x=240;x<575;x++)for(let h=-35;h<=70;h++){
  const y=Math.round(230-.22*(x-300)+h)
  const u=x-.85*h
  const thumb=Math.abs(x-465)<15
  if(!thumb&&(h<0||h>38))continue
  const dark=wires&&Math.abs(u-250-Math.round((u-250)/16)*16)<1.6
  px.set(dark?[80,38,24,255]:[158,94,65,255],(y*600+(flip?599-x:x))*4)
 }
 return px
}
for(const flip of [0,1]){
 const w=angled(maple(flip,true),flip)
 assert.ok(w&&w.wires.length>8&&Math.abs(w.hand-465)<18)
 assert.equal(angled(maple(flip,false),flip),null)
}
const rows=Array.from({length:18},(_,i)=>{
 const hz=[392,370,330][Math.floor(i/6)]
 return Object.assign([],{15:{angled:true,index:5},16:upperLines([[hz,3],[hz*2,1]],0)})
})
for(const pitch of [0,57,69]){
 const ms=rows.map(()=>pitch)
 recoverRun(ms,rows)
 assert.deepEqual([ms[2],ms[8],ms[14]],pitch===69?[69,69,69]:[67,66,64])
}
assert.equal(recoverRun(Array(6).fill(0),rows.slice(0,6)).size,0)
assert.equal(recoverRun(Array(18).fill(0),rows.map(()=>[])).size,0)
console.log('Angled fret detection and treble recovery passed')

import {handOnBoard,boardTrack} from "../js/board.js"
import {mapleBoard,nutView,nutPositions,constrainNut} from '../js/angled.js'
import {stableNecks} from '../js/wide.js'
function studio(flip,wires,withHand=true){
 const px=new Uint8Array(600*450*4)
 const frets=Array.from({length:22},(_,i)=>Math.round(450-336*(1-2**(-(i+1)/12))))
 for(let x=210;x<455;x++)for(let h=-18;h<46;h++){
  const hand=withHand&&x>=300&&x<=325
  if(!hand&&(h<0||h>=26))continue
  const y=Math.round(280-.18*x)+h
  const color=hand?[170,92,81]:Math.abs(x-450)<=1?[240,219,190]:
   wires&&frets.includes(x)?[58,28,19]:[181,121,65]
  px.set(color,(600*y+(flip?599-x:x))*4)
 }
 return px
}
for(const flip of [0,1]){
 const pixels=studio(flip,true),board=mapleBoard(pixels,flip)
 const view=handOnBoard(pixels,flip,board)
 assert.ok(view?.maple&&Math.abs(view.nut-450)<=1&&view.index>=6&&view.index<=9)
 assert.equal(mapleBoard(studio(flip,false),flip),null)
 assert.equal(nutView(studio(flip,true),flip),null)
}
const tight={head:true,index:1,hand:275,tip:415,m:-.24}
assert.equal(stableNecks([tight],[1],new Set())[0],null)
assert.deepEqual(nutPositions([tight,null,tight],[1,1,1],new Set()),[1,1,1])
assert.deepEqual(nutPositions([tight,null,tight],[1,1,2],new Set()),[1,null,1])
assert.deepEqual(nutPositions([tight,null,tight],[1,1,1],new Set([1])),[1,null,1])
const notes=[80,80,80,85,85,85,67,67]
const evidence=notes.map((_,i)=>Object.assign([],{4:1,5:4,11:'nut',14:i<3?[]:[[61,245,true]]}))
constrainNut(notes,evidence,[64,59,55,50,45,40])
assert.deepEqual(notes,[0,0,0,61,61,61,67,67])
console.log('Maple neck geometry, bounded gaps and harmonic limits passed')

import {silhouette} from '../js/angled.js'
function outdoor(flip,neck){
 const px=new Uint8Array(600*450*4).fill(165)
 for(let x=220;x<420;x++)for(let y=110;y<300;y++){
  const h=y-150+.6*(x-400)
  const color=Math.abs(x-400)<13&&Math.abs(y-150)<12?[35,70,102]:
    !neck?null:Math.abs(x-350)<10&&Math.abs(h)<24?[100,56,49]:
    x<396&&Math.abs(h)<15?[48,43,46]:null
  if(color)px.set(color,(600*y+(flip?599-x:x))*4)
 }
 return px
}
for(const flip of [0,1]){
 const view=silhouette(outdoor(flip,true),flip)
 assert.ok(view?.outline&&Math.abs(view.hand-350)<12)
 assert.equal(silhouette(outdoor(flip,false),flip),null)
}
assert.deepEqual(nutPositions([tight,null,null,tight],[0,0,0,0],new Set([1])),[1,null,null,1])
console.log('Silhouette geometry and fade boundaries passed')

for(const flip of [0,1]){
 const pixels=studio(flip,true,false)
 const bare=mapleBoard(pixels,flip)
 assert.ok(bare?.wires.length>8)
 assert.equal(handOnBoard(pixels,flip,bare),null)
 const grid=[bare,bare,bare,null,bare,bare,bare],same=grid.map(()=>0)
 assert.ok(boardTrack(grid,same,new Set())[3]?.heldGrid)
 assert.equal(boardTrack(grid,[0,0,0,0,1,1,1],new Set())[3],null)
 assert.equal(boardTrack(grid,same,new Set([3]))[3],null)
 assert.equal(boardTrack([bare],[0],new Set())[0],null)
}
console.log('Independent board detection and shot boundaries passed')

import {inlayGrid,stableInlays} from '../js/board.js'
function croppedMaple(flip,withWires,hidden=false){
 const px=new Uint8Array(600*450*4)
 const x=f=>275+12*(1.055**(21-f)-1)/.055
 const wires=Array.from({length:22},(_,i)=>x(i+1.5))
 const dots=[21,19,17,15,9,7].map(x)
 for(let i=240;i<570;i++)for(let y=40;y<270;y++){
  const h=y-(202-.46*(i-275))
  if(Math.abs(h)>28)continue
  if(hidden&&i>381&&i<490)continue
  const wire=withWires&&wires.some(u=>Math.abs(i-h*.38-u)<1)
  const marker=dots.some(u=>(i-u)**2+(y-202+.46*(u-275))**2<6)
  px[(y*600+(flip?599-i:i))*4]=marker||wire?75:248
 }
 return px
}
for(const flip of [0,1]){
 const a=inlayGrid(croppedMaple(flip,true),flip)
 assert.ok(a?.inlays&&Math.abs(a.m+.46)<.03)
 assert.equal(inlayGrid(croppedMaple(flip,false),flip),null)
 assert.equal(stableInlays([a,a],[0,0],new Set())[0],a)
 assert.equal(stableInlays([a,a],[0,1],new Set())[0],null)
 assert.equal(stableInlays([a,a],[0,0],new Set([1]))[0],null)
}

for(const flip of [0,1]){
 const map=inlayGrid(croppedMaple(flip,true,true),flip)
 for(const fret of [7,8,12,16,19,21]){
  const expected=275+12*(1.055**(20.5-fret)-1)/.055
  assert.ok(Math.abs(map.wires[fret-1]-expected)<2,'Wire fit across occluded frets '+fret)
 }
}

import {inlayHand} from '../js/board.js'
for(const flip of [0,1]){
 const pixels=croppedMaple(flip,true,true)
 const board=inlayGrid(pixels,flip)
 assert.equal(inlayHand(pixels,board).hand,undefined)
 // A bright thumb and palm bracketing an occlusion across the strings.
 for(let x=390;x<480;x++)for(let y=50;y<250;y++){
  const h=y-board.m*x-board.c,u=x-board.lean*h
  if(u<400||u>456)continue
  const i=4*(600*y+(flip?599-x:x))
  if(h>28||h< -28&&u>436)pixels.set([250,110,10,255],i)
 }
 const estimate=inlayHand(pixels,board)
 assert.ok(Math.abs(estimate.hand-428)<6)
 assert.equal(stableInlays([estimate,board],[0,0],new Set())[0].hand,undefined)
 assert.equal(stableInlays([estimate,estimate],[0,0],new Set())[0].hand,estimate.hand)
}

import {heelGrid} from '../js/board.js'
function pickupView(flip,strings=true,pickup=true,missing=false){
 const px=new Uint8Array(600*450*4)
 const wires=Array.from({length:22},(_,k)=>330+40*(1.059**(19.5-k)-1)/(1.059**2-1))
 for(let y=60;y<260;y++)for(let x=240;x<599;x++){
  const h=y-180+.5*(x-330),u=x-.4*h
  if(Math.abs(h)>50)continue
  const wire=wires.some((w,i)=>(!missing||i!==17)&&Math.abs(u-w)<1.25)
  const marker=(x-330)**2+(y-180)**2<29||(x-370)**2+(y-160)**2<29
  const line=strings&&Math.abs(h-8-16*Math.round((h-8)/16))<1.3
  const color=u<300&&pickup?[249,221,41]:marker||wire?[94,45,8]:[242,line?40:120,7]
  px.set(color,4*(600*y+(flip?599-x:x)))
 }
 return px
}
for(const flip of [0,1]){
 const grid=heelGrid(pickupView(flip),flip)
 assert.ok(grid?.fromHeel&&Math.abs(grid.wires[20]-320)<3)
 assert.equal(heelGrid(pickupView(flip,false),flip),null)
 assert.equal(heelGrid(pickupView(flip,true,false),flip),null)
}

import {guitarModel} from '../js/board.js'
for(const flip of [0,1]){
 const guitar=guitarModel(),clear=pickupView(flip),partial=pickupView(flip,true,true,true)
 assert.equal(guitar.read(partial,flip,0),null)
 for(let n=0;n<3;n++)assert.ok(guitar.read(clear,flip,1))
 const recovered=guitar.read(partial,flip,2)
 assert.equal(recovered?.profileFit,2)
 assert.equal(guitar.read(partial,flip,2)?.profileFit,2)
 assert.equal(guitar.read(pickupView(flip,false),flip,2),null)
 assert.equal(guitar.read(pickupView(flip,true,false),flip,2),null)
 assert.equal(guitarModel().read(partial,flip,2),null)
}

// A different zoom and framing must use the new image coordinates.
const zoomModel=guitarModel(),source=pickupView(0),wide=new Uint8Array(source.length)
for(let y=0;y<360;y++)for(let x=0;x<480;x++){
 const i=4*(Math.floor(y/.8)*600+Math.floor(x/.8))
 wide.set(source.subarray(i,i+4),4*(y*600+x))
}
for(let n=0;n<3;n++)assert.ok(zoomModel.read(wide,0,0))
const zoomed=zoomModel.read(pickupView(0,true,true,true),0,1)
assert.ok(zoomed?.profileFit&&Math.abs(zoomed.wires[20]-320)<3)

import {overlayPoint} from '../js/board.js'
for(const flip of [0,1])for(const m of [-.45,0,.6]){
 const board={inlays:true,m,c:280,lean:-m/(1+m*m),width:52,flip}
 const top=overlayPoint(board,320,0),bottom=overlayPoint(board,320,52)
 const center=overlayPoint(board,320,26)
 assert.deepEqual(center,[flip?279:320,m*320+280])
 for(let i=0;i<2;i++)assert.ok(Math.abs((top[i]+bottom[i])/2-center[i])<1e-6)
 assert.deepEqual(overlayPoint({...board,inlays:false},320,0),[center[0],center[1]-26])
}

import {glintGrid,instrumentOnly} from '../js/board.js'
const light=new Uint8Array(600*450),slope=-.4,lean=-slope/(1+slope*slope)
for(let x=310;x<=454;x+=9)for(let h=4;h<=32;h++){
 const u=Math.round(x+lean*h)
 light[600*Math.round(186+slope*(u-300)+h)+u]=240
}
const glints=glintGrid(light,186,slope)
assert.ok(glints.partial&&glints.heel>=309&&glints.nut<=455)
assert.equal(glintGrid(new Uint8Array(light.length),186,slope),null)
assert.equal(instrumentOnly([], [{glints},{glints}], [0,1],new Set())[0],null)
assert.equal(instrumentOnly([], [{glints},{glints}], [0,0],new Set())[0],glints)

import {fitEdges} from '../js/board.js'
for(const flip of [0,1]){
 const pixels=new Uint8Array(600*450*4)
 const full=Array.from({length:18},(_,i)=>470-10*i)
 const raw={heel:300,nut:470,m:-.4,c:330,width:44,lean:.3,glints:true,
  wires:full.filter((_,i)=>i!==7&&i!==8)}
 for(let x=300;x<500;x++)for(let y=80;y<300;y++){
  const h=y-(308-.4*x),w=75-.21*(x-300)
  if(h<0||h>=w)continue
  const u=x-h*.3
  const dot=Math.abs(u-355)<2.8&&(Math.abs(h/w-.25)<.07||Math.abs(h/w-.78)<.07)
   ||Math.abs(u-325)<2.8&&Math.abs(h/w-.5)<.07
  pixels[4*(y*600+(flip?599-x:x))]=dot?30:170
 }
 const grid=fitEdges(raw,pixels,flip)
 assert.deepEqual(grid.wires,full)
 assert.deepEqual(grid.inferred,[7,8])
 assert.equal(grid.twelve,11)
 assert.ok(Math.abs(grid.edge.slope+.21)<.025)
 for(const x of [310,410,470]){
  const [u,y]=overlayPoint({...grid,flip},x,44)
  const column=flip?599-u:u
  assert.ok(Math.abs(y-(308-.4*column+75-.21*(column-300)))<2)
 }
 const sample=[{glints:grid},{},{glints:grid}]
 assert.ok(instrumentOnly([],sample,[1,1,1],new Set())[1].heldGrid)
 assert.equal(instrumentOnly([],sample,[1,1,2],new Set())[1],null)
 assert.equal(instrumentOnly([],sample,[1,1,1],new Set([1]))[1],null)
 assert.equal(fitEdges(raw,new Uint8Array(pixels.length),flip).twelve,undefined)
}
