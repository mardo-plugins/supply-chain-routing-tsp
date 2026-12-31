function checked(value, message) {
  if (!value) throw new Error(message)
}

function numeric(raw, label) {
  checked(typeof raw === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw),
    'Expected a number for ' + label)
  const value = Number(raw)
  checked(Number.isFinite(value) && Math.abs(value) <= 1e12, label + ' must be finite and at most 10¹² in magnitude')
  checked(value !== 0 || !/[1-9]/.test(raw.split(/[eE]/)[0]), label + ' is too small to represent')
  return value
}

// Whitespace tables and simple CSV, with doubled quotes inside quoted cells.
function fields(line) {
  // Commas inside a quoted name do not make this a CSV row.
  let quoted = false, comma = false
  for (const c of line) {
    if (c === '"') quoted = !quoted
    else if (!quoted && c === ',') { comma = true; break }
  }
  const cells = []
  let cell = '', closed = false
  quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (quoted && line[i+1] === '"') { cell += '"'; i++ }
      else if (quoted) { quoted = false; closed = true }
      else {
        checked(!closed && !cell.trim(), 'Quote the entire field')
        quoted = true
      }
    } else if (!quoted && (comma ? c === ',' : /\s/.test(c))) {
      if (comma || cell || closed) cells.push(cell.trim())
      cell = ''
      closed = false
    } else {
      checked(!closed || /\s/.test(c), 'Expected a separator after the quoted field')
      cell += c
    }
  }
  checked(!quoted, 'Close the quoted field')
  if (cell || comma || closed) cells.push(cell.trim())
  return cells
}

function matrixRows(rows, header, nodes) {
  // A labelled data row can itself start with "name" or "id". Its extra
  // column distinguishes it from a header once the row count is known.
  const first = rows[0]
  if (first && !header.length && first.length <= rows.length &&
      (['','name','id'].includes(first[0].toLowerCase()) || first.every(cell => !Number.isFinite(Number(cell))))) {
    header = rows.shift()
  }
  const n = rows.length
  checked(n > 0 && n <= 200, 'Use 1–200 matrix rows')
  checked(!nodes.length || nodes.length === n, 'The node and matrix sizes differ')
  if (header.length === n + 1 && ['', 'name', 'id'].includes(header[0].toLowerCase())) header.shift()
  checked(!header.length || header.length === n, 'Matrix column count mismatch')
  const labelled = rows[0].length === n+1
  const d = []
  for (let i = 0; i < n; i++) {
    const row = rows[i]
    checked(row.length === n + Number(labelled), 'Expected a square matrix with consistent row labels')
    const label = labelled ? row.shift() : undefined
    const name = nodes[i]?.name ?? header[i] ?? label ?? String(i)
    checked((label === undefined || label === name) && (!header.length || header[i] === name),
      'Matrix names must follow node and column order')
    if (!nodes[i]) nodes.push({name, demand: 0})
    d.push(Float64Array.from(row, (raw, j) => {
      const cost = numeric(raw, 'distance')
      checked(cost >= 0 && (i !== j || cost === 0), 'Use nonnegative costs and a zero diagonal')
      return cost
    }))
  }
  return d
}

export function validateCapacity({capacity, nodes, depot}) {
  checked(capacity > 0, 'Supply a positive vehicle capacity Q')
  checked(nodes[depot].demand === 0, 'The depot must have zero demand')
  for (const node of nodes) {
    checked(node.demand <= capacity, 'Infeasible CVRP · ' + node.name + ' demand ' + node.demand +
      ' exceeds vehicle capacity ' + capacity)
  }
}

