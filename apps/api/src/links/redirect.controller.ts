import {
    Controller,
    Get,
    Headers,
    HttpStatus,
    NotFoundException,
    Param,
    Redirect,
    Res
} from '@nestjs/common'
import type { Response } from 'express'
import { ClickRecorder } from '../events/click-recorder'
import { isValidCode } from './code-generator'
import { SERVED_BY_HEADER } from './links.controller'
import { LinksService } from './links.service'

@Controller()
export class RedirectController {
    constructor(
        private readonly links: LinksService,
        private readonly clicks: ClickRecorder
    ) {}

    @Get(':code')
    @Redirect()
    async redirect(
        @Param('code') code: string,
        @Headers('referer') referer: string | undefined,
        @Res({ passthrough: true }) res: Response
    ) {
        if (!isValidCode(code)) throw new NotFoundException('Link não encontrado')

        const { link, servedBy } = await this.links.resolve(code)
        res.setHeader(SERVED_BY_HEADER, servedBy)
        if (!link) throw new NotFoundException('Link não encontrado')

        // Dispara o registro do clique e responde sem esperar por ele.
        this.clicks.record(link.code, referer ?? null);
        return { url: link.targetUrl, statusCode: HttpStatus.FOUND }
    }
}