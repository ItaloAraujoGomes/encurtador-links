// Relatório do anel de consistent hashing.
// Uso: npm run ring:report
import { hash32 } from '../src/sharding/hash'
import { HashRing } from '../src/sharding/hash-ring'

const KEYS = Array.from({ length: 100_000 }, (_, i) => `link-${i}`)
const NODES = ['a', 'b', 'c']

function percent(value: number): string {
    return `${(value * 100).toFixed(1).padStart(5)}%`
}

function shareByNode(ring: HashRing): Map<string, number> {
    const counts = new Map<string, number>();
    for (const key of KEYS) {
        const node = ring.getNode(key);
        counts.set(node, (counts.get(node) ?? 0) + 1)
    }
    const shares = new Map<string, number>();
    for (const [node, count] of counts) shares.set(node, count / KEYS.length);
    return shares
}

console.log('1) Distribuição de 100 mil chaves entre 3 nós, variando os nós virtuais\n')
for (const virtualNodes of [1, 4, 16, 64, 128, 256]) {
    const ring = new HashRing(NODES, virtualNodes);
    const shares = shareByNode(ring);
    const values = NODES.map((node) => shares.get(node) ?? 0)
    const spread = Math.max(...values) - Math.min(...values);
    const columns = NODES.map((node, i) => `${node}=${percent(values[i])}`).join(' ')
    console.log(
        `   ${String(virtualNodes).padStart(3)} vnodes: ${columns}      (maior - menor = ${percent(spread)})`
    )
}

console.log('\n2) Chaves que mudam de nó ao passar de 3 para 4 nós \n')
const before = new HashRing(NODES);
const after = new HashRing([...NODES, 'd'])
let movedByRing = 0;
let movedToOtherThanD = 0;
let movedByModulo = 0;
for (const key of KEYS) {
    const from = before.getNode(key);
    const to = after.getNode(key);
    if (from !== to) {
        movedByRing++
        if (from !== 'd') movedToOtherThanD++
    }
    const value = hash32(key);
    if (value % 3 !== value % 4) movedByModulo++
}
console.log(
  `  consistent hashing (128 vnodes): ${percent(movedByRing / KEYS.length)} mudam` +
    ` (para um nó que não é "d": ${movedToOtherThanD})`,
);
console.log(`  hash % N:                        ${percent(movedByModulo / KEYS.length)} mudam`);