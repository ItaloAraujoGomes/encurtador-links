import { Injectable } from "@nestjs/common";
import { CodeGenerator } from "./code-generator";
import { Link } from "./link";
import { LinkLookup, LinksRepository, RecentLinks } from "./links.repository";

export const MAX_CODE_ATTEMPTS = 5

@Injectable()
export class LinksService {
    constructor(
        private readonly repository: LinksRepository,
        private readonly codes: CodeGenerator
    ) {}

    async create(targetUrl: string): Promise<Link> {
        for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt++) {
            const link = await this.repository.insert({
                code: this.codes.generate(),
                targetUrl
            })
            if (link) return link
        }
        throw new Error(
            `Não foi possível gerar um código único em ${MAX_CODE_ATTEMPTS} tentativas`
        )
    }

    resolve(code: string): Promise<LinkLookup> {
        return this.repository.findByCode(code)
    }

    recent(limit: number): Promise<RecentLinks> {
        return this.repository.findRecent(limit)
    }
}