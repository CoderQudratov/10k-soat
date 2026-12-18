import {
  completeFocusSessionSchema,
  createManualSessionSchema,
  listFocusSessionsQuerySchema,
  sessionTransitionSchema,
  startFocusSessionSchema,
  uuidParamSchema,
  type CompleteFocusSessionDto,
  type CreateManualSessionDto,
  type ListFocusSessionsQuery,
  type SessionTransitionDto,
  type StartFocusSessionDto,
} from '@10k-soat/contracts';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { FocusSessionsService } from './focus-sessions.service.js';

@ApiTags('Focus Sessions')
@ApiBearerAuth()
@Controller('focus-sessions')
export class FocusSessionsController {
  constructor(private readonly sessions: FocusSessionsService) {}

  @Get('active')
  @ApiOperation({ summary: 'Get active or paused focus session with live metrics' })
  getActive(@CurrentUser() user: AuthenticatedUser) {
    return this.sessions.getActiveSession(user.id);
  }

  @Post('start')
  @ApiOperation({ summary: 'Start a new focus session (enforces single active session)' })
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: startFocusSessionSchema }) body: StartFocusSessionDto,
    @Headers('idempotency-key') idempotencyHeader?: string,
  ) {
    return this.sessions.startSession(user.id, {
      ...body,
      idempotencyKey: body.idempotencyKey || idempotencyHeader || '',
    });
  }

  @Post('manual')
  @ApiOperation({ summary: 'Log a completed manual or offline practice session' })
  createManual(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createManualSessionSchema }) body: CreateManualSessionDto,
  ) {
    return this.sessions.createManualSession(user.id, user.timezone, body, 'MANUAL');
  }

  @Get()
  @ApiOperation({ summary: 'List focus sessions with cursor pagination and filters' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listFocusSessionsQuerySchema }) query: ListFocusSessionsQuery,
  ) {
    return this.sessions.listSessions(user.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get focus session details and event log' })
  getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.sessions.getSession(user.id, id);
  }

  @Post(':id/pause')
  @HttpCode(200)
  @ApiOperation({ summary: 'Pause an active focus session' })
  pause(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: sessionTransitionSchema }) body: SessionTransitionDto,
  ) {
    return this.sessions.pauseSession(user.id, id, body);
  }

  @Post(':id/resume')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resume a paused focus session (supports device handoff)' })
  resume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: sessionTransitionSchema }) body: SessionTransitionDto,
  ) {
    return this.sessions.resumeSession(user.id, id, body);
  }

  @Post(':id/break/start')
  @HttpCode(200)
  @ApiOperation({ summary: 'Start a break interval (excluded from focused hours)' })
  startBreak(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: sessionTransitionSchema }) body: SessionTransitionDto,
  ) {
    return this.sessions.startBreak(user.id, id, body);
  }

  @Post(':id/break/end')
  @HttpCode(200)
  @ApiOperation({ summary: 'End a break interval and return to focused practice' })
  endBreak(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: sessionTransitionSchema }) body: SessionTransitionDto,
  ) {
    return this.sessions.endBreak(user.id, id, body);
  }

  @Post(':id/complete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Complete session and transactionally update mastery, streaks, and achievements' })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: completeFocusSessionSchema }) body: CompleteFocusSessionDto,
  ) {
    return this.sessions.completeSession(user.id, user.timezone, id, body);
  }

  @Post(':id/abandon')
  @HttpCode(200)
  @ApiOperation({ summary: 'Abandon an interrupted focus session' })
  abandon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: sessionTransitionSchema }) body: SessionTransitionDto,
  ) {
    return this.sessions.abandonSession(user.id, id, body);
  }

  @Post(':id/discard')
  @HttpCode(200)
  @ApiOperation({ summary: 'Discard a short or accidental focus session' })
  discard(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: sessionTransitionSchema }) body: SessionTransitionDto,
  ) {
    return this.sessions.discardSession(user.id, id, body);
  }
}
