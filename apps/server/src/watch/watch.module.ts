import { Global, Module } from '@nestjs/common';
import { WatchController } from './watch.controller.js';
import { WatchChatService } from './watch-chat.service.js';
import { WatchService } from './watch.service.js';

@Global()
@Module({ controllers: [WatchController], providers: [WatchService, WatchChatService], exports: [WatchService, WatchChatService] })
export class WatchModule {}
