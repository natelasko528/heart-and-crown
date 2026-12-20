"""The River Oath. Motifs are written in eighths. Lower-case d is D4,
upper-case D is D5, apostrophe shifts down an octave. b = Bb, q = B, x = C#,
h = Eb, y = F#. Each section has its own melody and harmonic route.
"""
from orchestra import Hall
import re, sys

# Bass and the three inside voices. Inversions let common tones ring across the bar.
chords = {
    'd':(38,50,57,65), 'D':(38,45,53,64), 'u':(45,50,57,65),
    'b':(34,50,53,60), 'B':(34,46,53,62), 'g':(31,46,55,62),
    'G':(31,50,55,59), 'c':(36,48,55,64), 'C':(40,48,55,60),
    'f':(41,48,57,65), 'F':(33,48,53,60), 'a':(33,45,52,60),
    'A':(33,52,57,61), 's':(33,45,52,62), 'e':(40,47,55,62),
    'h':(39,46,55,63), 'o':(38,46,53,62), 'p':(38,50,57,62),
    'l':(36,48,53,57), 'm':(43,50,58,65), 'w':(36,48,55,62),
    'z':(43,50,57,59), 'x':(37,45,52,61), 'i':(38,48,55,64)
}
notes = dict(zip('cxdefygaqbh',[60,61,62,64,65,66,67,69,71,70,63]))
# Phrase-level rubato, distinct rhythm sections and independently voiced divisi.
def phrase(line,meter):
    for bar in line.split('|'):
        tokens = re.findall("([a-zA-Z-])(')?([0-9]?)",bar)
        total=sum(int(length or 1) for note,low,length in tokens)
        assert total <= meter, (bar,total,meter)
        t=0
        events=[]
        for i,(note,low,length) in enumerate(tokens):
            dur=int(length or 1)
            if i==len(tokens)-1:dur+=meter-total
            if note!='-':
                pitch=notes[note.lower()]+12*note.isupper()-12*bool(low)
                events.append((t,dur,pitch))
            t+=dur
        yield events


