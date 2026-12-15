"""Rigged land miniatures for valley.py. Dimensions are in 1/1000 of a tile.
Local forward is +y here and +Z on the game map. The UV tile stores the
surface finish and rigid joint index, shared by the visible and shadow passes.
"""
import bpy
import math
from math import pi, cos, sin, sqrt
from mathutils import Vector
from mathutils.bvhtree import BVHTree

STEEL='78818a'; EDGE='a6abad'; IRON='434a50'; DARK='272a2d'
GILT='c3a26a'; BRONZE='91744b'; LINEN='baaa8a'; LEATHER='523928'
UMBER='37261d'; OAK='785637'; WOOD='5e412e'; LIGHTWOOD='906d46'
SKIN='b4876d'; LIP='936555'; HAIR='443023'; EYE='282422'
NAVY='334865'; GREEN='465845'; BURGUNDY='773b39'; RUST='704335'
# Metal, polished edges, cloth, timber, hide, mail, skin, hair.
def finish(c):
    if c in (EDGE,GILT): return 2
    if c in (STEEL,IRON,DARK,BRONZE): return 1
    if c in (OAK,WOOD,LIGHTWOOD): return 4
    if c in (LEATHER,UMBER): return 5
    if c=='58616a': return 6
    if c in (SKIN,LIP,EYE): return 7
    if c==HAIR: return 8
    return 3

