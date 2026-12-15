import { Pool } from 'pg'
import { loadConfig } from '../config/app-config'
import { HashRing } from './hash-ring'
import { rebalance } from './rebalancer'

// Linha de comando: npm run shards:rebalance (ou shards:rebalance:dry, para simular).
// Precisa de RING_PREVIOUS_SHARDS com os shards de ANTES da mudança.
async function main(): Promise<void> {
    const config = loadConfig();
    if (!config.previousShardIds) {
        throw new Error(
            'defina RING_PREVIOUS_SHARDS com os shards de ANTES da mudança (ex.: a,b,c)'
        )
    }
    const dryRun = process.argv.includes('--dry-run')

    const pools = new Map(
        config.shards.map(
            (shard) => [shard.id, new Pool({ connectionString: shard.primaryUrl })] as const,
        )
    )

    try {
        const stats = await rebalance({
            pools,
            from: new HashRing(config.previousShardIds, config.ringVirtualNodes),
            to: new HashRing(
                config.shards.map((shard) => shard.id),
                config.ringVirtualNodes
            ),
            dryRun,
        })

        console.log(dryRun ? 'Simulação (nada foi alterado):' : 'Rebalanceamento concluído:')
        console.log(`   links varridos: ${stats.scanned}`)
        console.log(`   links ${dryRun ? 'a mover' : 'movidos'}: ${stats.moved}`)
        for (const [route, count] of Object.entries(stats.movedByRoute)) {
            console.log(`   ${route}: ${count}`)
        }

    } finally {
        await Promise.all([...pools.values()].map((pool) => pool.end()))
    }
}

main().catch((err: unknown) => {
    console.error(err);
    process.exit(1)
})