import {separate} from './engine.js'
self.onmessage=async e=>{
 try{
  const {L,R}=await separate(e.data,status=>postMessage({status}))
  postMessage({L,R},[L.buffer,R.buffer])
 }catch(e){postMessage({error:String(e.message||e).slice(0,230)})}
}
