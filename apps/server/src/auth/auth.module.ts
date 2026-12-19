import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { config } from '../config.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtGuard } from './jwt.guard.js';
import { OAuthVerifier } from './oauth.verifier.js';

@Global()
@Module({
  imports: [JwtModule.register({ secret: config.jwtSecret, signOptions: { expiresIn: config.jwtExpiresIn } })],
  controllers: [AuthController],
  providers: [AuthService, JwtGuard, OAuthVerifier],
  exports: [AuthService, JwtGuard],
})
export class AuthModule {}
