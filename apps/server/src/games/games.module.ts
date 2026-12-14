import { Global, Module } from '@nestjs/common';
import { GamesController } from './games.controller.js';
import { GamesService } from './games.service.js';

@Global()
@Module({ controllers: [GamesController], providers: [GamesService], exports: [GamesService] })
export class GamesModule {}
