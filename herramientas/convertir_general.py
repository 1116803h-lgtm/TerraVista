# Uso: python convertir_general.py facebook/dinov2-small ../modelos/general.onnx   (requiere torch, transformers, onnx, onnxruntime)
# Rasgos generales para entrenar modelos propios de cualquier objeto: capas 8 y 12, malla de 50 x 50 por mosaico de 400 px.
import sys,torch,numpy as np,onnx,torch.nn.functional as F
from transformers import Dinov2Model
from onnx import numpy_helper,helper,TensorProto
m=Dinov2Model.from_pretrained(sys.argv[1],attn_implementation='eager').eval()
N=50
with torch.no_grad():
    pe=m.embeddings.position_embeddings;c,g=pe[:,:1],pe[:,1:];k=int(g.shape[1]**.5)
    g=F.interpolate(g.reshape(1,k,k,-1).permute(0,3,1,2),size=(N,N),mode='bicubic',align_corners=False,antialias=True).permute(0,2,3,1).reshape(1,N*N,-1)
class W(torch.nn.Module):
    def __init__(s):
        super().__init__();s.pe=torch.nn.Parameter(torch.cat([c,g],1));s.proj=m.embeddings.patch_embeddings.projection;s.cls=m.embeddings.cls_token;s.layers=(m.encoder.layer if hasattr(m.encoder,'layer') else m.encoder.layers);s.ln=m.layernorm
        s.register_buffer('mean',torch.tensor([.485,.456,.406]).view(1,3,1,1));s.register_buffer('std',torch.tensor([.229,.224,.225]).view(1,3,1,1))
    def forward(s,x):
        x=F.interpolate((x-s.mean)/s.std,size=(N*14,N*14),mode='bilinear',align_corners=False)
        x=s.proj(x).flatten(2).transpose(1,2);x=torch.cat([s.cls,x],1)+s.pe;o=[]
        for i,l in enumerate(s.layers):
            x=l(x);x=x[0] if isinstance(x,tuple) else x
            if i in(7,11): o.append(s.ln(x)[:,1:])
        return torch.cat(o,2).transpose(1,2).reshape(1,768,N,N)
w=W().eval();x=torch.rand(1,3,400,400)
torch.onnx.export(w,x,'temporal.onnx',opset_version=17,input_names=['image'],output_names=['feat'],dynamo=False)
q=onnx.load('temporal.onnx');n=[];keep=[]
for t in q.graph.initializer:
    a=numpy_helper.to_array(t)
    if a.dtype==np.float32 and a.size>1000: keep.append(numpy_helper.from_array(a.astype(np.float16),t.name+'_h'));n.append(helper.make_node('Cast',[t.name+'_h'],[t.name],to=TensorProto.FLOAT,name=t.name+'_cast'))
    else: keep.append(t)
nn=n+list(q.graph.node);del q.graph.node[:];q.graph.node.extend(nn);del q.graph.initializer[:];q.graph.initializer.extend(keep);onnx.save(q,sys.argv[2])
import onnxruntime as o,time
s=o.InferenceSession(sys.argv[2]);t=time.time();b=s.run(None,{'image':x.numpy()})[0];print('t',time.time()-t,b.shape,abs(b-w(x).detach().numpy()).max(),abs(b).mean())
