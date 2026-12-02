import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  HomeworkService,
  CreateHomeworkDto,
  UpdateHomeworkDto,
  SendHomeworkDto,
} from './homework.service';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { FacultyPermission } from '../common/guards/faculty-access.guard';

@Controller('homework')
export class HomeworkController {
  constructor(private readonly homeworkService: HomeworkService) {}

  @Post()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'teacher')
  @FacultyPermission('postHomework')
  async create(@CurrentUser() user: any, @Body() data: CreateHomeworkDto) {
    return this.homeworkService.create(user.sub, data, user.role);
  }

  // Homework lists names of teachers and classes: signed-in users only.
  @Get()
  @UseGuards(AuthGuard)
  async findAll(@CurrentUser() user: any, @Query('class') cls?: string, @Query('section') section?: string) {
    const rows = cls && section ? await this.homeworkService.findByClass(cls, section) : await this.homeworkService.findAll();
    return this.homeworkService.limitTo(rows, user);
  }

  /** Push homework to students: specific items, or everything not yet sent. */
  @Post('send')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader')
  async send(@Body() body: SendHomeworkDto) {
    return this.homeworkService.send({ ids: body?.ids, pending: body?.pending });
  }

  @Patch(':id')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader', 'teacher')
  @FacultyPermission('postHomework')
  async update(@CurrentUser() user: any, @Param('id') id: string, @Body() data: UpdateHomeworkDto) {
    return this.homeworkService.update(id, user, data);
  }

  @Delete(':id')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('admin', 'leader', 'teacher')
  async delete(@CurrentUser() user: any, @Param('id') id: string) {
    return this.homeworkService.delete(id, user);
  }
}
