"""
生成 docs/FUNCTION-SPEC.md（DeepConnect 功能说明）。

这份文档不直接手改：改的是本目录下的源文件，再用这个脚本生成。

源文件
  head.md          文档开头的“底层逻辑”，原样放在最前面
  0.txt … 5.txt    六个部分，依次是 Connectivity 底座、身份、商业、利益、合约、清结算

源文件里的四种行
  # 模块名 | 目的 | 输入 | 输出
  ## 子功能名 | 一句说明
  ### 分组名                      （可以没有；写在一组功能点的前面）
  - 功能名 :: 做什么 :: 目的 :: 标准 :: 联动      （五段都不能空）

联动里的引用
  [[功能名]]          指向一个功能点，生成时换成“编号 功能名”
  [[@子功能名的开头]]  指向一个子功能，开头必须只对得上一个

编号是生成时按先后自动排的，源文件里不写编号。
一个功能点被别的功能点引用、自己的联动里又没提到对方时，生成时自动补一句“另被 … 用到”。

用法（在哪个目录下运行都可以）
  python3 docs/function-spec/gen.py       只检查，输出条数、重名的功能名、找不到的引用
  python3 docs/function-spec/gen.py -w    检查通过后写入 docs/FUNCTION-SPEC.md

有重名或找不到的引用时不写入，并以失败退出。
"""
import os,re,sys
HERE=os.path.dirname(os.path.abspath(__file__))
TARGET=os.path.join(HERE,'..','FUNCTION-SPEC.md')
mods=[];items={};subs={};dups=[];allit=[]
for f in '012345':
    m=None;sub=None;grp=None
    for ln,l in enumerate(open(os.path.join(HERE,f+'.txt'),encoding='utf-8').read().split('\n'),1):
        if not l.strip(): continue
        if l.startswith('# '):
            p=[x.strip() for x in l[2:].split('|')]; assert len(p)==4,(f,ln)
            m={'n':int(f),'name':p[0],'goal':p[1],'inp':p[2],'out':p[3],'subs':[]}; mods.append(m)
        elif l.startswith('## '):
            p=[x.strip() for x in l[3:].split('|')]; assert len(p)==2,(f,ln)
            sub={'no':'%d.%d'%(m['n'],len(m['subs'])+1),'name':p[0],'desc':p[1],'items':[]}; m['subs'].append(sub); grp=None
            subs[p[0]]=sub['no']
        elif l.startswith('### '): grp=l[4:].strip()
        elif l.startswith('- '):
            p=[x.strip() for x in l[2:].split('::')]
            if len(p)!=5 or not all(p): sys.exit('字段不对 %s:%d %s'%(f,ln,l[:40]))
            no='%s.%d'%(sub['no'],len(sub['items'])+1)
            if p[0] in items: dups.append(p[0])
            items[p[0]]=no
            it={'no':no,'grp':grp,'f':p}; sub['items'].append(it); allit.append(it); grp=None
        else: sys.exit('看不懂 %s:%d %s'%(f,ln,l[:40]))
bad=[]
def link(t):
    def r(mo):
        k=mo.group(1)
        if k.startswith('@'):
            c=[n for n in subs if n.startswith(k[1:])]
            if len(c)!=1: bad.append(k); return k
            return '%s %s'%(subs[c[0]],c[0])
        if k not in items: bad.append(k); return k
        return '%s %s'%(items[k],k)
    return re.sub(r'\[\[([^\]]+)\]\]',r,t)
back={}
for it in allit:
    for k in set(re.findall(r'\[\[([^\]@][^\]]*)\]\]',it['f'][4])):
        if k in items and k!=it['f'][0]: back.setdefault(k,[]).append(it['f'][0])
key=lambda n:[int(x) for x in items[n].split('.')]
out=[open(os.path.join(HERE,'head.md'),encoding='utf-8').read().rstrip('\n')]
n=len(allit); lone=[]
for m in mods:
    out+=['','---','','# %d　%s'%(m['n'],m['name']),'','- **目的**：'+m['goal'],'- **输入**：'+m['inp'],'- **输出**：'+m['out']]
    for s in m['subs']:
        out+=['','## %s　%s'%(s['no'],s['name']),'',link(s['desc'])]
        for it in s['items']:
            a,b,c,d,e=it['f']
            own=set(re.findall(r'\[\[([^\]]+)\]\]',e))
            more=sorted([x for x in set(back.get(a,[])) if x not in own],key=key)
            t=link(e)
            if more: t=t.rstrip('。')+'。另被 '+'、'.join('%s %s'%(items[x],x) for x in more)+' 用到。'
            if not back.get(a) : lone.append(a)
            if it['grp']: out+=['','### '+it['grp']]
            out+=['','**%s　%s**'%(it['no'],a),'','- 做什么：'+b,'- 目的：'+c,'- 标准：'+d,'- 联动：'+t]
print('子功能',len(subs),'功能点',n,'重名',dups,'找不到的引用',sorted(set(bad)),'没被任何功能提到的',len(lone))
if '-w' in sys.argv:
    if dups or bad: sys.exit('有重名或找不到的引用，没有写入')
    open(TARGET,'w',encoding='utf-8',newline='\n').write('\n'.join(out)+'\n'); print('已写入')
