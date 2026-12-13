"""Build the modular miniature village. Run from the repo with npm run models.
X is east, Y is north in Blender. One unit is one buildable square.
No textures or add-ons are required. Each linked part has a ground-level origin.
"""
import bpy, bmesh, math, random, sys
from math import pi, cos, sin, sqrt
from mathutils import Vector
from pathlib import Path

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(1685)
rng=random.uniform
wood='784025'; bark='512d23'; oak='ae6735'; cream='fff1cf'; stone='dbb98c'; lime='f3d6a4'; rock='938883'; dark='382434'
slate='3c5877'; blue='2662ac'; red='b43129'; clay='c14f2c'; straw='efad43'; wheat='ffcf59'; gold='ffbd35'; light='ffe08a'
leaf='719036'; pine='286044'; moss='97ac3b'; iron='8196ae'; black='242336'; wine='811f2a'
mat=bpy.data.materials.new('Paint · miniature colours')
mat.use_nodes=True
nodes=mat.node_tree.nodes
vc=nodes.new('ShaderNodeVertexColor'); vc.layer_name='Paint'
shader=nodes.get('Principled BSDF')
mat.node_tree.links.new(vc.outputs['Color'],shader.inputs['Base Color'])
shader.inputs['Roughness'].default_value=.9
# Keep the native source images embedded in the editable file.
uvnode=nodes.new('ShaderNodeTexCoord')
mix=nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1.
mat.node_tree.links.new(vc.outputs['Color'],mix.inputs[1])
selected=None
split=nodes.new('ShaderNodeSeparateXYZ')
mat.node_tree.links.new(uvnode.outputs['UV'],split.inputs[0])
for i in [1,0]:
    layer=nodes.new('ShaderNodeTexImage')
    layer.image=bpy.data.images.load(str(root/'art'/('valley.png' if i else 'buildings.png')))
    layer.image.pack()
    mat.node_tree.links.new(uvnode.outputs['UV'],layer.inputs[0])
    choose=nodes.new('ShaderNodeMath');choose.operation='LESS_THAN';choose.inputs[1].default_value=i+1
    mat.node_tree.links.new(split.outputs[0],choose.inputs[0])
    merge=nodes.new('ShaderNodeMixRGB')
    merge.inputs[1].default_value=(1,1,1,1)
    mat.node_tree.links.new(choose.outputs[0],merge.inputs[0])
    mat.node_tree.links.new(layer.outputs['Color'],merge.inputs[2])
    if selected:mat.node_tree.links.new(selected,merge.inputs[1])
    selected=merge.outputs[0]
mat.node_tree.links.new(selected,mix.inputs[2])
mat.node_tree.links.new(mix.outputs[0],shader.inputs['Base Color'])

from mathutils.bvhtree import BVHTree
# Encode atlas choice as integer UV tile. UDIM 1001 holds masonry, thatch,
# timber and kiln tile. 1002 holds grass, path, rock and leaves. 1003 is paint.
def surface(name,c):
    if name=='sails' and c==cream or name.endswith('stall') and c in (leaf,moss,red,blue,cream):return 8
    if name.startswith(('fir','oak','hedge','tuft')) and c not in [bark,wood]:return 7
    if name.startswith('rock'):return 6
    if name.startswith('crop'):return 1 if c not in [wood,'9e5c33'] else 5
    if name=='sails':return 2
    if name.startswith(('militia','archers','knights','flag','sheep','deer','hare','duck','cow')):return 8
    if c in [wood,bark,oak,'9f5629','e89e52','db9b56']:return 2
    if c in [stone,lime,rock]:return 0
    if c==straw:return 1
    if c in [clay,wine,'b37940','688062',slate]:return 3
    if c==cream and not name.endswith('stall'):return 0 if name=='mill' else 6
    if c in [moss,leaf,pine]:return 4
    return 8
