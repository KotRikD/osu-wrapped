import {
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Inject,
    Post,
    Query,
    Req,
    Res,
    UseGuards
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { OriginGuard } from '../../common/security/origin.guard.js';
import { AuthService } from './auth.service.js';

function applySecurityHeaders(res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
}

@Controller('auth')
export class AuthController {
    constructor(@Inject(AuthService) private readonly authService: AuthService) {}

    @Get('login')
    login(@Res() res: Response): void {
        const result = this.authService.buildLoginRedirect();
        applySecurityHeaders(res);
        res.setHeader('Set-Cookie', result.cookies);
        res.redirect(HttpStatus.FOUND, result.location);
    }

    @Get('callback')
    async callback(
        @Req() req: Request,
        @Res() res: Response,
        @Query('code') code?: unknown,
        @Query('state') state?: unknown
    ): Promise<void> {
        const cookieHeader =
            typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
        const result = await this.authService.handleCallback(cookieHeader, code, state);
        applySecurityHeaders(res);
        res.setHeader('Set-Cookie', result.cookies);
        res.redirect(HttpStatus.FOUND, result.location);
    }

    @Post('logout')
    @HttpCode(HttpStatus.OK)
    @UseGuards(OriginGuard)
    async logout(
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response
    ): Promise<{ ok: true }> {
        const cookieHeader =
            typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
        const { clearSessionCookie } = await this.authService.handleLogout(cookieHeader);
        applySecurityHeaders(res);
        res.setHeader('Set-Cookie', clearSessionCookie);
        return { ok: true };
    }
}
