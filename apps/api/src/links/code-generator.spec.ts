import {
    CODE_ALPHABET,
    CODE_LENGTH,
    CodeGenerator,
    isValidCode
} from './code-generator'

describe('CodeGenerator', () => {
    const generator = new CodeGenerator()

    it('gera códigos com o tamanho fixo', () => {
        expect(generator.generate()).toHaveLength(CODE_LENGTH)
    })

    it('usa apenas caracteres do alfabeto base62', () => {
        for (let i = 0; i < 1_000; i++) {
            for (const char of generator.generate()) {
                expect(CODE_ALPHABET).toContain(char)
            }
        }
    })

    it('não repete códigos em 10 mil gerações', () => {
        const codes = new Set<string>();
        for (let i = 0; i < 10_000; i++) codes.add(generator.generate())
        expect(codes.size).toBe(10_000)
    })

})

describe('isValidCode', () => {
    it('aceita 7 caracteres base62', () => {
        expect(isValidCode('aZ09xYq')).toBe(true)
    })

    it.each(['', 'abc', 'abcdefgh', 'abc-123', 'health', 'favicon.ico'])(
        'rejeita "%s"',
        (code) => {
            expect(isValidCode(code)).toBe(false)
        }
    )
})