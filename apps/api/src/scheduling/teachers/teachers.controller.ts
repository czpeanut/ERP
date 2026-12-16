import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Authenticated, BranchScoped, CurrentUser } from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import {
  CreateTeacherDto,
  TeacherDto,
  TeacherListQueryDto,
  UpdateTeacherDto,
} from './teachers.dto';
import { TeachersService } from './teachers.service';
import { uuidPipe } from '../shared/params';

/**
 * 老師資料（全公司共用）。
 * 讀取：分校的任何角色；新增與修改：分校主任、行政（總部管理者可進入所有分校）。
 * 分校標頭在這裡只用來確認角色，老師資料本身不屬於任何分校。
 */
@ApiTags('teachers')
@Controller()
export class TeachersController {
  constructor(private readonly teachers: TeachersService) {}

  @Get('teachers')
  @BranchScoped()
  @ApiPageResponse(TeacherDto)
  list(@Query() query: TeacherListQueryDto): Promise<Page<TeacherDto>> {
    return this.teachers.list(query);
  }

  /** 目前登入者對應的老師資料（老師維護自己的時段時用來取得自己的 ID）。 */
  @Get('me/teacher')
  @Authenticated()
  @ApiOkResponse({ type: TeacherDto })
  me(@CurrentUser() user: AuthUser): Promise<TeacherDto> {
    return this.teachers.findByUser(user.id);
  }

  @Get('teachers/:id')
  @BranchScoped()
  @ApiOkResponse({ type: TeacherDto })
  get(@Param('id', uuidPipe) id: string): Promise<TeacherDto> {
    return this.teachers.get(id);
  }

  @Post('teachers')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: TeacherDto })
  create(@Body() dto: CreateTeacherDto): Promise<TeacherDto> {
    return this.teachers.create(dto);
  }

  @Patch('teachers/:id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: TeacherDto })
  update(@Param('id', uuidPipe) id: string, @Body() dto: UpdateTeacherDto): Promise<TeacherDto> {
    return this.teachers.update(id, dto);
  }
}