def play(key,name,bpm,meter,parts,order):
    values={}
    for label,(progression,line) in parts.items():
        bars=list(phrase(line,meter))
        assert len(progression)==len(bars),(key,label,progression,len(bars))
        values[label]=list(zip(progression,bars))
    unit=30/bpm
    score=Hall(key,sum(len(values[j[0]]) for j in order)*meter*unit)
    t=0
    previous=None
    for section,(tag,lead,octave,color,pulse,intensity) in enumerate(order):
        bars=values[tag]
        for bar,(letter,melody) in enumerate(bars):
            bass,lo,mid,hi=chords[letter]
            ending=bar==len(bars)-1
            finish=ending and section==len(order)-1
            rise=[.81,.88,.94,.87,.91,1,.95,.80][bar%8]
            beat=unit*(1.10 if finish else 1.024 if ending else 1.012 if bar%4==3 else .99)
            duration=meter*beat
            def n(inst,p,start,length,amp,bright=False):
                score.play(inst,p,t+start*beat,length*beat,amp*rise*intensity,bright)
            # Inside voices inhale at the end of each period. Their entrances
            # trail the bass, with a counterline passing through suspensions.
            body=color not in ('solo','embers')
            peak=color in ('crest','iron','oath')
            stride=pulse in ('march','siege','rider')
            if body or bar%2==0:
                n('vc',lo if bass<35 else bass,0,meter-.22,.52 if body else .29,peak)
            if color not in ('solo','glass'):
                n('db',bass,0,meter-.1,.48 if stride else .35)
            if body:
                n('vla',mid,.07,meter-.34,.36 if lead!='vla' else .21,peak)
                if color not in ('hollow','river') or bar in (2,5,6):
                    n('vln',hi,.22,meter-.25,.40 if peak else .26,peak)
                if color in ('crest','oath','glass','garden','iron','mist'):
                    n('vln',lo+24,.30,meter-.54,.26 if peak else .15,peak)
                if previous and bar in (1,3,5,7) and not stride:
                    old=previous[2]
                    n('vc',old if old==mid else min(old,lo+7),.06,2.32,.20)
                    n('vc',lo,2.36,meter-2.41,.25)
            if color in ('oath','iron','crest','dusk') and lead!='hn':
                n('hn',lo,0,meter*.87,.30 if peak else .18,peak)
                if bar in (0,4,6):n('hn',mid,.2,meter*.74,.22,peak)
            # Woodwinds and strings trade a cantabile line, with rests left
            # intact. A bowed double is reserved for the return of the theme.
            for at,length,pitch in melody:
                inst=lead
                local_oct=octave
                if lead=='duet':
                    inst='fl' if bar in (2,3,6,7) else 'vc'
                    local_oct=0 if inst=='fl' else -1
                p=pitch+12*local_oct
                if inst=='hn' and p>62:p-=12
                if inst=='fl' and p<60:p+=12
                amp={'hn':.66,'vc':.71,'ob':.39,'fl':.56,'solo':.43,'hp':.77,'vln':.63,'vla':.61}.get(inst,.52)
                if length==1:amp*=.80
                if inst=='hp':
                    n('hp',p,at,5.7,amp)
                else:
                    n(inst,p,at,length*(.88 if stride else .97),amp,peak)
                if peak and length>=2:
                    if inst=='hn':n('vln',pitch,at+.08,length*.94,.46,True)
                    elif inst=='vln':n('vc',pitch-12,at+.05,length*.94,.40,True)
                    else:n('vla',pitch-12,at+.02,length*.9,.27)
                if color=='glass' and (length>=3 or at==0 and bar%2==0):
                    n('gl',pitch+12,at,7,.105)
            # Harp figures vary with the phrasing of each movement.
            hand=[lo,mid,hi,lo+12,mid+12,hi+12]
            if pulse in ('current','meadow','hearth','glass','bells','tide','dance'):
                n('hp',bass+12,0,6,.46)
                styles={'current':[(0,1),(1,2),(2,4),(3,3),(4,2),(5,1)],
                        'meadow':[(0,0),(1,1),(2,3),(3.5,2),(5,4),(6,2)],
                        'hearth':[(0,1),(1,3),(2,4),(4,2),(5,1)],
                        'glass':[(0,2),(1.5,4),(4,3)],
                        'bells':[(.04,1),(.18,2),(.30,4),(4,3),(5,2)],
                        'tide':[(.12,1),(2.5,2),(3,4),(5,3)],
                        'dance':[(0,0),(2,3),(3,1),(4,2),(5,4)]}
                for z,(at,j) in enumerate(styles[pulse]):
                    if at>=meter or ending and at>=meter/2 or bar in (3,6) and z==2:continue
                    if bar in (1,5) and j==4:j=3
                    n('hp',hand[j],at,5,.39 if z==0 else .24 if z%2 else .31)
                if pulse in ('dance','meadow','current'):
                    for at in ([0,3] if meter==6 else [0,3,6]):
                        n('pl',mid+12 if at else hi,at,1.9,.19)
            if pulse in ('dance','current','tide','meadow') and not ending:
                for at in ([0,3] if meter==6 else [0,3,6]):
                    n('skin',70,at,2,.30 if at==0 else .15)
                if pulse=='dance':n('ten',64,4,2.2,.15)
            if stride:
                # Low bowed ostinato, with breathing space every fourth bar.
                pattern=[0,1,3,4,6] if pulse=='march' else [0,1,2,3,4,5,6,7] if pulse=='siege' else [0,2,3,5]
                for at in pattern:
                    if at>=meter or ending and at>2:continue
                    accent=at in (0,3,6)
                    n('vcS',lo if accent or at==1 else mid,at,1.3,.69 if accent else .37)
                    if pulse!='march' or accent:
                        n('vaS',mid if accent else hi,at+.03,1.15,.47 if accent else .29)
                    if peak and (at%2 or accent):
                        n('vnS',hi if at%2 else mid+12,at+.07,1.4,.34)
                if bar%2==0 or pulse=='siege':n('bass',62 if peak else 63,0,6.6,.78)
                if not ending:
                    for at in ([0,3,6] if meter==8 else [0,3]):
                        n('frame',72,at,3,.69 if at==0 else .42)
                    if pulse=='siege' or bar%2==1:
                        for at in ([2,4,7] if meter==8 else [2,5]):
                            n('ten',65 if at==4 else 64,at,1.8,.44 if at==4 else .24)
                        if peak:n('sn',75,4,2,.18)
            if pulse=='heartbeat':
                n('bass',63,0,7,.56)
                if bar%2==0:n('frame',73,3,3,.38)
            if peak and bar in (0,4):n('sus',66 if bar else 67,0,11,.23)
            if color=='oath' and bar%2==0:n('bass',63,0,7,.54)
            if finish:
                n('hp',lo,0,8,.42)
                n('hp',mid,.17,7,.28)
            previous=chords[letter]
            t+=duration
    score.print_master(key,name)


def cue(key,*params):
    if key in sys.argv[2:] or len(sys.argv)==2:play(key,*params)


