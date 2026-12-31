# Supply Chain Routing Studio

Solve a round trip, build a capacity-constrained fleet or choose facility sites from a Markdown table. Runs offline on **Mardo 1.2.8+**. The only permission is `clipboard`, used when you explicitly copy a result.

```sh
mardo plugin install mardo.supply-chain-routing-tsp
```

For a local checkout, run `mardo plugin install ./supply-chain-routing-tsp` from the repository root.

## Try a delivery plan

```vrp
depot: Hub
Q: 6
mst: on
name, x, y, demand
Hub,    0,  0, 0
East,   4,  1, 3
North,  2,  4, 1
South,  1, -2, 4
Park,  -5,  0, 2
Woods, -4,  2, 2
West,  -5, -3, 1
Lake,   4, -2, 2
```

Place the cursor in a `tsp`, `vrp` or `routing` fence. Choose **View → Command Palette → Supply Chain · Solve and inspect routes**. This example uses three vehicles. Each leaves and returns to Hub. Stars mark depots or facilities, arrows show direction and the dashed overlay shows the spanning tree.

The **Supply Chain · Copy** commands export a route report, the map as SVG 1.1, or a map with the tree overlay. Paste SVG source into a new `.svg` file. Escape closes the preview. The source note stays unchanged and no shortcut is bound.

## Input options

- Use 1–200 uniquely named nodes. Separate columns with commas or spaces. Quote names that contain commas or spaces. Double a quotation mark inside a quoted name. Demand defaults to zero. Use common Cartesian units for both axes.
- The depot defaults to the first row. Set `depot: Name` to override it. Set `capacity: 20` or `Q: 20` for CVRP. Depot demand must be zero. Each customer must fit in one vehicle. Capacity checks use common decimal units for parsed loads, so 0.1 and 0.2 fit together at capacity 0.3.
- Set `p: 2` to choose two facilities. Choose an integer from 1 through the node count. Opening every site gives zero service cost. The default mode is median when p is present, otherwise CVRP with a capacity or a `vrp` fence, otherwise TSP. Explicit `mode: tsp`, `mode: cvrp` or `mode: median` overrides inference.
- Use a square, nonnegative matrix with a zero diagonal for travel costs. Row i, column j is the cost from i to j. Labels must follow the same order. Unlabelled matrices use names 0, 1, … . An optional `demands:` row follows that order, including the depot. Add a coordinate table before `matrix:` to supply plotting positions. Matrix-only maps use a schematic circle.
- Blocks accept up to 524,288 characters. Names have a 64-character limit. Numeric magnitudes are limited to 10¹². Lines starting with `#` or `//` are comments.

```tsp
depot: B
matrix: A B C
A  0  1 20
B  5  0  1
C  2 15  0
```

The optimal directed route is **B → C → A → B**, with cost **4**.

```routing
p: 2
A 0 0 3
B 0 2 1
C 9 0 4
D 9 3 1
```

## What the solver guarantees

| Problem | Method |
| --- | --- |
| TSP through 15 nodes | Held–Karp dynamic programming returns a globally optimal closed tour in O(n² 2ⁿ) time. |
| TSP with 16–200 nodes | Start with the shorter of nearest neighbor and Prim tree preorder. Repeat 2-opt and length 1–3 Or-opt moves to local optimality at floating-point precision. Directed reversals include every internal arc. |
| Lower bound | Prim uses the cheaper direction of each pair. Its weight bounds the tour cost from below. The preorder 2-approximation applies to symmetric metric distances, including Euclidean coordinates. |
| CVRP | Parallel Clarke–Wright savings followed by intra-route 2-opt. Each customer appears once, with no split deliveries. The fleet size is unconstrained. This is a heuristic. |
| p-median | Minimize demand-weighted outbound service cost. All nodes are candidates. All-zero demands give unit weights. Enumerate when C(n,p) × n × p ≤ 3,000,000. Larger instances use greedy placement and site exchanges. The result identifies the method. |

The report lists every stop or assignment. Dense maps suppress colliding labels. The map offsets markers that share a position and flags the adjustment in its footer. Stops at identical coordinates still have zero Euclidean distance. Hover over a node in an SVG viewer for its full name and demand.

## Verify locally

`npm test` runs all three suites without installing packages. `node test/verify.mjs` runs them from the plugin and parent directories in Node and Apple JSC with a five-second JSC watchdog. It compares byte output, times the scale workloads and checks every emitted SVG with `xmllint --noout --nonet`. The 704 seeded cases cover exhaustive small tours and facility choices, spanning trees, local moves and fleet feasibility.

MIT © 2026 Floof Logic LLC.
