import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedRequest } from '../common/interfaces/authenticated-request.interface';
import { LeavesService } from './leaves.service';

@Controller('leaves')
@UseGuards(AuthGuard, RolesGuard)
export class LeavesController {
  constructor(private readonly leavesService: LeavesService) {}

  @Post()
  submit(
    @Req() req: AuthenticatedRequest,
    @Body()
    body: {
      studentName: string;
      class: string;
      section: string;
      startDate: string;
      endDate: string;
      reason: string;
      documentUrl?: string;
    },
  ) {
    return this.leavesService.submitLeave(req.user.sub, body);
  }

  @Get('mine')
  getMyLeaves(@Req() req: AuthenticatedRequest) {
    return this.leavesService.getMyLeaves(req.user.sub);
  }

  @Get()
  @Roles('admin', 'leader', 'teacher')
  getAllLeaves(@Req() req: AuthenticatedRequest) {
    return this.leavesService.getAllLeaves(req.user);
  }

  @Patch(':id')
  @Roles('admin', 'leader', 'teacher')
  resolveLeave(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: { status: 'approved' | 'rejected'; adminNote?: string },
  ) {
    return this.leavesService.resolveLeave(id, body.status, body.adminNote, req.user);
  }
}