export function parseRouting(source, language = 'routing') {
  if (typeof source !== 'string' || source.length > 524288) throw new Error('Use at most 524,288 characters')
  const nodes = [], rows = []
  const options = new Map()
  let header = [], matrix = false
  for (const entry of source.split(/\r\n?|\n/)) {
    const line = entry.trim()
    if (!line || line.startsWith('#') || line.startsWith('//')) continue
    const directive = /^(depot|capacity|q|p|mode|mst|demands|nodes|matrix)\b/i.exec(line)
    if (directive && !line.slice(directive[0].length).trimStart().startsWith(',')) {
      let key = directive[0].toLowerCase()
      const value = line.slice(key.length).trim()
      const explicit = value[0] === ':' || value[0] === '='
      const arg = explicit ? value.slice(1).trim() : value
      const section = key === 'nodes' || key === 'matrix'
      // A node named "Depot" or "Q" remains a normal data row.
      if (explicit || section || key === 'demands' || (!matrix && fields(value).length === 1)) {
        if (key === 'q') key = 'capacity'
        checked(!options.has(key), 'Duplicate option ' + key)
        checked(section || arg, 'Missing value for ' + key)
        options.set(key, arg)
        if (key === 'matrix') {
          matrix = true
          header = fields(arg)
        } else if (key === 'nodes') checked(!arg && !matrix, 'Place nodes before the matrix')
        continue
      }
    }
    const row = fields(line)
    if (matrix) {
      rows.push(row)
      checked(rows.length <= 201 && row.length <= 201, 'Use at most 200 nodes')
      continue
    }
    if (!nodes.length && ['name,x,y', 'name,x,y,demand', 'id,x,y', 'id,x,y,demand'].includes(row.join(',').toLowerCase())) continue
    checked(row.length === 3 || row.length === 4, 'Use name, x, y and optional demand or start a matrix section')
    checked(nodes.length < 200, 'Use at most 200 nodes')
    nodes.push({name:row[0], x:numeric(row[1], 'x'), y:numeric(row[2], 'y'), demand:numeric(row[3] ?? '0', 'demand')})
  }
  const coordinates = nodes.length > 0
  const d = matrix ? matrixRows(rows, header, nodes) : nodes.map(a => Float64Array.from(nodes, b => {
    const x = a.x - b.x, y = a.y - b.y
    const largest = Math.max(Math.abs(x), Math.abs(y))
    if (largest > 0 && largest < 1e-150) return largest * Math.sqrt((x/largest)**2 + (y/largest)**2)
    return Math.sqrt(x*x + y*y)
  }))
  const n = nodes.length
  checked(n, 'Add at least one node')
  const demands = options.has('demands') ? fields(options.get('demands')) : null
  checked(!demands || demands.length === n, 'Supply one demand per node, including the depot')
  let symmetric = true, integerCosts = true
  const names = new Set()
  nodes.forEach((node, i) => {
    checked(node.name.length && node.name.length <= 64 && !/[\x00-\x1f\ufffe\uffff]/.test(node.name) &&
      !/[\ud800-\udfff]/u.test(node.name), 'Use printable names of 1–64 characters')
    checked(!names.has(node.name), 'Duplicate node ' + node.name)
    names.add(node.name)
    if (demands) node.demand = numeric(demands[i], 'demand')
    checked(node.demand >= 0, 'Demand cannot be negative')
    if (integerCosts && !d[i].every(Number.isInteger)) integerCosts = false
    for (let j = 0; j < i; j++) if (d[i][j] !== d[j][i]) symmetric = false
  })
  let origin = options.get('depot')
  if (origin?.startsWith('"')) {
    const names = fields(origin)
    checked(names.length === 1, 'Specify one depot')
    origin = names[0]
  }
  const depot = origin === undefined ? 0 : nodes.findIndex(node => node.name === origin)
  checked(depot >= 0, 'Unknown depot ' + origin)
  const capacity = options.has('capacity') ? numeric(options.get('capacity'), 'capacity') : null
  const p = options.has('p') ? numeric(options.get('p'), 'p') : null
  if (capacity !== null) checked(capacity > 0, 'Capacity must be positive')
  if (p !== null) checked(Number.isInteger(p) && p >= 1 && p <= n, 'p must be an integer from 1 to ' + n + ' (number of nodes)')
  let mode = options.get('mode')?.toLowerCase() || (p !== null ? 'median' : capacity !== null || language === 'vrp' ? 'cvrp' : 'tsp')
  if (mode === 'p-median') mode = 'median'
  if (mode === 'vrp') mode = 'cvrp'
  checked(['tsp','cvrp','median'].includes(mode), 'Use mode tsp, cvrp or median')
  checked(mode !== 'median' || p !== null, 'Specify p for facility location')
  if (mode === 'cvrp') validateCapacity({capacity, nodes, depot})
  const overlay = (options.get('mst') || 'off').toLowerCase()
  checked(['on','off','true','false'].includes(overlay), 'Use mst: on or mst: off')
  return {nodes, n, d, depot, capacity, mode, p, coordinates, matrix, symmetric, integerCosts, overlay: ['on','true'].includes(overlay)}
}
