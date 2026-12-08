import {
    Body,
    Controller,
    DefaultValuePipe,
    Get,
    Inject,
    NotFoundException,
    Param,
    ParseIntPipe,
    Post,
    Query,
    Res
} from '@nestjs/common'
import type { Response } from  'express'
import { APP_CONFIG, AppConfig } from '../config/app-config'
import { isValidCode } from './code-generator'
import { CreateLinkDto } from './dto/create-link.dto'
import { LinkResponse, RecentLinksResponse, toLinkResponse } from './link.response'
import { LinksService } from './links.service'

export const SERVED_BY_HEADER = 'X-Served-By'

const MAX_RECENT = 100

@Controller('api/links')
export class LinksController {
    constructor(
        private readonly links: LinksService,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {}

    @Post()
    async create(@Body() dto: CreateLinkDto): Promise<LinkResponse> {
        const link = await this.links.create(dto.url)
        return toLinkResponse(link, this.config.publicBaseUrl)
    }

    @Get()
    async recent(
        @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    ): Promise<RecentLinksResponse> {
        const safeLimit = Math.min(Math.max(limit, 1), MAX_RECENT);
        const { links, unavailableShards } = await this.links.recent(safeLimit);
        return {
            items: links.map((link) => toLinkResponse(link, this.config.publicBaseUrl)),
            unavailableShards
        }
    }

    @Get(':code')
    async findOne(
        @Param('code') code: string,
        @Res({ passthrough: true }) res: Response,
    ): Promise<LinkResponse> {
        if (!isValidCode(code)) throw new NotFoundException('Link não encontrado')

        const { link, servedBy } = await this.links.resolve(code)
        res.setHeader(SERVED_BY_HEADER, servedBy);
        if (!link) throw new NotFoundException('Link não encontrado')
        return toLinkResponse(link, this.config.publicBaseUrl)
    }
}