// Experimento: N requisições simultâneas para um link que ainda não está no cache.
// Uso (com a API rodando):  npm run experiment:stampede
// Quantidade: variável CONCURRENCY (padrão 50).
const API_URL = process.env.API_URL ?? 'http://localhost:3100';
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 50);

async function burst(code) {
  const responses = await Promise.all(
    Array.from({ length: CONCURRENCY }, () => fetch(`${API_URL}/api/links/${code}`)),
  );
  const tally = {};
  for (const response of responses) {
    const servedBy = response.headers.get('x-served-by') ?? `HTTP ${response.status}`;
    tally[servedBy] = (tally[servedBy] ?? 0) + 1;
  }
  return tally;
}

const created = await fetch(`${API_URL}/api/links`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ url: `https://example.com/stampede/${Date.now()}` }),
});
if (!created.ok) throw new Error(`POST /api/links falhou: HTTP ${created.status}`);
const { code } = await created.json();

console.log(`Link ${code} criado. ${CONCURRENCY} leituras simultâneas com o cache frio:`);
console.table(await burst(code));
console.log(`Mais ${CONCURRENCY} leituras simultâneas, agora com o cache quente:`);
console.table(await burst(code));