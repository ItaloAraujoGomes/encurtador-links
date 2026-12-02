import { IsUrl, MaxLength } from "class-validator";

export class CreateLinkDto {
    @IsUrl(
        { protocols: ['http', 'https'], require_protocol: true },
        { message: 'url deve ser uma URL http(s) válida' }
    )
    @MaxLength(2048)
    url!: string
}