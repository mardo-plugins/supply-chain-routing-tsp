export function quantity(n) {
  if (n > 0 && n < 0.001 || n >= 1e7) return n.toExponential(3)
  return String(Number(n.toFixed(3)))
}

export function report(result) {
  const {graph, mode, method, exact, cost, mst} = result
  const name = i => graph.nodes[i].name
  const path = ids => ids.map(name).join(' → ')
  const kind = mode === 'median' ? 'p-median' : mode.toUpperCase()
  const lines = [
    kind + ' · ' + method + ' · ' + (exact ? 'global optimum' : 'heuristic'),
    (mode === 'median' ? 'Weighted cost ' : 'Total distance ') + quantity(cost) +
      ' · ' + (graph.matrix ? graph.symmetric ? 'symmetric matrix' : 'directed matrix' : 'Euclidean')
  ]
  if (mode !== 'median') {
    lines.push('MST lower bound ' + quantity(mst.cost) + (graph.symmetric ? '' : ' (minimum of each pair of directions)'))
  }
  if (mode === 'tsp') {
    lines.push('Tree preorder ' + quantity(mst.tourCost) + (!graph.matrix ? ' · metric 2-approximation' : ''))
    if (!exact) lines.push('Initial tour ' + quantity(result.initialCost) + ' · ' +
      result.reversals + ' reversals · ' + result.relocations + ' relocations')
    lines.push('', path(result.path))
  } else if (mode === 'cvrp') {
    lines.push(result.routes.length + ' vehicles · ' + (graph.n-1) + ' customers')
    result.routes.forEach((route, i) => {
      lines.push('', 'V' + (i+1) + ' · distance ' + quantity(route.cost) +
        ' · load ' + route.load + ' / ' + graph.capacity, path(route.path))
    })
  } else {
    lines.push(graph.p + ' facilities · ' + (result.weighted ? 'demand weights' : 'unit weights') + ' · outbound service')
    result.groups.forEach(group => {
      lines.push('', name(group.site) + ' · weight ' + group.load + ' · cost ' + quantity(group.cost),
        group.clients.map(name).join(', ') || 'No assigned customers')
    })
  }
  if (!graph.coordinates) lines.push('', 'Schematic layout. Edge lengths on the map do not represent matrix costs.')
  return lines.join('\n')
}
