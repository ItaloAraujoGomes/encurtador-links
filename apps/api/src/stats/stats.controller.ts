import { 
    Controller,
    Get,
    Inject,
    NotFoundException,
    Param,
    ServiceUnavailableException
} from '@nestjs/common';
import { Collection, MongoClient } from 'mongodb';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { describeError } from '../database/describe-error';
import { isValidCode } from '../links/code-generator';
import { LinkStats } from './link-stats';
import { MONGO_CLIENT, linkStatsCollection } from './mongo';

export interface LinkStatsResponse {
    code: string;
    targetUrl: string | null;
    createdAt: string | null;
    clicks: number;
    clicksByDay: Record<string,number>;
    lastClickAt: string | null;
    /** Quando a projeção deste link foi atualizada pela última vez. */
    updatedAt: string;
}

function toStatsResponse(stats: LinkStats): LinkStatsResponse {
    return {
        code: stats._id,
        targetUrl: stats.targetUrl ?? null,
        createdAt: stats.createdAt?.toISOString() ?? null,
        clicks: stats.clicks,
        clicksByDay: stats.clicksByDay,
        lastClickAt: stats.lastClickAt?.toISOString() ?? null,
        updatedAt: stats.updatedAt.toISOString()
    }
}

@Controller('api/links')
export class StatsController {
    private readonly collection: Collection<LinkStats> | null;

    constructor(
        @Inject(MONGO_CLIENT) client: MongoClient | null,
        @Inject(APP_CONFIG) config: AppConfig
    ) {
        this.collection = client ? linkStatsCollection(client, config.mongoDatabase): null;
    }

    @Get(':code/stats')
    async getStats(@Param('code') code: string): Promise<LinkStatsResponse> {
        if (!isValidCode(code)) throw new NotFoundException('Link não encontrado');
        if (!this.collection) {
            throw new ServiceUnavailableException('Estatísticas desligadas (MONGO_URL vazio)');
        }

        let stats: LinkStats | null
        try {
            stats = await this.collection.findOne({ _id: code });
        } catch (err) {
            throw new ServiceUnavailableException(`MongoDB indisponível: ${describeError(err)}`)
        }
        if (!stats) {
            throw new NotFoundException(
                'Sem estatísticas para este código: o link não existe ou ainda não foi projetado'
            )
        }
        return toStatsResponse(stats)
    }
}

