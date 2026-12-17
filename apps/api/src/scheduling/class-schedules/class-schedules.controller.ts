import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch } from '../../common/auth/access.decorators';
import { uuidPipe } from '../shared/params';
import {
  ClassScheduleDto,
  CreateClassScheduleDto,
  UpdateClassScheduleDto,
} from './class-schedules.dto';
import { ClassSchedulesService } from './class-schedules.service';

/** 班級的週期上課規則。讀取：分校任何角色；修改：分校主任、行政。 */
@ApiTags('class-schedules')
@Controller('classes/:classId/schedules')
export class ClassSchedulesController {
  constructor(private readonly schedules: ClassSchedulesService) {}

  @Get()
  @BranchScoped()
  @ApiOkResponse({ type: [ClassScheduleDto] })
  list(
    @CurrentBranch() branchId: string,
    @Param('classId', uuidPipe) classId: string,
  ): Promise<ClassScheduleDto[]> {
    return this.schedules.list(branchId, classId);
  }

  @Post()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: ClassScheduleDto })
  create(
    @CurrentBranch() branchId: string,
    @Param('classId', uuidPipe) classId: string,
    @Body() dto: CreateClassScheduleDto,
  ): Promise<ClassScheduleDto> {
    return this.schedules.create(branchId, classId, dto);
  }

  @Patch(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: ClassScheduleDto })
  update(
    @CurrentBranch() branchId: string,
    @Param('classId', uuidPipe) classId: string,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateClassScheduleDto,
  ): Promise<ClassScheduleDto> {
    return this.schedules.update(branchId, classId, id, dto);
  }

  @Delete(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(204)
  @ApiNoContentResponse()
  async remove(
    @CurrentBranch() branchId: string,
    @Param('classId', uuidPipe) classId: string,
    @Param('id', uuidPipe) id: string,
  ): Promise<void> {
    await this.schedules.remove(branchId, classId, id);
  }
}
