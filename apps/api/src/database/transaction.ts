import { Pool, PoolClient } from "pg";

/**
 * Executa "work" numa transação, num cliente exclusivo do pool.
 * COMMIT se der certo; ROLLBACK (e o erro original) se falhar.
 */
export async function withTransaction<T>(
    pool: Pool,
    work: (client: PoolClient) => Promise<T>
): Promise<T> {
    const client = await pool.connect();
    let broken = false;
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        try {
            await client.query('ROLLBACK')
        } catch {
            // Se nem o ROLLBACK funcionou, a conexão está quebrada: não volta para o pool.
            broken = true;
        }
        throw err;
    } finally {
        client.release(broken)
    }
}