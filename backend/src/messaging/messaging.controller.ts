import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { extname } from 'path';
import { MessagingService } from './messaging.service';
import type { AttachmentInput } from './messaging.service';
import { StorageService } from '../storage/storage.service';
import { AuthGuard } from '../common/guards/auth.guard';

/** Chat attachments are capped at 2 MB until the S3 bucket is connected. */
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv',
  '.mp3', '.m4a', '.wav', '.mp4', '.webm',
]);

interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Controller('messaging')
@UseGuards(AuthGuard)
export class MessagingController {
  constructor(
    private readonly messagingService: MessagingService,
    private readonly storage: StorageService,
  ) {}

  @Get('groups')
  async getGroups(@Req() req: any) {
    return this.messagingService.getGroups(req.user);
  }

  /** Oldest first. Pass ?before=<ISO time>&limit=<n> to page back through history. */
  @Get('messages/:groupId')
  async getMessages(
    @Req() req: any,
    @Param('groupId') groupId: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ) {
    return this.messagingService.getMessages(req.user, groupId, {
      before,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('groups')
  async createGroup(@Req() req: any, @Body() body: { name: string; description: string }) {
    return this.messagingService.createGroup(req.user, body.name, body.description);
  }

  @Patch('groups/:groupId')
  async updateGroup(
    @Req() req: any,
    @Param('groupId') groupId: string,
    @Body() body: { name?: string; description?: string },
  ) {
    return this.messagingService.updateGroup(groupId, { id: req.user.sub, role: req.user.role }, body);
  }

  @Post('groups/:groupId/members')
  async addMember(@Req() req: any, @Param('groupId') groupId: string, @Body() body: { userId: string }) {
    return this.messagingService.addMember(req.user, groupId, body.userId);
  }

  /** Upload one file for a message. The returned object is passed back to POST /messaging/send. */
  @Post('attachments')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      // Let slightly larger files through to our own check so the message is friendly.
      limits: { fileSize: MAX_ATTACHMENT_BYTES * 3 },
    }),
  )
  async uploadAttachment(@Req() req: any, @UploadedFile() file: UploadedFileLike | undefined) {
    if (req.user.role === 'parent') {
      throw new ForbiddenException('Students cannot send attachments.');
    }
    if (!file) throw new BadRequestException('No file was uploaded.');
    if (file.size > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException(
        `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Attachments can be at most 2 MB.`,
      );
    }
    const ext = extname(file.originalname).toLowerCase();
    if (!ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
      throw new BadRequestException('This file type is not allowed. Use an image, PDF, document, audio or short video.');
    }
    const url = await this.storage.save('chat', ext, file.buffer);
    return {
      url,
      name: file.originalname.slice(0, 200),
      type: file.mimetype,
      size: file.size,
    };
  }

  @Post('send')
  async sendMessage(
    @Req() req: any,
    @Body() body: { groupId: string; text?: string; attachment?: AttachmentInput },
  ) {
    return this.messagingService.sendMessage(req.user, body.groupId, {
      text: body.text,
      attachment: body.attachment,
    });
  }
}
