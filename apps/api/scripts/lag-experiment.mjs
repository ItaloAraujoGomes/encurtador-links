// Experimento: quanto tempo um link criado no primário leva para aparecer na réplica?
//
// 1. Cria um link pela API (a escrita vai para o primário).
// 2. Em loop, pergunta direto à réplica se o link já existe
//    e pede o mesmo link à API, anotando quem respondeu (header X-Served_By).
// 3. Para quando a réplica tem o dado e a API passa a ser servida por ela.
//
// Uso (com a API rodando em outro terminal): npm run experiment:lag
import pg from 'pg'

const API_URL = process.env.API_URL ?? 'http://localhost:3100';
const REPLICA_URL = 
    process.env.DATABASE_REPLICA_URL ??
    'postgres://encurtador:encurtador@localhost:5441/encurtador';
const POLL_INTERVAL_MS = 100;
const TIMEOUT_MS = 30_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const replica = new pg.Client({ connectionString: REPLICA_URL });
await replica.connect();

try {
    const created = await fetch(`${API_URL}/api/links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json'},
        body: JSON.stringify({ url: `https://example.com/lag/${Date.now()}`})
    })
    if(!created.ok) throw new Error(`POST /api/links falhou: ${created.status}`)
    const { code } = await created.json()
    const writtenAt = performance.now();
    console.log(`Link ${code} criado (escrita no primário).\n`)

    let lastLine = '';
    for (;;) {
        const elapsedMs = performance.now() - writtenAt;

        const onReplica =
            (await replica.query('SELECT 1 FROM links WHERE code = $1', [code]))
                .rowCount === 1;
        const viaApi = await fetch(`${API_URL}/api/links/${code}`)
        const ServedBy = viaApi.headers.get('x-served-by')

        const line = 
            `réplica: ${onReplica ? 'JÁ TEM o link ' : 'ainda NÂO tem'}` +
            ` | API: HTTP ${viaApi.status}, servido por ${ServedBy}`;
        if (line !== lastLine) {
            console.log(`t=${elapsedMs.toFixed(0).padStart(6)} ms  ${line}`)
            lastLine = line
        }

        if (onReplica && ServedBy === 'replica') {
            console.log(`\nA réplica alcançou o primário em ~${elapsedMs.toFixed(0)} ms.`)
            break
        }

        if ( elapsedMs > TIMEOUT_MS) {
            throw new Error(`a réplica não alcançou o primário em ${TIMEOUT_MS} ms`)
        }
        await sleep(POLL_INTERVAL_MS)
    }
} finally {
    await replica.end()
}