import { Kafka, logLevel } from 'kafkajs';

export const TOPIC_PARTITIONS = 6;

export function createKafka(clientId: string, brokers: string[]): Kafka {
    return new Kafka({
        clientId,
        brokers,
        logLevel: logLevel.WARN,
        retry: { retries: 10 },
    })
}

/** Cria o tópico se ainda não existir (quem subir primeiro, relay ou projetor, cria). */
export async function ensureTopic(kafka: Kafka, topic: string): Promise<void> {
    const admin = kafka.admin();
    await admin.connect();
    try {
        const created = await admin.createTopics({
            topics: [{ topic, numPartitions: TOPIC_PARTITIONS, replicationFactor: 1 }],
            waitForLeaders: true,
        });
        console.log(created ? `tópico ${topic} criado` : `tópico ${topic} já existia`)
    } finally {
        await admin.disconnect()
    }
}