import { Partitioners } from "kafkajs";
import { setTimeout as sleep } from 'node:timers/promises';
import { loadConfig } from "../config/app-config";
import { createPool } from "../database/create-pool";
import { describeError } from "../database/describe-error";
import { createKafka, ensureTopic } from "./kafka";
import { LinkEvent, toKafkaMessage } from "./link-event";
import { relayShard } from "./outbox-relay";


// Processo próprio: npm run events:relay (no container: node dist/events/relay.js).
// Em laço: para cada shard, publica um lote pendente da outbox na Redpanda.
const POLL_INTERVAL_MS = 500;
const BATCH_SIZE = 100;

async function main(): Promise<void> {
    const config = loadConfig();
    const kafka = createKafka('encurtador-outbox-relay', config.kafkaBrokers)
    await ensureTopic(kafka, config.eventsTopic)

    const producer = kafka.producer({ createPartitioner: Partitioners.DefaultPartitioner })
    await producer.connect()

    const pools = new Map(
        config.shards.map((shard) => [shard.id, createPool(`${shard.id}:relay`, shard.primaryUrl)] as const)
    )

    const publish = async (events: LinkEvent[]): Promise<void> => {
        // acks: -1 = o broker só confirma depois de gravar em todas as réplicas em sincronia.
        await producer.send({
            topic: config.eventsTopic,
            acks: -1,
            messages: events.map(toKafkaMessage)
        })
    }

    let stopping = false;
    const stop = (signal: string): void => {
        console.log(`${signal} recebido: termine o lote atual e sai`)
        stopping = true;
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);

    console.log(`relay: outbox de ${[...pools.keys()].join(', ')} -> tópico ${config.eventsTopic}`)
    try {
        while (!stopping) {
            let published = 0;
            for (const [shardId, pool] of pools) {
                try {
                    const count = await relayShard(pool, shardId, publish, BATCH_SIZE);
                    if (count > 0) console.log(`[${shardId}] ${count} evento(s) publicados(s)`);
                    published += count;
                } catch (err) {
                    // Um shard fora do ar (ou o broker) não para os outros shards.
                    console.warn(`[${shardId}] falha ao publicar a outbox: ${describeError(err)}`)
                }
            }
            // Nada pendente em nenhum shard: espera um pouco antes de olhar de novo.
            if (published === 0) await sleep(POLL_INTERVAL_MS)
        }
    } finally {
        await producer.disconnect();
        await Promise.all([...pools.values()].map((pool) => pool.end()))
    }
}

main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
})