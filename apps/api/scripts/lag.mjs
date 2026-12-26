// Experimento: quanto tempo um clique leva para aparecer em GET /stats.
// Uso (com API, relay e projetor rodando):  npm run experiment:lag
// Quantidade de cliques: variável CLICKS (padrão 20).
const API_URL = process.env.API_URL ?? 'http://localhost:3100';
const CLICKS = Number(process.env.CLICKS ?? 20);
const TIMEOUT_MS = 30_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const created = await fetch(`${API_URL}/api/links`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ url: `https://example.com/lag/${Date.now()}` }),
});
if (!created.ok) throw new Error(`POST /api/links falhou: HTTP ${created.status}`);
const { code } = await created.json();

// redirect: 'manual' devolve o 302 em vez de seguir para o destino.
for (let i = 0; i < CLICKS; i++) {
  await fetch(`${API_URL}/${code}`, { redirect: 'manual' });
}
const clickedAt = performance.now();
console.log(`Link ${code}: ${CLICKS} cliques enviados. Esperando as estatísticas...`);

let lastSeen = null;
while (performance.now() - clickedAt < TIMEOUT_MS) {
  const response = await fetch(`${API_URL}/api/links/${code}/stats`);
  const seen = response.ok ? (await response.json()).clicks : `HTTP ${response.status}`;
  if (seen !== lastSeen) {
    console.log(`  +${Math.round(performance.now() - clickedAt)} ms: ${seen}`);
    lastSeen = seen;
  }
  if (seen === CLICKS) {
    console.log(`Consistente depois de ${Math.round(performance.now() - clickedAt)} ms.`);
    process.exit(0);
  }
  await sleep(50);
}
console.log(`Ainda inconsistente depois de ${TIMEOUT_MS} ms (último valor: ${lastSeen}).`);
process.exit(1);