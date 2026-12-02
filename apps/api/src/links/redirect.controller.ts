import {
    Controller,
    Get,
    HttpStatus,
    NotFoundException,
    Param,
    Redirect
} from '@nestjs/common'
import { isValidCode } from './code-generator'
import { LinksService } from './links.service'

@Controller()
export class RedirectController {
    constructor(private readonly links: LinksService) {}

    @Get(':code')
    @Redirect()
    async redirect(@Param('code') code: string) {
        const link = isValidCode(code) ? await this.links.resolve(code) : null
        if (!link) throw new NotFoundException('Link não encontrado')
        return { url: link.targetUrl, statusCode: HttpStatus.FOUND }
    }
}