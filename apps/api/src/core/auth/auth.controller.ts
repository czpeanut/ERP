import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Authenticated, CurrentUser, Public } from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { readCookie, SESSION_COOKIE } from '../../common/auth/cookies';
import { LoginDto, MeDto } from './auth.dto';
import { AuthService } from './auth.service';

/** Session cookie：httpOnly + Secure + SameSite=Lax。 */
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** 以 email 與密碼登入，成功時設定 `erp_session` cookie 並回傳使用者資料。 */
  @Post('login')
  @Public()
  @HttpCode(200)
  @ApiOkResponse({ type: MeDto })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeDto> {
    const { token, expiresAt, userId } = await this.auth.login(dto.email, dto.password, {
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, expires: expiresAt });
    return this.auth.me(userId);
  }

  /** 登出：撤銷目前的 Session 並清除 cookie。未登入時也回 204。 */
  @Post('logout')
  @Public()
  @HttpCode(204)
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readCookie(req, SESSION_COOKIE), req.ip ?? null);
    res.clearCookie(SESSION_COOKIE, cookieOptions);
  }

  /** 目前登入的使用者與各分校角色。 */
  @Get('me')
  @Authenticated()
  @ApiOkResponse({ type: MeDto })
  me(@CurrentUser() user: AuthUser): Promise<MeDto> {
    return this.auth.me(user.id);
  }
}