cue('title','The River Oath',78,8,{
 'A':('dbfcgBsd',"a'2d3ef2|e2dc3d|a2gfd2c|e4-2ga|b3ag2d|f2de2f|e4d2c|d6-"),
 'B':('BfCdgBcs',"f3ag2f|c2fa3g|e3gC2q|a4-2ed|g2ab3a|f2d2c2d|e2gf2e|d4e2-"),
 'C':('dcbFgAsd',"D4Ca2g|e2gc4-|d3fga2f|c4d2c|b'2d2g3f|e4x2a'|d3ed2a'|d6-")
}, [('A','vc',-1,'hollow','hearth',.89),('B','fl',0,'garden','meadow',.94),
    ('A','hn',-1,'oath','bells',1.12),('C','vln',0,'crest','glass',.95)])

cue('peace','First Smoke from the Chimneys',70,8,{
 'A':('fCbFgBcf',"a3gf2c|e4g2-|d3fd2c|a'3cd2f|g3ag2f|d4-fga|g3ec2d|f6-"),
 'B':('dFBCgfwf',"f4-a2g|c3df2e|d2b'4cd|e6-|g3fd2c|a'2cf4g|d3g2ed|c2f4-"),
 'C':('BfcdmFBf',"d2fa3b|C4a3g|e3gc2e|f4d3-|b3ag2d|f2a4-g|f3dc2b'|a'2c2f3-")
}, [('A','duet',0,'river','hearth',.86),('B','hp',0,'garden','glass',.83),
    ('C','solo',0,'garden','meadow',.97),('A','fl',0,'mist','bells',.85)])

cue('river','Salt on the Gunwales',58,6,{
 'A':('dgcdBfcD',"d2a3g|b3agf|e2cd2e|f3d2-|d2fg2a|C3a3|g2e2c|d4-"),
 'B':('bfgDgBcs',"b'2f3d|a2gc3|g2ba2g|e3d2-|b2ag2f|d3f2a|g2ed2c|e4-"),
 'C':('dFcBgdcD',"D3a2g|f2af3|e2gC2g|b4-d|g2ba2g|f2ad3|e2d2c|d5-")
}, [('A','vla',0,'hollow','tide',.76),('B','fl',0,'river','current',.91),
    ('C','vln',0,'crest','tide',.97),('A','vc',-1,'river','glass',.78),
    ('B','hp',0,'mist','current',.75)])

cue('road','Kestrels of Grey Hill',81,8,{
 'A':('dGcdGcus',"a'2d2f3g|q3ag2d|e2ge2dc|d5-ga|q2D3qa2|g3ec2g|a4f2d|e4-"),
 'B':('fGdceGcd',"c3fg2a|q4d3-|a3gf2d|e2cg4-|q3ag2e|d2g3ad|C3ge2d|d6-"),
 'C':('dcGeGcsd',"D3a2fg2|C4g2ed|q3Dq2a|g4-e2-|d2gq3D|C3ge2g|a2e3cd|d6-")
}, [('A','hn',-1,'river','meadow',.81),('B','ob',0,'garden','bells',.88),
    ('C','vln',0,'crest','march',1),('B','duet',0,'river','meadow',.76)])

cue('market','Walnut and Saffron',69,6,{
 'A':('fcdbgfCf',"c2fa2g|e3cd2|f2ed2a'|b'2d3f|g2fb2g|a3fc2|edc2eg|f4-"),
 'B':('BcfFgBcf',"d2fg2a|g2e2c|a3C2a|f2dc3|b'2dg2a|b2af2d|e2gc2d|f4-"),
 'C':('dgcfBcfw',"a2fd2e|g2b2a2|g2e2g2|C3a3|b2ag2f|e2gc3|f2ed2c|g3-")
}, [('A','hp',0,'river','dance',.78),('B','fl',0,'garden','dance',.91),
    ('C','vc',-1,'hollow','hearth',.85),('B','vln',0,'garden','current',.94),
    ('A','duet',0,'river','bells',.83)])

cue('vigil','The Last Watch',59,6,{
 'A':('DcbgoasD',"-2a3g|e4-c|d2fb'2-|g3fd2|d2b'3c|e2c3a'|d3e2-|d4-"),
 'B':('bgdFBgcD',"f3d2-|g3b2a|a3d2f|c4-|d2b'2cd|g4-f|e2g3e|d5-"),
 'C':('dahBgAup',"a3fe2|c4-|b'2h3g|f5-|d2gb2a|e4x2|d2a'2f'2|d4-")
}, [('A','hp',0,'solo','none',.76),('B','vc',-1,'glass','glass',.8),
    ('C','fl',0,'mist','none',.86),('A','vla',0,'hollow','glass',.74)])

