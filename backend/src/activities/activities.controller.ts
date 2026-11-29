import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ActivitiesService, ActivityDto } from './activities.service';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

/** Reads are open to every signed-in user; edits are admin / leader. */
@Controller('activities')
@UseGuards(AuthGuard, RolesGuard)
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Get()
  list() {
    return this.activities.list();
  }

  @Post()
  @Roles('admin', 'leader')
  create(@Body() body: ActivityDto) {
    return this.activities.create(body);
  }

  @Patch(':id')
  @Roles('admin', 'leader')
  update(@Param('id') id: string, @Body() body: ActivityDto) {
    return this.activities.update(id, body);
  }

  @Delete(':id')
  @Roles('admin', 'leader')
  remove(@Param('id') id: string) {
    return this.activities.remove(id);
  }
}
