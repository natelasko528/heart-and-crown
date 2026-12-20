"""Render the original field score offline. See README.md for the source library."""
from pathlib import Path
from functools import lru_cache
import json, math, random, subprocess, sys, warnings
import numpy as np
from scipy.io import wavfile
from scipy import signal

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RATE = 32000
LIB = Path(sys.argv[1])
bank = json.loads((HERE / 'samples.json').read_text())
drums = {'frame', 'skin', 'bass', 'sn', 'ten', 'sus'}
short = drums | {'gl', 'hp', 'vcS', 'vaS', 'vnS', 'pl'}
# Front desks to the left, lower strings to the right. Keep bass near center.
pan = dict(vln=-.32, solo=-.18, vla=.16, vc=.26, db=.06, hp=-.28, fl=-.1, ob=.12,
           hn=.23, gl=.32, frame=-.12, ten=.17, sn=-.2, vaS=.18, vcS=.26, vnS=-.35, pl=-.24)


@lru_cache(160)
def source(filename):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', wavfile.WavFileWarning)
        rate, x = wavfile.read(LIB / filename)
    x = x.astype(np.float32)
    if x.ndim == 1:
        x = np.repeat(x[:, None], 2, axis=1)
    x = signal.sosfilt(signal.butter(2, 32, 'highpass', fs=rate, output='sos'), x, axis=0).astype(np.float32)
    # Align natural attacks, preserving the bow and breath leading into the sound.
    peak = np.max(abs(x))
    first = np.argmax(np.max(abs(x), axis=1) > peak * .028)
    x = x[max(0, first - int(.018*rate)):]
    size = rate // 16
    rms = np.sqrt(np.mean(x[:len(x)//size*size].reshape(-1, size*2)**2, axis=1))
    x /= max(np.quantile(rms,.94), rms.max()*.52, peak*.06)
    return rate, x


def envelope(n, knots):
    return np.interp(np.arange(n, dtype=np.float32), [t*n for t,v in knots],
                     [v for t,v in knots]).astype(np.float32)[:,None]


class Hall:
    def __init__(self, name, length):
        self.rand = random.Random('hearth.'+name)
        self.room = np.zeros((int((length+4.1)*RATE),2), np.float32)
        self.dry = np.zeros_like(self.room)
        self.count = 0

    def play(self, instrument, pitch, start, duration, strength, bright=False):
        if strength<=0 or duration<=0:
            return
        rand = self.rand
        # No one-shot instruments are repeated to fill a long note.
        options = bank[instrument]
        dyn = 2 if bright else 1
        def cost(v):
            m, layer, _ = v
            return abs(m-pitch) + (layer!=dyn)*.65 + rand.uniform(0,.35)
        base, _, filename = min(options,key=cost)
        rate, src = source(filename)
        ratio = rate/RATE * 2**((pitch-base + rand.uniform(-.034,.034))/12)
        hit = instrument in short
        shift = -.02 if hit else -.105
        first = int(RATE*(.27 + start + shift + rand.uniform(-.016,.016)))
        tail = .22 if hit else min(.57, .18 + duration*.17)
        n = min(int(RATE*(duration+tail)), int((len(src)-2)/ratio),len(self.dry)-first)
        if n<100: return
        index = np.arange(n,dtype=np.float32)*ratio
        i = index.astype(np.int32)
        x = src[i]+(src[i+1]-src[i])*(index-i).astype(np.float32)[:,None]
        if hit:
            env = [(0,0),(.002,1),(.69,1),(1,0)]
        else:
            attack = min(.27, RATE*.20/n)
            release = min(.32,RATE*tail/n)
            env = [(0,0),(attack*.38,.41),(attack,.79),(.44,1),(.65,.96),
                   (1-release,.79),(1-release*.38,.24),(1,0)]
        gain = strength * rand.uniform(.90,1.08)
        pos = pan.get(instrument,0) + rand.uniform(-.055,.055)
        mono = x.mean(axis=1,keepdims=True)
        x = (.56*x+.44*mono)*envelope(n,env)*gain
        x[:,0] *= math.sqrt(1-pos)
        x[:,1] *= math.sqrt(1+pos)
        self.dry[first:first+n] += x
        self.room[first:first+n] += x*(.36 if instrument in ('db','bass','vcS') else .74 if hit else 1)
        self.count += 1

    def print_master(self, key, name):
        # Decorrelated late field with discrete early reflections and faster HF decay.
        mix = self.dry
        for c in [0,1]:
            randoms = np.random.default_rng(764+c)
            t = np.arange(int(RATE*3.2))/RATE
            ir = randoms.normal(size=len(t))*np.exp(-t*2.65)*(1-np.exp(-t*22))
            ir[:int(RATE*.026)]=0
            ir *= .58 / np.linalg.norm(ir)
            for delay,gain in [(.032,.18),(.049,-.108),(.067,.129),(.082,.093),(.125,.075)]:
                ir[int(RATE*(delay+c*.0043))]+=gain
            wet = .66*self.room[:,c]+.34*self.room[:,1-c]
            response = signal.oaconvolve(wet,ir.astype(np.float32))[:len(mix)]
            mix[:,c] += signal.sosfilt(signal.butter(2,5200,fs=RATE,output='sos'),response)
        mix = signal.sosfilt(signal.butter(2,36,'highpass',fs=RATE,output='sos'),mix,axis=0)
        mix = signal.sosfilt(signal.butter(2,11900,fs=RATE,output='sos'),mix,axis=0)
        mix[-RATE*3:] *= np.linspace(1,0,RATE*3)[:,None]**1.4
        # Gentle channel-linked saturation on peaks before a measured two-pass master.
        rms = np.sqrt(np.mean(mix**2))
        mix = (.91*np.tanh(mix/(rms*6.8))).astype('<f4')
        dest=ROOT/'public/assets/music'/(key+'.mp3')
        common=['ffmpeg','-hide_banner','-nostats','-threads','1','-f','f32le','-ar',str(RATE),'-ac','2','-i','-','-af']
        target='loudnorm=I=-18:LRA=11:TP=-2.4'
        def encode(flags):
            p=subprocess.run(common+flags,input=mix.tobytes(),stderr=subprocess.PIPE)
            if p.returncode: raise RuntimeError(p.stderr.decode()[-1600:])
            return p.stderr.decode()
        stats = encode([target+':print_format=json','-f','null','-'])
        data=json.loads(stats[stats.rindex('{'):stats.rindex('}')+1])
        args=''.join(':measured_'+k+'='+data['input_'+k] for k in ['i','lra','tp','thresh'])
        encode([target+args+':offset='+data['target_offset']+':linear=true','-ar',str(RATE),
                '-codec:a','libmp3lame','-b:a','128k','-metadata','title='+name,'-metadata',
                'album=Hearth & Crown · The River Oath','-metadata','artist=Hearth & Crown','-y',str(dest)])
        print(key,name,'%.1fs'%(len(mix)/RATE),self.count,'notes',dest.stat().st_size,flush=True)
