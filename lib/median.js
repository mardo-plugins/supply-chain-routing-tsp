import { finish } from './tsp.js'

// Cost of serving a customer is measured from facility to customer.
function assign({n, d}, weights, facilities) {
  const nearest = [], second = [], assignment = []
  let cost = 0
  for (let i = 0; i < n; i++) {
    let a = Infinity, b = Infinity, owner
    for (const site of facilities) {
      const value = d[site][i]
      // Co-located sites should serve themselves even when distances tie.
      if (value < a || (value === a && site === i)) { b = a; a = value; owner = site }
      else if (value < b) b = value
    }
    nearest.push(a)
    second.push(b)
    assignment.push(owner)
    cost += weights[i] * a
  }
  return {cost, nearest, second, assignment}
}

function* enumerate(graph, weights) {
  const {n, p} = graph
  const sites = Array.from({length:p}, (_, i) => i)
  let cost = Infinity, facilities, checked = 0
  while (true) {
    const current = assign(graph, weights, sites).cost
    if (current < cost) { cost = current; facilities = sites.slice() }
    let j = p-1
    while (j >= 0 && sites[j] === n-p+j) j--
    if (j < 0) return facilities
    sites[j]++
    for (let k = j+1; k < p; k++) sites[k] = sites[k-1]+1
    if (++checked % 128 === 0) yield
  }
}

function* interchange(graph, weights) {
  const {n, p, d} = graph
  const sites = []
  const nearest = new Float64Array(n).fill(Infinity)
  while (sites.length < p) {
    let best = Infinity, chosen
    for (let v = 0; v < n; v++) {
      if (sites.includes(v)) continue
      let cost = 0
      for (let i = 0; i < n; i++) cost += weights[i] * Math.min(nearest[i], d[v][i])
      if (cost < best) { best = cost; chosen = v }
    }
    sites.push(chosen)
    for (let i = 0; i < n; i++) nearest[i] = Math.min(nearest[i], d[chosen][i])
    yield
  }
  let current = assign(graph, weights, sites)
  const loss = new Float64Array(n)
  while (true) {
    let cost = current.cost, drop, add
    for (let v = 0; v < n; v++) {
      if (sites.includes(v)) continue
      loss.fill(0)
      let base = 0
      for (let i = 0; i < n; i++) {
        // Adding v affects everyone. Removing a site only affects its clients.
        const improved = Math.min(current.nearest[i], d[v][i])
        base += weights[i] * improved
        loss[current.assignment[i]] += weights[i] * (Math.min(current.second[i], d[v][i]) - improved)
      }
      for (const site of sites) {
        if (base + loss[site] < cost) { cost = base + loss[site]; drop = site; add = v }
      }
    }
    if (drop === undefined) return sites
    const next = sites.map(v => v === drop ? add : v)
    const updated = assign(graph, weights, next)
    if (updated.cost >= current.cost) return sites
    sites[sites.indexOf(drop)] = add
    current = updated
    yield
  }
}

export function* medianSteps(graph) {
  const {n, p, nodes} = graph
  if (!Number.isInteger(p) || p < 1 || p > n) throw new Error('Choose between 1 and n facilities')
  const weighted = nodes.some(node => node.demand > 0)
  const weights = nodes.map(node => weighted ? node.demand : 1)
  let combinations = 1
  for (let i = 1; i <= Math.min(p, n-p); i++) combinations *= (n-i+1)/i
  const exact = combinations * n * p <= 3000000
  const facilities = yield* (exact ? enumerate(graph, weights) : interchange(graph, weights))
  facilities.sort((a,b) => a-b)
  const {cost, assignment} = assign(graph, weights, facilities)
  const groups = facilities.map(site => {
    const clients = assignment.map((f,i) => f === site ? i : -1).filter(i => i !== -1)
    const load = clients.reduce((sum,i) => sum + weights[i], 0)
    const cost = clients.reduce((sum,i) => sum + weights[i]*graph.d[site][i], 0)
    return {site, clients, load, cost}
  })
  return {cost, exact, facilities, assignment, groups, weighted}
}

export function pMedian(graph) { return finish(medianSteps(graph)) }
