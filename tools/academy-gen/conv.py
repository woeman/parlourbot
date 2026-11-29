import json, glob
want={'fork':12,'pin':10,'skewer':10,'discovered':10,'backrank':12}
seen=set(); out={k:[] for k in want}
def board(fen):
    b={}
    for i,row in enumerate(fen.split()[0].split('/')):
        f=0
        for c in row:
            if c.isdigit(): f+=int(c)
            else: b[(f,7-i)]=c; f+=1
    return b
def caps(fen,line):
    b=board(fen); out=[]
    for u in line:
        a=(ord(u[0])-97,int(u[1])-1); t=(ord(u[2])-97,int(u[3])-1)
        pc=b.pop(a); cap = t in b
        if pc in 'pP' and a[0]!=t[0] and not cap: cap=True; b.pop((t[0],a[1]),None)
        if pc in 'kK' and abs(a[0]-t[0])==2:
            r=(7 if t[0]==6 else 0, a[1]); b[(5 if t[0]==6 else 3, a[1])]=b.pop(r)
        b[t]=(u[4].upper() if pc.isupper() else u[4]) if len(u)>4 else pc
        out.append(cap)
    return out
for f in sorted(glob.glob('/tmp/claude-0/-home-claude/971f7834-b58a-51f7-bfa3-3e919cadca17/scratchpad/academy/tactics-*.json')):
    d=json.load(open(f))
    for th,xs in d.items():
        for e in xs:
            if e['fen'] in seen or len(out[th])>=want[th]: continue
            line=e['line']
            if th!='backrank':
                c=caps(e['fen'],line)
                while len(line)>1 and not c[len(line)-1]: line=line[:-2]
                if len(line)<3: continue
                ours=[line[i][2:4] for i in range(2,len(line),2) if c[i]]
                if not any((' '+q) in e['text'] for q in ours): continue
            seen.add(e['fen']); out[th].append(dict(e,line=line))
lines=["/**\n * Tactic puzzles, generated offline (seeded random positions, motif classifier, full-width engine search; see\n * SOURCES.md). data.test.ts re-checks every one with the engine. `alts[i]`: other moves accepted for our (i+1)-th\n * follow-up. Back-rank entries are mates (the line is the solver's main line).\n */",
"import type { Theme } from '../motifs';",
"export interface TacticData { fen: string; line: string[]; alts: string[][]; theme: Theme; text: string }",
"export const TACTICS: TacticData[] = ["]
for th in want:
    for e in out[th]:
        line=e['line']; alts=e['alts']
        if th!='backrank':
            c=caps(e['fen'],line)
            while len(line)>1 and not c[len(line)-1]: line=line[:-2]
            if len(line)<3: continue
        lines.append("  { fen: %s, line: %s, alts: %s, theme: '%s', text: %s }," % (json.dumps(e['fen']).replace('"',"'"), json.dumps(line).replace('"',"'"), json.dumps(alts[:max(0,len(line)//2)]).replace('"',"'"), th, json.dumps(e['text'] if th!='backrank' else '')))
lines.append("];\n")
open('/home/claude/parlourbot/src/games/chess/academy/data/tactics.ts','w').write('\n'.join(lines))
print({k:len(v) for k,v in out.items()})
