import sys, json, numpy as np, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
import os
P=os.environ.get('WORK_DIR', '/tmp')
G=P+'/hf/gen/'
pose=vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=P+'/mp/pose_landmarker_full.task'),running_mode=vision.RunningMode.VIDEO,num_poses=2,min_pose_detection_confidence=0.3))
face=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=P+'/mp/face_landmarker.task'),running_mode=vision.RunningMode.VIDEO,num_faces=2,output_face_blendshapes=True,output_facial_transformation_matrixes=True))
out={}
def frames(name):
    cap=cv2.VideoCapture(G+name+'.mp4'); i=0
    while True:
        ok,f=cap.read()
        if not ok: break
        yield i,f; i+=1
BASE=0
for name,kind in [('g63','pose'),('g53','pose'),('g81','face'),('g191','face')]:
    BASE+=100000; rows=[]; sheet=[]
    det = pose if kind=='pose' else face
    for i,f in frames(name):
        im=mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(f,cv2.COLOR_BGR2RGB))
        r=det.detect_for_video(im,BASE+int(i*1000/24))
        if kind=='pose':
            people=[[ (l.x,l.y,l.visibility) for l in p] for p in r.pose_landmarks]
            rows.append(len(people))
            if i%24==0:
                g=f.copy()
                for p in people:
                    for (x,y,v) in p:
                        if v>0.4: cv2.circle(g,(int(x*f.shape[1]),int(y*f.shape[0])),4,(0,255,255),-1)
                    for a,b in [(11,12),(11,13),(13,15),(12,14),(14,16),(11,23),(12,24),(23,24),(23,25),(25,27),(24,26),(26,28)]:
                        if p[a][2]>0.4 and p[b][2]>0.4: cv2.line(g,(int(p[a][0]*f.shape[1]),int(p[a][1]*f.shape[0])),(int(p[b][0]*f.shape[1]),int(p[b][1]*f.shape[0])),(0,255,0),2)
                sheet.append(cv2.resize(g,(480,270)))
        else:
            fs=[]
            for k,m in enumerate(r.facial_transformation_matrixes):
                M=np.array(m); R=M[:3,:3]
                yaw=np.degrees(np.arctan2(R[0,2],R[2,2])); pitch=np.degrees(np.arcsin(-R[1,2]))
                bs={c.category_name:c.score for c in r.face_blendshapes[k]}
                fs.append(dict(yaw=round(float(yaw),1),pitch=round(float(pitch),1),jaw=round(bs['jawOpen'],2),blink=round((bs['eyeBlinkLeft']+bs['eyeBlinkRight'])/2,2),smile=round((bs['mouthSmileLeft']+bs['mouthSmileRight'])/2,2),x=round(r.face_landmarks[k][1].x,2)))
            rows.append(fs)
    if kind=='pose':
        n=np.array(rows); print(name,'frames',len(n),'people detected: 0:',int((n==0).sum()),'1:',int((n==1).sum()),'2:',int((n==2).sum()))
        cv2.imwrite(f'{P}/roto/{name}-pose.jpg',np.vstack([np.hstack(sheet[j:j+4]+[np.zeros_like(sheet[0])]*(4-len(sheet[j:j+4]))) for j in range(0,len(sheet),4)]))
    else:
        found=sum(1 for r in rows if r); print(name,'frames',len(rows),'with a face',found)
        for i in range(0,len(rows),12): print('  t=%.1f'%(i/24), rows[i])
    out[name]=rows
json.dump(out,open(P+'/roto/probe.json','w'))
