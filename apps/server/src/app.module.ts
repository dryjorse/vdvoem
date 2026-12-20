import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { CallsModule } from './calls/calls.module.js';
import { ChatModule } from './chat/chat.module.js';
import { CouplesModule } from './couples/couples.module.js';
import { DbModule } from './db/db.module.js';
import { GamesModule } from './games/games.module.js';
import { LinksModule } from './links/links.controller.js';
import { MediaModule } from './media/media.controller.js';
import { PushModule } from './push/push.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { StatusModule } from './status/status.module.js';
import { WatchModule } from './watch/watch.module.js';

@Controller()
class HealthController {
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({
  imports: [DbModule, RealtimeModule, PushModule, AuthModule, CouplesModule, StatusModule, ChatModule, WatchModule, GamesModule, CallsModule, LinksModule, MediaModule],
  controllers: [HealthController],
})
export class AppModule {}