# Visibility rays are baked into the vertex paint once, not traced by the phone.
rays=[Vector((sqrt(1-u*u)*cos(a),sqrt(1-u*u)*sin(a),u)) for a,u in [(2.399963*i, (i+.5)/16) for i in range(16)]]
def bake(me,name):
    bvh=BVHTree.FromPolygons(verts,faces)
    uv=me.uv_layers.new(name='UVMap')
    uvflat=[]
    for poly in me.polygons:
        n=poly.normal; ctr=poly.center
        tag=surface(name,tones[poly.index])
        if tones[poly.index]==cream and name.startswith(('house','hall')):tag=0
        if name.startswith('hall') and tones[poly.index]=='896143':tag=6
        basis=n.to_track_quat('Z','Y')
        dirs=[basis @ r for r in rays]
        for vi in poly.vertices:
            p=Vector(verts[vi]);x,y,z=p
            # slight inset avoids the two coplanar faces along a shared edge
            origin=p.lerp(ctr,.14)+n*.002
            hits=0
            for r in dirs:
                t=bvh.ray_cast(origin,r,.155)[3]
                if t is not None:hits+=1-t/.18
            ao=max(.19,1-hits*.064)
            rgb=cols[vi][:3]
            if tones[poly.index] in (gold,light):ao=max(.95,ao)
            if tag<8:
                rgb=tuple((a*.39+.61) for a in rgb)
            cols[vi]=tuple(a*ao for a in rgb)+(1,)
            if tag in (1,3):
                u=(x if name.startswith(('spire','mill','minster')) and abs(n.y)>abs(n.x) else y)*1.38+.49;v=z*1.46+.024
            elif tag==7 or tag==4:
                u=x*1.02+.5;v=z*.85+y*.444+.079
            else:
                u=(x if abs(n.y)>abs(n.x) else y)+.51
                v=z*.893+.022
                if abs(n.z)>.74:u=x*.92+.5;v=y*.92+.5
                if tag==6:u=u*.68+.14;v=v*.7+.136
            # mirrored boundaries keep neighbouring quads continuous
            u=.018+.964*abs((u+1)%2-1);v=.018+.964*abs((v+1)%2-1)
            uvflat.extend((tag//4+((tag%2)+u)*.5,((1-(tag%4)//2)+v)*.5))
    uv.data.foreach_set('uv',uvflat)

tones=[];verts=[]; faces=[]; cols=[]; prefabs=[]
def face(c,pts,shade=1):
    tones.append(c)
    n=len(verts)
    verts.extend(pts)
    faces.append(tuple(range(n,n+len(pts))))
    rgb=tuple((int(c[i:i+2],16)/255)**2.2 for i in (0,2,4))
    for x,y,z in pts:
        k=shade*(.78+.22*max(0,min(1,z*4)))
        cols.append(tuple(min(1,t*k) for t in rgb)+(1,))
def save(name):
    me=bpy.data.meshes.new(name)
    me.from_pydata(verts,[],faces)
    me.update()
    bake(me,name)
    tones.clear()
    ca=me.color_attributes.new(name='Paint',type='FLOAT_COLOR',domain='POINT')
    ca.data.foreach_set('color',[k for c in cols for k in c])
    me.materials.append(mat)
    if name.startswith(('fir','oak','hedge','knights','archers','militia','sheep','cow')):
        for p in me.polygons:p.use_smooth=True
    ob=bpy.data.objects.new(name,me)
    bpy.context.collection.objects.link(ob)
    ob.location=((len(prefabs)%10-4.5)*1.55,(len(prefabs)//10-4)*1.55,0)
    prefabs.append(ob)
    verts.clear(); faces.clear(); cols.clear()
def prism(c,pts,top,variation=0):
    face(c,pts[::-1],.68); face(c,top,1.08)
    for i in range(len(pts)):
        face(c,[pts[i-1],pts[i],top[i],top[i-1]],rng(1-variation,1+variation))
def box(c,x,y,z,w,d,h,rot=0,cap=1):
    def ring(r,u):
        return [(x+r*(a*w*cos(rot)-b*d*sin(rot)),y+r*(a*w*sin(rot)+b*d*cos(rot)),u) for a,b in [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]]
    prism(c,ring(1,z),ring(cap,z+h))
def cyl(c,x,y,z,r,h,n=10,cap=1,phase=0):
    def ring(a,u):
        return [(x+cos(i*2*pi/n+phase)*a,y+sin(i*2*pi/n+phase)*a,u) for i in range(n)]
    prism(c,ring(r,z),ring(r*cap,z+h),.07)
def beam(c,a,b,w,d=None,n=4):
    A,B=Vector(a),Vector(b); axis=(B-A).normalized()
    i=axis.cross(Vector((0,0,1) if abs(axis.z)<.96 else (0,1,0))).normalized()
    j=axis.cross(i); d=d or w
    def ring(p):
        return [tuple(p+(i*w*cos((m+.5)*pi*2/n)+j*d*sin((m+.5)*pi*2/n))*(.707 if n==4 else .5)) for m in range(n)]
    prism(c,ring(A),ring(B))
def blob(c,x,y,z,rx,ry,rz,n=7,jitter=.15):
    start=rng(0,2*pi)
    rings=[]
    for k,(u,s) in enumerate([(-.8,.63),(-.08,1),(.63,.78)]):
        ring=[]
        for i in range(n):
            a=start+pi*2*(i+.45*k)/n; r=rng(1-jitter,1+jitter)*s
            ring.append((x+rx*cos(a)*r,y+ry*sin(a)*r,z+rz*(u+rng(-.09,.09))))
        rings.append(ring)
    face(c,rings[0][::-1],.55)
    for i in range(n):
        for k in (0,1):
            a,b=rings[k:k+2]
            face(c,[a[i-1],a[i],b[i-1]],rng(.68,.96)+k*.19)
            face(c,[b[i-1],a[i],b[i]],rng(.72,.97)+k*.2)
        face(c,[rings[-1][i-1],rings[-1][i],(x,y,z+rz)],rng(1.02,1.31))
def arch(c,x,y,z,w,h):
    p=[(x-w/2,y,z),(x+w/2,y,z)]+[(x+w/2*cos(i*pi/10),y,z+h-w/2+w/2*sin(i*pi/10)) for i in range(11)]
    face(c,p)
def window(x,y,z,w,h):
    arch(bark,x,y,z,w,h); arch(gold,x,y-.004,z+.01,w*.73,h-.02)
    box(wood,x,y-.008,z,.012,.01,h*.88)
    box(wood,x,y-.009,z+h*.43,w,.01,.014)
    box(oak,x,y-.012,z-.005,w*1.2,.046,.022)
def roof(x,y,z,w,d,h,c,trim=bark,steps=3):
    # layered, overhanging shingles on both faces of a gable
    for dy in [-1,1]:
        t=[(x-w*.42,y+dy*d*.43,z-.02),(x+w*.42,y+dy*d*.43,z-.02),(x,y+dy*d*.43,z+h*.97)]
        face(cream,t if dy==-1 else t[::-1])
    for sign in (-1,1):
        if c==straw:
            for j in range(32):
                a=y+d*(j/32-.5)
                face(straw,[(x+sign*w*.51,a,z+.028),(x+sign*(w*.54+rng(.007,.032)),a+d*.015,z-rng(.009,.049)),(x+sign*w*.51,a+d*.046,z+.032)])
        for j in range(steps):
            a=j/steps; b=(j+1)/steps
            x1=x+sign*((1-a)*w/2+.008); x2=x+sign*(1-b)*w/2
            u=z+h*a; v=z+h*b+.012
            beam(c,(x1,y,u),(x2,y,v),d,.04)
            # Split the exposed slope into staggered shingles with dark eaves.
            layers=2 if h>.16 else 1
            count=9 if c==straw else 6
            for row in range(layers):
                def point(a,t):
                    return (x1+(x2-x1)*a+.0165*sign,y+t*d,u+(v-u)*a+.018)
                na,nb=row/layers,(row+1)/layers
                face(c,[point(na,-.495),point(na,.495),point(nb,.495),point(nb,-.495)],.48)
                for m in range(count):
                    offset=.32*((j*layers+row)%2)
                    ta=(m+(offset if m>0 else 0))/count-.497
                    tb=(m+1+(offset if m<count-1 else 0))/count-.503
                    face(c,[(a+sign*.001,b,z+.002) for a,b,z in [point(na+rng(.035,.082),ta),point(na+.041,tb),point(nb,tb),point(nb,ta)]],rng(.79,1.25))

        for t in [-1,1]:
            beam(trim,(x+sign*w*.51,y+t*d/2,z-.016),(x,y+t*d/2,z+h+.003),.023)
    if c==straw:
        for k in range(5):beam(wood,(x,y+(k-2)*d*.224,z+h+.02),(x,y+(k-2)*d*.224+.018,z+h+.02),.065,n=7)
    beam(oak if c==straw else c,(x,y-d*.53,z+h+.018),(x,y+d*.53,z+h+.018),.054,n=7)
def house(x,y,z,w,d,h,r,c=straw,wall=cream,door=True):
    box(rock,x,y,z-.024,w+.034,d+.034,.087)
    box(wall,x,y,z+.055,w,d,h-.055)
    for side in (-1,1):
        for k in (-1,1): box(wood,x+side*w*.485,y+k*d*.485,z+.046,.042,.042,h-.045)
        box(wood,x+side*w*.51,y,z+.06,.022,.022,h-.05)
        for q in (-1,1):
            box(dark,x+side*w*.502,y+d*.245*q,z+h*.34,.018,d*.215,h*.42)
            box(gold,x+side*(w*.502+.008),y+d*.245*q,z+h*.4,.017,d*.162,h*.29)
            box(bark,x+side*(w*.502+.014),y+d*.245*q,z+h*.36,.014,.012,h*.37)
    box(wood,x,y,z+h-.035,w+.032,d+.025,.036)
    yy=y-d/2-.004
    if door:
        for q in [-1,1]:
            box(wood,x+q*w*.159,yy-.024,z+.021,.017,.04,h*.59)
            for k in range(3):box(iron,x+q*w*.079,yy-.019,z+h*(.116+k*.179),.053,.017,.01)
        arch(bark,x,yy,z+.03,w*.295,h*.77)
        arch(oak,x,yy-.004,z+.032,w*.221,h*.711)
        for a in (.11,.42):box(bark,x,yy-.01,z+h*a,w*.223,.015,.017)
        box(stone,x,yy-.045,z,w*.38,.105,.044)
    for s in (-1,1):
        window(x+s*w*.31,yy,z+h*.34,w*.165,h*.43)
        beam(wood,(x+s*w*.42,yy,z+h),(x,yy,z+h+r*.82),.024)
    for s in (-1,1):
        beam(wood,(x+s*w*.47,yy-.016,z+h),(x,yy-.016,z+h+r*.9),.029)
        box(wood,x+s*w*.226,yy-.012,z+h,.023,.026,r*.46)
        beam(wood,(x+s*w*.497,y-d*.36,z+h*.24),(x+s*w*.497,y-.06,z+h*.88),.023)
    box(wood,x,yy-.014,z+h,.022,.032,r*.91)
    box(oak,x,yy-.011,z+h+.018,w*.83,.031,.02)
    box(gold,x+w*.066,yy-.028,z+h*.306,.017,.012,.019)
    for j in range(5):box(lime if j%2 else stone,x+w*(j-2)*.19,yy-.012,z,.18*w,.017,.057)
    roof(x,y,z+h,w+.135,d+.126,r,c)
def fence(x,y,size,ang=0):
    def pt(q,z):return (x+q*size*cos(ang),y+q*size*sin(ang),z)
    for q in (-.5,0,.5):
        box(wood,*pt(q,-.02),.033,.036,.19,rot=ang)
    for z in [.052,.127]:beam(oak,pt(-.51,z),pt(.51,z),.025)
def tower(x,y,r,h,top='battlement',c=stone):
    cyl(rock,x,y,-.035,r*1.2,.12,12,.86)
    cyl(c,x,y,.08,r,h-.08,12,.95)
    # Ashlar blocks wrap each tower. Stagger the vertical joints.
    rows=max(2,int(h/.083))
    for j in range(1,rows-1):
        for m in range(12):
            if (m+j*5)%4==1:continue
            def block(k,z):
                a=pi/6*(m+k);v=r*(1.012-.05*z/h)
                return (x+v*cos(a),y+v*sin(a),z)
            a=h*(j+.022)/rows;b=h*(j+.95)/rows
            face(lime,[block(.026,a),block(.97,a),block(.97,b),block(.026,b)],rng(.68,1.03))
    cyl(oak,x,y,h-.06,r*1.02,.045,12,1.09)
    cyl(lime,x,y,h-.028,r*1.12,.06,12)
    for i in range(4):
        a=i*pi/2
        box(dark,x+cos(a)*r*.97,y+sin(a)*r*.97,h*.58,.012,r*.24,h*.195,rot=a)
    if top=='battlement':
        cyl(rock,x,y,h+.033,r*.84,.005,12)
        for i in range(8):
            a=i*pi/4
            box(lime,x+cos(a)*r*.946,y+sin(a)*r*.946,h+.026,r*.37,r*.47,.078,rot=a)
    else:
        cyl(top,x,y,h+.02,r*1.25,r*.46,10,.68)
        cyl(top,x,y,h+r*.49,r*.96,r*1.95,10,.07)
        cyl(gold,x,y,h+r*2.42,.023,.066,6,.34)
def banner(c):
    cyl(wood,0,0,0,.014,.53,7); cyl(gold,0,0,.515,.031,.055,7,.38)
    for j in range(5):
        def point(i,u):return (.014+.068*i,.044*sin(i*1.55),.5+.032*sin(i*1.6)-u)
        h=.18
        p=[point(j,h),point(j+1,h),point(j+1,0),point(j,0)]
        face(c,p);face(c,p[::-1])
        for b in (0,.17):
            p=[point(j,b+.01),point(j+1,b+.01),point(j+1,b),point(j,b)]
            face(gold,[(x,y-.004,z) for x,y,z in p])
    box(light,.152,-.019,.387,.08,.014,.077,rot=-.5)
for i,c in enumerate([red,blue,'3f9247','7b429e',black]):
    banner(c); save('flag'+str(i))
# A timber hall on a motte, with a gate and an open stair.
for age in (0,1):
    cyl('896143',0,0,-.065,.58,.21,14,.82)
    cyl(moss,0,0,.125,.537,.049,14,.92)
    for i in range(35):
        a=i*2*pi/34
        if abs(a-pi*1.5)<.295:continue
        x,y=.491*cos(a),.491*sin(a)
        cyl([oak,wood,'9f5629'][i%3] if not age else stone,x,y,.125,.049,.205,6)
        cyl('e89e52' if not age else cream,x,y,.33,.048,.08,6,.06 if not age else .87)
    house(0,.046,.17,.495,.555,.395,.31,straw if not age else clay,oak if not age else cream)
    for s in (-1,1):
        beam(wood,(s*.345,-.317,.53),(-s*.064,-.317,.978),.034)
        box(bark,s*.089,-.25,.174,.024,.055,.28)
    for i in range(6):box(stone,0,-.349-.052*i,-.035,.27,.066,.228-i*.025)
    if age:
        for x in (-.373,.373):tower(x,-.28,.118,.46,slate)
    save('hall'+str(age))
for age in (2,3):
    box(rock,0,0,-.035,.94,.89,.145)
    box(stone,0,0,.101,.89,.815,.305)
    for s in (-1,1):
        for i in range(-2,3):
            box(lime,i*.134,s*.394,.395,.082,.064,.085)
            box(lime,s*.425,i*.134,.395,.075,.085,.085)
        for j in (-1,1):tower(s*.404,j*.387,.145,.645+j*.132,slate if age==3 and j>0 else 'battlement')
    house(0,.065,.39,.467,.47,.43,.204,clay if age==2 else slate,lime)
    box(lime,0,-.414,.01,.365,.19,.431)
    for side in (-1,1):
        for i in range(3):
            for z in [.14,.264]:
                box(rock if i==1 else stone,side*.453,(i-1)*.161,z,.011,.15,.116)
    for x in range(-2,3):box(stone,x*.073,-.476,.437,.04,.081,.061)
    for s in (-1,1):box(stone,s*.15,-.509,.024,.057,.042,.337,cap=.75)
    arch(bark,0,-.514,.021,.251,.33);arch(dark,0,-.516,.021,.19,.288)
    for i in range(-2,3):box(oak,i*.035,-.522,.15,.013,.015,.103)
    for i in range(3):box(stone,0,-.51-i*.041,-.035,.314,.066,.093-i*.023)
    save('hall'+str(age))
for i,c in enumerate([straw,clay,slate,'688062',wine,'b37940']):
    h=[.33,.385,.447,.312,.355,.391][i]
    house(0,.047,0,.49,.499,h,[.275,.25,.326,.257,.274,.23][i],c,cream if i<5 else oak)
    box(rock,-.164,.181,h+.014,.097,.113,.313)
    box(clay,-.164,.181,h+.299,.129,.125,.054)
    if i&1:roof(0,-.256,h*.79,.241,.241,.099,c)
    if i==2 or i==4:box(wood,0,0,h*.66,.52,.62,.028)
    save('house'+str(i))
for i,c in enumerate([clay,slate,'4b8d75']):
    h=[.64,.86,.748][i]
    tower(0,0,.217,h,c)
    for s in (-1,1):
        window(0,-.219,.277,.088,.225)
        box(rock,s*.123,-.188,.03,.045,.074,h*.67)
    save('spire'+str(i))
tower(0,0,.249,.67); save('guardtower')
for i,c in enumerate([stone,oak,rock]):
    box(c,0,0,-.038,1,.22,.4)
    box(lime if i!=1 else wood,0,0,.34,1,.255,.063)
    for j in range(-3,4):box(c,j*.143,0,.39,.082,.23,.108)
    for x in [-.375,0,.375]:box(c,x,0,.006,.101,.264,.33,cap=.79)
    save('wall'+str(i))
# Church nave, buttresses, radial stained glass, twin steeples.
house(0,.018,.035,.581,.757,.6,.325,clay,lime)
for x in (-.257,.257):
    tower(x,-.354,.106,.82,slate,lime)
    for j in (-1,0,1):box(stone,x*1.24,j*.208+.121,-.022,.065,.106,.55,cap=.5)
arch(bark,0,-.401,.035,.235,.381);arch(wood,0,-.41,.046,.171,.306)
for i in range(3):box(stone,0,-.411-i*.044,0,.34,.065,.077-i*.021)
beam(gold,(0,-.37,.616),(0,-.403,.616),.245,n=16)
beam(wine,(0,-.402,.616),(0,-.407,.616),.208,n=16)
for i in range(8):
    a=i*pi/4
    beam(gold,(0,-.412,.616),(.101*cos(a),-.412,.616+.101*sin(a)),.013)
save('minster')
for c,n in [(red,'redstall'),(blue,'bluestall'),(leaf,'greenstall'),('cc7134','orangestall')]:
    for a in (-1,1):
        box(wood,.214*a,.121,0,.034,.034,.412)
        box(wood,.214*a,-.151,0,.034,.034,.339)
    for k in range(7):
        x=(k-3)*.071
        tone=cream if k%2 else c
        beam(tone,(x,.17,.43),(x,-.191,.331),.072,.037)
        box(tone,x,-.187,.269,.07,.028,.068,cap=.97)
    box(wood,0,-.10,0,.458,.149,.152)
    for j in range(7):box(oak,j*.064-.192,-.178,.017,.058,.014,.108)
    for j in range(2):box(bark,0,-.185,.01+j*.108,.456,.019,.022)
    box(oak,0,-.10,.149,.47,.163,.035)
    for k in range(7):cyl([red,moss,gold][k%3],(k-3)*.054,-.112,.18,.035,.047,6,.72)
    save(n)
def logs(n):
    for j in range(n):
        for k in range(n-j):
            x=.088*(k-(n-1-j)/2);z=.046+j*.079
            beam(wood,(x,.2,z),(x,-.2,z),.09,n=7)
            beam('e5ae6a',(x,-.199,z),(x,-.217,z),.072,n=7)
logs(4);save('logs')
for i,c in enumerate([wheat,'d07a33','a2c750','b1623d']):
    box('9e5c33',0,0,-.037,.74,.584,.081)
    for j in range(5):
        box(c,0,.113*(j-2),.038,.72,.078,.103,cap=.96)
        for k in range(6):
            cyl([light,wheat,'cce079','c9926b'][i],(k-2.5)*.117,.113*(j-2),.105,.048,rng(.043,.107),5,.65)
    save('crop'+str(i))
fence(0,0,.58);save('rail')
for i in range(8):
    x=(i-3.5)*.127
    box([oak,'98552b'][i%2],x,0,-.009,.123,.466,.065+.077*(1-x*x*5))
for s in (-1,1):
    for x in [-.432,0,.432]:box(wood,x,s*.198,-.081,.055,.055,.416-.5*x*x)
    for a in (-1,1):beam(oak,(0,s*.198,.298),(a*.432,s*.198,.206),.035)
save('bridge')
# Foliage and wild ground cover
for i,(c,c2) in enumerate([('4f8c42',moss),('b07821','e99b27'),('497c39','75ad45'),('aa4523','de6d21'),('38573a','669342'),('928024','cfbd30')]):
    cyl(bark,0,0,-.03,.062,.42,7,.6)
    for j in range(5):
        a=j*2*pi/5; x=.174*cos(a);y=.174*sin(a)
        beam(wood,(0,0,.147),(x,y,.385),.044)
        blob(c if j%2 else c2,x,y,rng(.345,.475),.208,.193,.186,6,.2)
    blob(c2,-.009,.027,.589,.237,.23,.203)
    # Displaced outer crowns break up the outline at full zoom.
    for j in range(20):
        a=j*2.4; h=.234+.48*((j*.618)%1)
        radius=.302-.41*abs(h-.426)
        blob(c if j%3 else c2,radius*cos(a),radius*sin(a),h,rng(.067,.143),rng(.069,.132),rng(.073,.161),4,.31)
    save('oak'+str(i))
for i,(c,c2) in enumerate([('16493d','367953'),('305737','789739'),('214251','478277'),('284730','517937')]):
    cyl(bark,0,0,-.03,.055,.42,6,.66)
    for j in range(4):
        cyl(c if j<2 else c2,0,0,.153+j*.166,.217-.03*j,.37,9,.04,j*.37)
        for k in range(10):
            a=k*2.4+j;r=.29-.036*j;u=.26+.169*j
            for d in (-.25,.25):
                face(c2 if j>1 else c,[(r*cos(a),r*sin(a),u-rng(.063,.18)),(.82*r*cos(a+d),.82*r*sin(a+d),u-.057),(.058*cos(a),.058*sin(a),u+.136)])
    save('fir'+str(i))
for i,c in enumerate(['8e8380','766552','777e8a','b1997e','685646','b39e92']):
    blob(c,0,0,.094,.32,.247,.237+i*.028,6,.28)
    blob(rock,.164,-.147,.061,.154,.144,.16,5,.28)
    save('rock'+str(i))
for i,c in enumerate(['f6d878','ffefe4','dc4432','b89bff','ffb531','d8738c']):
    for k in range(7):
        x,y=rng(-.14,.14),rng(-.12,.12);h=rng(.056,.12)
        cyl(leaf,x,y,-.022,.025,h,4,.62)
        cyl(c,x,y,h-.026,.03,.032,5,.719)
    save('flowers'+str(i))
for i in range(6):
    x,y=rng(-.09,.09),rng(-.06,.06)
    face([moss,leaf,'c0bc52'][i%3],[(x-.016,y,-.012),(x+.016,y,-.012),(x+rng(-.076,.074),y+.03,rng(.065,.13))])
save('tuft')
for i,c in enumerate([leaf,pine,'cbb53c',moss]):
    for j in range(3):blob(c,.128*(j-1),rng(-.058,.058),.092,.142,.136,.152,5)
    save('hedge'+str(i))
# Work yards, village life and landmarks
for i in range(10):
    a=i*pi/5
    box(stone,.174*cos(a),.174*sin(a),-.028,.081,.103,.171,rot=a)
cyl('457687',0,0,.096,.15,.012)
for x in (-.185,.185): box(wood,x,0,.114,.038,.045,.27)
roof(0,0,.375,.481,.237,.134,clay);save('well')
for i in range(3):
    for j in range(2 if i==0 else 1):
        x=.081*(2*j-1) if i==0 else .01
        z=.055+i*.094
        beam(straw,(x,-.14,z),(x,.14,z),.133,n=8)
        for y in [-.081,.081]:beam(oak,(x,y,z),(x,y+.021,z),.139,n=8)
save('sheaves')
for k in range(3):
    x=.143*cos(k*pi*2/3);y=.143*sin(k*pi*2/3)
    cyl(oak,x,y,0,.111,.247,9,.96)
    for z in (.044,.187):cyl(bark,x,y,z,.114,.026,9)
    cyl('db9b56',x,y,.241,.09,.014,9)
save('casks')
for i in range(3):
    x=(i-1)*.118 if i!=2 else -.062
    z=.162 if i==2 else 0
    box(oak,x,0,z,.118,.218,.16)
    for s in (-1,1):beam(wood,(x-.047,s*.11,z+.015),(x+.047,s*.11,z+.131),.022)
save('crates')
for c in (slate,red,leaf):
    cyl(c,0,0,0,.306,.166,8)
    cyl(c,0,0,.164,.339,.279,8,.044)
    cyl(gold,0,0,.426,.03,.089,6,.34)
    for k in range(8):
        a=k*pi/4
        beam(cream,(0,0,.451),(.338*cos(a),.338*sin(a),.173),.017)
    box(bark,0,-.298,0,.137,.024,.17)
    save('tent'+str([slate,red,leaf].index(c)))
for k in (-1,1):
    beam(wood,(k*.12,0,.03),(k*.117,0,.66),.058)
box(oak,0,0,.578,.83,.095,.076)
beam(wood,(-.12,0,.275),(.292,0,.599),.044)
cyl(bark,.372,0,.183,.011,.394,6)
box(rock,.372,0,.113,.143,.147,.124)
save('hoist')
for i in range(3):
    x=(i-1)*.099; h=[.45,.22,.34][i]
    box(rock,x,0,0,.082,.107,h)
    box(clay,x,0,h-.041,.092,.126,.048)
save('chimneys')
cyl(cream,0,0,0,.243,.584,12,.69);cyl(clay,0,0,.567,.241,.113,12,.62)
cyl(clay,0,0,.672,.166,.104,12,.28)
cyl(gold,0,0,.769,.055,.054,8,.13)
arch(bark,0,-.246,.015,.101,.171)
for j in range(4):
    a=j*pi/2
    box(oak,.195*cos(a),.195*sin(a),.283,.026,.07,.093,rot=a)
save('mill')
# The axis points along Blender Y, which becomes the spinning Z axis in Three.
# Give the canvas a slight pitch. The leading edge is stitched to the spar.
def sail(r,b=0,depth=0):
    return (r*cos(a)+b*sin(a),depth-.15*b,r*sin(a)-b*cos(a))
angles=[j*pi/2+.71 for j in range(4)]
for a in angles:beam(wood,(0,0,0),sail(.434),.027)
beam(wood,(0,-.032,0),(0,.16,0),.098,n=7)
# Keep the colour variation of unrelated assets stable across sail revisions.
timber_state=random.getstate()
for a in angles:
    canvas=[(.125,0),(.416,0),(.416,.111),(.125,.072)]
    prism(cream,[sail(r,b) for r,b in canvas],[sail(r,b,.005) for r,b in canvas])
    beam(oak,sail(.12,.072),sail(.421,.112),.009)
    for k in range(5):
        beam(wood,sail(.125+k*.073,0,-.005),sail(.125+k*.073,.075+k*.01,-.005),.007)
beam(oak,(0,-.058,0),(0,-.028,0),.123,n=12)
beam(bark,(0,-.072,0),(0,-.057,0),.067,n=8)
random.setstate(timber_state)
save('sails')
for sign in [-1,1]:
    beam(wood,(sign*.115,-.171,.078),(sign*.115,.172,.078),.046)
    for y in (-.139,.121):
        beam(bark,(sign*.099,y,.083),(sign*.171,y,.083),.166,n=9)
        beam(oak,(sign*.142,y,.083),(sign*.175,y,.083),.115,n=9)
box(oak,0,0,.108,.262,.386,.138,cap=1.17)
for i in (-1,1):
    for j in (-1,0,1):
        blob(red if i>0 else moss,i*.061,j*.11,.244,.068,.056,.061,5)
save('cart')
for i in range(4):
    a=i*pi/2
    box(wood,.173*cos(a),.173*sin(a),-.033,.036,.036,.378)
    beam(oak,(.173*cos(a),.173*sin(a),.271),(-.173*sin(a),.173*cos(a),.271),.045)
cyl(slate,0,0,.312,.268,.204,4,.042)
cyl(gold,0,0,.187,.062,.115,8,.56)
save('belfry')
for i in range(3): box(lime,0,0,i*.061,.29-i*.052,.302-i*.052,.068)
cyl(stone,0,0,.179,.094,.344,6,.626)
blob(gold,0,0,.563,.112,.112,.135)
save('shrine')
for i in (-1,1):
    box(bark,i*.18,0,0,.049,.069,.23)
    box(oak,i*.18,-.115,.028,.033,.357,.038)
box(wood,0,0,.217,.436,.067,.065);box(black,0,-.032,0,.315,.022,.203)
save('adit')
for side in (-1,1):
    for x in (-.225,0,.225):
        box(oak,x,side*.208,-.02,.036,.036,.465)
    for z in [.166,.35]:beam(wood,(-.244,side*.209,z),(.244,side*.209,z),.025)
    beam(wood,(-.225,side*.209,.04),(.225,side*.209,.425),.039)
    beam(wood,(side*.225,.209,.328),(side*.225,-.209,.328),.043)
save('frame')
for animal in ('deer','hare'):
    c=oak if animal=='deer' else 'b7a189'
    for x in [-.071,.071]:
        for y in [-.099,.099]:
            cyl(bark,x,y,-.009,.022,.126,5)
    blob(c,0,0,.145,.119,.181,.116)
    h=.27 if animal=='deer' else .181
    beam(c,(0,-.097,.132),(0,-.17,h),.115)
    blob(c,0,-.167,h,.079,.086,.081,6)
    for k in (-1,1):
        beam(c,(.028*k,-.16,h+.047),(.094*k,-.154,h+(.162 if animal=='hare' else .084)),.044)
    save(animal)
# Elliptic cross sections keep the joints rounded at closer camera settings.
def oval(c,x,y,z,rx,ry,rz,steps=9):
    rings=[]
    for lat in [-1.39,-.87,-.37,.18,.69,1.18,1.49]:
        ring=[(x+rx*cos(i*2*pi/steps)*cos(lat),y+ry*sin(i*2*pi/steps)*cos(lat),z+rz*sin(lat)) for i in range(steps)]
        rings.append(ring)
    face(c,rings[0][::-1])
    for a,b in zip(rings,rings[1:]):
        for i in range(steps):
            face(c,[a[i-1],a[i],b[i],b[i-1]],rng(.91,1.03))
    face(c,rings[-1])
# A swimming duck. The hull of the chest sinks just below the waterline.
oval(cream,0,.016,.071,.112,.184,.087,12)
beam(cream,(0,-.089,.111),(0,-.151,.204),.105,n=6)
oval(cream,0,-.157,.212,.069,.075,.066,10)
for s in (-1,1):
    beam(black,(s*.052,-.191,.225),(s*.065,-.191,.225),.022,n=10)
    wing=[(.068,-.089,.082),(.073,-.014,.131),(.039,.208,.126),(.051,.123,.061),(.089,.004,.044)]
    if s>0:wing.reverse()
    prism('e9dcc1',[(s*x,y,z) for x,y,z in wing],[(s*(x+.024),y,z+.004) for x,y,z in wing])
bill=[(-.032,-.211),(-.037,-.271),(0,-.294),(.037,-.271),(.032,-.211)]
prism('e58b2f',[(x,y,.182) for x,y in bill],[(x,y,.201) for x,y in bill])
tail=[(-.061,.138),(.061,.138),(.036,.242),(-.036,.242)]
prism(cream,[(x,y,.074+(y-.138)*.45) for x,y in tail],[(x,y,.118+(y-.138)*.31) for x,y in tail])
save('duck')
for i in range(4):
    blob([wine,wood,straw,red][i],(i-1.5)*.046,.03,.086,.055,.044,.124,5)
save('firepit')
# Distinct unit silhouettes. A separate standard can wear each house's colours.
def beast(typ):
    horse=typ=='horse'
    hide={'horse':'8e4930','cow':'9b5735','sheep':'e9dcc0'}[typ]
    for s in (-1,1):
        for j in (-1,1):
            y=j*.135
            knee=(s*.052,y+.012,.117)
            toe=(s*.058,y+.031*s*j,.015)
            beam(hide,(s*.049,y,.223),knee,.045,n=7)
            beam(bark,knee,toe,.026,n=6)
            oval(dark,*toe,.021,.028,.018,6)
            oval(hide,s*.044,y,.19,.039,.054,.072)
    oval(hide,0,0,.215,.086,.206,.085,11)
    height=.376 if horse else .239
    beam(hide,(0,-.12,.23),(0,-.205,height),.118,n=9)
    oval(hide,0,-.202,height,.049,.056,.067)
    beam(hide if horse else bark,(0,-.216,height+.01),(0,-.29,height-.064),.074,n=8)
    oval('51342e',0,-.29,height-.064,.038,.039,.034)
    for s in (-1,1):
        beam(hide,(s*.023,-.205,height+.046),(s*(.033 if horse else .095),-.191,height+(.096 if horse else .033)),.023,n=5)
        oval(black,.039*s,-.244,height+.008,.008,.008,.008,6)
        beam(bark,(.044*s,-.197,height+.044),(.033*s,-.282,height-.047),.01)
        if horse:
            beam(black,(.014*s,-.09,.287),(.011*s,-.162,.426),.042,n=7)
            beam(bark,(.036*s,-.28,height-.044),(.071*s,-.049,.357),.008)
            oval(wine,.084*s,.021,.215,.01,.087,.08)
            beam(gold,(.092*s,-.042,.165),(.092*s,.093,.165),.012)
            beam(gold,(.093*s,.03,.176),(.093*s,.03,.227),.014)
        if typ=='cow':oval('e2d0b4',.061*s,.074,.224,.031,.053,.061)
    beam(bark,(0,.172,.258),(0,.236,.102),.042,n=7)
    if horse:beam(black,(0,.231,.142),(0,.281,.063),.053,n=7)
beast('sheep');save('sheep')
beast('cow');save('cow')
for typ in ('militia','archers','knights'):
    knight=typ=='knights';rider=.112 if knight else 0
    if knight:beast('horse')
    mail='54606a';cloth='264572' if typ!='archers' else '3f5544'
    for k in (-1,1):
        hip=(k*.022,0,.201+rider)
        knee=(k*(.094 if knight else .029),-.056 if knight else -.019,.126+rider)
        boot=(k*(.106 if knight else .036),k*.027-.007,.024+rider)
        beam(mail,hip,knee,.044,n=7)
        beam(bark,knee,boot,.034,n=8)
        oval(iron,*knee,.024,.023,.023)
        oval(bark,boot[0],boot[1]-.016,boot[2],.021,.041,.022)
        shoulder=(k*.048,0,.292+rider)
        elbow=(k*.066,-.006,.242+rider)
        hand=(k*.067,-.065,.236+rider)
        beam(mail,shoulder,elbow,.037,n=7)
        beam(iron,elbow,hand,.032,n=7)
        oval(iron,*shoulder,.026,.033,.027)
        oval(bark,*hand,.021,.017,.019)
    cyl(cloth,0,0,.14+rider,.066,.071,10,.69)
    cyl(bark,0,0,.209+rider,.051,.017,10)
    box(gold,0,-.051,.209+rider,.021,.006,.014)
    cyl(cloth,0,0,.223+rider,.043,.073,10,1.32)
    cyl(mail,0,0,.297+rider,.054,.041,10,.56)
    oval('ac7555',0,-.018,.347+rider,.037,.035,.049)
    oval(bark,0,-.042,.321+rider,.028,.011,.016)
    hood=iron if typ!='archers' else cloth
    oval(hood,0,0,.378+rider,.045,.044,.043,12)
    cyl(hood,0,0,.359+rider,.056,.018,10,.76)
    box(black,0,-.05,.349+rider,.046,.008,.011)
    box(iron,0,-.056,.341+rider,.007,.009,.031)
    if typ=='archers':
        for sign in (-1,1):beam(oak,(.067,-.057,.228+sign*.147),(.067,-.103,.228),.009)
    else:
        beam('c98d32',(-.068,-.067,rider+.206),(-.068,-.099,rider+.206),.151,n=12)
        beam(cloth,(-.068,-.098,rider+.206),(-.068,-.106,rider+.206),.131,n=12)
        box(gold,-.068,-.109,rider+.206,.012,.006,.092)
        box(gold,-.068,-.109,rider+.22,.071,.006,.013)
        cyl(wood,.067,-.066,rider+.037,.008,.46,6)
        cyl(iron,.067,-.066,rider+.497,.019,.084,6,.035)
        if knight:
            oval(wine,0,.045,.425+rider,.026,.069,.022)
            oval(red,0,.093,.394+rider,.017,.031,.051)
    save(typ)
box(wood,0,0,.095,.361,.57,.126)
for s in (-1,1):
    for y in (-.19,.19):beam(bark,(s*.167,y,.115),(s*.223,y,.115),.25,n=10)
    for k in (-1,1):beam(oak,(s*.131,k*.214,.223),(s*.131,.052,.395),.063)
beam(wood,(0,-.149,.259),(0,.273,.6),.075)
box(rock,0,.273,.557,.132,.129,.13)
save('siege')
for i in range(5):
    z=.033*i
    box(oak if i%2 else wood,0,0,z,.444+i*.066,.19+.026*i,.045,cap=1.087)
for s in (-1,1):
    box(oak,.317*s,0,.122,.082,.23,.116,cap=.328)
    beam(oak,(-.19,s*.085,.195),(.113,s*.332,.023),.021)
box(bark,0,0,.158,.426,.228,.016)
for x in (-.159,.104):box(oak,x,0,.176,.079,.261,.022)
save('boat')

# The source .blend is arranged as an asset library. The game uses mesh-local coordinates.
world=bpy.data.worlds.new('Overcast');world.color=(.2,.2,.2)
scene=bpy.context.scene;scene.world=world
for ob in prefabs: ob.asset_mark()
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.shading.color_type='VERTEX'
            area.spaces.active.shading.show_cavity=True
            area.spaces.active.region_3d.view_distance=12
bpy.context.preferences.filepaths.save_version=0
if '--' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--')+1]).absolute()),compress=True)
out=root/'src'/'world'/'valley.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_normals=False,
    export_materials='NONE',export_vertex_color='ACTIVE',export_yup=True,export_cameras=False,export_lights=False)
print(len(prefabs),'parts ·',out.stat().st_size,'bytes')
