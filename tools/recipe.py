"""Produce the local assembly plan from the pinned source graph. No weights in plan."""
from pathlib import Path
import onnx,json,hashlib,base64,sys
from onnx import helper as H
raw=Path(sys.argv[1]).read_bytes()
sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha(raw)=='a3f5050696cda4b2344d465123acb21ee699dad7d0634dba1d282497a04ac86a'
m=onnx.shape_inference.infer_shapes(onnx.load_model_from_string(raw))
g=m.graph
def varint(v):
 return bytes([v]) if v<128 else bytes([(v&127)|128])+varint(v>>7)
def rec(n,item):
 b=item.SerializeToString()
 return varint(n*8+2)+varint(len(b))+b
init={};pos=0
for t in g.initializer:
 b=rec(5,t)
 loc=raw.find(b,pos)
 if loc<0: loc=raw.find(b)
 assert loc>=0,t.name
 init[t.name]=(loc,len(b));pos=loc+len(b)
vals={x.name:x for x in [*g.input,*g.value_info]}
freq='/Add_3_output_0';time='/Add_4_output_0';mag='/Reshape_2_output_0'
chunk=4194304
out={'url':'https://huggingface.co/kramp/htdemucs-6s-webgpu-onnx/resolve/0c850a01007f48d94900b21b49a0d0ae1a17239f/htdemucs_6s.onnx','chunk':chunk,'hashes':[sha(raw[i:i+chunk]) for i in range(0,len(raw),chunk)],'size':len(raw),'mag':mag,'time':time,'freq':freq,'pieces':[]}
# JS handles the STFT and reconstruction so the huge DFT matrices are never loaded into sessions.
nds=list(g.node)
cuts=[0,120,230,279,291,362,420,480,537,625,710,800,880,960,1040,1092,1192,1250,1310,1375,1430]
for a,b in zip(cuts,cuts[1:]):
 if a==279:continue
 ops=nds[a:b]
 inputs=list(dict.fromkeys(x for n in ops for x in n.input if x))
 outputs=[x for n in ops for x in n.output if x]
 refs={x for n in nds[b:1430] for x in n.input}|{freq,time}
 take=[x for x in inputs if x not in outputs and x not in init]
 give=[x for x in outputs if x in refs]
 tmp=H.make_model(H.make_graph(ops,'solo',[vals[x] for x in take],[vals[x] for x in give]),opset_imports=m.opset_import,ir_version=m.ir_version)
 tmp.graph.initializer.extend([t for t in g.initializer if t.name in inputs])
 data=tmp.SerializeToString()
 parts=[];cursor=0
 def add(x):
  if x:parts.append(base64.b64encode(x).decode())
 for t in tmp.graph.initializer:
  off,n=init[t.name]
  i=data.index(raw[off:off+n],cursor)
  add(data[cursor:i]);parts.append([off,n]);cursor=i+n
 add(data[cursor:])
 out['pieces'].append(dict(inputs=take,outputs=give,parts=parts,bytes=len(data),hash=sha(data)))
 print(a,b,len(data),len(take),len(give))
Path('recipe.json').write_text(json.dumps(out,separators=(',',':')))
