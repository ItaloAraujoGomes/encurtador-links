import { INestApplication, ValidationPipe } from "@nestjs/common";

/**
 * Configuração compartilhada entre main.ts e os testes e2e,
 * para que os testes exercitem o mesmo pipeline de requisição que roda de verdade.
 */
export function configureApp(app: INestApplication): void {
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true
        })
    )
}