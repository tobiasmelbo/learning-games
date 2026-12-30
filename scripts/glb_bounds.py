"""Bounds of a glTF binary with every node's transform applied (scripts/model_tops.py)."""

import json,struct,sys,numpy as np
def quat(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def load(f):
    b=open(f,'rb').read();jl=struct.unpack_from('<I',b,12)[0];d=json.loads(b[20:20+jl]);off=20+jl+8
    pts=[]
    def mat(n):
        M=np.eye(4)
        if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
        S=np.diag(n.get('scale',[1,1,1])); R=quat(n.get('rotation',[0,0,0,1]))
        M[:3,:3]=R@S; M[:3,3]=n.get('translation',[0,0,0]); return M
    def visit(i,P):
        n=d['nodes'][i];M=P@mat(n)
        if 'mesh' in n:
            for p in d['meshes'][n['mesh']]['primitives']:
                a=d['accessors'][p['attributes']['POSITION']];bv=d['bufferViews'][a['bufferView']]
                st=bv.get('byteStride',12)
                arr=np.frombuffer(b,dtype=np.float32,count=a['count']*st//4,offset=off+bv.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,st//4)[:,:3] if st!=12 else np.frombuffer(b,dtype=np.float32,count=a['count']*3,offset=off+bv.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,3)
                pts.append((np.c_[arr,np.ones(len(arr))]@M.T)[:,:3])
        for c in n.get('children',[]): visit(c,M)
    for r in d['scenes'][d.get('scene',0)]['nodes']: visit(r,np.eye(4))
    return np.vstack(pts)
if __name__=='__main__':
    for f in sys.argv[1:]:
        P=load(f); lo,hi=P.min(0),P.max(0)
        print(f"{f.split('/')[-1]:32s} size {hi[0]-lo[0]:.2f} x {hi[1]-lo[1]:.2f} x {hi[2]-lo[2]:.2f}  min {lo[0]:.2f},{lo[1]:.2f},{lo[2]:.2f}")
