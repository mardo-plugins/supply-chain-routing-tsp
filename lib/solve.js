import { parseRouting } from './input.js'
import { finish, prim, heldKarpSteps, heuristicSteps } from './tsp.js'
import { savingsSteps } from './cvrp.js'
import { medianSteps } from './median.js'

export function* solveSteps(input, language) {
  const graph = typeof input === 'string' ? parseRouting(input, language) : input
  yield
  const mst = prim(graph)
  const {mode} = graph
  if (mode === 'median') {
    const result = yield* medianSteps(graph)
    return {graph, mode, mst, ...result, method:result.exact ? 'Enumeration' : 'Greedy + site swaps'}
  }
  if (mode === 'cvrp') {
    const fleet = yield* savingsSteps(graph)
    return {graph, mode, mst, ...fleet, exact:false, method:'Clarke–Wright + 2-opt'}
  }
  const exact = graph.n <= 15
  const tour = yield* (exact ? heldKarpSteps(graph) : heuristicSteps(graph, mst))
  return {graph, mode, mst, ...tour, exact, method: exact ? 'Held–Karp' : tour.seed + ' + 2-opt + Or-opt'}
}

export function solve(input, language) { return finish(solveSteps(input, language)) }
