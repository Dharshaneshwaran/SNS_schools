import { Body, Controller, Delete, Get, HttpException, HttpStatus, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { Roles } from '../common/decorators/roles.decorator';

import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';

@Controller('users')
@UseGuards(AuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {
    console.log('UsersController initialized');
  }

  @Get('classes')
  @Roles('admin', 'leader', 'teacher')
  getClasses() {
    return this.usersService.getClasses();
  }

  /**
   * Staff directory (chat, results, transport, alumni, home widgets).
   * Same shape as findAll but never includes credentials, so teachers can
   * use it too — /users stays admin-only because it returns passwords.
   */
  @Get('directory')
  @Roles('admin', 'leader', 'teacher', 'principal', 'coordinator')
  async findDirectory() {
    try {
      return await this.usersService.findDirectory();
    } catch (error) {
      console.error('Failed to fetch user directory:', error);
      throw new HttpException(
        {
          message: 'Failed to load user directory',
          error: error instanceof Error ? error.message : 'Unknown error',
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get()
  @Roles('admin')
  async findAll() {
    try {
      return await this.usersService.findAll();
    } catch (error) {
      console.error('Failed to fetch users:', error);
      throw new HttpException(
        {
          message: 'Failed to load users',
          error: error instanceof Error ? error.message : 'Unknown error',
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('teacher')
  @Roles('admin')
  createTeacher(@Body() body: any) {
    return this.usersService.createTeacher(body);
  }

  @Post('student')
  @Roles('admin')
  createStudent(@Body() body: any) {
    return this.usersService.createStudent(body);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id') id: string) {
    return this.usersService.deleteUser(id);
  }

  @Patch(':id/profile')
  @Roles('admin')
  async updateProfile(@Param('id') id: string, @Body('name') name?: string) {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed) {
      throw new HttpException('Name is required', HttpStatus.BAD_REQUEST);
    }
    const ok = await this.usersService.updateProfile(id, { name: trimmed });
    if (!ok) {
      throw new HttpException('Could not update this user', HttpStatus.NOT_FOUND);
    }
    return { success: true };
  }

  @Patch(':id/status')
  @Roles('admin')
  updateStatus(@Param('id') id: string, @Body('status') status: string) {
    return this.usersService.updateStatus(id, status);
  }

  @Patch(':id/role')
  @Roles('admin')
  updateRole(@Param('id') id: string, @Body('role') role: string) {
    return this.usersService.updateRole(id, role);
  }
}
