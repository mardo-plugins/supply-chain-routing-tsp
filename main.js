import { studio } from './lib/studio.js'
import { solveSteps } from './lib/solve.js'
import { report } from './lib/report.js'
import { routeSvg } from './lib/map.js'

function* compute({source, language}, command) {
  const result = yield* solveSteps(source, language)
  yield
  if (command === 'routing.report') return {copy: report(result)}
  const map = routeSvg(result, command === 'routing.mst' || result.graph.overlay)
  if (command !== 'routing.solve') return {copy: map}
  return {images: [map], report: report(result)}
}

export function onLoad(context) {
  return studio(context, {
    id: 'routing', title: 'Supply Chain Routing Studio', languages: ['tsp', 'vrp', 'routing'],
    commands: ['routing.solve', 'routing.report', 'routing.map', 'routing.mst'],
    limit: 524288, compute
  })
}
