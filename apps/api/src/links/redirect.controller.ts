import {
    Controller,
    Get,
    HttpStatus,
    NotFoundException,
    Param,
    Redirect,
    Res
} from '@nestjs/common'
import type { Response } from 'express'
import { isValidCode } from './code-generator'
import { SERVED_BY_HEADER } from './links.controller'
import { LinksService } from './links.service'

@Controller()
export class RedirectController {
    constructor(private readonly links: LinksService) {}

    @Get(':code')
    @Redirect()
    async redirect(
        @Param('code') code: string,
        @Res({ passthrough: true }) res: Response
    ) {
        if (!isValidCode(code)) throw new NotFoundException('Link não encontrado')

        const { link, servedBy } = await this.links.resolve(code)
        res.setHeader(SERVED_BY_HEADER, servedBy)
        if (!link) throw new NotFoundException('Link não encontrado')
        return { url: link.targetUrl, statusCode: HttpStatus.FOUND }
    }
}