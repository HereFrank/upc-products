import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import {
  CategoriesService,
  type CategoryResponse,
  type SubCategoryResponse,
} from './categories.service';

@Controller('categories')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.admin, Role.manager)
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  findAll(): Promise<CategoryResponse[]> {
    return this.categoriesService.findAll();
  }

  @Get(':categoryCode/subcategories')
  findSubCategories(
    @Param('categoryCode') categoryCode: string,
  ): Promise<SubCategoryResponse[]> {
    return this.categoriesService.findSubCategoriesByCategoryCode(categoryCode);
  }
}
