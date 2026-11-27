/*
 * Exact forward Myers with integer tokens. The frontier records the furthest old-text
 * cursor. Each row of cursors is retained so backtracking can reconstruct
 * the exact deletion-first tie break without path objects in the hot loop.
 */

function split(text) {
  const lines = text.split('\n');
  const bare = lines[lines.length - 1] !== '';
  if (!bare) lines.pop(); else lines[lines.length-1] += "\n";
  return { lines, bare };
}

/** Flat row history; padding handles the unavailable parent on either edge. */
function search(a,b,ax,by,ae,be,arena,moves,limit=ae-ax+be-by) {
  const n=ae-ax,m=be-by,kGoal=n-m;
  const aEnd=a[ae],bEnd=b[be];
  a[ae]=-1;b[be]=-2;
  const leftAdjust=Math.ceil((kGoal-limit)/2),rightCap=Math.floor((kGoal+limit)/2);
  const absGoal=Math.abs(kGoal);
  let t=arena.data,prev=1,end=3;
  t[0]=-1;t[1]=0;t[2]=-1;
  for(let d=1;d<=limit;d++){
    const row=end+1;
    end=row+d+2;
    if(end>t.length){ const q=new Int32Array(t.length*2);q.set(t);t=arena.data=q; }
    // A shortest script cannot take more than `limit` edits. Ignore diagonals
    // too far from the destination to finish within that legal upper bound.
    const lo=Math.max(0,d+leftAdjust), hi=Math.min(d,rightCap);
    t[row+lo-1]=-1;t[row+hi+1]=-1;
    for(let j=lo,k=2*lo-d;j<=hi;j++,k+=2){
      const l=t[prev+j-1],r=t[prev+j];
      const del=l>=0&&l<n?l+1:-1, ins=r>=0&&r-k<=m?r:-1;
      let x=del>=ins?del:ins;
      if(x>=0){
        let y=x-k;
        while(a[ax+x]===b[by+y]){x++;y++;}
      }
      t[row+j]=x;
    }
    if(d>=absGoal&&((d+kGoal)&1)===0&&t[row+(d+kGoal)/2]===n){
      let x=n,y=m,pos=moves.length+d; moves.length=pos;
      for(let e=d;e>0;e--){
        const k=x-y,j=(e+k)/2,l=t[prev+j-1],r=t[prev+j];
        const del=l>=0&&l<n?l+1:-1,ins=r>=0&&r-k<=m?r:-1;
        if(del>=ins){x=l;y=del-k;moves[--pos]=2*(ax+x)+1;}
        else{x=r;y=r-k-1;moves[--pos]=2*(ax+x);}
        prev-=e+1;
      }
      a[ae]=aEnd;b[be]=bEnd;
      return;
    }
    prev=row;
  }
  throw new Error('Unreachable diff endpoint');
}

