import { Module } from '@nestjs/common';
import { ExamsService } from './exams.service';
import { ExamsController } from './exams.controller';
import { PrismaService } from '../prisma.service';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ExamsReviewService } from './exams-review.service';

@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [ExamsController],
  providers: [ExamsService, ExamsReviewService, PrismaService],
})
export class ExamsModule {}
