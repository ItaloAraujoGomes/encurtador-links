import { Pool } from "pg";
import { HashRing } from "./hash-ring";

interface LinkRow {
    code: string;
    target_url: string;
    created_at: Date
}

export interface RebalanceOptions {
    /** Pool do PRIMÁRIO de cada shard (os do anel anterior e os do novo). */
    pools: Map<string, Pool>;
    /** Anel antes da mudança: de onde os links saem. */
    from: HashRing;
    /** Anel depois da mudança: para onde vão. */
    to: HashRing;
    batchSize?: number;
    dryRun?: boolean;
    log?: (message: string) => void
}

export interface RebalanceStats {
    scanned: number;
    moved: number;
    /** Quantos links foram (ou iriam) de cada origem para cada destino, ex.: { "b->d": 12 }. */
    movedByRoute: Record<string, number>
}

/**
 * Move, de cada shard do anel anterior, os links cujo dono mudou no anel novo.
 * Copia, confere e só então apaga da origem. Idempotente: rodar de novo
 * depois de concluido não move nada.
 */
export async function rebalance(options: RebalanceOptions): Promise<RebalanceStats> {
    const { pools, from, to, batchSize = 500, dryRun = false, log = console.log } = options;
    const stats: RebalanceStats = { scanned: 0, moved: 0, movedByRoute: {} }

    for (const sourceId of from.nodes) {
        const source = requirePool(pools, sourceId)
        let lastCode = '';

        for(;;) {
            const { rows } = await source.query<LinkRow>(
                `SELECT code, target_url, created_at
                    FROM links
                WHERE code > $1
                ORDER BY code
                LIMIT $2`,
                [lastCode, batchSize]
            );
            if (rows.length === 0) break;
            lastCode = rows[rows.length - 1].code;
            stats.scanned += rows.length;

            for (const row of rows) {
                const targetId = to.getNode(row.code);
                if (targetId === sourceId) continue;

                const route = `${sourceId}->${targetId}`;
                stats.movedByRoute[route] = (stats.movedByRoute[route] ?? 0) +1;
                stats.moved++;
                if (!dryRun) {
                    await moveLink(source, requirePool(pools, targetId), row)
                }
            }
        }
        log(`[${sourceId}] varredura concluída`)
    }
    return stats
}

async function moveLink(source: Pool, target: Pool, row: LinkRow): Promise<void> {
    // 1) Copia para o dono novo. Se já estiver lá (execução anterior interrompida), segue.
    const inserted = await target.query(
        `INSERT INTO links(code, target_url, created_at)
        VALUES ($1, $2, $3)
        ON CONFLICT (code) DO NOTHING
        RETURNING code`,
        [row.code, row.target_url, row.created_at]
    )

    // 2) Se não inseriu, o código já existe no destino: precisa ser o O MESMO link.
    if (inserted.rowCount === 0) {
        const existing = await target.query<{ target_url: string }>(
            'SELECT target_url FROM links WHERE code = $1',
            [row.code]
        );
        if (existing.rows[0]?.target_url !== row.target_url) {
            throw new Error(
                `conflito no código ${row.code}: o destino já tem outro link; nada foi apagado na origem`
            )
        }
    }

    // 3) Só com a cópia garantida, apaga da origem.
    await source.query('DELETE FROM links WHERE code = $1', [row.code])
}

function requirePool(pools: Map<string, Pool>, id: string): Pool {
    const pool = pools.get(id);
    if (!pool) throw new Error(`sem conexão para o shard ${id}`);
    return pool;
}