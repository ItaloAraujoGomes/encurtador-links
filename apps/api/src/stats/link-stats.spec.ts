import { LinkEvent } from '../events/link-event';
import { DEDUP_WINDOW, statsUpdate } from './link-stats';

const NOW = new Date('2026-11-26T15:00:00.000Z');

describe('statsUpdate', () => {
  it('LinkCreated preenche o destino e só zera o contador se criar o documento', () => {
    const event: LinkEvent = {
      eventId: 'e-1',
      type: 'LinkCreated',
      code: 'aZ09xYq',
      occurredAt: '2026-11-26T12:00:00.000Z',
      shard: 'a',
      data: { targetUrl: 'https://example.com', createdAt: '2026-11-26T12:00:00.000Z' },
    };

    expect(statsUpdate(event, NOW)).toEqual({
      $set: {
        targetUrl: 'https://example.com',
        createdAt: new Date('2026-11-26T12:00:00.000Z'),
        updatedAt: NOW,
      },
      $setOnInsert: { clicks: 0, clicksByDay: {} },
      $push: { recentEventIds: { $each: ['e-1'], $slice: -DEDUP_WINDOW } },
    });
  });

  it('LinkClicked soma no total e no dia (UTC) e guarda o clique mais recente', () => {
    const event: LinkEvent = {
      eventId: 'e-2',
      type: 'LinkClicked',
      code: 'aZ09xYq',
      occurredAt: '2026-11-26T23:59:59.000Z',
      shard: 'a',
      data: { referrer: null },
    };

    expect(statsUpdate(event, NOW)).toEqual({
      $inc: { clicks: 1, 'clicksByDay.2026-11-26': 1 },
      $max: { lastClickAt: new Date('2026-11-26T23:59:59.000Z') },
      $set: { updatedAt: NOW },
      $push: { recentEventIds: { $each: ['e-2'], $slice: -DEDUP_WINDOW } },
    });
  });
});