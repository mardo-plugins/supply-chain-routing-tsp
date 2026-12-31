import { escapeText } from './studio.js'
import { quantity } from './report.js'

const ink = '#132f43', muted = '#4a6372', white = '#ffffff'
const palette = ['#006f69','#a83d52','#3c57bc','#9e550c','#7645a6','#147ba3','#557224','#bf4279','#625856','#286645']
function color(i) {
  if (i < palette.length) return palette[i]
  const angle = i * 2.39996323
  return '#' + [0, 2, 4].map(phase => Math.round(104 + 70*Math.cos(angle+phase)).toString(16)).join('')
}
const round = value => Number(value.toFixed(2))
const short = name => Array.from(name).length > 15 ? Array.from(name).slice(0,14).join('') + '…' : name
function text(x, y, label, size = 14, fill = ink, align = 'start', weight = 500) {
  return `<text x="${round(x)}" y="${round(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${align}">${escapeText(label)}</text>`
}
function box(x, y, w, h, fill, r = 8) {
  return `<rect x="${round(x)}" y="${round(y)}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
}
function line(a, b, stroke, width, dash = '') {
  return `<line x1="${round(a.x)}" y1="${round(a.y)}" x2="${round(b.x)}" y2="${round(b.y)}" stroke="${stroke}" stroke-width="${width}" ${dash}/>`
}
function star(pos, fill) {
  const points = []
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5, radius = i % 2 ? 7 : 16
    points.push(round(pos.x + radius * Math.sin(angle)) + ',' + round(pos.y - radius * Math.cos(angle)))
  }
  return `<polygon points="${points.join(' ')}" stroke="${white}" stroke-width="2" fill="${fill}"/>`
}

function layout(graph) {
  const {coordinates, nodes, n} = graph
  if (n === 1) return [{x:346,y:367}]
  if (!coordinates) return nodes.map((_, i) => ({
    x: 346 + 235*Math.sin(2*Math.PI*i/n), y: 367 - 235*Math.cos(2*Math.PI*i/n)
  }))
  const x = nodes.map(node => node.x), y = nodes.map(node => node.y)
  const x0 = Math.min(...x), y0 = Math.min(...y)
  const w = Math.max(...x)-x0, h = Math.max(...y)-y0
  const span = Math.max(w,h) || 1
  const scale = w || h ? Math.min(550/(w/span), 438/(h/span)) : 1
  return nodes.map(node => ({
    x: 346 + ((node.x-x0)/span - 0.5*(w/span))*scale,
    y: 367 - ((node.y-y0)/span - 0.5*(h/span))*scale
  }))
}

// Keep separate markers and hover labels for co-located stops. Only the
// drawing changes. Distances and assignments still use the original points.
function separateMarkers(points) {
  const clusters = new Map()
  for (const point of points) {
    const key = round(point.x) + ',' + round(point.y)
    if (!clusters.has(key)) clusters.set(key, [])
    clusters.get(key).push(point)
  }
  for (const cluster of clusters.values()) {
    if (cluster.length === 1) continue
    const cols = Math.ceil(Math.sqrt(cluster.length)), rows = Math.ceil(cluster.length / cols)
    const width = 34*(cols-1), height = 34*(rows-1)
    const left = Math.max(44, Math.min(648-width, cluster[0].x - width/2))
    const top = Math.max(130, Math.min(604-height, cluster[0].y - height/2))
    cluster.forEach((point,i) => {
      point.x = left + 34*(i%cols)
      point.y = top + 34*Math.floor(i/cols)
    })
  }
  return clusters.size < points.length
}

// Offset the arrow along the edge so out-and-back lines show both directions.
function arrow(a, b, stroke, thin) {
  const x = b.x-a.x, y = b.y-a.y
  const length = Math.sqrt(x*x + y*y)
  const shaft = line(a,b,stroke,thin ? 1.8 : 3.2)
  if (length < 26) return shaft
  const size = thin || length < 60 ? 5 : 8
  const dx = size*x/length, dy = size*y/length
  const mx = a.x + x*0.63, my = a.y + y*0.63
  const points = [[mx+dx,my+dy], [mx-dx+dy*0.8,my-dy-dx*0.8], [mx-dx-dy*0.8,my-dy+dx*0.8]]
  return shaft + `<polygon points="${points.map(p => p.map(round).join(',')).join(' ')}" stroke="white" stroke-width="1" fill="${stroke}"/>`
}

function labels(graph, points, sites, radii) {
  const parts = []
  const filled = points.map(({x,y},i) => [x-radii[i],y-radii[i],x+radii[i],y+radii[i]])
  const order = [...sites, ...points.keys()].filter((v,i) => i < sites.size || !sites.has(v))
  for (const i of order) {
    if (graph.n > 70 && !sites.has(i)) continue
    const {x,y} = points[i], r = radii[i] + 4
    const name = short(graph.nodes[i].name)
    const w = 12 + Array.from(name).reduce((s,c) => s + (/[A-ZMW]|[^\x00-\x7f]/.test(c) ? 11 : 8), 0)
    for (const [a,b] of [[x+r,y-10],[x-r-w,y-10],[x-w/2,y-r-20],[x-w/2,y+r]]) {
      if (a < 24 || b < 110 || a+w > 668 || b+20 > 624) continue
      if (filled.some(([l,t,right,bottom]) => a < right && a+w > l && b < bottom && b+20 > t)) continue
      filled.push([a,b,a+w,b+20])
      parts.push(box(a,b,w,20,white,4), text(a+w/2,b+15,name,13,ink,'middle',700))
      break
    }
  }
  return parts.join('')
}

export function routeSvg(result, overlay = result.graph.overlay) {
  const {mode, graph, cost, mst, method, exact} = result
  const {nodes, n, depot, coordinates, capacity} = graph
  const median = mode === 'median', fleet = mode === 'cvrp'
  const groups = median ? result.groups : fleet ? result.routes : [result]
  const title = median ? 'Facility allocation' : fleet ? 'Dispatch plan' : 'Traveling salesman tour'
  const subtitle = method + '   /   ' + (exact ? 'Global optimum' : 'Heuristic') + '   /   ' + n + ' nodes'
  const height = 704 + Math.max(0, Math.ceil((groups.length-10)/3))*48
  const body = [
    `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="960" height="${height}" viewBox="0 0 960 ${height}" font-family="Helvetica Neue,Arial,sans-serif">`,
    '<title>' + escapeText(title) + '</title><desc>' + escapeText(subtitle) + '</desc>',
    box(0,0,960,height,'#eef4f6',0), box(0,0,960,86,ink,0), box(25,21,4,44,'#8af1cf',2),
    text(44,39,title,24,white,'start',700), text(44,64,subtitle,14,'#c3dbea'),
    text(932,31,median ? 'WEIGHTED COST' : 'TOTAL DISTANCE',12,'#9be6d3','end',700),
    text(932,64,quantity(cost),27,white,'end',700),
    box(20,106,652,522,white,12), box(688,106,252,522,white,12)
  ]
  for (let x = 66; x <= 626; x += 40) body.push(line({x,y:121},{x,y:613},'#eef2f5',1))
  for (let y = 127; y <= 607; y += 40) body.push(line({x:34,y},{x:658,y},'#eef2f5',1))
  const points = layout(graph)
  const offset = coordinates && separateMarkers(points)
  const sites = new Set(median ? result.facilities : [depot])
  const paint = new Array(n).fill(ink)
  groups.forEach((group, i) => {
    if (median) {
      for (const v of group.clients) {
        paint[v] = color(i)
        if (v !== group.site) body.push(arrow(points[group.site],points[v],color(i),n>60))
      }
    } else {
      for (let k = 1; k < group.path.length; k++) {
        const a = group.path[k-1], b = group.path[k]
        body.push(arrow(points[a],points[b],color(i),n>60))
        if (b !== depot) paint[b] = color(i)
      }
    }
  })
  if (overlay) {
    for (const [a,b] of mst.edges) body.push(line(points[a],points[b],'#c98917',2,'stroke-dasharray="6 5"'))
  }
  const max = Math.max(1,...nodes.map(v => v.demand))
  const radii = nodes.map((v,i) => sites.has(i) ? 16 : round((n>60 ? 3 : 5) + (n>60 ? 4 : 7)*Math.sqrt(v.demand/max)))
  function node(i) {
    const v = nodes[i], {x,y} = points[i]
    body.push('<g><title>' + escapeText(v.name) + ' · demand ' + v.demand + '</title>')
    if (sites.has(i)) body.push(star(points[i], median ? color(result.facilities.indexOf(i)) : ink))
    else body.push(`<circle cx="${round(x)}" cy="${round(y)}" r="${radii[i]}" fill="${paint[i]}" stroke="white" stroke-width="1.8"/>`)
    body.push('</g>')
  }
  points.forEach((_,i) => { if (!sites.has(i)) node(i) })
  sites.forEach(node)
  body.push(labels(graph,points,sites,radii))
  const summary = median ? graph.p + ' facilities' : fleet ? groups.length + ' vehicles' : 'Closed tour'
  body.push(text(708,140,summary,20,ink,'start',700))
  body.push(text(708,165,median ? (result.weighted ? 'Demand weighted' : 'Unit weights') : 'MST bound   ' + quantity(mst.cost),14,muted))
  if (!median) body.push(text(708,188,'Depot   ' + short(nodes[depot].name),14,muted))
  groups.forEach((group,i) => {
    const x = i < 10 ? 708 : 32 + ((i-10)%3)*310
    const y = i < 10 ? 218 + i*41 : 702 + Math.floor((i-10)/3)*48
    const label = median ? short(nodes[group.site].name) : fleet ? 'V' + (i+1) : 'Tour'
    const detail = median ? 'Weight ' + quantity(group.load) : fleet ? 'Load ' + quantity(group.load) + ' / ' + quantity(capacity) : n + ' stops'
    body.push(box(x,y-11,6,31,color(i),3), text(x+15,y,label,14,ink,'start',700),
      text(x+15,y+17,detail,12,muted), text(x+213,median ? y+17 : y,quantity(group.cost),13,ink,'end',700))
  })
  if (!fleet && !median) {
    body.push(text(708,282,'Preorder distance',13,muted), text(708,304,quantity(mst.tourCost),17,ink,'start',700))
    if (!exact) body.push(text(708,342,'Starting distance',13,muted), text(708,364,quantity(result.initialCost),17,ink,'start',700))
  }
  body.push(star({x:39,y:657},ink), text(62,662,median ? 'Facility' : 'Depot',14),
    text(153,662,'●   Size by demand',14,muted))
  if (overlay) body.push(line({x:311,y:657},{x:346,y:657},'#c98917',2,'stroke-dasharray="6 5"'), text(355,662,'MST',14,muted))
  const note = offset ? 'Overlapping markers offset' : coordinates ? 'Scaled coordinates' : 'Schematic only  /  matrix costs'
  body.push(text(934,662,note,14,muted,'end'), '</svg>')
  return body.join('')
}
