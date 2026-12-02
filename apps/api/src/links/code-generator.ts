import { Injectable } from "@nestjs/common";
import { randomInt } from 'node:crypto'

export const CODE_ALPHABET = 
    '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const CODE_LENGTH = 7
export const CODE_PATTERN = /^[0-9A-Za-z]{7}$/

export function isValidCode(code: string): boolean {
    return CODE_PATTERN.test(code)
}

@Injectable()
export class CodeGenerator {
    generate(): string {
        let code = ''
        for (let i = 0; i < CODE_LENGTH; i++) {
            code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
        }
        return code
    }
}