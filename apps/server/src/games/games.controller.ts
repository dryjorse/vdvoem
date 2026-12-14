import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { StartGameSchema, type StartGameInput } from '@vdvoem/shared';
import { CurrentUser, JwtGuard } from '../auth/jwt.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { User } from '../db/schema.js';
import { GamesService } from './games.service.js';

@Controller('games')
@UseGuards(JwtGuard)
export class GamesController {
  constructor(@Inject(GamesService) private readonly games: GamesService) {}

  @Get()
  overview(@CurrentUser() user: User) {
    return this.games.overview(user.id);
  }

  @Post()
  start(@CurrentUser() user: User, @Body(new ZodPipe(StartGameSchema)) body: StartGameInput) {
    return this.games.start(user.id, body);
  }

  @Get(':id')
  get(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.get(user.id, id);
  }

  @Post(':id/moves')
  @HttpCode(200)
  move(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() body: { move?: unknown }) {
    return this.games.move(user.id, id, body?.move);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.remove(user.id, id);
  }
}
