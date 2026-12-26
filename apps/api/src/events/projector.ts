import { loadConfig } from "../config/app-config";
import { LinkStatsProjection } from "../stats/link-stats";
import { createMongoClient, linkStatsCollection } from "../stats/mongo";
import { createKafka, ensureTopic } from "./kafka";
import { parseLinkEvent } from "./link-event";

// Processo próprio: npm run events:project (no container: node dist/events/projector.js).
// Consome link-events e mantém a coleção link-stats do MongoDB.
export const PROJECTOR_GROUP_ID = 'link-stats-projector';

async function main(): Promise<void> {
    const config = loadConfig();
    if (!config.mongoUrl) {
        throw new Error('MONGO_URL está vazio: o projetor precisa de MongoDB');
    }

    const mongo = createMongoClient(config.mongoUrl, 'encurtador-projector');
    await mongo.connect();
    const projection = new LinkStatsProjection(linkStatsCollection(mongo, config.mongoDatabase))

    const kafka = createKafka('encutador-projector', config.kafkaBrokers);
    await ensureTopic(kafka, config.eventsTopic);

    const consumer = kafka.consumer({ groupId: PROJECTOR_GROUP_ID });
    await consumer.connect();
    await consumer.subscribe({ topics: [config.eventsTopic], fromBeginning: true });
    
    const stop = (signal: string): void => {
        console.log(`${signal} recebido: saindo do grupo e fechando o MongoDB`)
        consumer
            .disconnect()
            .then(() => mongo.close())
            .then(
                () => process.exit(0),
                (err: unknown) => {
                    console.error(err);
                    process.exit(1)
                }
            )
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)

    await consumer.run({
        eachMessage: async ({ partition, message }) => {
            const where = `[p${partition}@${message.offset}]`;
            const event = parseLinkEvent(message.value);
            if (!event) {
                // Mensagem envenenada: registrar e seguir; lançar aqui travaria a partição para sempre.
                console.warn(`${where} mensagem que não é um evento válido: ignorada`)
                return;
            }
            const outcome = await projection.apply(event);
            console.log(
                `${where} ${event.code}: ${outcome === 'applied' ? 'aplicado' : 'duplicado, ignorado'}`,
            )
        }
    })

    console.log(
        `projetor: grupo ${PROJECTOR_GROUP_ID}, tópico ${config.eventsTopic} -> ${config.mongoDatabase}.link_stats`,
    )
}

main().catch((err: unknown) => {
    console.error(err);
    process.exit(1)
})