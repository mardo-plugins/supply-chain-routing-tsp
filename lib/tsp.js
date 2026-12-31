export function finish(steps) {
  let result
  do { result = steps.next() } while (!result.done)
  return result.value
}

export function lengthOf({d}, path) {
  let total = 0
  for (let i = 1; i < path.length; i++) total += d[path[i-1]][path[i]]
  return total
}

export function prim({n, depot, d}) {
  const parent = new Int16Array(n).fill(-1)
  const used = new Uint8Array(n)
  const best = new Float64Array(n).fill(Infinity)
  best[depot] = 0
  const edges = [], children = Array.from({length:n}, () => [])
  let cost = 0
  for (let i = 0; i < n; i++) {
    let v = -1
    for (let j = 0; j < n; j++) if (!used[j] && (v < 0 || best[j] < best[v])) v = j
    used[v] = 1
    if (parent[v] >= 0) {
      edges.push([parent[v], v])
      children[parent[v]].push(v)
      cost += best[v]
    }
    for (let j = 0; j < n; j++) {
      // Every projected edge costs at most its directed tour arc.
      const w = Math.min(d[v][j], d[j][v])
      if (!used[j] && w < best[j]) { parent[j] = v; best[j] = w }
    }
  }
  const stack = [depot], path = []
  while (stack.length) {
    const v = stack.pop()
    path.push(v)
    for (let i = children[v].length - 1; i >= 0; i--) stack.push(children[v][i])
  }
  path.push(depot)
  return {cost, edges, path, tourCost: lengthOf({d}, path)}
}

export function nearestNeighbor(graph) {
  const {n, depot, d} = graph
  const seen = new Uint8Array(n), path = [depot]
  seen[depot] = 1
  for (let k = 1; k < n; k++) {
    const row = d[path[k-1]]
    let v = -1
    for (let j = 0; j < n; j++) if (!seen[j] && (v < 0 || row[j] < row[v])) v = j
    seen[v] = 1
    path.push(v)
  }
  path.push(depot)
  return {path, cost: lengthOf(graph, path)}
}

// dp[mask, j] ends at j after visiting exactly mask. The depot isn't a bit.
export function* heldKarpSteps(graph) {
  const {n, depot, d} = graph
  if (n > 15) throw new Error('Held–Karp supports up to 15 nodes')
  const m = n - 1
  if (!m) return {cost:0, path:[depot, depot]}
  const vertices = Array.from({length:n}, (_, i) => i).filter(i => i !== depot)
  const full = (1 << m) - 1
  const dp = new Float64Array((full+1)*m)
  const prev = new Int8Array(dp.length)
  for (let mask = 1; mask <= full; mask++) {
    for (let bits = mask; bits; bits &= bits-1) {
      const j = 31 - Math.clz32(bits & -bits)
      const rest = mask ^ (1 << j), v = vertices[j]
      const at = mask*m + j
      let minimum = rest ? Infinity : d[depot][v], predecessor = -1
      for (let candidates = rest; candidates; candidates &= candidates-1) {
        const k = 31 - Math.clz32(candidates & -candidates)
        const cost = dp[rest*m+k] + d[vertices[k]][v]
        if (cost < minimum) { minimum = cost; predecessor = k }
      }
      dp[at] = minimum
      prev[at] = predecessor
    }
    if ((mask & 255) === 0) yield
  }
  let cost = Infinity, j = -1
  for (let i = 0; i < m; i++) {
    const result = dp[full*m+i] + d[vertices[i]][depot]
    if (result < cost) { cost = result; j = i }
  }
  const path = [depot]
  for (let mask = full; mask;) {
    path.push(vertices[j])
    const old = j
    j = prev[mask*m+j]
    mask ^= 1 << old
  }
  path.push(depot)
  return {cost, path: path.reverse()}
}

export function heldKarp(graph) { return finish(heldKarpSteps(graph)) }

// Include the cost of reversing every internal arc in the asymmetric case.
// Extend each candidate by one arc, avoiding subtraction of two large
// prefixes when a costly reverse arc lies outside the candidate.
function* reversal(graph, path, epsilon) {
  const {d, symmetric} = graph
  const last = path.length - 2
  let best = -epsilon, start = -1, end
  for (let i = 1; i < last; i++) {
    const a = path[i-1], b = path[i]
    let internal = 0
    for (let j = i+1; j <= last; j++) {
      const c = path[j], e = path[j+1]
      if (!symmetric) internal += d[c][path[j-1]] - d[path[j-1]][c]
      const delta = d[a][c] + d[b][e] - d[a][b] - d[c][e] + internal
      if (delta < best) { best = delta; start = i; end = j }
    }
    if ((i & 31) === 0) yield
  }
  if (start < 0) return null
  return path.slice(0,start).concat(path.slice(start,end+1).reverse(), path.slice(end+1))
}

function* relocate({d}, path, epsilon) {
  const last = path.length - 2
  let best = -epsilon, start = -1, after, count
  for (let size = 1; size <= 3; size++) {
    for (let i = 1; i+size-1 <= last; i++) {
      const k = i+size-1
      const a = path[i-1], b = path[i], c = path[k], e = path[k+1]
      const remove = d[a][e] - d[a][b] - d[c][e]
      for (let j = 0; j <= last; j++) {
        if (j >= i-1 && j <= k) continue
        const u = path[j], v = path[j+1]
        const delta = remove + d[u][b] + d[c][v] - d[u][v]
        if (delta < best) { best = delta; start = i; after = j; count = size }
      }
      if ((i & 31) === 0) yield
    }
  }
  if (start < 0) return null
  const next = path.slice()
  const segment = next.splice(start, count)
  next.splice(after + 1 - (after > start ? count : 0), 0, ...segment)
  return next
}

export function* improveSteps(graph, initial, withOrOpt = true) {
  let path = initial.slice(), cost = lengthOf(graph, path)
  const initialCost = cost
  let reversals = 0, relocations = 0
  while (true) {
    // At the parser's limits all integer arc sums are exact in a double.
    const epsilon = graph.integerCosts ? 0 : 32 * Number.EPSILON * cost
    const reversed = yield* reversal(graph, path, epsilon)
    if (reversed && lengthOf(graph, reversed) < cost) {
      path = reversed
      reversals++
    } else if (withOrOpt) {
      const moved = yield* relocate(graph, path, epsilon)
      if (!moved || lengthOf(graph, moved) >= cost) break
      path = moved
      relocations++
    } else break
    cost = lengthOf(graph, path)
    yield
  }
  return {path, cost, initialCost, reversals, relocations}
}

export function twoOpt(graph, path) { return finish(improveSteps(graph, path, false)) }

export function* heuristicSteps(graph, mst = prim(graph)) {
  const nn = nearestNeighbor(graph)
  const useTree = mst.tourCost < nn.cost
  const result = yield* improveSteps(graph, useTree ? mst.path : nn.path)
  return {...result, seed: useTree ? 'MST preorder' : 'Nearest neighbor', nearestCost: nn.cost, treeCost: mst.tourCost}
}

export function optimizeTour(graph) { return finish(heuristicSteps(graph)) }
