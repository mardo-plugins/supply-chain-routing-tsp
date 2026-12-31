import { improveSteps, finish } from './tsp.js'
import { validateCapacity } from './input.js'

// Express all loads in the same decimal unit. This keeps 0.1 + 0.2 at
// exactly 0.3 and detects a tiny extra delivery on an already full truck.
function loadUnits(nodes, capacity) {
  const demands = nodes.map(node => node.demand)
  if (Number.isInteger(capacity) && demands.every(Number.isInteger)) {
    // 200 × 10¹² is still below Number.MAX_SAFE_INTEGER.
    return {limit:capacity, units:demands, toLoad:value => value}
  }
  const parts = [capacity, ...demands].map(value => {
    const [mantissa, exponent = 0] = String(value).split('e')
    const [whole, fraction = ''] = mantissa.split('.')
    return {digits:BigInt(whole + fraction), power:Number(exponent) - fraction.length}
  })
  const power = Math.min(...parts.map(part => part.power))
  const [limit, ...units] = parts.map(part => part.digits * 10n ** BigInt(part.power - power))
  return {limit, units, toLoad:value => Number(String(value) + 'e' + power)}
}

export function* savingsSteps(graph) {
  const {n, d, nodes, depot, capacity, symmetric} = graph
  validateCapacity(graph)
  const {limit, units, toLoad} = loadUnits(nodes, capacity)
  const owner = new Array(n)
  const savings = []
  for (let i = 0; i < n; i++) {
    if (i === depot) continue
    owner[i] = {load: units[i], stops: [i]}
    for (let j = symmetric ? i+1 : 0; j < n; j++) {
      if (j === i || j === depot) continue
      const gain = d[i][depot] + d[depot][j] - d[i][j]
      if (gain >= 0) savings.push({i, j, gain})
    }
    if ((i & 15) === 0) yield
  }
  yield
  savings.sort((a,b) => b.gain - a.gain || a.i - b.i || a.j - b.j)
  yield
  for (let k = 0; k < savings.length; k++) {
    if ((k & 511) === 0) yield
    const {i, j} = savings[k]
    const a = owner[i], b = owner[j]
    if (a === b || a.load + b.load > limit) continue
    // Join tail i to head j. A path may be flipped freely only on symmetric data.
    let left = a.stops, right = b.stops
    if (left[left.length-1] !== i) {
      if (!symmetric || left[0] !== i) continue
      left = left.slice().reverse()
    }
    if (right[0] !== j) {
      if (!symmetric || right[right.length-1] !== j) continue
      right = right.slice().reverse()
    }
    const combined = {load:a.load + b.load, stops:left.concat(right)}
    for (const v of combined.stops) owner[v] = combined
  }
  const routes = [], seen = new Set([depot])
  let cost = 0
  for (const route of new Set(owner)) {
    if (!route) continue
    const initial = [depot, ...route.stops, depot]
    const tour = yield* improveSteps(graph, initial, false)
    let load = units[depot]
    for (const v of tour.path.slice(1,-1)) {
      if (seen.has(v)) throw new Error('Repeated customer')
      seen.add(v)
      load += units[v]
    }
    if (load !== route.load || load > limit) throw new Error('Invalid route load')
    cost += tour.cost
    routes.push({...tour, load:toLoad(load)})
  }
  if (seen.size !== n) throw new Error('Incomplete customer coverage')
  return {cost, routes}
}

export function clarkeWright(graph) { return finish(savingsSteps(graph)) }
