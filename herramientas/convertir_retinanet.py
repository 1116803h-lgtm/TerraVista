# Convierte pesos RetinaNet de DeepForest (archivo .pt con el state_dict) a ONNX para el navegador.
# Uso: python convertir_retinanet.py NEON.pt ../modelos/arboles.onnx   (requiere torch, torchvision, onnx, onnxruntime)
# Los pesos se guardan en 16 bits y se expanden a 32 al cargar: mitad de tamaño y misma precisión de cálculo.
import torch,torchvision,onnx,numpy as np,sys
from onnx import numpy_helper,helper,TensorProto
import torch.nn.functional as F
m=torchvision.models.detection.retinanet_resnet50_fpn(weights=None,weights_backbone=None,num_classes=1)
sd=torch.load(sys.argv[1],map_location='cpu',weights_only=True)
print(m.load_state_dict(sd,strict=False)); m.eval()
class W(torch.nn.Module):
    def __init__(s,m,S):
        super().__init__();s.m=m;s.S=S
        s.register_buffer('mean',torch.tensor([.485,.456,.406]).view(1,3,1,1));s.register_buffer('std',torch.tensor([.229,.224,.225]).view(1,3,1,1))
        with torch.no_grad():
            x=torch.zeros(1,3,S,S);f=list(m.backbone(x).values())
            from torchvision.models.detection.image_list import ImageList
            a=m.anchor_generator(ImageList(x,[(S,S)]),f)[0]
        s.register_buffer('wh',torch.stack([a[:,2]-a[:,0],a[:,3]-a[:,1]],1)); s.register_buffer('c',torch.stack([(a[:,2]+a[:,0])/2,(a[:,3]+a[:,1])/2],1))
    def forward(s,x):
        x=(x-s.mean)/s.std
        x=F.interpolate(x,size=(s.S,s.S),mode='bilinear',align_corners=False)
        f=list(s.m.backbone(x).values()); h=s.m.head(f)
        r=h['bbox_regression'][0]; sc=torch.sigmoid(h['cls_logits'][0]).max(1).values
        c=r[:,:2]*s.wh+s.c; wh=torch.exp(torch.clamp(r[:,2:],max=4.135))*s.wh
        k=400/s.S
        return torch.cat([c-wh/2,c+wh/2],1)*k,sc,f[0],f[1]  # p3 y p4: rasgos para entrenar modelos propios
w=W(m,800).eval()
x=torch.rand(1,3,400,400)
torch.onnx.export(w,x,'temporal.onnx',opset_version=17,input_names=['image'],output_names=['boxes','scores','p3','p4'],dynamo=False,do_constant_folding=True)
g=onnx.load('temporal.onnx'); n=[];keep=[]
for t in g.graph.initializer:
    a=numpy_helper.to_array(t)
    if a.dtype==np.float32 and a.size>1000 and a.ndim==4:
        nm=t.name; keep.append(numpy_helper.from_array(a.astype(np.float16),nm+'_h')); n.append(helper.make_node('Cast',[nm+'_h'],[nm],to=TensorProto.FLOAT,name=nm+'_cast'))
    else: keep.append(t)
nodes=n+list(g.graph.node); del g.graph.node[:]; g.graph.node.extend(nodes); del g.graph.initializer[:]; g.graph.initializer.extend(keep)
onnx.checker.check_model(g); onnx.save(g,sys.argv[2])
import onnxruntime as o,time
s=o.InferenceSession(sys.argv[2]);t=time.time();b,c,_,_=s.run(None,{'image':x.numpy()});print('t',time.time()-t,b.shape)
with torch.no_grad(): B,C,_,_=w(x)
print(abs(B.numpy()-b).max(),abs(C.numpy()-c).max())
