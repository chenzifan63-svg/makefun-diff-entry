/*
 * Integer-token forward Myers. The frontier records the furthest old-text
 * cursor. Each row of cursors is retained so backtracking can reconstruct
 * the exact deletion-first tie break without path objects in the hot loop.
 */

function split(text) {
  const lines = text.split('\n');
  const bare = lines[lines.length - 1] !== '';
  if (!bare) lines.pop();
  return { lines, bare };
}

function numberLines(lines, first, end, bare, bareId, sentinel, ids) {
  const a = new Int32Array(end - first + 1);
  const stop = bare && end === lines.length ? end - 1 : end;
  for (let i = first; i < stop; i++) {
    const line = lines[i];
    let id = ids.get(line);
    if (id === undefined) {
      id = ids.size + 1;
      ids.set(line, id);
    }
    a[i - first] = id;
  }
  if (stop !== end) a[stop - first] = bareId;
  a[end - first] = sentinel;
  return a;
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

function addLines(out, tag, lines, bare, begin, end) {
  for (let i = begin; i < end; i++) {
    out.push(tag + lines[i] + (bare && i === lines.length - 1 ? '\n%\n' : '\n'));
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
    const ids = new Map();
    const aa = numberLines(a, p, ae, ab, -1, -3, ids);
    const ba = numberLines(b, p, be, bb, ab && a[n-1] === b[m-1] ? -1 : -2, -4, ids);
    const found = search(aa, ba);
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
