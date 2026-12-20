import { Global, Module } from '@nestjs/common';
import { ChatFilesController } from './chat-files.controller.js';
import { ChatFilesService } from './chat-files.service.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

@Global()
@Module({
  controllers: [ChatController, ChatFilesController],
  providers: [ChatService, ChatFilesService],
  exports: [ChatService, ChatFilesService],
})
export class ChatModule {}
