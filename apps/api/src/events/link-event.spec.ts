import { LinkEvent, parseLinkEvent, toKafkaMessage } from './link-event';
import { outboxInsert } from './outbox';

const EVENT: LinkEvent = {
  eventId: '0f8a3c1e-5b7d-4e2a-9c61-3d2f4b5a6c7e',
  type: 'LinkClicked',
  code: 'aZ09xYq',
  occurredAt: '2026-11-26T12:00:00.000Z',
  shard: 'b',
  data: { referrer: null },
};

describe('eventos de link', () => {
  it('ida e volta: a mensagem traz o evento intacto, com o código como chave', () => {
    const message = toKafkaMessage(EVENT);
    expect(message.key).toBe('aZ09xYq');
    expect(message.headers).toEqual({ 'event-type': 'LinkClicked' });
    expect(parseLinkEvent(Buffer.from(message.value as string))).toEqual(EVENT);
  });

  it('descarta mensagens que não são eventos válidos', () => {
    expect(parseLinkEvent(null)).toBeNull();
    expect(parseLinkEvent(Buffer.from('não é json'))).toBeNull();
    expect(parseLinkEvent(Buffer.from(JSON.stringify({ ...EVENT, type: 'LinkDeleted' })))).toBeNull();
    expect(parseLinkEvent(Buffer.from(JSON.stringify({ ...EVENT, data: null })))).toBeNull();
  });

  it('outboxInsert monta um INSERT parametrizado, com o payload em JSON', () => {
    const query = outboxInsert({
      eventId: EVENT.eventId,
      type: 'LinkClicked',
      code: 'aZ09xYq',
      data: { referrer: 'https://busca.example/' },
    });
    expect(query.text).toContain('INSERT INTO outbox');
    expect(query.values).toEqual([
      EVENT.eventId,
      'LinkClicked',
      'aZ09xYq',
      '{"referrer":"https://busca.example/"}',
    ]);
  });
});