export interface Link {
    code: string;
    targetUrl: string;
    createdAt: Date;
}

export interface NewLink {
    code: string;
    targetUrl: string;
}