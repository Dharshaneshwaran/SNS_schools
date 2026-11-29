import { Module } from '@nestjs/common';
import { AcademicsService } from './academics.service';
import { AcademicsController } from './academics.controller';
import { PrismaService } from '../prisma.service';
import { AuthModule } from '../auth/auth.module';
import { MessagingModule } from '../messaging/messaging.module';

@Module({
  imports: [AuthModule, MessagingModule],
  controllers: [AcademicsController],
  providers: [AcademicsService, PrismaService],
})
export class AcademicsModule {}
