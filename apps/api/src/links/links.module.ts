import { Module } from '@nestjs/common';
import { CachingLinksRepository } from '../cache/caching-links.repository';
import { LinkCache } from '../cache/link-cache';
import { ClickRecorder } from '../events/click-recorder';
import { CodeGenerator } from './code-generator';
import { LinksController } from './links.controller';
import { LinksRepository } from './links.repository';
import { LinksService } from './links.service';
import { PgLinksRepository } from './pg-links.repository';
import { RedirectController } from './redirect.controller';

@Module({
  controllers: [LinksController, RedirectController],
  providers: [
    LinksService,
    CodeGenerator,
    PgLinksRepository,
    ClickRecorder,
    {
      provide: LinksRepository,
      inject: [PgLinksRepository, LinkCache],
      useFactory: (database: PgLinksRepository, cache: LinkCache): LinksRepository =>
        new CachingLinksRepository(database, cache),
    },
  ],
})
export class LinksModule {}