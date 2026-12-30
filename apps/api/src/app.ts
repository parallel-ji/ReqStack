import { initializeAdmin } from './bootstrap'
import { describe } from './openapi'
import 'reflect-metadata'
import { Module, HttpException } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger'
import { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import express from 'express'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { map } from 'rxjs'
import { ZodError } from 'zod'
import { db, Authed, json, need } from './core'
import { Reports, ReportWorker } from './reports'
import { AiController, AiService, type AiPorts } from './ai'
import { Requirements } from './controller'
import { Notifications } from './notifications'
import { Login, Admin } from './admin'
import { AuthService } from './auth/service'
import { AuthController } from './auth/controller'
export async function application(ports: AiPorts = {}) {
  @Module({
    controllers: [AuthController, Login, Admin, Requirements, AiController, Reports, Notifications],
    providers: [
      { provide: ReportWorker, inject: [AiService], useFactory: (ai: AiService) => new ReportWorker(ai) },
      { provide: AiService, useValue: new AiService(ports) },
      { provide: AuthService, useValue: new AuthService() },
    ],
  })
  class App {}
  need((process.env.JWT_SECRET?.length ?? 0) >= 32, '请设置 JWT_SECRET')
  await initializeAdmin()
  const app = await NestFactory.create(App, { logger: ['error', 'warn'], bodyParser: false })
  app.setGlobalPrefix('api/v1')
  app.use('/api/v1', (req: Authed, res: express.Response, next: express.NextFunction) => {
    const start = Date.now(),
      requestId = (req.requestId = randomUUID())
    res.setHeader('X-Request-Id', requestId)
    res.setHeader('Cache-Control', 'no-store')
    res.on('finish', () => {
      db.requestLog
        .create({
          data: {
            requestId,
            actor: req.actor?.key,
            method: req.method,
            path: req.originalUrl.split('?')[0],
            status: res.statusCode,
            duration: Date.now() - start,
          },
        })
        .catch(() => console.error('请求日志写入失败', requestId))
    })
    next()
  })
  app.use(express.json({ limit: '8mb' }))
  app.useGlobalInterceptors({
    intercept: (ctx, next) =>
      next.handle().pipe(
        map((data) => ({
          code: 'OK',
          message: '操作成功',
          requestId: ctx.switchToHttp().getRequest().requestId,
          data: json(data ?? null),
        })),
      ),
  })
  app.useGlobalFilters({
    catch: (err, host) => {
      const http = host.switchToHttp(),
        res = http.getResponse(),
        requestId = http.getRequest().requestId
      let status = 500,
        message = '服务异常，请根据请求编号排查'
      if (err instanceof HttpException) {
        status = err.getStatus()
        message = err.message
      } else if (err instanceof ZodError) {
        status = 400
        message = err.issues
          .map(
            (i) =>
              (i.path.join('.') || '参数') +
              ' ' +
              (/[\u4e00-\u9fa5]/.test(i.message) ? i.message : '缺失或格式不正确'),
          )
          .join('，')
      } else if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2003', 'P2025', 'P2034'].includes(err.code)
      ) {
        status = 409
        message = '记录重复、已变化或关联数据无效'
      } else console.error(requestId, err instanceof Error ? err.name : '未知异常')
      res.status(status).json({ requestId, code: 'HTTP_' + status, message, data: null })
    },
  })
  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('ReqStack 需求池').setVersion('1.0').addBearerAuth().build(),
  )
  describe(doc)
  SwaggerModule.setup('docs', app, doc)
  const web = resolve('apps/web/dist')
  if (existsSync(web)) {
    app.use(express.static(web))
    app.use((req: express.Request, res: express.Response, next: express.NextFunction) =>
      req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/docs')
        ? res.sendFile(resolve(web, 'index.html'))
        : next(),
    )
  }
  await app.init()
  return app
}
