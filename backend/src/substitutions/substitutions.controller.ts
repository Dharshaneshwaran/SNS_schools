import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../common/guards/auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { FacultyPermission } from '../common/guards/faculty-access.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthTokenPayload } from '../auth/auth.types';
import { SubstitutionsService } from './substitutions.service';

@Controller('substitutions')
export class SubstitutionsController {
  constructor(private readonly substitutionsService: SubstitutionsService) {}

  @Get()
  findAll() {
    return this.substitutionsService.getSubstitutions();
  }

  @Get('available')
  getAvailable(
    @Query('date') date: string,
    @Query('period') period: string,
    @Query('absentTeacherId') absentTeacherId: string,
  ) {
    return this.substitutionsService.getAvailableSubstitutes(date, parseInt(period), absentTeacherId);
  }

  // Management may file a request for any teacher; a teacher may only file
  // one for themselves (their own absence).
  @Post()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader', 'teacher')
  @FacultyPermission('requestSubstitutions')
  create(@Req() req: any, @Body() data: {
    date: string;
    period: number;
    absentTeacherId: string;
    substituteTeacherId: string;
    notes?: string;
  }) {
    const user = req.user as AuthTokenPayload | undefined;
    if (user?.role === 'teacher' && data.absentTeacherId !== user.sub) {
      throw new ForbiddenException('You can only request a substitute for yourself.');
    }
    return this.substitutionsService.createSubstitution(data);
  }
}