// An anchor candidate list is an increasing chain of lines which occur exactly
// once in each text. An optimal alignment that skips a whole interval of those
// anchors must delete AND insert each skipped line. Compare this lower bound
// against a concrete, feasible edit path through the chain. Wherever EVERY
// interval covering an anchor loses, all minimal paths must go through it.
function sketch(line) {
  const n=line.length;
  // Cheap, lossy fingerprint for a lookup key. A collision only requires
  // probing further; exact string equality decides whether lines share IDs.
  let h=n;
  if(n>0){
    h=Math.imul(h^line.charCodeAt(n>>>2), 0x9e3779b1);
    h=Math.imul(h^line.charCodeAt(n>>>1), 0x85ebca77);
    h=Math.imul(h^line.charCodeAt((n*3)>>>2), 0xc2b2ae3d);
    h=Math.imul(h^line.charCodeAt(n-1), 0x27d4eb2d);
  }
  return h^(h>>>16);
}
function mapTokens(a,b,base,n,m,ax,by,oa,ob) {
  const ids=new Map();
  ax.fill(0);by.fill(0);oa.fill(0);ob.fill(0);
  for(let i=0;i<n;i++){
    const line=a[base+i],old=ids.get(line);
    if(old===undefined){ids.set(line,i+1); ax[i]=i+1; oa[i+1]=i+1;}
    else {ax[i]=old;oa[old]=-1;}
  }
  for(let i=0;i<m;i++){
    const id=ids.get(b[base+i])??0;
    by[i]=id;
    if(id>0&&oa[id]>0)ob[id]=ob[id]===0?i+1:-1;
  }
  return {ax,by,oa,ob};
}
function tokens(a,b,base,ae,be) {
  const n=ae-base,m=be-base;
  let cap=16;
  while(cap<n*2)cap*=2;
  const index=new Int32Array(cap), key=new Int32Array(n+1), mask=cap-1;
  const ax=new Int32Array(n+1),by=new Int32Array(m+1);
  const oa=new Int32Array(n+1),ob=new Int32Array(n+1);
  let probes=0;
  for(let i=0;i<n;i++){
    const line=a[base+i],h=sketch(line);
    let p=h&mask,id;
    while((id=index[p])!==0 && (key[id]!==h||a[base+id-1]!==line)){
      if(++probes>4*(n+m))return mapTokens(a,b,base,n,m,ax,by,oa,ob);
      p=(p+1)&mask;
    }
    if(!id){id=i+1;index[p]=id;key[id]=h;oa[id]=i+1;}
    else oa[id]=-1;
    ax[i]=id;
  }
  // Consecutive equal runs can reuse the old token without hashing anew.
  // When the prediction is wrong we look up the full string normally.
  let next=0;
  for(let i=0;i<m;i++){
    const line=b[base+i];
    let id;
    if(next<n && line===a[base+next]){
      id=ax[next++];
    }else{
      const h=sketch(line);
      let p=h&mask;
      while((id=index[p])!==0 && (key[id]!==h||a[base+id-1]!==line)){
        if(++probes>4*(n+m))return mapTokens(a,b,base,n,m,ax,by,oa,ob);
        p=(p+1)&mask;
      }
      if(id>0&&oa[id]>0)next=id;
    }
    by[i]=id;
    if(id>0&&oa[id]>0)ob[id]=ob[id]===0?i+1:-1;
  }
  return {ax,by,oa,ob};
}
function partitionRaw(a,b,base,ae,be) {
  const n=ae-base,m=be-base;
  const {ax,by,oa,ob}=tokens(a,b,base,ae,be);
  const arena={data:new Int32Array(4096)},patches=[];
  const fallback=()=>{
    let pos=0;
    while(pos<m&&by[pos]===0)pos++;
    if(pos===m){
      // No line can be matched. The sole patch hunk contains all deletions
      // and insertions independent of their interleaving in the edit script.
      for(let j=0;j<m;j++)patches.push(0);
      for(let j=0;j<n;j++)patches.push(2*j+1);
    }else search(ax,by,0,0,n,m,arena,patches);
    return patches;
  };
  if(Math.min(n,m)<32 || n+m<200) return fallback();
  const tail=new Int32Array(n),prev=new Int32Array(n);
  let size=0;
  for(let i=0;i<n;i++){
    const id=ax[i],y=ob[id];
    if(y<=0 || oa[id]!==i+1)continue;
    let k=size;
    if(size && ob[ax[tail[size-1]]]>=y){
      let lo=0,hi=size;
      while(lo<hi){const mid=(lo+hi)>>>1; if(ob[ax[tail[mid]]]<y)lo=mid+1; else hi=mid;}
      k=lo;
    }
    prev[i]=k?tail[k-1]:-1;
    tail[k]=i;if(k===size)size++;
  }
  if(size<8) return fallback();
  const anchor=new Int32Array(size);
  let s=tail[size-1];
  for(let i=size-1;i>=0;i--){anchor[i]=s;s=prev[s];}
  // B[k] = sum(gap edit upper bounds through anchor k) - 2*(k+1).
  // An interval bounded by matched anchors j,k and containing i strictly
  // can omit its anchors only if B[k]-B[j]+2 >= 0. Include virtual ends.
  const sums=new Int32Array(size+1), maxAfter=new Int32Array(size+1);
  let lastx=0,lasty=0,total=0;
  for(let i=0;i<=size;i++){
    const x=i===size?n:anchor[i], y=i===size?m:ob[ax[x]]-1;
    let l=lastx,r=lasty,h=x,j=y;
    while(l<h && r<j && ax[l]===by[r]){l++;r++;}
    while(l<h && r<j && ax[h-1]===by[j-1]){h--;j--;}
    total+=(h-l)+(j-r)-2;
    sums[i]=total;lastx=x+1;lasty=y+1;
  }
  maxAfter[size]=sums[size];
  for(let i=size-1;i>=0;i--)maxAfter[i]=Math.max(sums[i],maxAfter[i+1]);
  let x0=0,y0=0, min=0,iprev=-1;
  function segment(x1,y1,i) {
    while(x0<x1&&y0<y1&&ax[x0]===by[y0]){x0++;y0++;}
    if(x0===x1){for(let y=y0;y<y1;y++)patches.push(2*x0);}
    else if(y0===y1){for(let x=x0;x<x1;x++)patches.push(2*x+1);}
    else search(ax,by,x0,y0,x1,y1,arena,patches,sums[i]-(iprev===-1?0:sums[iprev])+2*(i-iprev));
    x0=x1+1;y0=y1+1;iprev=i;
  }
  for(let i=0;i<size;i++){
    const x=anchor[i],y=ob[ax[x]]-1;
    if(maxAfter[i+1]-min+2<0 && x-x0>=32)segment(x,y,i);
    if(sums[i]<min)min=sums[i];
  }
  segment(n,m,size);
  return patches;
}
function addLines(out, tag, lines, bare, begin, end) {
  for (let i = begin; i < end; i++) {
    out.push(tag + lines[i] + (bare && i === lines.length - 1 ? '%\n' : '\n'));
  }
}

