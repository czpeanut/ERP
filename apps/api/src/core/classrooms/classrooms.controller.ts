import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch } from '../../common/auth/access.decorators';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import {
  ClassroomDto,
  ClassroomListQueryDto,
  CreateClassroomDto,
  UpdateClassroomDto,
} from './classrooms.dto';
import { ClassroomsService } from './classrooms.service';

@ApiTags('classrooms')
@Controller('classrooms')
export class ClassroomsController {
  constructor(private readonly classrooms: ClassroomsService) {}

  @Get()
  @BranchScoped()
  @ApiPageResponse(ClassroomDto)
  list(
    @CurrentBranch() branchId: string,
    @Query() query: ClassroomListQueryDto,
  ): Promise<Page<ClassroomDto>> {
    return this.classrooms.list(branchId, query);
  }

  @Get(':id')
  @BranchScoped()
  @ApiOkResponse({ type: ClassroomDto })
  get(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<ClassroomDto> {
    return this.classrooms.get(branchId, id);
  }

  @Post()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: ClassroomDto })
  create(
    @CurrentBranch() branchId: string,
    @Body() dto: CreateClassroomDto,
  ): Promise<ClassroomDto> {
    return this.classrooms.create(branchId, dto);
  }

  @Patch(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: ClassroomDto })
  update(
    @CurrentBranch() branchId: string,
    @Param('id') id: string,
    @Body() dto: UpdateClassroomDto,
  ): Promise<ClassroomDto> {
    return this.classrooms.update(branchId, id, dto);
  }

  /** 停用教室（不實際刪除，課表與歷史課堂仍會參照）。可用 PATCH active=true 重新啟用。 */
  @Delete(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: ClassroomDto })
  remove(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<ClassroomDto> {
    return this.classrooms.deactivate(branchId, id);
  }
}
