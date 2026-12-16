import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Authenticated, HqOnly } from '../../common/auth/access.decorators';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import { CourseDto, CourseListQueryDto, CreateCourseDto, UpdateCourseDto } from './courses.dto';
import { CoursesService } from './courses.service';

/** 課程由總部統一定義；各分校開班時選用。 */
@ApiTags('courses')
@Controller('courses')
export class CoursesController {
  constructor(private readonly courses: CoursesService) {}

  /** 課程列表。各分校開班時需要選課程，所以登入者都可查詢。 */
  @Get()
  @Authenticated()
  @ApiPageResponse(CourseDto)
  list(@Query() query: CourseListQueryDto): Promise<Page<CourseDto>> {
    return this.courses.list(query);
  }

  @Get(':id')
  @Authenticated()
  @ApiOkResponse({ type: CourseDto })
  get(@Param('id') id: string): Promise<CourseDto> {
    return this.courses.get(id);
  }

  @Post()
  @HqOnly()
  @ApiCreatedResponse({ type: CourseDto })
  create(@Body() dto: CreateCourseDto): Promise<CourseDto> {
    return this.courses.create(dto);
  }

  @Patch(':id')
  @HqOnly()
  @ApiOkResponse({ type: CourseDto })
  update(@Param('id') id: string, @Body() dto: UpdateCourseDto): Promise<CourseDto> {
    return this.courses.update(id, dto);
  }

  /** 停用課程（不實際刪除，班級與費率仍會參照）。可用 PATCH active=true 重新啟用。 */
  @Delete(':id')
  @HqOnly()
  @ApiOkResponse({ type: CourseDto })
  remove(@Param('id') id: string): Promise<CourseDto> {
    return this.courses.deactivate(id);
  }
}
