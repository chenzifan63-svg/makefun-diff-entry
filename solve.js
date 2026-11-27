/*
 * Exact forward Myers with line or integer tokens. The frontier records the furthest old-text
 * cursor. Each row of cursors is retained so backtracking can reconstruct
 * the exact deletion-first tie break without path objects in the hot loop.
 */

function split(text) {
  const lines = text.split('\n');
  const bare = lines[lines.length - 1] !== '';
  if (!bare) lines.pop(); else lines[lines.length-1] += "\n";
  return { lines, bare };
}

function search(a, b) {
  const n = a.length - 1, m = b.length - 1;
  let prev = Int32Array.of(0);
  const trace = [prev]; // the common prefix has already been removed
  for (let d = 1; d <= n + m; d++) {
    const row = new Int32Array(d + 1);

    // The left edge has only an insertion parent. The distinct end
    // sentinels ensure that every common run terminates before an overrun.
    let x = prev[0];
    if (x >= 0 && x + d <= m) {
      let y = x + d;
      while (a[x] === b[y]) { x++; y++; }
      if (x === n && y === m) return traceback(trace, d, x, y);
    } else x = -1;
    row[0] = x;

    for (let j = 1, k = 2 - d; j < d; j++, k += 2) {
      const l = prev[j - 1];
      const r = prev[j];
      const del = l >= 0 && l < n ? l + 1 : -1;
      const ins = r >= 0 && r - k <= m ? r : -1;
      x = del >= ins ? del : ins;
      if (x >= 0) {
        let y = x - k;
        while (a[x] === b[y]) { x++; y++; }
        if (x === n && y === m) return traceback(trace, d, x, y);
      }
      row[j] = x;
    }

    // The right edge has only a deletion parent.
    x = prev[d - 1];
    if (x >= 0 && x < n) {
      x++;
      let y = x - d;
      while (a[x] === b[y]) { x++; y++; }
      if (x === n && y === m) return traceback(trace, d, x, y);
    } else x = -1;
    row[d] = x;
    trace.push(row);
    prev = row;
  }
  throw new Error('Unreachable diff endpoint');
}

function traceback(trace, d, n, m) {
  let x = n, y = m;
  const moves = new Array(d);
  for (let t = d; t > 0; t--) {
    const k = x - y, j = (k + t) / 2;
    const row = trace[t - 1];
    const dx = j > 0 ? row[j - 1] : -1;
    const ix = j < t ? row[j] : -1;
    const del = dx >= 0 && dx < n ? dx + 1 : -1;
    const ins = ix >= 0 && ix - k <= m ? ix : -1;
    if (del >= ins) {
      const yy = del - k;
      moves[t - 1] = [dx, yy, 1];
      x = dx;
      y = yy;
    } else {
      const yy = ins - k - 1;
      moves[t - 1] = [ins, yy, 0];
      x = ins;
      y = yy;
    }
  }
  return moves;
}

