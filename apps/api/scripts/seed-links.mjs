// Cria vários links pela API, para haver dados espalhados pelos shards.
// Uso (com a API rodando): npm run seed:links
// Quantidade: variável SEED_COUNT (padrão 300)
const API_URL = process.env.API_URL ?? 'http://localhost:3100';
const COUNT = Number(process.env.SEED_COUNT ?? 300)

let created = 0;
for (let i = 0; i < COUNT; i++) {
    const response = await fetch(`${API_URL}/api/links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: `https://example.com/seed/${Date.now()}/${i}` }),
    })
    if (!response.ok) {
        throw new Error(`POST /api/links falhou no link`)
    }
    created++
}
console.log(`${created} links criados em ${API_URL}`)