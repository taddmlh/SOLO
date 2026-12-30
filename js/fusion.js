// The stem derives from the mix. Agreement is corroboration, never two
// independent votes. Retain the original observation for repeat comparisons.
export function compareGuitar(rows,frames,start,stop,tune,strings){
 const levels=frames.map(f=>f[1]).sort((a,b)=>a-b)
 const gate=levels[Math.floor(levels.length*.95)]*.06
 const pitch=f=>Math.round(69+12*Math.log2(f/440)-tune)
 let used=0
 const result=rows.map((source,i)=>{
  if(i*.03<start||i*.03>=stop)return source
  const j=Math.round((i*.03-start)/.03),frame=frames[j]
  const d=source.slice()
  const original=d[21]??[d[0],d[1],d[3],d[6],d[13],d[14],d[16]]
  ;[d[0],d[1],d[3],d[6],d[13],d[14],d[16]]=original
  d[21]=original
  d[20]='Mix · weak stem'
  if(!frame||!frame[0]||frame[1]<=gate)return d
  const [hz,level,lines,upper]=frame
  // A single window on either side can contain the same attack.
  // Check a longer run before replacing a conflicting mix pitch.
  const neighbours=[-2,-1,1,2].filter(k=>frames[j+k]?.[1]>gate&&Math.abs(12*Math.log2(frames[j+k][0]/hz))<.8)
  const stable=neighbours.length>=2&&neighbours.some(k=>Math.abs(k)===1)
  if(!stable)return d
  const visible=d[18]?.observed||d[11]==='seen'
  const fits=m=>d[4]!=null&&strings.some(o=>m-o>=d[4]&&m-o<=d[5])
  const mix=m=>d[19]?.includes(m)||d[14]?.some(p=>p[0]===m)||(!d[19]&&d[0]===m&&!d[21][4])
  let f=hz,m=pitch(f)
  // Correct a strong second partial only with a measured lower root in
  // both signals and a hand position that supports the lower register.
  if(!fits(m)&&fits(m-12)&&mix(m-12)&&lines.some(([n,,harmonic])=>n===m-12&&harmonic)){
   f/=2;m-=12
  }
  const matched=mix(m)
  if(m<40||m>86||(!matched&&(!visible||!fits(m)||d[0]&&fits(d[0])))||
    (visible&&!fits(m)&&fits(d[0]))){
   d[20]='Mix retained · conflict'
   return d
  }
  if(matched&&!visible&&!fits(m))d[6]=true
  d[0]=m;d[1]=level;d[3]=f;d[13]='stem';d[14]=lines;d[16]=upper
  d[20]=matched?(visible&&fits(m)?'Guitar + mix + hand':'Guitar + mix'):'Guitar + hand'
  used++
  return d
 })
 if(!used)throw Error('No stable guitar evidence in this range. Mix retained.')
 return result
}
