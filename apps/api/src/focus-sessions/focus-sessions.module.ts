import { Module } from '@nestjs/common';
import { FocusSessionsController } from './focus-sessions.controller.js';
import { FocusSessionsService } from './focus-sessions.service.js';
import { SessionRollupService } from './session-rollup.service.js';

@Module({
  controllers: [FocusSessionsController],
  providers: [SessionRollupService, FocusSessionsService],
  exports: [SessionRollupService, FocusSessionsService],
})
export class FocusSessionsModule {}
