import { createHash } from "node:crypto";

/**
 *  Hash de 32 bits sem sinal, estável entre processos, máquinas e versões do Node.
 * 
 *  Usa os 4 primeiros bytes do MD5. Não é uso criptográfico: só precisamos de
 *  espalhamento uniforme e do mesmo resultado em toda parte.
 */
export function hash32(value: string): number {
    return createHash('md5').update(value, 'utf-8').digest().readUInt32BE(0)
}