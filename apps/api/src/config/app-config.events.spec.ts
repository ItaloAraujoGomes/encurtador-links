import { loadConfig } from './app-config';

describe('loadConfig: eventos', () => {
  it('sem variáveis, usa o Redpanda e o MongoDB locais', () => {
    const config = loadConfig({});
    expect(config.kafkaBrokers).toEqual(['localhost:3120']);
    expect(config.eventsTopic).toBe('link-events');
    expect(config.mongoUrl).toBe('mongodb://localhost:3130');
    expect(config.mongoDatabase).toBe('encurtador');
  });

  it('lê a lista de brokers e desliga as estatísticas com MONGO_URL vazio', () => {
    const config = loadConfig({ KAFKA_BROKERS: ' redpanda:9092 , outro:9092 ', MONGO_URL: '' });
    expect(config.kafkaBrokers).toEqual(['redpanda:9092', 'outro:9092']);
    expect(config.mongoUrl).toBeNull();
  });
});