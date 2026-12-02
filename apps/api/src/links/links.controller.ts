import {
    Body,
    Controller,
    Get,
    Inject,
    NotFoundException,
    Param,
    Post
} from '@nestjs/common'
import { APP_CONFIG, AppConfig } from '../config/app-config'
import { isValidCode } from './code-generator'
import { CreateLinkDto } from './dto/create-link.dto'
import { LinkResponse, toLinkResponse } from './link.response'
import { LinksService } from './links.service'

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

    @Get(':code')
    async findOne(@Param('code') code: string): Promise<LinkResponse> {
        const link = isValidCode(code) ? await this.links.resolve(code) : null
        if (!link) throw new NotFoundException('Link não encontrado')
        return toLinkResponse(link, this.config.publicBaseUrl)
    }
}