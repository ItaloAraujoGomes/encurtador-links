import { Link } from "./link";

export interface LinkResponse {
    code: string
    url: string
    shortUrl: string
    createdAt: string
}

export interface RecentLinksResponse {
    items: LinkResponse[];
    unavailableShards: string[];
}

export function toLinkResponse(link: Link, publicBaseUrl: string): LinkResponse {
    return {
        code: link.code,
        url: link.targetUrl,
        shortUrl: `${publicBaseUrl}/${link.code}`,
        createdAt: link.createdAt.toISOString()
    }
}