class Figure:
    def __init__(self,far):
        self.far=far
        self.joint=self.lift=0
        self.verts=[]; self.faces=[]; self.tags=[]
        self.index={}
    def part(self,j):
        self.joint=j
    def vertex(self,p,c):
        x,y,h=p; point=(x*.001,-y*.001,(h+self.lift)*.001)
        key=(point,c,self.joint)
        i=self.index.get(key)
        if i is None:
            i=len(self.verts); self.index[key]=i
            self.verts.append(point); self.tags.append((c,self.joint))
        return i
    def face(self,c,pts):
        f=tuple(dict.fromkeys(self.vertex(p,c) for p in pts))
        if len(f)>2:self.faces.append(f[::-1])
    def skin(self,c,rings,cap=True):
        if cap:self.face(c,rings[0][::-1])
        for a,b in zip(rings,rings[1:]):
            for i in range(1-len(a),1):
                self.face(c,(a[i-1],a[i],b[i],b[i-1]))
        if cap:self.face(c,rings[-1])
    def form(self,c,profile,n=12,fold=0):
        """Successive elliptical cross sections, with folded cloth at the hem."""
        if self.far:
            n=min(7,max(5,n//2))
            if len(profile)>4:profile=profile[:1]+profile[1:-1:2]+profile[-1:]
        angles=[2*pi*i/n for i in range(n)]
        rings=[]
        for j,(x,y,z,rx,ry) in enumerate(profile):
            row=[]
            for a in angles:
                f=fold*(1-j/len(profile))*(.67*sin(7*a+.27*j)+.33*sin(11*a-.34*j))
                row.append((x+(rx+f)*cos(a),y+(ry+f)*sin(a),z+f*.56))
            rings.append(row)
        self.skin(c,rings)
    def round(self,c,x,y,z,rx,ry,rz,n=10):
        steps=(-1.22,-.64,0,.64,1.22) if not self.far and n>=9 else (-1.09,0,1.09)
        self.form(c,[(x,y,z+rz*sin(t),rx*cos(t),ry*cos(t)) for t in steps],n)
    def pipe(self,c,path,n=9):
        """Tapered articulated limbs, rolled hems and curved straps."""
        if self.far:
            n=max(4,n//2)
            if len(path)>4:path=path[:1]+path[1:-1:2]+path[-1:]
        rings=[]
        pts=[Vector(p[:3]) for p in path]
        ref=Vector((1,0,0))
        for j,p in enumerate(pts):
            axis=(pts[min(len(path)-1,j+1)]-pts[max(0,j-1)]).normalized()
            if abs(ref.dot(axis))>.95:ref=Vector((0,1,0))
            b=axis.cross(ref).normalized(); ref=b.cross(axis)
            rx,ry=path[j][3],path[j][-1]
            rings.append([tuple(p+ref*(rx*cos(2*pi*i/n))+b*(ry*sin(2*pi*i/n))) for i in range(n)])
        self.skin(c,rings)
    def bar(self,c,a,b,r,s=None,n=8):
        self.pipe(c,[(*a,r),(*b,s if s is not None else r)],n)
    def board(self,c,x,y,z,w,d,h,bevel=0):
        X=w/2;Y=d/2;Z=h/2
        if self.far:bevel=0
        levels=[(-Z,bevel),(-Z+bevel,0),(Z-bevel,0),(Z,bevel)] if bevel else [(-Z,0),(Z,0)]
        self.skin(c,[[(x+i*(X-k),y+j*(Y-k),z+a) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))] for a,k in levels])
    def band(self,c,x,y,z,rx,ry,h,n=16):
        self.form(c,[(x,y,z-h/2,rx,ry),(x,y,z+h/2,rx,ry)],n)
    def rivet(self,x,y,z,r=1.7,c=BRONZE):
        if not self.far:self.round(c,x,y,z,r,r,r,5)
    def save(self,name,material,collection):
        name+=('-far' if self.far else '')
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts,[],self.faces)
        mesh.update()
        # Shared vertices keep the curved silhouettes smooth. Bake a short
        # visibility pass, so only the little seams, straps and hems darken.
        tree=BVHTree.FromPolygons(self.verts,self.faces)
        rays=[Vector((sqrt(1-u*u)*cos(a),sqrt(1-u*u)*sin(a),u)) for a,u in [(2.399963*i,(i+.5)/8) for i in range(8)]]
        paint=mesh.color_attributes.new(name='Paint',type='FLOAT_COLOR',domain='POINT')
        colours=[]; coords=[]
        for i,(c,joint) in enumerate(self.tags):
            vert=mesh.vertices[i]; normal=vert.normal
            mat=normal.to_track_quat('Z','Y')
            v=vert.co+normal*.0007
            occ=0
            for ray in rays:
                t=tree.ray_cast(v,mat@ray,.042)[3]
                if t is not None:occ+=1-t/.043
            tone=max(.38,1-.09*occ)*(.75+.25*min(1,v.z*4))
            colours.extend([(int(c[k:k+2],16)/255)**2.2*tone for k in (0,2,4)]+[1])
            coords.append((2.5+finish(c)/32,.5-joint))
        paint.data.foreach_set('color',colours)
        uv=mesh.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv',[q for lp in mesh.loops for q in coords[lp.vertex_index]])
        for f in mesh.polygons:f.use_smooth=True
        mesh.materials.append(material)
        ob=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(ob)
        ob.location=((len(collection)%10-4.5)*1.55,(len(collection)//10-4)*1.55,0)
        collection.append(ob)

def face(m,kind):
    knight=kind=='knights'; militia=kind=='militia'
    hair={'archers':'6d492c','brigands':'4c372d','knights':'4b3322','bandits':'2c211c'}.get(kind,HAIR)
    m.part(9)
    # The cheeks narrow under the cheekbones and again towards the chin.
    m.form(SKIN,[(0,14,323,8,9),(0,10,328,15,16),(0,8,338,19,21),(0,7,348,21,23),
                 (0,6,358,20,22),(0,5,368,20,21),(0,3,379,16,16),(0,2,383,8,9)],18)
    m.form(SKIN,[(0,27,342,4,3),(0,30,345,4.2,5),(0,28,350,3,4),(0,26,357,2.5,2)],9)
    for s in (-1,1):
        m.pipe(hair,[(s*3,28,355,1.1),(s*8,27,356,1.5),(s*14,24,356,.9),(s*17,21,355,.4)],6)
        m.round('794e3e',s*8,27.8,352,5,1.5,2.4,8)
        if not m.far:
            m.round(SKIN,s*20,3,347,3.3,4.5,7,8)
            m.round('b69a85',s*8,28.8,352,3.7,.9,1.15,8)
            m.round(EYE,s*7.6,29.6,352,1.45,.7,1.25,8)
            m.round('d1baa0',s*7.6-.4,30.3,352.35,.4,.18,.3,5)
            m.pipe('a6785d',[(s*4,28,350,.45),(s*11,26,349,.6),(s*15,22,350,.22)],5)
            m.pipe('a17558',[(s*4,30,344,.33),(s*9,28,341,.3),(s*11,27,337,.17)],5)
    m.round(LIP,0,29,335,7,1.35,1.6,8)
    m.bar('4d3225',(-6,29.9,335),(6,29.9,335),.55,n=5)
    m.form(hair,[(0,-7,331,15,11),(0,-5,350,23,16),(0,1,367,22,23),(0,2,376,20,21),(0,1,384,10,12)],14)
    if kind not in ('porter','archers'):
        m.form(hair,[(0,20,313 if kind=='bandits' else 319,7,7),(0,18,324,14,13),
                     (0,15,331,18,16),(0,9,334,18,13)],15,1.3)
        for s in (-1,1):
            m.pipe(hair,[(s*18,10,357,2),(s*18,15,342,4),(s*14,22,333,6),(s*7,27,325,5)],8)
            m.pipe(hair,[(0,30,341,1.2),(s*5,30,339,2.3),(s*11,28,334,2.1),(s*13,27,329,.6)],7)
            if not m.far:
                for j in range(9):
                    x=j*1.6
                    shade=hair if j%3 else '5a4232'
                    m.pipe(shade,[(x*s,29-x*.3,331,1.1),(x*s,31-x*.27,327,1.5),
                                  (x*s*.65,28-x*.23,316+(j%3)+j*.7,.45)],5)
                m.pipe(hair,[(s*11,26,343,.9),(s*14,25,337,2.2),(s*10,28,327,1.7)],7)
    if not m.far:
        for s in (-1,1):
            for j in range(4):
                x=s*(19+j*.7)
                m.pipe(hair,[(x,-8+j*4,367,2.8),(x*1.06,-10+j*4,352,2.4),(x*.85,-12+j*4,334-j*1.2,.6)],5)
    if knight or militia:
        # Rolled steel rim, raised central rib, brow fittings, cheek guards.
        m.form(STEEL,[(0,3,359,25,29),(0,3,365,26,30),(0,2,375,24,28),
                      (0,1,382,19,23),(0,1,389,12,14),(0,1,394,3,4)],22)
        m.band(IRON,0,3,362,26.7,30.8,6,24)
        m.band(EDGE,0,3,359,26.8,31.1,1.5,24)
        if militia:
            m.form(STEEL,[(0,2,356,35,39),(0,2,358,35,39),(0,2,366,25,30)],24)
            m.band(EDGE,0,2,356,35.5,39.5,1.6,24)
        else:
            m.pipe(BRONZE,[(0,34,363,2),(0,29,377,2),(0,15,390,2),(0,0,395,2),(0,-17,388,2),(0,-27,367,1.7)],8)
            m.form(BRONZE,[(0,-4,391,7,8),(0,-4,403,5,6)],12)
            for i in range(2 if m.far else 7):
                x=(i-3)*1.6
                m.pipe(BURGUNDY if i%2 else '5c3033',[(x,-4,401,3),(x,-11,411,5),(x,-30,414,6),
                         (x,-47,405,5),(x*1.2,-58,388,4),(x,-61,366+i*3,.7)],7)
        for s in (-1,1):
            m.pipe(IRON,[(s*22,12,359,6),(s*22,14,345,5),(s*18,20,334,4)],8)
            m.rivet(s*22,19,352)
            m.bar(LEATHER,(s*21,17,342),(s*10,14,319),1.8,n=5)
        for i in range(10):
            a=i*pi/5;m.rivet(26*cos(a),3+31*sin(a),363,1.3,GILT)
        if knight:
            m.form(EDGE,[(0,34,341,2,1),(0,34,350,2.7,1.7),(0,33,363,4,2.5)],8)
    elif kind in ('archers','brigands'):
        hood='364537' if kind=='archers' else '554738'
        m.form(hood,[(0,-9,315,29,21),(0,-8,338,26,21),(0,-6,359,25,23),(0,-1,373,25,31),
                     (0,-5,383,21,24),(0,-11,388,13,14),(0,-18,390,4,6)],18,1.3)
        m.pipe(hood,[(-15,18,319,5),(-23,17,343,4),(-22,21,362,4),(-14,28,368,4),(0,31,370,4),
                     (14,28,368,4),(22,21,362,4),(23,17,343,4),(15,18,319,5)],9)
    else:
        cap='774634' if kind=='bandits' else '847159'
        m.form(cap,[(0,3,363,23,26),(0,2,370,24,27),(2,0,378,23,25),(6,-5,385,16,16),(9,-8,387,6,8)],15,1.2)
        m.band(LEATHER,0,3,365,24,27,7,16)

def body(m,kind):
    rider=kind=='knights'; bow=kind in ('archers','brigands'); porter=kind=='porter'
    livery={'militia':NAVY,'knights':'303d58','archers':GREEN,'brigands':'68543c','bandits':RUST,'porter':'796d55'}[kind]
    fine=not m.far
    armored=kind in ('knights','militia')
    mail='58616a' if armored else '68503c' if bow else '715c4a'
    hide=IRON if rider else LEATHER
    m.lift=112 if rider else 0
    for s in (-1,1):
        # Broad thighs under the tunic, fitted calves and flexible ankles.
        foot=7-27*s; toe=(105 if rider else 36)*s
        knee=(94 if rider else 29)*s; forward=56 if rider else 19
        m.part(0 if rider else s)
        m.pipe(mail,[(19*s,0,201,20,21),(32*s if rider else 23*s,5,180,21,23),
                     (knee,forward,136,15,16),(knee,forward,125,14)],11)
        m.round(STEEL if armored else hide,knee,forward+4,126,16,17,17,10)
        if fine and armored:
            m.band(IRON,knee,forward,123,16,16,4,12)
            m.rivet(knee+16*s,forward,126,2)
        m.part(0 if rider else s*2)
        m.pipe(hide,[(knee,forward,126,12),(knee,forward-1,112,16,15),
                     (knee+s*3,forward*.53+foot*.47-7,88,16,18),
                     (toe,foot,51,11,12),(toe,foot,33,13),(toe,foot,20,14)],10)
        if fine:
            for h,r in ((111,16.5),(48,12),(41,13)):
                y=forward-1 if h>80 else foot
                m.band(UMBER if not rider else STEEL,knee if h>80 else toe,y,h,r,r+1,4,12)
            m.rivet(toe+13*s,foot,45,1.7,GILT)
        m.part(0 if rider else s*17)
        m.form(hide,[(toe,foot+12,5,14,28),(toe,foot+13,12,15,29),(toe,foot+12,19,15,28),
                     (toe,foot+5,26,13,21),(toe,foot,37,12,13)],12)
        m.band(UMBER,toe,foot+13,5,15,29,7,12)
        if rider:
            m.round(STEEL,toe,foot+31,14,13,12,7,8)
            m.bar(UMBER,(s*97,42,131),(s*97,4,231),3.3,n=6)
            m.bar(BRONZE,(s*87,foot+7,113),(s*119,foot+7,113),3,n=6)
    m.part(0)
    # Hem and padded skirt are independent of the ribcage.
    m.form(mail,[(0,0,151,53,39),(0,0,166,51,38),(0,0,214,38,30)],20,2)
    m.form(livery,[(0,6,157,57,47),(0,6,167,56,45),(0,3,188,49,39),(0,0,209,40,32),(0,0,219,39,30)],28,2.8)
    if fine:
        m.form(BRONZE if armored else UMBER,[(0,6,156,57.5,47.5),(0,6,159,57.5,47.5)],28,2.8)
        for i in range(-2,3):
            x=i*11
            m.pipe(livery,[(x*1.25,52-1.8*i*i,159,2.4),(x,44-1.3*i*i,180,2.1),(x*.77,30-i*i,209,1.1)],6)
    m.part(5)
    m.form(livery,[(0,0,205,39,31),(0,0,219,38,29),(0,0,234,40,29),(0,1,259,48,32),
                   (0,1,275,51,34),(0,1,290,52,31),(0,0,301,44,26),(0,0,308,21,18)],20,1.4)
    m.band(LEATHER,0,0,212,42,33,14,20)
    m.board(BRONZE,0,34,212,19,5,13,1)
    if fine:
        m.board(LEATHER,0,37,212,13,1,8)
        m.board(GILT,3,38,212,11,1,1.5)
        for i in range(10):
            a=i*pi/5;m.rivet(42*cos(a),33*sin(a),212,1.3)
        m.form(LEATHER,[(31,19,178,11,7),(32,20,185,15,11),(32,20,207,13,10)],10)
        m.band(UMBER,32,21,201,15,11,7,10);m.rivet(33,33,199)
        if rider:
            m.form(STEEL,[(0,1,224,39,31),(0,2,235,42,32),(0,4,267,49,35),
                          (0,3,281,48,36),(0,1,295,40,30)],20)
            m.band(IRON,0,1,229,41,33,6,20)
            m.band(EDGE,0,1,225,40,33,2,20)
        else:
            m.pipe(UMBER,[(-40,14,298,6),(-28,27,281,6),(-6,35,262,6),(17,30,241,6),(35,21,219,6)],8)
            m.board(BRONZE,-13,35,269,10,4,9,1)
    m.form(mail,[(0,1,286,45,34),(0,0,295,53,35),(0,0,306,42,30),(0,0,315,26,23),
                 (0,2,331,22,19)],20,1.8)
    scarf=STEEL if rider else livery if armored else '504337'
    m.form(scarf,[(0,0,304,41,32),(0,0,310,35,32),(0,0,318,27,26),(0,0,323,24,24)],18,1.6)
    if fine:
        m.form(EDGE if rider else UMBER,[(0,0,303,43,33),(0,0,306,42,33)],18,1.5)
        if not rider:
            for i in range(3):
                y=32-i
                m.pipe(livery,[(-32,y-9,239+i*9,1),(-12,y-2,232+i*5,2),(10,y-2,226+i*4,1.7),(30,y-9,229+i*7,.5)],7)
            for i in range(5):
                m.rivet(-30+i*9,28+1.1*i,281-i*10,1.4,BRONZE)
    if bow:
        m.bar(LEATHER,(-24,-26,210),(28,-32,323),15,14,10)
        m.bar(BRONZE,(26,-32,318),(29,-32,324),15,15,10)
        for i in range(2 if m.far else 6):
            x=26+8*cos(i*1.05);y=-32+7*sin(i*1.05);z=358+6*sin(i*3.7)
            m.bar(OAK,(x,y,313),(x+16,y-4,z),1.3,n=5)
            m.bar(LINEN,(x+12,y-3,z-14),(x+16,y-4,z),1.9,2.6,5)
    for s in (-1,1):
        m.part(6 if s<0 else 7)
        m.pipe(mail,[(s*48,0,293,18),(s*54,0,281,18),(s*60,1,269,16),(s*65,3,246,12),(s*66,6,241,13)],12)
        if armored:
            m.form(STEEL,[(s*58,0,273,19,23),(s*56,0,282,21,25),(s*53,0,296,21,24),
                        (s*51,0,302,16,18),(s*50,0,306,8,10)],14)
            m.band(EDGE,s*58,0,274,19.5,23.5,3,14)
            if fine:
                m.band(IRON,s*60,0,269,18,21,5,14)
                m.band(STEEL,s*61,0,264,17,20,5,14)
                for t in (-.72,0,.72):m.rivet(s*(56+20*cos(t)),24*sin(t),283,1.7,GILT)
        else:
            m.form(livery,[(s*60,1,266,18,18),(s*56,1,274,21,22),(s*53,0,290,21,23),
                           (s*48,0,299,15,18),(s*47,0,302,8,11)],13,1)
            if fine:m.band(UMBER,s*60,1,266,18,18,3,14)
            m.band(hide,s*62,2,260,15,16,6,10)
        m.part(18 if s<0 else 19)
        m.round(hide,s*66,5,242,13,15,13,10)
        m.pipe(STEEL if armored else LEATHER,[(s*66,5,241,13),(s*66,17,240,14),(s*67,43,237,10),(s*67,54,236,10)],11)
        if fine:
            for y,z,r in [(18,240,14),(43,237,11)]:
                m.bar(IRON if armored else UMBER,(s*67,y,z),(s*67,y+4,z),r,n=11)
                m.rivet((67+r)*s,y+1,z,1.4)
        m.round(LEATHER,s*67,63,236,11,12,14,10)
        if fine:
            for i in range(4):
                m.bar('694732',(s*72,69,228+i*5),(s*62,73,228+i*5),3.3,2.6,6)
            m.bar(LEATHER,(s*59,62,246),(s*60,73,239),4,n=6)
    face(m,kind)
    if not porter:equipment(m,kind,livery)
    else:
        # The porter's bundle collapses to its pivot when unloaded.
        m.part(20)
        for i in range(1 if m.far else 4):
            m.board(OAK if i%2 else WOOD,0,80,260 if m.far else 237+i*15,118,58,58 if m.far else 14,1.8)
        for x in (-31,31):m.board(UMBER,x,80,260,7,61,62,1)

def equipment(m,kind,livery):
    m.part(8)
    if kind in ('archers','brigands'):
        for s in (-1,1):
            m.pipe(OAK,[(67,65,236,4),(67,70,236+s*30,4),(67,72,236+s*73,3.5),
                     (67,67,236+s*112,2.7),(67,52,236+s*143,2),(67,52,236+s*155,1.6)],9)
            m.bar(UMBER,(67,65,236),(67,67,236+s*24),4.6,4.3,9)
            m.bar(LINEN,(67,52,236+s*152),(67,51,236),.52,n=4)
            if not m.far:
                for i in range(3):m.band(BRONZE,67,68,236+s*(25+i*3),4.7,4.7,1.5,9)
        return
    m.bar(OAK,(67,65,34),(67,65,497),4.8,4.3,9)
    m.bar(IRON,(67,65,481),(67,65,512),6.5,5.7,10)
    m.bar(IRON,(67,65,26),(67,65,42),3,6,9)
    m.form(STEEL,[(67,65,504,4,4),(67,65,516,11,3.5),(67,65,539,8,3),(67,65,573,.5,.5)],8)
    if not m.far:
        m.bar(EDGE,(67,68,512),(67,65,572),1.4,.18,6)
        m.band(BRONZE,67,65,488,6.8,6.8,3,9)
    m.part(18)
    # Curved heater shield. Facing and rim follow the same convex surface.
    short=kind=='bandits'
    contour=[(-51,61),(0,68),(51,61),(50,8),(42,-29),(24,-57),(0,-82),(-24,-57),(-42,-29),(-50,8)]
    if short:contour=[(53*cos(a*pi/8),53*sin(a*pi/8)) for a in range(16)][::-1]
    def p(x,h,d=0):return (-67+x,99+d-.0058*x*x,223+h)
    outer=[p(x,h,-1) for x,h in contour]; inner=[p(x,h,-9) for x,h in contour]
    for i in range(len(outer)):
        m.face(IRON,(outer[i-1],inner[i-1],inner[i],outer[i]))
        m.face(UMBER,(p(0,0,-9),inner[i],inner[i-1]))
        x,h=contour[i];u,v=contour[i-1]
        a=p(x*.91,h*.91);b=p(u*.91,v*.91)
        m.face(BRONZE if not short else IRON,(outer[i],outer[i-1],b,a))
        m.face(livery,(p(0,0,8),a,b))
        m.rivet(*p(x*.955,h*.955,1),1.6,GILT)
    if not short:
        for s in (-1,1):
            m.face(LINEN,[p(0,31,8),p(s*40,2,3),p(s*38,-11,4),p(0,17,9)])
        m.round(BRONZE,-67,107,224,10,4,10,10)
    else:m.round(IRON,-67,106,223,23,8,23,12)

def horse(m):
    hide='774531'; flank='623a2a'; mane='2a201d'
    m.part(0)
    m.pipe(hide,[(0,-180,221,39,47),(0,-153,223,69,74),(0,-100,222,74,78),(0,-49,217,66,70),
                 (0,5,214,68,74),(0,72,217,74,84),(0,117,227,71,82),(0,150,229,61,74),(0,177,221,38,50)],18)
    for s in (-1,1):
        for front in (True,False):
            y=135 if front else -135
            hoof=y+s*(31 if front else -31)
            m.part(0)
            m.round(hide,s*44,y*.88,216,37,54 if front else 65,77,12)
            m.part(s*(1 if front else 3))
            m.pipe(flank,[(s*49,y,230,25,35),(s*52,y,202,25,30),(s*53,y-7,172,19,23),
                          (s*55,y-13,139,11,14),(s*55,y-12,115,12,13)],12)
            m.part(s*(2 if front else 4))
            m.round(flank,s*55,y-12,117,13,14,15,9)
            m.pipe(flank,[(s*55,y-12,117,11),(s*56,y-12,103,10),(s*58,hoof-6,46,8),
                          (s*58,hoof-7,35,11),(s*58,hoof,18,9)],10)
            m.form(mane,[(s*58,hoof+3,3,13,17),(s*58,hoof+3,9,14,17),(s*58,hoof,22,11,13)],11)
            if not m.far:m.band(IRON,s*58,hoof+3,3,14,18,3,10)
    m.part(0)
    m.form(BURGUNDY,[(0,-24,174,79,99),(0,-24,191,84,102),(0,-24,239,83,98),(0,-21,271,78,97),(0,-17,297,59,87)],20,1.2)
    m.band(BRONZE,0,-24,185,84,102,5,20)
    m.form(UMBER,[(0,-4,254,68,74),(0,-5,287,66,67),(0,-8,309,56,65)],16)
    for s in (-1,1):
        m.bar(UMBER,(s*79,4,177),(s*78,0,258),6,n=6)
        m.pipe(LEATHER,[(s*61,52,258,6),(s*84,83,235,6),(s*70,134,201,7),(s*52,169,192,7),(s*26,178,183,7),(0,181,182,7)],9)
        for j in (-1,0,1):
            m.rivet(s*(71+j*8),135-j*19,201+j*14,3,GILT)
        m.rivet(s*12,183,184,5,BRONZE)
        m.bar(BRONZE,(s*81,-35,188),(s*82,-35,230),4,n=6)
        m.rivet(s*85,-33,203,4,GILT)
    m.part(11)
    for i in range(1 if m.far else 7):
        d=0 if m.far else (i-3)*4
        m.pipe(mane,[(d,-168,262,13),(d,-199,242,13),(d,-218,186,12),
                    (d*1.5,-228,134,13),(d*1.3,-248,84,8),(d*1.7,-251,53+d,3)],7)
    m.part(10)
    m.pipe(hide,[(0,112,225,60,67),(0,141,265,55,70),(0,154,302,49,64),
                 (0,174,339,40,52),(0,196,374,32,39),(0,212,386,30,30)],18)
    m.pipe(hide,[(0,195,357,32,39),(0,220,373,38,46),(0,247,366,32,37),
                 (0,271,346,27,27),(0,292,324,23,20),(0,311,314,21,16)],16)
    m.pipe(flank,[(0,282,320,21,21),(0,303,311,24,24),(0,320,302,23,17),(0,324,295,16,10)],12)
    m.pipe('b69674',[(0,240,405,3),(0,262,392,6),(0,283,370,3),(0,299,348,2),(0,310,332,4)],8)
    if not m.far:
        for i in range(9):
            m.pipe(mane,[((i-4)*2,206,403,4),((i-5)*2,228,413,3),((i-4)*2.8,246,404,2.3),
                        ((i-4)*3,260,392+(i%3)*3,.4)],6)
    for s in (-1,1):
        m.form(hide,[(s*19,208,391,11,14),(s*21,207,414,9,10),(s*24,203,435,2,4)],10)
        m.pipe(flank,[(s*19,218,406,5),(s*23,209,429,1)],7)
        m.round(flank,s*31,246,372,6.8,11,9,11)
        m.round(mane,s*37,247,370,4.2,7,4.7,11)
        if not m.far:m.pipe(flank,[(s*33,239,375,2),(s*37,248,376,3),(s*33,257,373,1.4)],7)
        m.rivet(s*41,249,371,1.2,LINEN)
        m.round(flank,s*17,319,315,5,7,6,8)
        m.round(mane,s*18,322,315,3.8,5,4,8)
        m.pipe(UMBER,[(s*23,193,405,4),(s*38,225,376,4),(s*33,256,341,4),(s*28,287,314,4)],7)
        m.rivet(s*37,236,357,4,BRONZE)
        m.bar(BRONZE,(s*26,287,311),(s*31,287,311),7,n=10)
        m.pipe(UMBER,[(s*29,286,311,2.7),(s*49,214,309,2.4),(s*64,128,324,2),(s*67,37,330,2),(s*64,13,296,2)],6)
    m.pipe(LEATHER,[(-26,281,311,4),(-24,302,329,4),(0,307,337,4),(24,302,329,4),(26,281,311,4)],8)
    for j in range(3 if m.far else 10):
        a=j/(2 if m.far else 9)
        m.pipe(mane,[(0,197-93*a,392-86*a,11),(0,169-86*a,399-95*a,9),
                     (0,146-76*a,377-90*a,7),(0,137-56*a,359-90*a,2)],7)

def siege(m):
    m.part(0)
    for s in (-1,1):
        m.board(WOOD,s*129,0,165,49,572,57,4)
        for t in (-1,1):
            m.bar(OAK,(s*129,t*225,172),(s*129,-52,397),27,n=6)
            m.bar(IRON,(s*129,t*225,165),(s*129,t*225,197),28,n=6)
        m.board(IRON,s*129,-52,388,52,69,58,4)
        m.board(OAK,s*129,-52,274,39,46,180,4)
        for y in (-190,190):
            m.part(0)
            m.bar(IRON,(-182,y,115),(182,y,115),16,n=10)
            m.part(13)
            # One wheel and its rim, hub and spokes share a single pivot.
            count=12 if not m.far else 8
            for i in range(count):
                def spoke(a,r,x=194):return (s*x,y+cos(a)*r,115+sin(a)*r)
                a=2*pi*i/count;b=2*pi*(i+1)/count
                m.bar(OAK,spoke(a,14),spoke(a,103),8.5,6,5)
                m.bar(WOOD,spoke(a,102),spoke(b,102),14,n=6)
                if not m.far:
                    m.bar(IRON,spoke(a,114),spoke(b,114),5,n=6)
                    m.rivet(*spoke(a,103,207),2.5,BRONZE)
            m.bar(OAK,(s*163,y,115),(s*224,y,115),29,24,14)
            m.bar(IRON,(s*218,y,115),(s*229,y,115),19,17,14)
            m.bar(BRONZE,(s*229,y,115),(s*232,y,115),9,9,8)
        m.part(0)
    for i in range(6):
        m.board(OAK if i%2 else LIGHTWOOD,0,-217+i*87,153,276,82,20,3)
    m.bar(IRON,(-165,-52,395),(165,-52,395),18,n=12)
    m.part(12)
    m.bar(WOOD,(0,164,234),(0,-277,589),32,25,8)
    m.board('79685a',0,-272,561,128,121,114,9)
    for s in (-1,1):
        m.board(IRON,s*42,-272,561,17,126,120,3)
        m.board(IRON,0,-272,561+s*36,133,126,11,2)
        for t in (-1,1):
            m.rivet(s*42,-336,561+t*36,3.3)
            m.rivet(s*42,-208,561+t*36,3.3)
    for i in range(8 if not m.far else 3):
        t=.62+i*.014
        m.bar(LINEN,(0,164-441*t,234+355*t),(0,159-441*t,238+355*t),31,n=10)

def build(material,collection):
    for far in (False,True):
        for name in ('militia','archers','bandits','brigands','knights','siege','porter'):
            m=Figure(far)
            if name=='siege':siege(m)
            else:
                if name=='knights':horse(m)
                body(m,name)
            m.save(name,material,collection)
