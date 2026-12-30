import { Body, Controller, Get, Inject, Param, Post, Query, Res } from '@nestjs/common'
import type { Response } from 'express'
import { Row } from '../../../../packages/shared'
import { AuthService } from './service'

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private auth: AuthService) {}
  @Get('config') config() {
    return this.auth.publicConfig()
  }
  @Post('oauth/:id/start') start(@Param('id') id: string, @Body() b: Row) {
    return this.auth.start(id, b?.returnTo)
  }
  @Get('oauth/:id/callback') async callback(
    @Param('id') id: string,
    @Query() q: Row,
    @Res() res: Response,
  ) {
    const url = await this.auth.callback(id, q)
    return res.redirect(url)
  }
  @Post('exchange') exchange(@Body() b: Row) {
    return this.auth.exchange(b.ticket)
  }
}
