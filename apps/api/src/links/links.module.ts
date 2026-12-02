import { Module } from '@nestjs/common'
import { CodeGenerator } from './code-generator'
import { LinksController } from './links.controller'
import { LinksRepository } from './links.repository'
import { LinksService } from './links.service'
import { PgLinksRepository } from './pg-links.repository'
import { RedirectController } from './redirect.controller'

@Module({
    controllers: [LinksController, RedirectController],
    providers: [
        LinksService,
        CodeGenerator,
        { provide: LinksRepository, useClass:PgLinksRepository }
    ]
})
export class LinksModule {}