// An anchor candidate list is an increasing chain of lines which occur exactly
// once in each text. An optimal alignment that skips a whole interval of those
// anchors must delete AND insert each skipped line. Compare this lower bound
// against a concrete, feasible edit path through the chain. Wherever EVERY
// interval covering an anchor loses, all minimal paths must go through it.
function sketch(line) {
  const n=line.length;
  // Deliberately a lossy cheap sketch: hash collisions ELIMINATE possible
  // anchors, never identify two lines. Every selected pair is checked for
  // exact string equality and ambiguous regions are solved by exact Myers.
  let h=n;
  if(n>0){
    h=Math.imul(h^line.charCodeAt(n>>>2), 0x9e3779b1);
    h=Math.imul(h^line.charCodeAt(n>>>1), 0x85ebca77);
    h=Math.imul(h^line.charCodeAt((n*3)>>>2), 0xc2b2ae3d);
    h=Math.imul(h^line.charCodeAt(n-1), 0x27d4eb2d);
  }
  return h^(h>>>16);
}
function partitionRaw(a,b,base,ae,be) {
  const n=ae-base,m=be-base;
  const fallback=()=>{
    const map=new Map();
    function numbered(v,len,stop){let av=new Int32Array(len+1);for(let i=0;i<len;i++){let w=v[base+i];let id=map.get(w);if(id===undefined)map.set(w,id=map.size+1);av[i]=id;}av[len]=stop;return av;}
    return search(numbered(a,n,-3),numbered(b,m,-4));
  }
  if(Math.min(n,m)<32 || n+m<200) return fallback();
  let cap=256; while(cap < Math.max(n,m)*3 && cap<2097152)cap*=2;
  const mask=cap-1,oa=new Int32Array(cap),ob=new Int32Array(cap);
  const hvals=new Int32Array(n);
  for(let i=0;i<n;i++){const t=sketch(a[base+i])&mask;hvals[i]=t;oa[t]=oa[t]===0?i+1:-1;}
  for(let i=0;i<m;i++){const t=sketch(b[base+i])&mask;if(oa[t]>0)ob[t]=ob[t]===0?i+1:-1;}
  const tail=new Int32Array(n),prev=new Int32Array(n);
  let size=0;
  for(let i=0;i<n;i++){
    const id=hvals[i],y=ob[id];
    if(y<=0 || oa[id]!==i+1 || a[base+i]!==b[base+y-1])continue;
    let k=size;
    if(size && ob[hvals[tail[size-1]]]>=y){
      let lo=0,hi=size;
      while(lo<hi){const mid=(lo+hi)>>>1; if(ob[hvals[tail[mid]]]<y)lo=mid+1; else hi=mid;}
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
    const x=i===size?n:anchor[i], y=i===size?m:ob[hvals[x]]-1;
    let l=lastx,r=lasty,h=x,j=y;
    while(l<h && r<j && a[l+base]===b[r+base]){l++;r++;}
    while(l<h && r<j && a[h-1+base]===b[j-1+base]){h--;j--;}
    total+=(h-l)+(j-r)-2;
    sums[i]=total;lastx=x+1;lasty=y+1;
  }
  maxAfter[size]=sums[size];
  for(let i=size-1;i>=0;i--)maxAfter[i]=Math.max(sums[i],maxAfter[i+1]);
  const patches=[];
  let x0=0,y0=0, min=0;
  function segment(x1,y1) {
    while(x0<x1&&y0<y1&&a[x0+base]===b[y0+base]){x0++;y0++;}
    if(x0===x1){for(let y=y0;y<y1;y++)patches.push([x0,y,0]);}
    else if(y0===y1){for(let x=x0;x<x1;x++)patches.push([x,y0,1]);}
    else {
      const aa=a.slice(base+x0,base+x1+1),bb=b.slice(base+y0,base+y1+1);
      aa[x1-x0]=-3;bb[y1-y0]=-4;
      const p=search(aa,bb);
      for(let i=0;i<p.length;i++){p[i][0]+=x0;p[i][1]+=y0;patches.push(p[i]);}
    }
    x0=x1+1;y0=y1+1;
  }
  for(let i=0;i<size;i++){
    const x=anchor[i],y=ob[hvals[x]]-1;
    if(maxAfter[i+1]-min+2<0 && x-x0>=40)segment(x,y);
    if(sums[i]<min)min=sums[i];
  }
  segment(n,m);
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
    for (let i = p; i < ae; i++) moves.push([i - p, 0, 1]);
    for (let i = p; i < be; i++) moves.push([0, i - p, 0]);
  } else {
    const found=partitionRaw(a,b,p,ae,be);
    for (const move of found) moves.push(move);
  }

  const changes = [];
  let deleted = 0, inserted = 0;
  let prev = null;
  for (const [x, y, kind] of moves) {
    const o = x + p, i = y + p;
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