cue('cloister','Ink and Leaded Glass',66,8,{
 'A':('gBfchBgD',"g4d2g|b4a2f|c3fa2g|e5-|g3b3a|f3d2b'|d2g2fd2c|d6-"),
 'B':('bghBgcFd',"d3fg2a|b3gf2d|h4-g2b|d5-|g2db3g|C4g2e|a2f3dc|d6-"),
 'C':('gdfBgBsd',"d3gb2D|a3fe2d|f4a2C|b5-|d2gf2ga|f3db'2d|e3de2c|d6-")
}, [('A','vla',0,'glass','bells',.74),('B','duet',0,'mist','none',.85),
    ('C','vln',0,'garden','glass',.96),('A','hp',0,'river','bells',.8)])

cue('war','Standards in the Rain',77,8,{
 'A':('pobgDhsd',"a'4d3-|f3d2a'|b'3d4-|g3d2b'|a'2d3e2f|g4-f2h|e3d2a'|d6-"),
 'B':('gdhBgmAs',"g3fd3-|a4d2-|b'2h3g2f|d5-|b3ag2d|f3g2d|e2x3a'|d4e3-"),
 'C':('dbFcgBAd',"d2a3fg2|b4a2f|c2fa2C|g4e2-|b'2d3g2f|d3b'4-|a'3xe2d|d6-")
}, [('A','hn',-1,'hollow','heartbeat',.79),('B','vla',0,'dusk','march',.84),
    ('C','vln',0,'iron','march',1.03),('A','vc',-1,'hollow','heartbeat',.82)])

cue('battle','Break the Ford',111,8,{
 'A':('dpBgdchs',"d3a'd2f2|a2gfd3-|b'2df3gf|g3d2b'|a'2df3ga|C3g2ed|h3gb3a|e4d3-"),
 'B':('dBcfghAd',"a2D3C2a|b3fd3-|g3C2ge|a3fc2a'|g2d3fgb|h3gb2g|e3x2a'|d6-"),
 'C':('hogBdgAs',"h4b'2h|f2d4-|d2g3bf2|d5-|a'2d2fa2g|b3gd2b'|x3ea3g|e3d3-"),
 'D':('pdhBgAsd',"D3af2d|a3D3Ca|b2gh2g2f|d3fb2a|g2b3ag2|e2xe3ga|d4e2d|d6-")
}, [('A','hn',-1,'iron','march',.91),('B','vln',0,'crest','siege',1),
    ('C','vc',-1,'dusk','heartbeat',.86),('A','hn',-1,'iron','siege',1.08),
    ('D','vln',0,'iron','march',1.04)])

cue('calamity','Grey Harvest',63,6,{
 'A':('dhoguAsd',"d3a'2-|h4g2|f2d3-|b'2g3f|d3-a'2|x2e3-|d2e3-|d5-"),
 'B':('ghBbgaAd',"b'3d2g|h4-f|d2f3d|b'4-|g3f2d|e2c3a'|x4e2|d5-"),
 'C':('bgDahAsd',"f3d3|b'4d2|e2a3g|e3c2-|b'2h2g2|e4x2|d2a'3-|d4-")
}, [('A','vc',-1,'hollow','none',.84),('B','ob',0,'mist','glass',.86),
    ('C','vla',0,'dusk','heartbeat',.91),('A','hp',0,'embers','none',.79)])

cue('victory','Banners over the Vale',85,8,{
 'A':('fBcfGwcF',"c2fa3g|b3af2d|e2gC3g|a4f3-|d2gq3a|g3d3c|g2e3dc|f6-"),
 'B':('dgBcfBcf',"a3D3Ca|b2gd3f|d2fa2b2a|g3e2dc|a'2cf3ga|b4f3g|C3ge2g|a2f4-"),
 'C':('bfcdgBcf',"f3db'2d|a2C3ag2|e2gC3D|a4f2-|b2gd3f|d3f3ag|e2gc3d|f6-")
}, [('A','hn',-1,'oath','bells',1),('B','vln',0,'crest','meadow',1.05),
    ('C','duet',0,'garden','hearth',.82)])

cue('defeat','A Banner Folded',56,6,{
 'A':('dcbFgAsd',"a3f2e|g3e2c|d4b'2|a'4-|b'2d3g|e4x2|d3a'2-|d5-"),
 'B':('gBfchgsD',"b'3d2f|d4b'2|c3f2a|g4e2|h3g2f|d2b'3-|e4a'2|d5-"),
 'C':('DbcogAsd',"f3e2d|b'3d2-|e3g2e|f2d3-|b'3g3|e3x2-|d2a'3-|d5-")
}, [('A','vc',-1,'river','glass',.82),('B','fl',0,'mist','none',.91),
    ('C','hp',0,'hollow','none',.81)])
