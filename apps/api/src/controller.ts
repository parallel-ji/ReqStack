import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import { Actor, Current, Guard, human, need } from './core'
import { Row } from '../../../packages/shared'
import { AiService } from './ai'
import { change } from './requirements'
import { one, aiProgress } from './requirement-view'
import { search } from './query'
import { attach, download, preview, workbook } from './files'
const upload = FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024, files: 1 } })
@ApiTags('需求池')
@ApiBearerAuth()
@UseGuards(Guard)
@Controller()
export class Requirements {
  constructor(@Inject(AiService) private ai: AiService) {}
  @Post('requirements/:id/analyze') analyze(@Current() a: Actor, @Param('id') id: string, @Body() b: Row) {
    return this.ai.analyze(a, id, b.version)
  }
  @Post('requirements/:id/feedback') feedback(@Current() a: Actor, @Param('id') id: string, @Body() b: Row) {
    return change(a, id, 'feedback', b)
  }
  @Get('dashboard') dashboard(@Current() a: Actor, @Query() q: Row) {
    return search(a, q, 'dashboard')
  }
  @Get('statistics') statistics(@Current() a: Actor, @Query() q: Row) {
    return search(a, q, 'stats')
  }
  @Get('requirements') list(@Current() a: Actor, @Query() q: Row) {
    return search(a, q)
  }
  @Post('requirements/intake-analysis') intake(@Current() a: Actor, @Body() b: Row) {
    return this.ai.intake(a, b)
  }
  @Post('requirements') create(
    @Current() a: Actor,
    @Body() b: Row,
    @Headers('idempotency-key') key?: string,
  ) {
    need(!Array.isArray(b))
    const { autoAnalyze, ...data } = b
    return this.ai.create(a, data, key, 'MANUAL', autoAnalyze)
  }
  @Post('requirements/batch') batch(
    @Current() a: Actor,
    @Body() b: Row,
    @Headers('idempotency-key') key?: string,
  ) {
    need(Array.isArray(b.items))
    if (b.excel) human(a)
    return this.ai.create(a, b.items, key, b.excel ? 'EXCEL' : 'BATCH', b.autoAnalyze)
  }
  @Post('requirements/import')
  @UseInterceptors(upload)
  preview(@Current() a: Actor, @UploadedFile() file: Express.Multer.File) {
    return preview(a, file)
  }
  @Get('requirements/export') export(@Current() a: Actor, @Query() q: Row, @Res() res: Response) {
    return workbook(a, q, res)
  }
  @Get('requirements/template') template(@Current() a: Actor, @Res() res: Response) {
    human(a)
    return workbook(a, {}, res, true)
  }
  @Get('requirements/:id') get(@Current() a: Actor, @Param('id') id: string) {
    return one(a, id)
  }
  @Get('requirements/:id/ai-progress') progress(@Current() a: Actor, @Param('id') id: string) {
    return aiProgress(a, id)
  }
  @Patch('requirements/:id') edit(@Current() a: Actor, @Param('id') id: string, @Body() b: Row) {
    return change(a, id, 'edit', b)
  }
  @Delete('requirements/:id') delete(@Current() a: Actor, @Param('id') id: string, @Body() b: Row) {
    return change(a, id, 'delete', b)
  }
  @Post('requirements/:id/attachments')
  @UseInterceptors(upload)
  upload(
    @Current() a: Actor,
    @Param('id') id: string,
    @Body() b: Row,
    @UploadedFile() f: Express.Multer.File,
  ) {
    return attach(a, id, b, f)
  }
  @Get('requirements/:id/attachments/:fileId') download(
    @Current() a: Actor,
    @Param('id') id: string,
    @Param('fileId') fid: string,
    @Res() res: Response,
  ) {
    return download(a, id, fid, res)
  }
  @Delete('requirements/:id/attachments/:fileId') remove(
    @Current() a: Actor,
    @Param('id') id: string,
    @Param('fileId') fileId: string,
    @Body() b: Row,
  ) {
    return change(a, id, 'removeFile', { ...b, fileId })
  }
  @Post('requirements/:id/agent-results/:resultId/adopt') adopt(
    @Current() a: Actor,
    @Param('id') id: string,
    @Param('resultId') resultId: string,
    @Body() b: Row,
  ) {
    return change(a, id, 'adopt', { ...b, resultId })
  }
  @Patch('requirements/:id/hold')
  hold(@Current() a: Actor, @Param('id') rid: string, @Body() b: Row) {
    return change(a, rid, 'hold', b)
  }
  @Patch('requirements/:id/follow-up-plan')
  plan(@Current() a: Actor, @Param('id') rid: string, @Body() b: Row) {
    return change(a, rid, 'plan', b)
  }
  @Post('requirements/:id/follow-ups/:entryId/share')
  share(@Current() a: Actor, @Param('id') rid: string, @Param('entryId') entryId: string, @Body() b: Row) {
    return change(a, rid, 'share', { ...b, entryId })
  }
  @Get('requirements/:id/timeline')
  async timeline(@Current() a: Actor, @Param('id') rid: string, @Query() q: Row) {
    const rows = (await one(a, rid)).timeline
    const start = q.cursor ? rows.findIndex((x: Row) => x.key === q.cursor) + 1 : 0
    const size = Number(q.pageSize || 40)
    need((!q.cursor || start > 0) && Number.isInteger(size) && size > 0 && size <= 200)
    const items = rows.slice(start, start + size)
    return { items, total: rows.length, nextCursor: start + size < rows.length ? items.at(-1)?.key : null }
  }
  @Get('requirements/:id/history') async read0(@Current() a: Actor, @Param('id') id: string) {
    return (await one(a, id)).history
  }
  @Get('requirements/:id/follow-ups') async read1(@Current() a: Actor, @Param('id') id: string) {
    return (await one(a, id)).followUps
  }
  @Get('requirements/:id/agent-results') async read3(@Current() a: Actor, @Param('id') id: string) {
    return (await one(a, id)).results
  }
  @Get('requirements/:id/external-links') async read4(@Current() a: Actor, @Param('id') id: string) {
    return (await one(a, id)).links
  }
  @Get('requirements/:id/context') async read5(@Current() a: Actor, @Param('id') id: string) {
    return await one(a, id)
  }
  @Get('requirements/:id/attachments') async read6(@Current() a: Actor, @Param('id') id: string) {
    return (await one(a, id)).attachments
  }
  @Post('requirements/:id/claim') write0(
    @Current() a: Actor,
    @Param('id') id: string,
    @Body() b: Row,
    @Headers('idempotency-key') key?: string,
  ) {
    return change(a, id, 'claim', b, key)
  }
  @Post('requirements/:id/transitions') write1(
    @Current() a: Actor,
    @Param('id') id: string,
    @Body() b: Row,
    @Headers('idempotency-key') key?: string,
  ) {
    return change(a, id, 'transitions', b, key)
  }
  @Post('requirements/:id/follow-ups') write2(
    @Current() a: Actor,
    @Param('id') id: string,
    @Body() b: Row,
    @Headers('idempotency-key') key?: string,
  ) {
    return change(a, id, 'follow-ups', b, key)
  }
  @Post('requirements/:id/agent-results') write4(
    @Current() a: Actor,
    @Param('id') id: string,
    @Body() b: Row,
    @Headers('idempotency-key') key?: string,
  ) {
    return change(a, id, 'agent-results', b, key)
  }
  @Post('requirements/:id/external-links') write5(
    @Current() a: Actor,
    @Param('id') id: string,
    @Body() b: Row,
    @Headers('idempotency-key') key?: string,
  ) {
    return change(a, id, 'external-links', b, key)
  }
  @Post('requirements/:id/restore') write6(
    @Current() a: Actor,
    @Param('id') id: string,
    @Body() b: Row,
    @Headers('idempotency-key') key?: string,
  ) {
    return change(a, id, 'restore', b, key)
  }
}
