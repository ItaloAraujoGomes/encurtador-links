/**
 * Texto curto e útil para log a partir de um erro de conexão.
 * 
 * Quando "localhost" resolve para IPv4 e IPv6, o Node tenta os dois e,
 * se ambos falham, lança um AggregateError com message vazia;
 * a informação útil fica em `code` (ex.: ECONNREFUSED)
 */
export function describeError(err: unknown): string {
    if (err instanceof Error) {
        const code = (err as NodeJS.ErrnoException).code
        return err.message || code || err.name
    }
    return String(err)
}