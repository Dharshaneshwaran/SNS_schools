import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Roles } from '../common/decorators/roles.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthenticatedRequest } from '../common/interfaces/authenticated-request.interface';
import { AuthService } from './auth.service';
import type { LoginDto, RefreshTokenDto } from './auth.types';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  async login(@Body() payload: LoginDto, @Req() request?: AuthenticatedRequest) {
    return await this.authService.login(payload, request);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  async refresh(@Body() payload: RefreshTokenDto) {
    return await this.authService.refresh(payload.refreshToken);
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() request: AuthenticatedRequest) {
    return await this.authService.logout(request.user.sub, request.user.sid, request);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @Post('forgot-password')
  @HttpCode(200)
  async forgotPassword(@Body() body: { email?: string }, @Req() request: AuthenticatedRequest) {
    return await this.authService.forgotPassword(body?.email, request);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 15 * 60_000 } })
  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(
    @Body() body: { token?: string; newPassword?: string },
    @Req() request: AuthenticatedRequest,
  ) {
    return await this.authService.resetPassword(body?.token, body?.newPassword, request);
  }

  // Devices this account is signed in on, plus recent sign-in attempts.
  @Get('sessions')
  async sessions(@Req() request: AuthenticatedRequest) {
    return await this.authService.listDevices(request.user.sub, request.user.sid);
  }

  @Post('sessions/revoke-others')
  @HttpCode(200)
  async revokeOthers(@Req() request: AuthenticatedRequest) {
    return await this.authService.revokeOtherDevices(request.user.sub, request.user.sid, request);
  }

  @Delete('sessions/:id')
  async revokeSession(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return await this.authService.revokeDevice(request.user.sub, id, request);
  }

  @Get('me')
  async me(@Req() request: AuthenticatedRequest) {
    return await this.authService.getProfile(request.user.sub);
  }

  @Post('change-password')
  async changePassword(
    @Req() request: AuthenticatedRequest,
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    return await this.authService.changePassword(
      request.user.sub,
      body.currentPassword,
      body.newPassword,
      request.user.sid,
      request,
    );
  }

  @Patch('profile')
  async updateProfile(
    @Req() request: AuthenticatedRequest,
    @Body() body: { name?: string; email?: string; phone?: string },
  ) {
    return await this.authService.updateProfile(request.user.sub, body);
  }

  // Parent submits a profile update request for admin approval
  @Post('profile-request')
  async createProfileRequest(
    @Req() request: AuthenticatedRequest,
    @Body() body: Record<string, string>,
  ) {
    return await this.authService.createProfileRequest(request.user.sub, body);
  }

  // Parent checks their own request history
  @Get('profile-requests/mine')
  async getMyProfileRequests(@Req() request: AuthenticatedRequest) {
    return await this.authService.getMyProfileRequests(request.user.sub);
  }

  // Admin: list all pending profile update requests
  @Get('profile-requests')
  @Roles('admin')
  async getProfileRequests() {
    return await this.authService.getProfileRequests();
  }

  // Admin: approve or reject a request
  @Patch('profile-requests/:id')
  @Roles('admin')
  async resolveProfileRequest(
    @Param('id') id: string,
    @Body() body: { action: 'approved' | 'rejected'; adminNote?: string },
  ) {
    return await this.authService.resolveProfileRequest(id, body.action, body.adminNote);
  }

  // Verify student credentials and return their profile (for "Link Student")
  @Post('verify-student')
  async verifyStudent(@Body() body: { studentId: string; password: string }) {
    return await this.authService.verifyStudent(body.studentId, body.password);
  }
}
