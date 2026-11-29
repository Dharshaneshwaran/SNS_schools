import { Body, Controller, Get, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { clientIp } from '../common/utils/user-agent.util';
import { SettingsService } from './settings.service';

@Controller('settings')
@UseGuards(AuthGuard, RolesGuard)
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  getSettings() {
    return this.settingsService.getSettings();
  }

  @Patch()
  @Roles('admin')
  updateSettings(
    @Body()
    body: {
      name?: string;
      academicYear?: string;
      timezone?: string;
      contactEmail?: string;
      contactPhone?: string;
      address?: string;
      affiliationNo?: string;
      schoolCode?: string;
      website?: string;
      established?: string;
    },
  ) {
    return this.settingsService.updateSettings(body);
  }

  // ─── Settings tabs (Security, Faculty Access, Notifications, Appearance, Data) ───

  @Get('data/summary')
  @Roles('admin')
  getDataSummary() {
    return this.settingsService.getDataSummary();
  }

  @Get('data/export')
  @Roles('admin')
  async exportAll(@Res() res: Response, @Req() req: any) {
    const data = await this.settingsService.exportAll();
    void this.audit.log({
      userId: req.user?.sub,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'data.export',
      ip: clientIp(req),
    });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sns-erp-export-${new Date().toISOString().slice(0, 10)}.json"`,
    );
    res.send(JSON.stringify(data, null, 2));
  }

  @Post('data/purge-audit')
  @Roles('admin')
  purgeAudit() {
    return this.settingsService.purgeAudit();
  }

  @Patch('config/:section')
  @Roles('admin')
  updateConfig(@Param('section') section: string, @Body() body: unknown) {
    return this.settingsService.updateConfigSection(section, body);
  }

  // ─── Promotion Endpoints ────────────────────────────────────

  @Get('promotion-preview')
  @Roles('admin')
  getPromotionPreview() {
    return this.settingsService.getPromotionPreview();
  }

  @Get('promotion-history')
  @Roles('admin')
  getPromotionHistory() {
    return this.settingsService.getPromotionHistory();
  }

  @Post('promote')
  @Roles('admin')
  promoteStudents(
    @Body() body: {
      fromAcademicYear: string;
      toAcademicYear: string;
      students: {
        profileId: string;
        studentId: string;
        studentName: string;
        fromClass: string;
        fromSection: string;
        toClass: string;
        toSection: string;
        status: string;
      }[];
    },
    @Req() req: any,
  ) {
    return this.settingsService.promoteStudents({
      ...body,
      promotedBy: req.user?.sub ?? 'unknown',
    });
  }

  @Post('promote-rollback')
  @Roles('admin')
  rollbackPromotion(@Body() body: { batchId: string }) {
    return this.settingsService.rollbackPromotion(body.batchId);
  }
}