export function run(input) {
  if (!input || typeof input.old !== 'string' || typeof input.new !== 'string') throw new TypeError('Expected two strings');
  const { lines: a, bare: ab } = split(input.old);
  const { lines: b, bare: bb } = split(input.new);
  const n = a.length, m = b.length;
  let p = 0, ae = n, be = m;
  for (; p < n && p < m && a[p] === b[p]; p++) {
    if ((ab && p === n - 1) !== (bb && p === m - 1)) break;
  }
  if (p < n && p < m && ab === bb && a[n-1] === b[m-1]) {
    ae--; be--;
    while (ae > p && be > p && a[ae-1] === b[be-1]) { ae--; be--; }
  }
  const moves = [];
  if (ae === p || be === p) {
    for (let i = p; i < ae; i++) moves.push(2*(i-p)+1);
    for (let i = p; i < be; i++) moves.push(0);
  } else {
    const found=partitionRaw(a,b,p,ae,be);
    for (const move of found) moves.push(move);
  }

  const changes = [];
  let deleted = 0, inserted = 0;
  let prev = null;
  for (let j=0;j<moves.length;j++) {
    const code=moves[j],kind=code&1;
    const o=(code >>> 1)+p, i=o+inserted-deleted;
    if (!prev || prev[0] + prev[2] !== o || prev[1] + prev[3] !== i) {
      prev = [o, i, 0, 0];
      changes.push(prev);
    }
    if (kind) { prev[2]++; deleted++; }
    else { prev[3]++; inserted++; }
  }

  const out = [];
  let hunks = 0;
  for (let head = 0; head < changes.length;) {
    let tail = head + 1;
    for (; tail < changes.length; tail++) {
      const last = changes[tail - 1];
      if (changes[tail][0] - (last[0] + last[2]) > 6) break;
    }
    hunks++;
    const first = changes[head], last = changes[tail - 1];
    const before = Math.min(3, first[0]);
    const after = Math.min(3, n - last[0] - last[2]);
    const oldStart = first[0] - before, newStart = first[1] - before;
    const oldEnd = last[0] + last[2] + after, newEnd = last[1] + last[3] + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (let i = head; i < tail; i++) {
      const [o, p, del, ins] = changes[i];
      addLines(out, '=', a, ab, at, o);
      addLines(out, '-', a, ab, o, o + del);
      addLines(out, '+', b, bb, p, p + ins);
      at = o + del;
    }
    addLines(out, '=', a, ab, at, oldEnd);
    head = tail;
  }
  return `makefun-diff/1 old=${n} new=${m} hunks=${hunks} deleted=${deleted} inserted=${inserted}\n` + out.join('');
}
