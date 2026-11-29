import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ArenaModule } from './arena/arena.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { AuthGuard } from './common/auth/auth.guard.js';
import { RolesGuard } from './common/auth/roles.guard.js';
import { TransformInterceptor } from './common/transform.interceptor.js';
import { createValidationPipe } from './common/validation.pipe.js';
import { validateEnv } from './config/env.validation.js';
import type { Env } from './config/env.validation.js';
import { CourtsModule } from './courts/courts.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SlotsModule } from './slots/slots.module.js';
import { UsersModule } from './users/users.module.js';

// Login: 5 a cada 10 minutos (CA4 da US06). Conferir pagamento: 5 por minuto (CA14 da US03).
const LOGIN_TTL = 600_000;
const CONFERIR_TTL = 60_000;

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Os e2e desligam o cron (EXPIRACAO_CRON_ATIVO=false no vitest.config.e2e.ts): chamam o
    // ExpirationService.expireDue() direto, e o cron mexeria nas compras do banco compartilhado.
    ScheduleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        cronJobs: config.get('EXPIRACAO_CRON_ATIVO', { infer: true }),
      }),
    }),
    // Limites de tentativas (§2.1, item 7): só as rotas com o ThrottlerGuard os usam (não é
    // APP_GUARD), e cada uma pula o limitador da outra com @SkipThrottle.
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'login', ttl: LOGIN_TTL, limit: 5 },
        { name: 'conferir', ttl: CONFERIR_TTL, limit: 5 },
      ],
      // shortcut: o ThrottlerLimitDetail (v6.8) não traz o nome do limitador, então a ttl o
      // identifica; um limitador novo com ttl repetida pede outro critério.
      errorMessage: (_context, { ttl }) =>
        ttl === CONFERIR_TTL
          ? 'Muitas tentativas. Aguarde um minuto e tente de novo.'
          : 'Muitas tentativas de login. Tente de novo em alguns minutos.',
    }),
    PrismaModule,
    ArenaModule,
    CourtsModule,
    SlotsModule,
    AuthModule,
    UsersModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Registrados aqui, e não no main.ts, para valerem também nos testes de
    // ponta a ponta, que montam o AppModule sem passar pelo main.ts.
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Nesta ordem: o AuthGuard grava o request.user que o RolesGuard lê.
    // Toda rota exige token, salvo as marcadas com @Public().
    { provide: APP_GUARD, useClass: AuthGuard },
    // Rota com @Roles(...) recusa com 403 quem tem outro papel.
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
